// Disposable loopback PostgreSQL17 ONLY. Existing postgres is modelled as a
// real nonsuper LOGIN/CREATEROLE/BYPASSRLS administrator; API role rejection
// probes use separate nonsuper logins, never a superuser session SET ROLE trick.
import pg from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
const uri=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');if(!['127.0.0.1','localhost'].includes(uri.hostname)||uri.port!=='5432'||uri.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const seed=new pg.Client({connectionString:uri.href});await seed.connect();
const scalar=async(c,q,args=[])=>Object.values((await c.query(q,args)).rows[0])[0],hash=s=>createHash('sha256').update(s).digest('hex');let checks=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
let operator,ownerProbe,service,racer,anon,authenticated;const owner='doom404_reference_v2_owner',prodToken='P'.repeat(64),engToken='E'.repeat(64),sha='a'.repeat(40),deployment='dpl_ownerfixture12345',wid=randomUUID(),engId=randomUUID(),prodId=randomUUID();
const connect=async(user,password)=>{const url=new URL(uri);url.username=user;url.password=password;const c=new pg.Client({connectionString:url.href});await c.connect();return c;};
const admit=(c,id,lane='engineering')=>lane==='engineering'?scalar(c,'select public.scanner_admit_engineering_v1($1,$2,$3,$4,$5,$6,$7,$8,$9)',['1'.repeat(64),randomUUID().replaceAll('-','').repeat(2),'creator',id,sha,'hosted:'+deployment,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',engToken]):scalar(c,'select public.scanner_admit_v3($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',['2'.repeat(64),randomUUID().replaceAll('-','').repeat(2),'creator',id,'preview',sha,deployment,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',prodToken]);
const debit=(c,id,method='getAccountInfo',token=engToken)=>scalar(c,'select public.scanner_debit_v2($1,$2,$3,$4,$5)',[id,'rpc','alchemy',JSON.stringify([{method,calls:1}]),token]);
const plan=(c,id=engId,token=engToken,candidate=sha,dep=deployment)=>scalar(c,'select public.scanner_reference_v2_plan($1,$2,$3,$4)',[id,token,candidate,dep]);
const reserve=(c,request,id=engId)=>scalar(c,'select public.scanner_reference_v2_reserve($1,$2,$3,$4,$5)',[id,engToken,sha,deployment,request]);
const complete=(c,id)=>scalar(c,'select public.scanner_reference_v2_complete($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,engToken,sha,deployment,Buffer.from('preserved offline failure').toString('base64'),'failed',503,true,'REFERENCE_HTTP_ERROR']);
const file=name=>fs.readFileSync(new URL('./'+name,import.meta.url),'utf8');
async function ownerMaintenance(query){await operator.query('begin');try{await operator.query(`grant ${owner} to postgres with inherit true,set true`);const r=await operator.query(query);await operator.query(`revoke ${owner} from postgres granted by postgres`);await operator.query('commit');return r;}catch(e){await operator.query('rollback');throw e;}}
try{
 if(await scalar(seed,"select exists(select 1 from pg_roles where rolname='postgres')"))throw Error('FRESH_FIXTURE_REQUIRES_NONSUPER_POSTGRES');
 await seed.query("create role postgres login nosuperuser createdb createrole inherit noreplication bypassrls password 'fixture_postgres_only'");
 for(const [name,bypass,inherit]of [['anon',false,true],['authenticated',false,true],['service_role',true,true],['authenticator',false,false]])await seed.query(`create role ${name} nologin nosuperuser nocreatedb nocreaterole ${inherit?'inherit':'noinherit'} noreplication ${bypass?'bypassrls':'nobypassrls'}`);
 await seed.query('grant create on database scanner_security_test to postgres with grant option');await seed.query('grant create on schema public to postgres with grant option');
 for(const role of ['service_role','anon','authenticated']){const login='fixture_'+role;await seed.query(`create role ${login} login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password 'fixture_api_only'`);await seed.query(`grant ${role} to ${login} with inherit false,set true`);}
 operator=await connect('postgres','fixture_postgres_only');service=await connect('fixture_service_role','fixture_api_only');racer=await connect('fixture_service_role','fixture_api_only');anon=await connect('fixture_anon','fixture_api_only');authenticated=await connect('fixture_authenticated','fixture_api_only');
 for(const [c,role]of [[service,'service_role'],[racer,'service_role'],[anon,'anon'],[authenticated,'authenticated']])await c.query('set role '+role);
 eq(await scalar(operator,'select rolsuper from pg_roles where rolname=current_user'),false);eq(await scalar(operator,"select current_user=session_user and current_user='postgres'"),true);
 for(const name of ['20261127074008_scanner_durable_security_v1.sql','20261127074955_scanner_owner_release_authorization.sql','20261127081939_scanner_quote_burst_budget.sql','20261129034443_scanner_provider_budget_window_metadata.sql','20261129073933_scanner_provider_capacity_allocations.sql'])await operator.query(fs.readFileSync(new URL('../../db/migrations/'+name,import.meta.url),'utf8'));
 await operator.query(file('fixtures/hosted-admission-preimage.sql'));
 await operator.query("insert into scanner_security.server_principals(id,credential_hash,lane,enabled,project_id,branch,candidate_sha,run_id,expires_at) values($1,$2,'engineering',true,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',$3,$4,clock_timestamp()+interval '1 hour'),($5,$6,'production',true,'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','integration/glitch-app-main-20261118',null,null,clock_timestamp()+interval '1 hour')",[randomUUID(),hash(engToken),sha,'hosted:'+deployment,randomUUID(),hash(prodToken)]);
 await operator.query('insert into scanner_security.capacity_execution_policy values(true,24,20,4,2,1,1)');await operator.query("update scanner_security.provider_accounts set enabled=true,required_methods=array['getAccountInfo'] where provider='alchemy'");
 await operator.query("insert into scanner_security.provider_billing_windows(id,provider,starts_at,ends_at,valid_until,total_units,baseline_used_units,production_reserved_units,engineering_max_units,verified_at,verification_source,enabled) values($1,'alchemy',clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 day',clock_timestamp()+interval '1 hour',10000,0,8000,1000,clock_timestamp()-interval '1 second','synthetic-disposable-owner-proof',true)",[wid]);
 await operator.query("insert into scanner_security.provider_rate_windows(window_id,window_seconds,max_requests,production_reserved_requests,engineering_max_requests,max_tcu,production_reserved_tcu,engineering_max_tcu,verified,verification_source) values($1,1,1000,500,500,100000,10000,90000,true,'synthetic-disposable-owner-proof')",[wid]);
 await operator.query("insert into scanner_security.provider_method_weights(window_id,method,billing_base_units,tcu_base_units,verified,verification_source,max_batch_calls) values($1,'getAccountInfo',10,10,true,'synthetic-disposable-owner-proof',100),($1,'getProgramAccountsV2',20,20,true,'synthetic-disposable-owner-proof',1)",[wid]);
 eq((await scalar(operator,'select scanner_security.activate_capacity_v1()')).status,'ACTIVE');eq((await admit(service,engId)).status,'ADMITTED');eq((await admit(service,prodId,'production')).status,'ADMITTED');
 await operator.query(file('proposed-hosted-reservations.sql'));
 const ordinaryBefore={};for(const [lane,id,token]of [['production',prodId,prodToken],['engineering',engId,engToken]]){const d=await debit(service,id,'getAccountInfo',token);ordinaryBefore[lane]={status:d.status,billing:d.billingUnits,tcu:d.throughputUnits};}
 eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).status,'ADMITTED','existing shared-registry cross-lane limitation reproduced, no provider transport');
 const prodPrincipal=await scalar(operator,"select id from scanner_security.server_principals where lane='production'");
 const hardening=file('proposed-hosted-owner-hardening.sql');
 const innerHardening=hardening.replace(/^begin;$/m,'').replace(/^commit;$/m,'');
 for(const setup of [
  "alter function public.scanner_reference_v2_plan(uuid,text,text,text) security invoker",
  "create function public.scanner_reference_v2_plan(integer) returns integer language sql as 'select $1'"
 ]){
  await operator.query('begin');await operator.query(setup);
  await assert.rejects(operator.query(innerHardening),/V2_FUNCTION_PREIMAGE_MISMATCH|UNEXPECTED_V2_OBJECT_OR_OVERLOAD/);checks++;
  await operator.query('rollback');eq(await scalar(operator,"select exists(select 1 from pg_roles where rolname=$1)",[owner]),false);
 }
 await operator.query(hardening);
 eq((await plan(service)).status,'V2_DISABLED');
 await assert.rejects(operator.query(`set role ${owner}`),/permission denied/);checks++;
 for(const c of [service,anon,authenticated]){await assert.rejects(c.query(`set role ${owner}`),/permission denied/);checks++;await assert.rejects(c.query('select * from scanner_reference_v2.reference_attempts'),/permission denied/);checks++;}
 ownerProbe=await connect(uri.username,uri.password);await ownerProbe.query('set role '+owner);
 eq(await scalar(ownerProbe,"select count(*)::int from scanner_security.server_principals where lane='production'"),0);eq(await scalar(ownerProbe,"select count(*)::int from scanner_security.server_principals where lane='engineering'"),1);
 eq(await scalar(ownerProbe,'select count(*)::int from scanner_security.leases where id=$1',[prodId]),0);eq(await scalar(ownerProbe,'select count(*)::int from scanner_security.leases where id=$1',[engId]),1);
 eq(await scalar(seed,'select count(*)::int from scanner_security.capacity_debit_log where principal_id=$1',[prodPrincipal])>0,true);eq(await scalar(ownerProbe,'select count(*)::int from scanner_security.capacity_debit_log where principal_id=$1',[prodPrincipal]),0);eq(await scalar(ownerProbe,'select count(*)::int from scanner_security.lease_principals where lease_id=$1',[prodId]),0);
 for(const tab of ['server_principals','leases','lease_principals','capacity_debit_log'])for(const privilege of ['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN'])eq(await scalar(seed,'select has_table_privilege($1,$2,$3)',[owner,'scanner_security.'+tab,privilege]),false);
 eq(await scalar(seed,"select pg_has_role('postgres',$1,'MEMBER')",[owner]),true);eq(await scalar(seed,"select pg_has_role('postgres',$1,'USAGE')",[owner]),false);eq(await scalar(seed,"select pg_has_role('postgres',$1,'SET')",[owner]),false);
 for(const [c,token,candidate,dep]of [[service,null,sha,deployment],[service,'invalid',sha,deployment],[service,prodToken,sha,deployment],[service,engToken,null,deployment],[service,engToken,sha,null]]){await assert.rejects(plan(c,engId,token,candidate,dep),/SERVER_AUTH_REQUIRED/);checks++;}
 const beforeIsolation=await scalar(operator,"select count(*)::int from scanner_security.capacity_debit_log");
 await operator.query(file('proposed-engineering-only-admission.sql'));
 eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).reason,'engineering_only_reference_method');eq((await debit(service,engId,'getProgramAccountsV2')).status,'V2_DISABLED');eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),beforeIsolation);
 for(const [lane,id,token]of [['production',prodId,prodToken],['engineering',engId,engToken]]){const d=await debit(service,id,'getAccountInfo',token);eq({status:d.status,billing:d.billingUnits,tcu:d.throughputUnits},ordinaryBefore[lane],'ordinary method parity '+lane);}
 await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=true,expires_at=clock_timestamp()-interval '1 second' where id");eq((await debit(service,engId,'getProgramAccountsV2')).status,'V2_DISABLED');
 await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=true,expires_at=clock_timestamp()+interval '1 hour' where id");
 eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).reason,'engineering_only_reference_method');
 const p=await plan(service);eq(p.status,'PLANNED');const priorCount=await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log');
 const backends=await Promise.all([scalar(service,'select pg_backend_pid()'),scalar(racer,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 const both=await Promise.all([reserve(service,p.request),reserve(racer,p.request)]);eq(both.map(x=>x.status).sort(),['NO_RETRY_OR_CONTINUATION','RESERVED']);eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),priorCount+1);const reserved=both.find(x=>x.status==='RESERVED');
 const firstRaw=JSON.stringify({jsonrpc:'2.0',id:1,result:{context:{slot:123},value:{accounts:[],paginationKey:'fixture-continuation'}}});
 eq((await scalar(service,'select public.scanner_reference_v2_complete($1,$2,$3,$4,$5,$6,$7,$8,$9)',[reserved.attemptId,engToken,sha,deployment,Buffer.from(firstRaw).toString('base64'),'accepted',200,true,'CAPTURED'])).status,'ACCEPTED');
 const secondPlan=await plan(service);eq(secondPlan.page,2);eq(secondPlan.request.params[1].paginationKey,'fixture-continuation');const second=await reserve(service,secondPlan.request);eq(second.status,'RESERVED');eq((await complete(service,second.attemptId)).status,'FAILED');
 eq((await plan(service)).status,'NO_RETRY_OR_CONTINUATION');eq(await scalar(seed,'select sum(billing_cu)::int from scanner_reference_v2.reference_attempts'),40);
 const engineeringUsed=await scalar(operator,"select units::int from scanner_security.billing_usage where window_id=$1 and lane='engineering'",[wid]);await operator.query('update scanner_security.provider_billing_windows set engineering_max_units=$2 where id=$1',[wid,engineeringUsed]);
 eq((await debit(service,engId,'getProgramAccountsV2')).status,'CAPACITY_EXHAUSTED');eq((await debit(service,prodId,'getAccountInfo',prodToken)).status,'ADMITTED','engineering exhaustion preserves production allocation');await operator.query('update scanner_security.provider_billing_windows set engineering_max_units=1000 where id=$1',[wid]);
 // Missing optional private control cannot break ordinary production methods.
 await operator.query('begin');await operator.query(`grant ${owner} to postgres with inherit true,set true`);await operator.query('alter table scanner_reference_v2.reference_enabled rename to reference_enabled_absent');
 eq((await debit(operator,prodId,'getAccountInfo',prodToken)).status,'ADMITTED');eq((await debit(operator,engId,'getProgramAccountsV2')).status,'V2_DISABLED');await operator.query('rollback');
 await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=false,expires_at='-infinity' where id");
 // Caller-facing private helpers and core function identities remain fixed.
 eq(await scalar(seed,"select bool_and(proowner=(select oid from pg_roles where rolname=$1) and proconfig=array['search_path=pg_catalog']) from pg_proc where pronamespace='scanner_reference_v2'::regnamespace or proname in('scanner_reference_v2_plan','scanner_reference_v2_reserve','scanner_reference_v2_complete')",[owner]),true);
 const preservedPrivate=await scalar(seed,"select jsonb_build_object('frames',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x))");
 const preservedDebits=await scalar(operator,'select jsonb_agg(to_jsonb(d) order by d.id) from scanner_security.capacity_debit_log d');
 await operator.query(file('proposed-hosted-owner-hardening-rollback.sql'));
 eq(await scalar(seed,"select jsonb_build_object('frames',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x))"),preservedPrivate);
 eq(await scalar(operator,'select jsonb_agg(to_jsonb(d) order by d.id) from scanner_security.capacity_debit_log d'),preservedDebits);
 eq(await scalar(seed,"select bool_and(proowner=(select oid from pg_roles where rolname='postgres')) from pg_proc where pronamespace='scanner_reference_v2'::regnamespace or proname in('scanner_reference_v2_plan','scanner_reference_v2_reserve','scanner_reference_v2_complete')"),true);
 eq(await scalar(seed,"select pg_has_role('postgres',$1,'USAGE') or pg_has_role('postgres',$1,'SET')",[owner]),false);
 eq((await plan(service)).status,'V2_DISABLED');eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).reason,'engineering_only_reference_method','owner rollback does not undo separately qualified shared admission restriction');
 for(const c of [service,anon,authenticated]){await assert.rejects(c.query(`set role ${owner}`),/permission denied/);checks++;}
 const beforeSharedRollback=await scalar(operator,"select jsonb_build_object('debits',(select jsonb_agg(to_jsonb(d) order by d.id) from scanner_security.capacity_debit_log d),'attempts',(select jsonb_agg(to_jsonb(a) order by a.id) from scanner_reference_v2.reference_attempts a))");
 await operator.query(file('proposed-engineering-only-admission-rollback.sql'));
 eq(await scalar(operator,"select jsonb_build_object('debits',(select jsonb_agg(to_jsonb(d) order by d.id) from scanner_security.capacity_debit_log d),'attempts',(select jsonb_agg(to_jsonb(a) order by a.id) from scanner_reference_v2.reference_attempts a))"),beforeSharedRollback);
 for(const [lane,id,token]of [['production',prodId,prodToken],['engineering',engId,engToken]]){const d=await debit(service,id,'getAccountInfo',token);eq({status:d.status,billing:d.billingUnits,tcu:d.throughputUnits},ordinaryBefore[lane],'shared rollback ordinary parity '+lane);}
 eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).status,'ADMITTED','rollback explicitly restores original cross-lane shared-registry limitation');
 eq((await debit(service,engId,'getProgramAccountsV2')).status,'ADMITTED','rollback explicitly restores generic engineering bypass of disabled private control');
 eq((await plan(service)).status,'V2_DISABLED','dedicated reservation control remains disabled');
 await assert.rejects(operator.query(file('proposed-engineering-only-admission-rollback.sql')),/EXACT_SHARED_FUNCTION_PREIMAGE_REQUIRED/);checks++;await operator.query('rollback');
 console.log(JSON.stringify({status:'PASS',checks,providerRequests:0,hostedChanges:0,independentBackends:backends,sharedScope:'guard and exact rollback qualified; final fixture baseline restores generic crosslane V2 admission, dedicated reserve remains disabled',owner:'NOLOGIN/NOBYPASSRLS',operatorSuperuser:false}));
}finally{for(const c of [operator,ownerProbe,service,racer,anon,authenticated,seed])if(c)await c.end();}
