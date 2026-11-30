import test from 'node:test';
import assert from 'node:assert/strict';
import {runStagedTokenScan} from '../lib/stagedTokenScan.mjs';
import {dbcFixture} from './helpers/dbc-current-pool-fixture.mjs';
import {pumpCurveCandidate} from '../lib/pumpCurveCandidate.mjs';
const {mint,pool}=dbcFixture();
const creator=()=>({mint,status:'verified_current_wallet',attribution:{mint,verified:true,creationSignature:'synthetic-verified-origin',creationPoolCandidate:{network:'solana-mainnet',mint,protocol:'meteora_dbc',pool,creationSignature:'synthetic-verified-origin',source:'verified_transaction_local_creation_roles',currentIdentityVerified:false,currentBalanceVerified:false,withdrawalRightsVerified:false}}});
async function scan(currentCreator,worker={mint,status:'investigation_completed'}){
 const calls=[];
 const result=await runStagedTokenScan({mint,read:async path=>{
  calls.push(path);
  if(path.startsWith('/api/token-current'))return {mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,supplyRaw:'1000000'};
  if(path.startsWith('/api/token-liquidity'))return {mint,pools:[]};
  if(path.startsWith('/api/current-creator'))return currentCreator;
  if(path.startsWith('/api/current-liquidity'))return {mint,status:'quote_unavailable',poolIdentityObservations:[]};
  if(path.startsWith('/api/token-investigation'))return worker;
  return {mint};
 }});
 return {calls,result};
}
test('unlisted DBC genesis pool is independently investigated once without inheriting genesis balances',async()=>{
 const {calls,result}=await scan(creator()),reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,1);assert.equal(new URL(reads[0],'https://fixture.invalid').searchParams.get('pool'),pool);
 assert.equal(result.currentLiquidity,null);assert.deepEqual(result.sharedEvidenceRegistry.accounts,[]);
});
test('a DBC pool candidate newly verified by the bounded worker is recovered in the same normal scan',async()=>{
 const current=creator(),proof=structuredClone(current.attribution);delete current.attribution.creationPoolCandidate;
 const {calls,result}=await scan(current,{mint,status:'investigation_completed',creator:{attribution:proof}});
 const reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,2);
 assert.deepEqual(new Set(reads.map(p=>new URL(p,'https://fixture.invalid').searchParams.get('pool'))),new Set([pumpCurveCandidate({mint}).pool,pool]));
 assert.equal(result.investigationProgress.completed.includes('recovered_pool_identity'),true);
 assert.equal(result.currentLiquidity,null);
});
for(const [name,change]of[
 ['unverified origin',c=>c.attribution.verified=false],
 ['wrong mint',c=>c.attribution.creationPoolCandidate.mint=pool],
 ['mismatched signature',c=>c.attribution.creationPoolCandidate.creationSignature='other'],
 ['indexed source',c=>c.attribution.creationPoolCandidate.source='indexed_profile'],
 ['unsupported protocol',c=>c.attribution.creationPoolCandidate.protocol='meteora_damm_v2'],
])test('DBC candidate cannot trigger current identity recovery with '+name,async()=>{
 const current=creator();change(current);const {calls}=await scan(current);
 const reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,1);
 assert.equal(new URL(reads[0],'https://fixture.invalid').searchParams.get('pool'),pumpCurveCandidate({mint}).pool);
 assert.equal(reads.some(p=>new URL(p,'https://fixture.invalid').searchParams.get('pool')===pool),false);
});
