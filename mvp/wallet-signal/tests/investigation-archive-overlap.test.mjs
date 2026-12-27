import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
import {scannerContext} from '../lib/scannerRequestContext.mjs';

const mint='9hjBLBrc7WZW2H8UQvBAvG5WiTZotXUv2Bdcn4f4pump';
const launch=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/dcty-origin.json',import.meta.url))).response.result;
const creator=verifyBoundedCreatorOrigin(launch,mint).creator,now=()=>Date.parse('2026-11-29T10:00:00Z');
const previousObservation={mint,creator:{creator,events:[]},transactionCache:[launch]};
const rpc=async method=>method==='getTokenLargestAccounts'?{context:{slot:launch.slot},value:[]}:method==='getTokenAccountsByOwner'?{context:{slot:launch.slot},value:[]}:method==='getTransactionsForAddress'?{data:[],paginationToken:null}:method==='getSignaturesForAddress'?[]:Promise.reject(Error('UNEXPECTED_FIXTURE_RPC'));

test('verified-creator archive reads overlap issuance while deterministic evidence merge stays intact',async()=>{
 let release;const issuance=new Promise(resolve=>release=resolve),started=[];
 const work=investigateToken({mint,rpc,now,previousObservation,loadIssuanceFacts:()=>issuance,loadCreatorEvents:async(m,c)=>{assert.equal(m,mint);assert.equal(c,creator);started.push('creator');return [];},loadMaterialTargets:async(m,c)=>{assert.equal(m,mint);assert.equal(c,creator);started.push('material');return {facts:[],conflictingInstructionIds:[]};}});
 await Promise.resolve();await Promise.resolve();
 assert.deepEqual(started,['creator','material']);
 release({groups:[],quarantinedSignatures:[]});
 const result=await work;
 assert.equal(result.issuanceArchiveRestoration.status,'runtime_archive_restored');
 assert.equal(result.creatorArchiveRestoration.status,'runtime_archive_restored');
 assert.equal(result.materialTargetArchiveRestoration.status,'runtime_archive_restored');
 assert.equal(result.creator.creator,creator);assert.ok(result.execution.requests<=18);
});

test('abort before queued archive dispatch prevents both reads',async()=>{
 const controller=new AbortController(),started=[];
 const read=async name=>{started.push(name);throw Error('MUST_NOT_START');};
 await assert.rejects(investigateToken({mint,rpc,now,previousObservation,signal:controller.signal,loadIssuanceFacts:async()=>{controller.abort();throw Error('ISSUANCE_CANCELED');},loadCreatorEvents:()=>read('creator'),loadMaterialTargets:()=>read('material')}),{name:'AbortError'});
 assert.deepEqual(started,[]);
});

test('abort during issuance drains already-started read-only archives without extra RPC',async()=>{
 const controller=new AbortController(),started=[],settled=[],calls=[];
 const read=async name=>{started.push(name);try{await delay(100,undefined,{signal:controller.signal});return name==='creator'?[]:{facts:[],conflictingInstructionIds:[]};}finally{settled.push(name);}};
 await assert.rejects(investigateToken({mint,now,previousObservation,signal:controller.signal,rpc:async(...args)=>{calls.push(args);return rpc(...args);},loadIssuanceFacts:async()=>{await delay(20);controller.abort();throw Error('ISSUANCE_CANCELED');},loadCreatorEvents:()=>read('creator'),loadMaterialTargets:()=>read('material')}),{name:'AbortError'});
 assert.deepEqual(started,['creator','material']);assert.deepEqual(settled.sort(),['creator','material']);assert.deepEqual(calls,[]);
});

test('unavailable creator proof starts no creator-scoped archive queries',async()=>{
 const started=[];
 const result=await investigateToken({mint,now,rpc:async method=>method==='getTransactionsForAddress'?{data:[],paginationToken:null}:rpc(method),loadCreatorEvents:async()=>{started.push('creator');return [];},loadMaterialTargets:async()=>{started.push('material');return {facts:[],conflictingInstructionIds:[]};}});
 assert.deepEqual(started,[]);assert.notEqual(result.creator.creator,creator);
});

