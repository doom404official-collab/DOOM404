import test from 'node:test';
import assert from 'node:assert/strict';
import {runStagedTokenScan} from '../lib/stagedTokenScan.mjs';
import {pumpCurveCandidate} from '../lib/pumpCurveCandidate.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {holderPoolFixture,addSyntheticHolderPool} from './helpers/holder-pool-candidate-fixture.mjs';

const deferred=()=>{let resolve;return {promise:new Promise(r=>{resolve=r;}),resolve};};
function atomicResponse(f){
 const sample=f.concentration.sampledWalletObservation,p=f.pool;
 // This is an endpoint-response contract fixture, not a fresh mainnet proof.
 // Independent atomic verification is covered by pool-vault-identity.test.mjs.
 const fact={version:1,network:'solana-mainnet',mint:f.mint,tokenAccount:p.tokenAccount,authority:p.wallet,owningProgram:p.tokenProgram,protocol:p.protocol,economicRole:'liquidity_pool_vault',pool:p.wallet,rawBalance:p.amountRaw,slot:sample.contextSlots.sampledAccounts,observedAt:sample.observedAt,evidenceSource:'alchemy',evidenceHash:'a'.repeat(64),accountDataHash:'b'.repeat(64),decoderVersion:'@pump-fun/pump-swap-sdk@2.1.0',verificationStatus:'verified_atomic_pool_vault_binding',commitment:'finalized',withdrawalConditions:null,releaseConditions:null,beneficialOwnershipVerified:false,controlLimitations:[]};
 return {mint:f.mint,status:'pool_identity_only_quote_and_withdrawal_controls_unverified',poolIdentityObservations:[{version:1,mint:f.mint,pool:p.wallet,protocol:p.protocol,slot:fact.slot,observedAt:fact.observedAt,accountEvidence:[fact],executableDepthVerified:false,withdrawalRightsVerified:false}]};
}
function adapter(f,{initial=f.concentration,expanded=initial,marketPools=[],liquidity=atomicResponse(f)}={}){
 const calls=[];
 return {calls,read:async path=>{
  calls.push(path);const u=new URL(path,'https://fixture.invalid');
  switch(u.pathname){
   case '/api/token-current':return {mint:f.mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,supplyRaw:initial.sampledWalletObservation.supplyRaw};
   case '/api/token-concentration':return u.searchParams.get('extend')==='1'?expanded:initial;
   case '/api/token-liquidity':return {mint:f.mint,pools:marketPools};
   case '/api/current-creator':return {version:2,mint:f.mint,status:'creator_role_not_established'};
   case '/api/current-liquidity':return u.searchParams.get('pool')===pumpCurveCandidate({mint:f.mint})?.pool?{mint:f.mint,status:'unsupported_protocol',poolIdentityObservations:[]}:typeof liquidity==='function'?liquidity(u):liquidity;
   case '/api/token-investigation':return {mint:f.mint,status:'investigation_completed',dashboardEvidence:{version:'1.1',mint:f.mint,investigation:{mint:f.mint,status:'investigation_completed'}}};
   default:return {mint:f.mint};
  }
 }};
}
const liquidityCalls=a=>a.calls.filter(p=>new URL(p,'https://fixture.invalid').pathname==='/api/current-liquidity');
test('active scan reuses exact Holder role to request the existing current verifier before sharing identity',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),started=deferred(),released=deferred(),updates=[],a=adapter(f,{liquidity:async url=>{assert.equal(url.searchParams.get('pool'),f.pool.wallet);started.resolve();await released.promise;return atomicResponse(f);}});
 const pending=runStagedTokenScan({mint:f.mint,read:a.read,onUpdate:s=>updates.push(s)});
 await started.promise;
 assert.equal(updates.at(-1).currentLiquidity,null);assert.deepEqual(updates.at(-1).sharedEvidenceRegistry.accounts,[],'Holder role is not promoted into an atomic registry proof');
 released.resolve();const out=await pending;
 assert.equal(liquidityCalls(a).length,1);assert.equal(out.sharedEvidenceRegistry.accounts.length,1);assert.equal(out.sharedEvidenceRegistry.accounts[0].tokenAccount,f.pool.tokenAccount);assert.equal(out.currentLiquidity.poolIdentityObservations[0].withdrawalRightsVerified,false);
 const l=practicalAssessmentV2({...out,now:Date.parse(f.concentration.sampledWalletObservation.observedAt)}).scores.liquidity_quality_safety;
 assert.equal(l.coveragePct,0);assert.equal(l.riskScore,0);assert.equal(l.metrics.poolVaultIdentities.length,1);
});
test('an unsuccessful current verification cannot inherit Holder balances and is not requested twice',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),a=adapter(f,{liquidity:{mint:f.mint,status:'unsupported_or_incompatible_configuration',poolIdentityObservations:[]}}),out=await runStagedTokenScan({mint:f.mint,read:a.read});
 assert.equal(liquidityCalls(a).length,1);assert.equal(out.currentLiquidity,null);assert.deepEqual(out.sharedEvidenceRegistry.accounts,[]);
});
test('market discovery of the same pool avoids a second Holder-origin lookup',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),a=adapter(f,{marketPools:[{pairAddress:f.pool.wallet}],liquidity:{mint:f.mint,status:'unsupported_or_incompatible_configuration'}});
 await runStagedTokenScan({mint:f.mint,read:a.read});assert.equal(liquidityCalls(a).length,1);
});
test('initial and late Holder recovery share one two-pool total rather than starting another fan-out',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),second=addSyntheticHolderPool(f,11);addSyntheticHolderPool(f,12);
 const a=adapter(f,{liquidity:{mint:f.mint,status:'unsupported_or_incompatible_configuration'}});await runStagedTokenScan({mint:f.mint,read:a.read});
 const calls=liquidityCalls(a);assert.equal(calls.length,1);const query=new URL(calls[0],'https://fixture.invalid').searchParams;assert.equal(query.get('pool'),f.pool.wallet);assert.equal(query.get('alternates'),second.wallet);
});
test('a supported role discovered in bounded replacement accounts is verified during the same scan',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),initial=structuredClone(f.concentration),c=initial.sampledWalletObservation.allocationClassification;
 c.allocations=c.allocations.filter(a=>a.tokenAccount!==f.pool.tokenAccount);initial.sampledWalletObservation.returnedAccounts--;
 const a=adapter(f,{initial,expanded:f.concentration}),out=await runStagedTokenScan({mint:f.mint,read:a.read});
 assert.equal(liquidityCalls(a).length,2);assert.ok(out.investigationProgress.completed.includes('recovered_holder_pool_identity'));assert.equal(out.sharedEvidenceRegistry.accounts[0].pool,f.pool.wallet);
});
for(const [name,change]of[
 ['wrong mint',f=>f.pool.controlEvidence.mint='So11111111111111111111111111111111111111112'],
 ['wrong pool binding',f=>f.pool.controlEvidence.authority='So11111111111111111111111111111111111111112'],
 ['unsupported protocol',f=>f.pool.protocol=f.pool.controlEvidence.protocol='unsupported'],
 ['stale sample',f=>f.concentration.sampledWalletObservation.observedAt='2020-01-01T00:00:00.000Z'],
 ['conflicting allocation',f=>f.concentration.sampledWalletObservation.allocationClassification.allocations.push({...f.pool,amountRaw:'1'})]
])test('active scan does not use Holder pool candidate with '+name,async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()});change(f);const a=adapter(f),out=await runStagedTokenScan({mint:f.mint,read:a.read});assert.equal(liquidityCalls(a).length,1);assert.equal(new URL(liquidityCalls(a)[0],'https://fixture.invalid').searchParams.get('pool'),pumpCurveCandidate({mint:f.mint}).pool);assert.equal(out.currentLiquidity,null);
});
test('duplicate market listings cannot crowd out the second pool',async()=>{
 const f=holderPoolFixture({observedAt:new Date().toISOString()}),second=addSyntheticHolderPool(f,11);
 const a=adapter(f,{marketPools:[f.pool.wallet,f.pool.wallet,second.wallet].map(pairAddress=>({pairAddress})),liquidity:{mint:f.mint,status:'unsupported_or_incompatible_configuration'}});
 await runStagedTokenScan({mint:f.mint,read:a.read});
 const calls=liquidityCalls(a);assert.equal(calls.length,1);
 assert.equal(new URL(calls[0],'https://fixture.invalid').searchParams.get('alternates'),second.wallet);
});
