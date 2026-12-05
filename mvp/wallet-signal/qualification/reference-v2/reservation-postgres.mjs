// Disposable PostgreSQL proof; prerequisite: postgres.mjs in the same CI database.
// Never transports to a provider and is not a hosted-ready dispatch implementation.
import pg from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const admin=new pg.Client({connectionString:url.href}),a=new pg.Client({connectionString:url.href}),b=new pg.Client({connectionString:url.href});await Promise.all([admin.connect(),a.connect(),b.connect()]);
let checks=0;const eq=(x,y,label)=>{assert.deepEqual(x,y,label);checks++;},scalar=async(c,q,args=[])=>Object.values((await c.query(q,args)).rows[0])[0];
const token='E'.repeat(64),lease=randomUUID(),frames=['d246fbf9fbd1bee1928382f46ca1920186ff5b4f88e28d7de7a515443017f3e2','dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f','070c5add24d04a8c23c9eb57792a88083f107869b7c64be9e0b2451317f7cf3e','717426be946a3f4abf676d0d03e71828d9d57710638d1c1fc038b8837d7f2b41'];
const reserve=(c,frame=frames[0],credential=token)=>scalar(c,'select public.v2_reference_reserve($1,$2,$3)',[frame,lease,credential]);
const finish=(id,raw,outcome='accepted')=>scalar(a,'select public.v2_reference_complete($1,$2,$3,$4)',[id,token,raw,outcome]);
const rawPage=(id,cursor)=>JSON.stringify({jsonrpc:'2.0',id,result:{context:{slot:1000+id},value:{accounts:[],paginationKey:cursor}}});
try{
 await admin.query(fs.readFileSync(new URL('./reservation.sql',import.meta.url),'utf8'));
 // Restore disposable fixture headroom without deleting or resetting prior usage.
 await admin.query("update v2_security.provider_billing_windows set production_reserved_units=800,engineering_max_units=200 where provider='alchemy'");
 eq((await scalar(admin,'select v2_security.activate_capacity_v1()')).status,'ACTIVE');
 await Promise.all([a.query('set role service_role'),b.query('set role service_role')]);
 eq((await scalar(a,'select public.v2_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',['4'.repeat(64),'5'.repeat(64),'creator',lease,'a'.repeat(40),'900-1','prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',token])).status,'ADMITTED');
 eq((await reserve(a)).status,'V2_DISABLED');
 await admin.query('update v2_security.reference_enabled set enabled=true where id');
 eq((await reserve(a,frames[0],'invalid')).status,'SERVER_AUTH_REQUIRED');
 eq((await reserve(a,frames[0],'P'.repeat(64))).status,'SERVER_AUTH_REQUIRED');
 eq((await reserve(a,'f'.repeat(64))).status,'UNREGISTERED_FROZEN_FRAME');
 for(const table of ['reference_enabled','reference_frames','reference_attempts']){await assert.rejects(a.query('delete from v2_security.'+table),/permission denied/);checks++;}
 await assert.rejects(admin.query("insert into v2_security.reference_frames(frame_hash,operation) values($1,$2)",['f'.repeat(64),JSON.stringify({method:'getProgramAccounts',provider:'alchemy'})]),/check constraint/);checks++;
 await assert.rejects(admin.query("update v2_security.reference_frames set operation=jsonb_set(operation,'{method}','\"getBalance\"') where frame_hash=$1",[frames[0]]),/check constraint/);checks++;
 const baseline=await scalar(admin,'select count(*)::int from v2_security.capacity_debit_log');
 const backends=await Promise.all([scalar(a,'select pg_backend_pid()'),scalar(b,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 let concurrent=await Promise.all([reserve(a),reserve(b)]);eq(concurrent.map(x=>x.status).sort(),['NO_RETRY_OR_CONTINUATION','RESERVED']);
 const first=concurrent.find(x=>x.status==='RESERVED');eq(first.page,1);eq(first.request.method,'getProgramAccountsV2');eq(first.request.params[1].limit,32);eq(Object.hasOwn(first.request.params[1],'paginationKey'),false);
 eq(await scalar(admin,'select count(*)::int from v2_security.capacity_debit_log'),baseline+1);
 eq((await finish(first.attemptId,rawPage(1,'stored-only-cursor'))).status,'ACCEPTED');
 eq((await finish(first.attemptId,rawPage(1,'replacement'))).status,'IMMUTABLE_OUTCOME');
 concurrent=await Promise.all([reserve(a),reserve(b)]);eq(concurrent.map(x=>x.status).sort(),['NO_RETRY_OR_CONTINUATION','RESERVED']);
 const second=concurrent.find(x=>x.status==='RESERVED');eq(second.page,2);eq(second.request.params[1].paginationKey,'stored-only-cursor','continuation cursor comes only from durable accepted response');
 eq((await finish(second.attemptId,rawPage(2,'still-more-accounts'))).status,'ACCEPTED');
 eq((await reserve(a)).status,'FRAME_BUDGET_EXHAUSTED');
 eq(await scalar(admin,'select sum(billing_cu)::int from v2_security.reference_attempts where frame_hash=$1',[frames[0]]),40);
 eq(await scalar(admin,'select raw_sha256 from v2_security.reference_attempts where id=$1',[first.attemptId]),createHash('sha256').update(rawPage(1,'stored-only-cursor')).digest('hex'));
 eq(await scalar(admin,'select observation_slot::int from v2_security.reference_attempts where id=$1',[first.attemptId]),1001);
 // Ambiguous delivery keeps its reservation and debit permanently closed to retry.
 const ambiguous=await reserve(a,frames[1]);eq(ambiguous.status,'RESERVED');eq((await finish(ambiguous.attemptId,null,'ambiguous')).status,'AMBIGUOUS');eq((await reserve(a,frames[1])).status,'NO_RETRY_OR_CONTINUATION');
 const failed=await reserve(a,frames[2]);eq(failed.status,'RESERVED');const error=JSON.stringify({jsonrpc:'2.0',id:1,error:{code:-32000,message:'fixture failure'}});eq((await finish(failed.attemptId,error,'failed')).status,'FAILED');eq((await reserve(a,frames[2])).status,'NO_RETRY_OR_CONTINUATION');
 eq(await scalar(admin,'select raw_response from v2_security.reference_attempts where id=$1',[failed.attemptId]),error);
 // A database caller transaction rollback cannot commit an orphan debit.
 const beforeRollback=await scalar(admin,'select count(*)::int from v2_security.capacity_debit_log');
 await b.query('begin');eq((await reserve(b,frames[3])).status,'RESERVED');await b.query('rollback');
 eq(await scalar(admin,'select count(*)::int from v2_security.capacity_debit_log'),beforeRollback);eq(await scalar(admin,'select count(*)::int from v2_security.reference_attempts where frame_hash=$1',[frames[3]]),0);

 // Roll back each negative SQL fixture; originals and real failure accounting
 // are never involved. Invalid raw remains preserved before the fixture rollback.
 const op=await scalar(admin,'select operation from v2_security.reference_frames where frame_hash=$1',[frames[3]]);
 const validRow={pubkey:'So11111111111111111111111111111111111111112',account:{owner:op.params[0],executable:false,space:op.params[1].filters[0].dataSize,data:['','base64']}};
 for(const mutate of [
  b=>b.result.value.accounts[0].account.owner='11111111111111111111111111111111',
  b=>b.result.value.accounts[0].account.space=1,
  b=>b.result.value.accounts[0].account.data=['AA==','base64'],
  b=>b.result.value.accounts.push(structuredClone(validRow)),
  b=>b.result.value.accounts[0].pubkey='1'.repeat(33),
  b=>b.result.context.slot=9007199254740992,
  b=>delete b.result.value.accounts[0].account.executable,
  b=>b.result.value.accounts[0].account.extra='forged'
 ]){
  await b.query('begin');const attempt=await reserve(b,frames[3]);eq(attempt.status,'RESERVED');
  const body=JSON.parse(rawPage(1,'forged-next'));body.result.value.accounts=[structuredClone(validRow)];mutate(body);const raw=JSON.stringify(body);
  eq((await scalar(b,'select public.v2_reference_complete($1,$2,$3,$4)',[attempt.attemptId,token,raw,'accepted'])).status,'FAILED');
  eq(await scalar(b,'select public.v2_reference_reserve($1,$2,$3)',[frames[3],lease,token]).then(x=>x.status),'NO_RETRY_OR_CONTINUATION');
  eq(await scalar(admin,'select count(*)::int from v2_security.reference_attempts where frame_hash=$1',[frames[3]]),0,'uncommitted invalid fixture invisible to independent observer');
  await b.query('rollback');
 }
 for(const repeatedCursor of [false,true]){
  await b.query('begin');const one=await reserve(b,frames[3]);let body=JSON.parse(rawPage(1,'cursor-A'));body.result.value.accounts=[validRow];
  eq((await scalar(b,'select public.v2_reference_complete($1,$2,$3,$4)',[one.attemptId,token,JSON.stringify(body),'accepted'])).status,'ACCEPTED');
  const two=await reserve(b,frames[3]);body=JSON.parse(rawPage(2,repeatedCursor?'cursor-A':'cursor-B'));if(!repeatedCursor)body.result.value.accounts=[validRow];
  eq((await scalar(b,'select public.v2_reference_complete($1,$2,$3,$4)',[two.attemptId,token,JSON.stringify(body),'accepted'])).status,'FAILED');
  await b.query('rollback');
 }
 // Disable serializes with an in-flight reservation transaction on its state row.
 await b.query('begin');eq((await reserve(b,frames[3])).status,'RESERVED');
 await admin.query("set lock_timeout='200ms'");
 await assert.rejects(admin.query('update v2_security.reference_enabled set enabled=false where id'),/lock timeout/);checks++;
 await b.query('rollback');await admin.query("set lock_timeout='0'");
 const terminal=await reserve(a,frames[3]);eq(terminal.status,'RESERVED');eq((await finish(terminal.attemptId,rawPage(1,null))).status,'ACCEPTED');eq((await reserve(a,frames[3])).status,'NO_RETRY_OR_CONTINUATION');
 const count=await scalar(admin,'select count(*)::int from v2_security.reference_attempts');await admin.query('update v2_security.reference_enabled set enabled=false where id');eq((await reserve(a)).status,'V2_DISABLED');eq(await scalar(admin,'select count(*)::int from v2_security.reference_attempts'),count);
 eq(await scalar(a,'select public.v2_finish_v2($1,$2,$3,$4)',[lease,token,null,200]),true);
 console.log(JSON.stringify({status:'PASS',checks,providerRequests:0,hostedChanges:0,independentBackends:backends,scope:'disposable SQL reservation+actual debit proof; no hosted dispatch, response transport validation or account-layout qualification'}));
}finally{await Promise.all([admin.end(),a.end(),b.end()]);}