test('invalid or rejected early archives never bypass merge validation',async()=>{
 const settled=[];
 const result=await investigateToken({mint,rpc,now,previousObservation,loadIssuanceFacts:async()=>({groups:[],quarantinedSignatures:[]}),loadCreatorEvents:async()=>{settled.push('creator');return [{mint:'wrong',creator}];},loadMaterialTargets:async()=>{settled.push('material');throw Error('MATERIAL_UNAVAILABLE');}});
 assert.deepEqual(settled,['creator','material']);
 assert.equal(result.creatorArchiveRestoration.status,'archive_restore_unavailable_or_invalid');
 assert.equal(result.materialTargetArchiveRestoration.status,'archive_restore_unavailable_or_invalid');
 assert.ok(result.creator.events.every(event=>event.mint===mint));
});

test('early store queries retain admitted context, GET-only scope and abort cleanup',async()=>{
 const controller=new AbortController(),calls=[];let active=0;
 const admission={lease:'isolated-fixture-lease',controller,closed:false};
 const store=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'isolated-fixture-key'},fetchImpl:async(url,init)=>{
  assert.equal(scannerContext.getStore(),admission);assert.equal(init.method,'GET');
  assert.ok(url.startsWith('https://fixture.supabase.co/rest/v1/scanner_'));
  calls.push(url);active++;
  try{await delay(100,undefined,{signal:init.signal});return {ok:true,status:200,json:async()=>[]};}finally{active--;}
 }});
 await assert.rejects(scannerContext.run(admission,()=>investigateToken({mint,rpc,now,previousObservation,signal:controller.signal,loadIssuanceFacts:async()=>{await delay(20);controller.abort();throw Error('ISSUANCE_CANCELED');},loadCreatorEvents:(m,c)=>store.readCreatorEvents(m,c,{signal:controller.signal}),loadMaterialTargets:(m,c)=>store.readMaterialTargets(m,c,{signal:controller.signal})})),{name:'AbortError'});
 assert.equal(calls.length,2);assert.equal(active,0);
});

for(const [scenario,code,foreground,expected] of [
 ['replica catches up',-32016,true,2],['after receipt quarantine',-32016,true,2],['still behind',-32016,true,2],
 ['older slot',null,true,1],['capacity denial',-32005,true,1],
 ['ambiguous timeout','REQUEST_DEADLINE',true,1],['background pass',-32016,false,1]
])test('holder snapshot preserves the finalized slot and charged bound: '+scenario,async()=>{
 let snapshots=0;
 const read=async(method,params)=>{
  if(method==='getTokenLargestAccounts')return {context:{slot:100},value:[{address:creator}]};
  if(method!=='getMultipleAccounts')return rpc(method,params);
  snapshots++;
  assert.deepEqual(params,[[mint,creator],{encoding:'jsonParsed',commitment:'finalized',minContextSlot:100}]);
  if(code&&(snapshots===1||scenario==='still behind'))throw Object.assign(Error('denied'),{code});
  return {context:{slot:scenario==='older slot'?99:101},value:[{executable:false,owner:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',data:{parsed:{type:'mint',info:{isInitialized:true,supply:'10000',decimals:6}}}},null]};
 };
 const prior=scenario==='after receipt quarantine'?{mint,execution:{stopReason:'conflicting_full_receipt_variants'},transactionCache:[]}:null;
 const result=await investigateToken({mint,now,rpc:read,foreground,previousObservation:prior});
 assert.equal(snapshots,expected);
 assert.equal(result.execution.attempted.filter(x=>x==='getMultipleAccounts').length,expected);
 assert.ok(result.execution.requests<=18);
 const failure=result.execution.failures.find(f=>f.phase==='mint_holder_snapshot');
 if(scenario==='replica catches up'||scenario==='after receipt quarantine')assert.equal(failure,undefined);
 else assert.equal(failure?.failureCode,code??'INVALID_MINT_SNAPSHOT');
});
