import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {projectRaydiumCpmmV2} from '../lib/raydiumCpmmAssessmentV2.mjs';
import {createAccountEvidenceStore} from '../lib/accountEvidenceStore.mjs';
import {sharedAccountEvidence} from '../lib/sharedAccountEvidence.mjs';

const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'private-fixture',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40)};
function fixture(count,{sameSlot=false}={}){
 const raw=JSON.parse(readFileSync(new URL('./fixtures/raydium-cpmm-live-calibration.json',import.meta.url)));
 const mint=raw.addresses[4],now=Date.parse(raw.observedAt),fact=projectRaydiumCpmmV2(raw,mint).accountEvidence.find(r=>r.mint===mint);
 const rows=Array.from({length:count},(_,i)=>{
  const evidence={...fact,slot:sameSlot?fact.slot:fact.slot-i,evidenceHash:i.toString(16).padStart(64,'0')};
  return {network:evidence.network,mint,token_account:evidence.tokenAccount,observation_slot:evidence.slot,observed_at:evidence.observedAt,evidence_hash:evidence.evidenceHash,source_sha:'a'.repeat(40),evidence};
 });
 return {mint,now,rows};
}
test('65 fresh rows restore across bounded keyset pages without losing a conflicting tail fact',async()=>{
 const {mint,now,rows}=fixture(65);rows[64].evidence.authority=mint;
 const queries=[];
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async url=>{
  const q=new URL(url).searchParams;queries.push(q);
  assert.equal(q.get('order'),'observation_slot.desc,token_account.asc,evidence_hash.asc');
  assert.equal(q.get('inserted_at'),'lte.'+new Date(now).toISOString());
  assert.deepEqual(q.getAll('observed_at'),['gte.'+new Date(now-60000).toISOString(),'lte.'+new Date(now).toISOString()]);
  return Response.json(queries.length===1?rows:rows.slice(64));
 }});
 const restored=await store.read(mint);assert.equal(queries.length,2);assert.equal(restored.length,65);
 assert.match(queries[1].get('or'),new RegExp('observation_slot.lt.'+rows[63].observation_slot));
 const registry=sharedAccountEvidence({mint,now,accountFacts:restored});
 assert.equal(registry.accounts.length,0);assert.equal(registry.conflicts.length,1);
});
test('same-slot same-account facts advance by evidence hash and preserve every conflict',async()=>{
 const {mint,now,rows}=fixture(65,{sameSlot:true});rows[64].evidence.accountDataHash='f'.repeat(64);let calls=0,lastQuery;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async url=>{calls++;lastQuery=new URL(url).searchParams;return Response.json(calls===1?rows:rows.slice(64));}});
 const restored=await store.read(mint);assert.equal(restored.length,65);
 assert.ok(lastQuery.get('or').includes('evidence_hash.gt.'+rows[63].evidence_hash));
 assert.equal(sharedAccountEvidence({mint,now,accountFacts:restored}).conflicts.length,1);
});
test('pagination rejects overlapping pages rather than returning a potentially incomplete conflict set',async()=>{
 const {mint,now,rows}=fixture(65);let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;return Response.json(calls===1?rows:rows.slice(63));}});
 await assert.rejects(store.read(mint),/ACCOUNT_REGISTRY_PAGE_ORDER/);assert.equal(calls,2);
});
test('same-slot text ordering may follow database locale rather than JavaScript codepoints',async()=>{
 const {mint,now,rows}=fixture(65,{sameSlot:true});
 // Locale ordering can put lowercase before uppercase; all rows are validated
 // structurally but deliberately do not bind the changed token-account column.
 const lower='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA',upper='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
 for(let i=0;i<64;i++)rows[i].token_account=lower;
 rows[64].token_account=upper;let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;return Response.json(calls===1?rows:rows.slice(64));}});
 assert.deepEqual(await store.read(mint),[]);assert.equal(calls,2);
});
test('a later page cannot increase observation slots',async()=>{
 const {mint,now,rows}=fixture(65);let calls=0;
 const later={...rows[64],observation_slot:rows[0].observation_slot+1};
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;return Response.json(calls===1?rows:[later]);}});
 await assert.rejects(store.read(mint),/ACCOUNT_REGISTRY_PAGE_ORDER/);assert.equal(calls,2);
});
test('a later page failure never returns partial verified facts',async()=>{
 const {mint,now,rows}=fixture(65);let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;if(calls===2)return new Response(null,{status:503});return Response.json(rows);}});
 await assert.rejects(store.read(mint),/ACCOUNT_REGISTRY_UNCONFIRMED/);assert.equal(calls,2);
});
test('record budget remains finite and fails closed when the fourth page still has unseen rows',async()=>{
 const {mint,now,rows}=fixture(257);const light=rows.map(({evidence,...row})=>row);let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{const offset=calls++*64;return Response.json(light.slice(offset,offset+65));}});
 await assert.rejects(store.read(mint),/ACCOUNT_REGISTRY_RECORD_BOUND/);assert.equal(calls,4);
});
test('original total response byte budget also bounds multiple pages',async()=>{
 const {mint,now,rows}=fixture(65);let calls=0;
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;if(calls===1)return Response.json(rows);return Response.json([{...rows[64],padding:'x'.repeat(262144)}]);}});
 await assert.rejects(store.read(mint),/ACCOUNT_REGISTRY_RESPONSE_BOUND/);assert.equal(calls,2);
});
test('cancelled reads do not start a registry transport',async()=>{
 const {mint,now}=fixture(1);let calls=0;const controller=new AbortController();controller.abort();
 const store=createAccountEvidenceStore({env,now:()=>now,fetchImpl:async()=>{calls++;return Response.json([]);}});
 await assert.rejects(store.read(mint,{signal:controller.signal}),{name:'AbortError'});assert.equal(calls,0);
});
