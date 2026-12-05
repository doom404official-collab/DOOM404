// Real capacity SQL in a disposable loopback PostgreSQL database only.
// No provider transport, hosted access, production policy or credential changes.
import pg from 'pg';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');
if(!['127.0.0.1','localhost'].includes(url.hostname)||url.port!=='5432'||url.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const admin=new pg.Client({connectionString:url.href}),a=new pg.Client({connectionString:url.href}),b=new pg.Client({connectionString:url.href});
await Promise.all([admin.connect(),a.connect(),b.connect()]);
const schema='v2_security',engToken='E'.repeat(64),prodToken='P'.repeat(64),sha='a'.repeat(40),project='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',branch='integration/glitch-app-main-20261118',window=randomUUID();
let checks=0;const eq=(x,y,label)=>{assert.deepEqual(x,y,label);checks++;};
const scalar=async(c,s,args=[])=>Object.values((await c.query(s,args)).rows[0])[0];
const hash=x=>createHash('sha256').update(x).digest('hex');
const admit=(c,id,token=engToken)=>scalar(c,'select public.v2_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',['1'.repeat(64),randomUUID().replaceAll('-','').repeat(2),'creator',id,sha,'900-1',project,branch,token]);
const debit=(c,id,methods=[{method:'getProgramAccountsV2',calls:1}],token=engToken)=>scalar(c,'select public.v2_debit_v2($1,$2,$3,$4,$5)',[id,'rpc','alchemy',JSON.stringify(methods),token]);
try{
 await admin.query("do $$begin if not exists(select 1 from pg_roles where rolname='postgres') then create role postgres superuser nologin;end if;end$$");
 await admin.query("do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon;end if;if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated;end if;if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role bypassrls;end if;end$$");
 for(const name of ['20261127074008_scanner_durable_security_v1.sql','20261127074955_scanner_owner_release_authorization.sql','20261127081939_scanner_quote_burst_budget.sql','20261129034443_scanner_provider_budget_window_metadata.sql','20261129073933_scanner_provider_capacity_allocations.sql']){
  const sql=fs.readFileSync(new URL('../../db/migrations/'+name,import.meta.url),'utf8').replaceAll('scanner_','v2_').replaceAll('pg_advisory_xact_lock(404,2701)','pg_advisory_xact_lock(404,2794)');
  await admin.query(sql);
 }
 await Promise.all([a.query('set role service_role'),b.query('set role service_role')]);
 eq(await scalar(admin,`select active from ${schema}.capacity_state`),false);
 eq((await admit(a,randomUUID())).status,'CAPACITY_NOT_ACTIVE');
 await admin.query(`insert into ${schema}.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'engineering',true,$3,$4,$5,'900-1',clock_timestamp()+interval '1 hour'),($6,$7,'production',true,$3,$4,null,null,clock_timestamp()+interval '1 hour')`,[randomUUID(),hash(engToken),project,branch,sha,randomUUID(),hash(prodToken)]);
 await admin.query(`insert into ${schema}.capacity_execution_policy values(true,24,20,4,2,1,1)`);
 await admin.query(`update ${schema}.provider_accounts set enabled=true,required_methods=array['getProgramAccounts'] where provider='alchemy'`);
 await admin.query(`insert into ${schema}.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) values($1,'alchemy',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour',1000,0,800,200,clock_timestamp()-interval '1 second','synthetic-offline-postgresql-fixture',true)`,[window]);
 await admin.query(`insert into ${schema}.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source) values($1,1,100,50,50,10000,1000,9000,true,'synthetic-offline-postgresql-fixture')`,[window]);
 await admin.query(`insert into ${schema}.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source) values($1,'getProgramAccounts',20,20,true,'synthetic-offline-postgresql-fixture')`,[window]);
 eq((await scalar(admin,`select ${schema}.activate_capacity_v1()`)).status,'ACTIVE');
 eq((await admit(a,randomUUID(),'invalid')).status,'SERVER_AUTH_REQUIRED');
 const eid=randomUUID(),pid=randomUUID();eq((await admit(a,eid)).status,'ADMITTED');
 eq((await scalar(b,'select public.v2_admit_v3($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['2'.repeat(64),'3'.repeat(64),'creator',pid,'preview',sha,'dpl_v2fixture12345',project,branch,prodToken])).status,'ADMITTED');
 eq((await debit(a,eid)).status,'POLICY_UNAVAILABLE','unregistered V2 cannot dispatch');
 eq(await scalar(admin,`select count(*)::int from ${schema}.capacity_debit_log`),0,'unregistered request has no charge');
 await admin.query(`insert into ${schema}.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,max_batch_calls) values($1,'getProgramAccountsV2',20,20,true,'synthetic-offline-postgresql-fixture',1)`,[window]);
 await assert.rejects(a.query(`update ${schema}.provider_method_weights set billing_base_units=0`),/permission denied/);checks++;
 eq((await debit(a,eid,[{method:'getProgramAccountsV2',calls:2}])).status,'INVALID','single-call method limit');
 eq(await scalar(admin,`select count(*)::int from ${schema}.capacity_debit_log`),0);
 const first=await debit(a,eid);eq(first.status,'ADMITTED');eq(first.billingUnits,'20');eq(first.throughputUnits,'20');
 eq((await debit(a,eid,undefined,'invalid')).status,'SERVER_AUTH_REQUIRED');
 eq(await scalar(admin,`select units::text from ${schema}.billing_usage where lane='engineering'`),'20');
 // Last 20 CU compete across independent PostgreSQL backends; protected 960 remain.
 await admin.query(`update ${schema}.provider_billing_windows set production_reserved_units=960,engineering_max_units=40 where id=$1`,[window]);
 const backends=await Promise.all([scalar(a,'select pg_backend_pid()'),scalar(b,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 const results=await Promise.all([debit(a,eid),debit(b,eid)]);eq(results.map(x=>x.status).sort(),['ADMITTED','CAPACITY_EXHAUSTED']);
 eq(await scalar(admin,`select units::text from ${schema}.billing_usage where lane='engineering'`),'40');
 eq((await debit(a,eid)).status,'CAPACITY_EXHAUSTED');
 eq((await debit(b,pid,undefined,prodToken)).status,'ADMITTED','production reserve remains spendable by production');
 const before=await scalar(admin,`select count(*)::int from ${schema}.capacity_debit_log`);eq(before,3,'no refund for dispatched failed/ambiguous outcomes');
 eq((await scalar(admin,`select ${schema}.deactivate_capacity_v1()`)).status,'ACTIVE_LEASES_WAIT');
 eq(await scalar(a,'select public.v2_finish_v2($1,$2,$3,$4)',[eid,engToken,null,200]),true);
 eq(await scalar(b,'select public.v2_finish_v2($1,$2,$3,$4)',[pid,prodToken,null,200]),true);
 eq((await scalar(admin,`select ${schema}.deactivate_capacity_v1()`)).status,'INACTIVE_LEGACY_RESTORED');
 eq((await debit(a,eid)).status,'CAPACITY_NOT_ACTIVE');
 eq(await scalar(admin,`select count(*)::int from ${schema}.capacity_debit_log`),before,'disable retains immutable accounting');
 console.log(JSON.stringify({status:'PASS',checks,providerRequests:0,hostedChanges:0,independentBackends:backends,method:'getProgramAccountsV2',billingCU:20,throughputTCU:20,scope:'disposable PostgreSQL fixture only; provider weights and hosted entitlement unqualified'}));
}finally{await Promise.all([admin.end(),a.end(),b.end()]);}
