import test from 'node:test';
import assert from 'node:assert/strict';
import {runStagedTokenScan} from '../lib/stagedTokenScan.mjs';
import {pumpCurveCandidate} from '../lib/pumpCurveCandidate.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',pool='12v4hTVavgxAuk9HPU3VYU51tbXYB5yaLzi4sMDwbXhV';
const creator=()=>({mint,status:'verified_current_wallet',attribution:{mint,verified:true,creationSignature:'retained-genesis-signature',creationPoolCandidate:{network:'solana-mainnet',mint,protocol:'raydium_launchlab',pool,creationSignature:'retained-genesis-signature',source:'verified_transaction_local_creation_roles',currentIdentityVerified:false}}});
async function scan(currentCreator,worker={mint,status:'investigation_completed'}){
 const calls=[];
 const result=await runStagedTokenScan({mint,read:async path=>{
  calls.push(path);
  if(path.startsWith('/api/token-current'))return {mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,supplyRaw:'1000'};
  if(path.startsWith('/api/token-liquidity'))return {mint,pools:[]};
  if(path.startsWith('/api/current-creator'))return currentCreator;
  if(path.startsWith('/api/current-liquidity'))return {mint,status:'unsupported_pool',poolIdentityObservations:[]};
  if(path.startsWith('/api/token-investigation'))return worker;
  return {mint};
 }});
 return {calls,result};
}
test('unlisted verified creation pool is independently investigated, never treated as current evidence',async()=>{
 const {calls,result}=await scan(creator());
 const reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,1);assert.equal(new URL(reads[0],'https://fixture.invalid').searchParams.get('pool'),pool);
 assert.equal(result.currentLiquidity,null);assert.deepEqual(result.sharedEvidenceRegistry.accounts,[]);
});
test('a pool candidate newly reverified by the worker is investigated within the same scan',async()=>{
 const current=creator(),proof=structuredClone(current.attribution);delete current.attribution.creationPoolCandidate;
 const {calls,result}=await scan(current,{mint,status:'investigation_completed',creator:{attribution:proof}});
 const reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,2);
 assert.deepEqual(new Set(reads.map(p=>new URL(p,'https://fixture.invalid').searchParams.get('pool'))),new Set([pumpCurveCandidate({mint}).pool,pool]));
 assert.equal(result.investigationProgress.completed.includes('recovered_pool_identity'),true);
 assert.equal(result.currentLiquidity,null,'an unsupported current response never inherits genesis balances');
});
for(const [name,change]of [['unverified role',c=>c.attribution.verified=false],['wrong mint',c=>c.attribution.creationPoolCandidate.mint=pool],['conflicting receipt',c=>c.attribution.creationPoolCandidate.creationSignature='other'],['unsupported source',c=>c.attribution.creationPoolCandidate.source='indexed_profile']])test('creation candidate cannot request pool recovery with '+name,async()=>{
 const c=creator();change(c);const {calls}=await scan(c);
 const reads=calls.filter(p=>p.startsWith('/api/current-liquidity'));
 assert.equal(reads.length,1);assert.equal(new URL(reads[0],'https://fixture.invalid').searchParams.get('pool'),pumpCurveCandidate({mint}).pool);
 assert.equal(reads.some(p=>new URL(p,'https://fixture.invalid').searchParams.get('pool')===pool),false);
});
