import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectRaydiumCpmmV2} from '../lib/raydiumCpmmAssessmentV2.mjs';
import {validPoolAccountFact,POOL_ACCOUNT_DECODERS} from '../lib/poolAccountFactValidation.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {createAccountEvidenceStore} from '../lib/accountEvidenceStore.mjs';

const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'private-fixture',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
function fixture(){
 const raw=JSON.parse(readFileSync(new URL('./fixtures/raydium-cpmm-live-calibration.json',import.meta.url)));
 const mint=raw.addresses[4],now=Date.parse(raw.observedAt),liquidity=projectRaydiumCpmmV2(raw,mint);
 return {mint,now,liquidity,fact:structuredClone(liquidity.accountEvidence.find(r=>r.mint===mint))};
}
test('retained independently verified CPMM vault accepts its exact supported decoder',()=>{
 const {mint,now,fact}=fixture();
 assert.equal(validPoolAccountFact(fact,{mint,now}),true);
});
for(const protocol of ['unknown','toString','constructor','__proto__',undefined])test('unsupported or inherited protocol cannot pass with omitted decoder: '+String(protocol),async()=>{
 const {mint,now,fact,liquidity}=fixture();fact.protocol=protocol;delete fact.decoderVersion;
 assert.equal(validPoolAccountFact(fact,{mint,now}),false);
 // Both newly observed and restored inputs must remain unable to exclude a holder.
 const observed={...liquidity,protocol,accountEvidence:[fact]};
 const restored={...fact,registryProvenance:{restored:true,sourceSha:'a'.repeat(40)}};
 for(const registry of [sharedAccountEvidence({mint,currentLiquidity:observed,now}),sharedAccountEvidence({mint,accountFacts:[restored],now})]){
  assert.equal(registry.accounts.length,0);
  const sample={observedAt:liquidity.observedAt,supplyRaw:liquidity.mintSupplyRaw,contextSlots:{sampledAccounts:fact.slot},allocationClassification:{mint,supplyRaw:liquidity.mintSupplyRaw,allocations:[{tokenAccount:fact.tokenAccount,tokenProgram:fact.owningProgram,wallet:fact.authority,amountRaw:fact.rawBalance,classification:'protocol_authority_allocation',eligible:false,infrastructureVerified:false}],accounting:{}}};
  const out=reconcileHolderAccountFacts(sample,registry,{now});
  assert.equal(out.allocationClassification.allocations[0].infrastructureVerified,false);
  assert.equal(out.allocationClassification.accounting.infrastructureRaw,'0');
 }
 let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;throw Error('must not transmit');}});
 await assert.rejects(store.append(mint,[fact]),/INVALID_ACCOUNT_FACTS/);
 assert.equal(calls,0);
});
test('prototype members cannot act as decoder entries even when supplied by object identity',()=>{
 const {mint,now,fact}=fixture();fact.protocol='toString';fact.decoderVersion=POOL_ACCOUNT_DECODERS.toString;
 assert.equal(validPoolAccountFact(fact,{mint,now}),false);
});
for(const decoderVersion of [undefined,null,'','wrong-decoder'])test('supported protocol requires its exact nonempty decoder: '+String(decoderVersion),()=>{
 const {mint,now,fact}=fixture();fact.decoderVersion=decoderVersion;
 assert.equal(validPoolAccountFact(fact,{mint,now}),false);
});
