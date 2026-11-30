import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadJSX} from './helpers/render-jsx.mjs';
import {verifyAtomicPoolVaultIdentity} from '../lib/poolVaultIdentity.mjs';
import {projectRaydiumCpmmV2} from '../lib/raydiumCpmmAssessmentV2.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {liquidityProtocolObservation,protocolName} from '../lib/evidenceHudPresentation.mjs';
const Panel=loadJSX(new URL('../app/PracticalAssessmentPanel.jsx',import.meta.url)).default;
function setup(){
 const raw={...JSON.parse(fs.readFileSync(new URL('./fixtures/raydium-cpmm-live-calibration.json',import.meta.url))),network:'solana-mainnet'},mint=raw.addresses[4],now=Date.parse(raw.observedAt),quote=projectRaydiumCpmmV2(raw,mint);
 raw.response.value[6]=null; // An observed identity without executable/control configuration.
 const proof=verifyAtomicPoolVaultIdentity(raw,mint),fact=proof.accountEvidence.find(r=>r.mint===mint);
 return {mint,now,quote,proof,fact,input:{result:{mint},now,currentLiquidity:{version:1,mint,observedAt:raw.observedAt,poolIdentityObservations:[proof]}}};
}
const render=assessment=>renderToStaticMarkup(createElement(Panel,{assessment,selected:'liquidity_quality_safety'}));

test('identity-only vault excluded from Holder stays visible in existing Liquidity details without score or coverage',()=>{
 const {input,mint,quote,fact}=setup(),supply=quote.mintSupplyRaw;
 input.concentration={mint,sampledWalletObservation:{version:2,atomicSubset:true,observedAt:fact.observedAt,supplyRaw:supply,contextSlots:{mint:fact.slot,sampledAccounts:fact.slot},allocationClassification:{version:1,mint,supplyRaw:supply,allocations:[{tokenAccount:fact.tokenAccount,tokenProgram:fact.owningProgram,wallet:fact.authority,amountRaw:fact.rawBalance,classification:'ordinary_wallet_account',eligible:true,infrastructureVerified:false}],accounting:{}},wallets:[{wallet:fact.authority,amountRaw:fact.rawBalance}],eligibleWallets:1}};
 const baseline=practicalAssessmentV2({result:{mint},now:input.now}).scores.liquidity_quality_safety,a=practicalAssessmentV2(input),l=a.scores.liquidity_quality_safety;
 assert.equal(l.riskScore,baseline.riskScore);assert.equal(l.coveragePct,baseline.coveragePct);assert.deepEqual(l.components,baseline.components);assert.equal(l.metrics.quotes,undefined);
 assert.equal(a.scores.holder_intelligence.metrics.allocationClassification.allocations[0].classification,'liquidity_pool_vault');
 assert.deepEqual(l.metrics.poolVaultIdentities,[{...fact,supportingEvidenceHashes:[fact.evidenceHash],withdrawalConditionsVerified:false,beneficialOwnershipVerified:false}]);
 const html=render(a);assert.match(html,/Verified pool-vault identities and balances; withdrawal rights remain unverified/);assert.match(html,/Protocol: raydium cpmm/);assert.ok(html.includes(fact.tokenAccount));assert.ok(html.includes(fact.authority));assert.ok(html.includes(fact.pool));assert.ok(html.includes(fact.mint));assert.ok(html.includes('Raw token balance: '+fact.rawBalance));assert.ok(html.includes('Slot '+fact.slot));assert.ok(html.includes(fact.observedAt));
 assert.match(html,/Liquidity protocol<\/span><strong>Raydium CPMM/);assert.match(html,/Verified pool vaults; executable quotes unassessed/);assert.doesNotMatch(html,/Unidentified program/);
 const holder=renderToStaticMarkup(createElement(Panel,{assessment:a,selected:'holder_intelligence'}));assert.match(holder,/Token account:/);assert.match(holder,/Authority:/);assert.ok(holder.includes(fact.tokenAccount));assert.ok(holder.includes(fact.authority));
 assert.ok(html.indexOf('Verified pool-vault identities')>html.indexOf('Evidence Intelligence · Blockchain Details'));
});

test('verified identities remain distinct from routed quote protocol and deduplicate display names',()=>{
 const s=setup(),metrics={identityMint:s.mint,identityAsOf:s.now,protocol:'alchemy_executable_routes',poolVaultIdentities:[s.fact,{...s.fact,protocol:'raydium_launchlab',pool:'12v4hTVavgxAuk9HPU3VYU51tbXYB5yaLzi4sMDwbXhV',tokenAccount:'BoHFMS2sBGY39TwWGApjbYzbf4ehAFYodzSZaF8Yez2n',decoderVersion:'raydium-launchlab-pool-vault-identity-sdk-0.2.87-alpha-v1'},s.fact]};
 const before=JSON.stringify(metrics),display=liquidityProtocolObservation(metrics);
 assert.equal(display.value,'Raydium CPMM · Raydium LaunchLab');assert.equal(display.hint,'Verified pool vaults; quote assessment: Underlying protocol unresolved (routed quote).');assert.equal(JSON.stringify(metrics),before);
});
test('unverified or unsupported protocol names cannot supply a recognized identity label',()=>{
 for(const id of ['__proto__','constructor','toString','unsupported',undefined]){assert.equal(protocolName(id),'Unidentified program');assert.deepEqual(liquidityProtocolObservation({poolVaultIdentities:[{protocol:id}]}),{value:'Unidentified program',hint:null});}
});

for(const [name,change]of [
 ['wrong mint',s=>s.fact.mint='11111111111111111111111111111111'],
 ['stale',s=>s.input.now+=60000],
 ['conflicting balance',s=>s.proof.accountEvidence.push({...s.fact,rawBalance:'1'})],
 ['wrong observation slot',s=>s.fact.slot++],
])test('unusable vault identity is absent from Liquidity evidence: '+name,()=>{const s=setup();change(s);const a=practicalAssessmentV2(s.input);assert.deepEqual(a.scores.liquidity_quality_safety.metrics.poolVaultIdentities,[]);assert.doesNotMatch(render(a),/Verified pool-vault identities/);});

test('identity metadata neither suppresses nor changes compatible retained executable quotes',()=>{
 const s=setup(),workerEvidence={version:'1.1',mint:s.mint,liquidity:{mint:s.mint,currentScoringV2:s.quote}},baseline=practicalAssessmentV2({result:{mint:s.mint},now:s.now,workerEvidence}).scores.liquidity_quality_safety;
 const a=practicalAssessmentV2({...s.input,workerEvidence}),l=a.scores.liquidity_quality_safety;
 assert.equal(l.riskScore,baseline.riskScore);assert.equal(l.coveragePct,baseline.coveragePct);assert.deepEqual(l.components,baseline.components);assert.deepEqual(l.metrics.quotes,baseline.metrics.quotes);assert.equal(l.metrics.poolVaultIdentities.length,1);
 const {poolVaultIdentities,...withIdentity}=l.metrics,{poolVaultIdentities:baselineIdentities,...withoutIdentity}=baseline.metrics;assert.deepEqual(withIdentity,withoutIdentity);
});
