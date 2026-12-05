// End-to-end OFFLINE proof only: actual guard -> atomic SQL reservation/debit ->
// immutable local response stream -> bounded native reader -> frozen replay ->
// SQL completion. There is no caller-supplied transport or callable live adapter.
import pg from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
import {scannerContext} from '../../lib/scannerRequestContext.mjs';
import {guardedProviderFetch} from '../../lib/scannerProviderGuard.mjs';
import {readCompleteReferenceResponse} from '../../lib/engineeringReferenceDownload.mjs';
import {prepareFrozenFrame,replayPages} from './offline.mjs';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const admin=new pg.Client({connectionString:url.href}),client=new pg.Client({connectionString:url.href}),observer=new pg.Client({connectionString:url.href});await Promise.all([admin.connect(),client.connect(),observer.connect()]);
let checks=0,fixtureDispatches=0;const eq=(x,y,label)=>{assert.deepEqual(x,y,label);checks++;},hash=s=>createHash('sha256').update(s).digest('hex');
const scalar=async(c,q,args=[])=>Object.values((await c.query(q,args)).rows[0])[0],token='E'.repeat(64),lease=randomUUID(),window=randomUUID(),endpoint='https://solana-mainnet.g.alchemy.com/v2/offline-transport-fixture';
const frames=['d246fbf9fbd1bee1928382f46ca1920186ff5b4f88e28d7de7a515443017f3e2','dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f','070c5add24d04a8c23c9eb57792a88083f107869b7c64be9e0b2451317f7cf3e','717426be946a3f4abf676d0d03e71828d9d57710638d1c1fc038b8837d7f2b41'];
const originalFetch=globalThis.fetch;globalThis.fetch=()=>{throw Error('AMBIENT_NETWORK_FORBIDDEN');};
try{
 // Separate disposable namespace, preserving every other proof's attempts.
 for(const name of ['20261127074008_scanner_durable_security_v1.sql','20261127074955_scanner_owner_release_authorization.sql','20261127081939_scanner_quote_burst_budget.sql','20261129034443_scanner_provider_budget_window_metadata.sql','20261129073933_scanner_provider_capacity_allocations.sql'])await admin.query(fs.readFileSync(new URL('../../db/migrations/'+name,import.meta.url),'utf8').replaceAll('scanner_','v2e_').replaceAll('pg_advisory_xact_lock(404,2701)','pg_advisory_xact_lock(404,2796)'));
 await admin.query("insert into v2e_security.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'engineering',true,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',$3,'900-1',clock_timestamp()+interval '1 hour')",[randomUUID(),hash(token),'a'.repeat(40)]);
 await admin.query("insert into v2e_security.server_principals(id,credential_hash,lane,enabled,project_id,branch,expires_at) values($1,$2,'production',true,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',clock_timestamp()+interval '1 hour')",[randomUUID(),hash('P'.repeat(64))]);
 await admin.query('insert into v2e_security.capacity_execution_policy values(true,24,20,4,2,1,1)');
 await admin.query("update v2e_security.provider_accounts set enabled=true,required_methods=array['getProgramAccountsV2'] where provider='alchemy'");
 await admin.query("insert into v2e_security.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) values($1,'alchemy',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour',1000,0,800,200,clock_timestamp()-interval '1 second','synthetic-offline-transport-fixture',true)",[window]);
 await admin.query("insert into v2e_security.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,max_batch_calls) values($1,'getProgramAccountsV2',20,20,true,'synthetic-offline-transport-fixture',1)",[window]);
 await admin.query("insert into v2e_security.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source) values($1,1,100,50,50,10000,1000,9000,true,'synthetic-offline-transport-fixture')",[window]);
 eq((await scalar(admin,'select v2e_security.activate_capacity_v1()')).status,'ACTIVE');
 await admin.query(fs.readFileSync(new URL('./reservation.sql',import.meta.url),'utf8').replaceAll('v2_','v2e_'));
 await admin.query('update v2e_security.reference_enabled set enabled=true where id');await client.query('set role service_role');
 eq((await scalar(client,'select public.v2e_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',['4'.repeat(64),'6'.repeat(64),'creator',lease,'a'.repeat(40),'900-1','prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',token])).status,'ADMITTED');
 for(const [i,delivery] of ['success','ambiguous','oversized','rpc-error'].entries()){
  const op=await scalar(admin,'select operation from v2e_security.reference_frames where frame_hash=$1',[frames[i]]),o=op.params[1];
  // Reconstruct only the public normalized filter operation in original key order;
  // prepareFrozenFrame verifies its bytes against the original private file pin.
  const rawFrame=JSON.stringify([{method:op.method,params:[op.params[0],{encoding:o.encoding,commitment:o.commitment,withContext:o.withContext,dataSlice:{offset:o.dataSlice.offset,length:o.dataSlice.length},filters:o.filters.map(f=>f.dataSize?{dataSize:f.dataSize}:{memcmp:{offset:f.memcmp.offset,bytes:f.memcmp.bytes}})}],provider:op.provider}]);
  const frame=prepareFrozenFrame(rawFrame);eq(frame.frameHash,frames[i]);
  const request={jsonrpc:'2.0',id:1,method:'getProgramAccountsV2',params:[frame.operation.params[0],{...frame.operation.params[1],limit:32}]};let reservation,rawCaptured,wireCaptured,readerCancelled=false,debitCalls=0;
  const ctx={lease,closed:false,controller:new AbortController(),providerPolicyEnv:{ALCHEMY_RPC_URL:endpoint},store:{capacityMode:'provider',debit:async charge=>{
   debitCalls++;eq(charge,{p_id:lease,p_kind:'rpc',p_provider:'alchemy',p_calls:1,p_methods:[{method:'getProgramAccountsV2',calls:1}]});
   // This is the guard's sole debit, not a mock acknowledgement of a prior one.
   // PostgreSQL autocommits both reservation and actual capacity debit before
   // returning to the guard and before its fixture transport can run.
   reservation=await scalar(client,'select public.v2e_reference_reserve($1,$2,$3)',[frames[i],lease,token]);
   if(reservation.status!=='RESERVED')throw Error('RESERVATION_DENIED_'+reservation.status);
   eq(reservation.request,request,'actual classified outgoing request matches server-reserved immutable request');
   return {status:'ADMITTED',billingUnits:'20',throughputUnits:'20'};
  }}};
  const localFixtureTransport=async(input,init)=>{
   fixtureDispatches++;eq(input,endpoint);eq(JSON.parse(init.body),reservation.request);
   eq(await scalar(observer,'select status from v2e_security.reference_attempts where id=$1',[reservation.attemptId]),'RESERVED','independent connection sees durable reservation before dispatch');
   eq(await scalar(observer,'select billing_units::text from v2e_security.capacity_debit_log where id=$1',[reservation.debitId]),'20','independent connection sees durable debit before dispatch');
   if(delivery==='ambiguous')throw Error('OFFLINE_AMBIGUOUS_DELIVERY');
   const raw=delivery==='oversized'?'x'.repeat(65537):JSON.stringify(delivery==='rpc-error'?{jsonrpc:'2.0',id:1,error:{code:-32000,message:'immutable fixture RPC error'}}:{jsonrpc:'2.0',id:1,result:{context:{slot:12345},value:{accounts:[],paginationKey:null}}}),bytes=new TextEncoder().encode(raw);let offset=0;
   return new Response(new ReadableStream({pull(c){if(offset===bytes.length){c.close();return;}const next=Math.min(offset+16384,bytes.length);c.enqueue(bytes.slice(offset,next));offset=next;},cancel(){readerCancelled=true;}},{highWaterMark:0}),{status:200});
  };
  let outcome;
  try{
   const response=await scannerContext.run(ctx,()=>guardedProviderFetch(localFixtureTransport,endpoint,{method:'POST',body:JSON.stringify(request)}));
   // Preserve bounded wire bytes BEFORE the existing parser can reject native
   // HTTP200 JSON-RPC errors. No caller-supplied hashes or artifact bytes.
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>65536){await reader.cancel();throw Error('REFERENCE_RESPONSE_BYTE_LIMIT');}chunks.push(part.value);}}
   finally{reader.releaseLock();}
   const rawRpcUtf8=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));wireCaptured={rawRpcUtf8,rawBytes:size,sha256:hash(rawRpcUtf8)};
   rawCaptured=await readCompleteReferenceResponse(new Response(rawRpcUtf8,{status:200}),{id:1,operation:{method:'getProgramAccountsV2',params:request.params},signal:ctx.controller.signal,maxBytes:65536});
   eq(rawCaptured.sha256,hash(rawCaptured.rawRpcUtf8));
   const result=replayPages(frame,[{request,raw:rawCaptured.rawRpcUtf8,sha256:rawCaptured.sha256}]);eq(result.selectionQualified,false);eq(result.snapshotVerified,false);
   outcome=await scalar(client,'select public.v2e_reference_complete($1,$2,$3,$4)',[reservation.attemptId,token,rawCaptured.rawRpcUtf8,'accepted']);eq(outcome.status,'ACCEPTED');
   eq(await scalar(observer,'select raw_response from v2e_security.reference_attempts where id=$1',[reservation.attemptId]),rawCaptured.rawRpcUtf8);
  }catch(error){
   eq(error.message,delivery==='ambiguous'?'OFFLINE_AMBIGUOUS_DELIVERY':delivery==='rpc-error'?'REFERENCE_RPC_ERROR':'REFERENCE_RESPONSE_BYTE_LIMIT');
   outcome=await scalar(client,'select public.v2e_reference_complete($1,$2,$3,$4)',[reservation.attemptId,token,wireCaptured?.rawRpcUtf8??null,delivery==='ambiguous'?'ambiguous':'failed']);eq(outcome.status,delivery==='ambiguous'?'AMBIGUOUS':'FAILED');
   if(delivery==='oversized')eq(readerCancelled,true);
   if(delivery==='rpc-error'){
    eq(await scalar(observer,'select raw_response from v2e_security.reference_attempts where id=$1',[reservation.attemptId]),wireCaptured.rawRpcUtf8);
    eq(await scalar(observer,'select raw_sha256 from v2e_security.reference_attempts where id=$1',[reservation.attemptId]),wireCaptured.sha256);
   }
  }
  eq(debitCalls,1);eq((await scalar(client,'select public.v2e_reference_reserve($1,$2,$3)',[frames[i],lease,token])).status,'NO_RETRY_OR_CONTINUATION');
  eq(await scalar(observer,'select count(*)::int from v2e_security.capacity_debit_log where lease_id=$1',[lease]),i+1);
 }
 eq(await scalar(observer,"select units::text from v2e_security.billing_usage where lane='engineering'"),'80');
 eq(fixtureDispatches,4);console.log(JSON.stringify({status:'PASS',checks,fixtureDispatches,providerRequests:0,hostedChanges:0,scope:'actual guard/reservation/debit/native bounded capture/replay/completion connected offline; no live transport or hosted-ready endpoint'}));
}finally{globalThis.fetch=originalFetch;await Promise.all([admin.end(),client.end(),observer.end()]);}
