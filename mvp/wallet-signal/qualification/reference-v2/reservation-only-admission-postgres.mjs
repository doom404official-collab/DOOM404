// Disposable loopback PostgreSQL17 ONLY. Existing postgres is modelled as a
// real nonsuper LOGIN/CREATEROLE/BYPASSRLS administrator; API role rejection
// probes use separate nonsuper logins, never a superuser session SET ROLE trick.
import pg from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
const uri=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');if(!['127.0.0.1','localhost'].includes(uri.hostname)||uri.port!=='5432'||uri.pathname!=='/scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const seed=new pg.Client({connectionString:uri.href});await seed.connect();
const scalar=async(c,q,args=[])=>Object.values((await c.query(q,args)).rows[0])[0],hash=s=>createHash('sha256').update(s).digest('hex');let checks=0;const eq=(a,b,label)=>{assert.deepEqual(a,b,label);checks++;};
let operator,ownerProbe,service,racer,anon,authenticated,authenticator;const owner='doom404_reference_v2_owner',prodToken='P'.repeat(64),engToken='E'.repeat(64),sha='a'.repeat(40),deployment='dpl_ownerfixture12345',wid=randomUUID(),engId=randomUUID(),prodId=randomUUID();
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
 for(const role of ['service_role','anon','authenticated','authenticator']){const login='fixture_'+role;await seed.query(`create role ${login} login nosuperuser nocreatedb nocreaterole noinherit nobypassrls password 'fixture_api_only'`);await seed.query(`grant ${role} to ${login} with inherit false,set true`);}
 operator=await connect('postgres','fixture_postgres_only');service=await connect('fixture_service_role','fixture_api_only');racer=await connect('fixture_service_role','fixture_api_only');anon=await connect('fixture_anon','fixture_api_only');authenticated=await connect('fixture_authenticated','fixture_api_only');authenticator=await connect('fixture_authenticator','fixture_api_only');
 for(const [c,role]of [[service,'service_role'],[racer,'service_role'],[anon,'anon'],[authenticated,'authenticated'],[authenticator,'authenticator']])await c.query('set role '+role);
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
 // Demonstrate A alone leaves the enabled generic engineering bypass.
 await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=true,expires_at=clock_timestamp()+interval '1 hour' where id");
 eq((await debit(service,engId,'getProgramAccountsV2')).status,'ADMITTED','A alone does not close enabled generic bypass');
 await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=false,expires_at='-infinity' where id");
 const correction=file('proposed-reservation-only-admission.sql');
 const innerCorrection=correction.replace(/^begin;$/m,'').replace(/^commit;$/m,'');
 await operator.query('begin');await operator.query(`grant ${owner} to postgres with inherit true,set true`);await operator.query('alter function public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb) security invoker');await operator.query(`revoke ${owner} from postgres granted by postgres`);
 await assert.rejects(operator.query(innerCorrection),/EXACT_RESERVATION_PREIMAGE_REQUIRED/);checks++;await operator.query('rollback');
 eq(await scalar(operator,"select to_regprocedure('scanner_reference_v2.debit_reserved_v2(uuid,text)')"),null);
 // Simulate hosted broad function defaults: new helper must still fail closed.
 await operator.query('alter default privileges grant execute on functions to public,anon,authenticated,service_role,authenticator');
 const defaultAcl=await scalar(operator,'select jsonb_agg(to_jsonb(d) order by d.oid) from pg_default_acl d');
 await operator.query(correction);
 eq(await scalar(operator,'select jsonb_agg(to_jsonb(d) order by d.oid) from pg_default_acl d'),defaultAcl);
 const helperSignature='scanner_reference_v2.debit_reserved_v2(uuid,text)';
 eq(await scalar(operator,"select exists(select 1 from pg_proc p cross join lateral aclexplode(p.proacl) a where p.oid=$1::regprocedure and(a.grantee=0 or a.is_grantable))",[helperSignature]),false,'PUBLIC/grant option absent despite broad defaults');
 for(const role of ['anon','authenticated','service_role','authenticator']){
  eq(await scalar(operator,`select has_function_privilege($1,$2,'EXECUTE')`,[role,helperSignature]),false);
  eq(await scalar(operator,`select pg_has_role($1,$2,'MEMBER') or pg_has_role($1,$2,'SET') or pg_has_role($1,$2,'USAGE')`,[role,owner]),false);
 }
 eq(await scalar(operator,"select count(*)::int from pg_proc where pronamespace='scanner_reference_v2'::regnamespace"),3);
 eq(await scalar(operator,'select count(*)::int from pg_proc where proowner=(select oid from pg_roles where rolname=$1)',[owner]),5);
 eq(await scalar(operator,"select count(*)::int from pg_proc where position('scanner_reference_v2.debit_reserved_v2(' in prosrc)>0"),1,'only existing reserve function can invoke private helper');
 eq(await scalar(operator,"select bool_and(proconfig=array['search_path=pg_catalog']) from pg_proc where pronamespace='scanner_reference_v2'::regnamespace or proowner=(select oid from pg_roles where rolname=$1)",[owner]),true);
 for(const c of [service,racer,anon,authenticated,authenticator]){await assert.rejects(c.query('select scanner_reference_v2.debit_reserved_v2($1,$2)',[engId,engToken]),/permission denied/);checks++;}
 for(const enabled of [false,true]){
  if(enabled)await ownerMaintenance("update scanner_reference_v2.reference_enabled set enabled=true,expires_at=clock_timestamp()+interval '1 hour' where id");
  const n=await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log');
  eq((await debit(service,engId,'getProgramAccountsV2')).reason,'dedicated_reference_reservation_required');
  eq((await debit(service,prodId,'getProgramAccountsV2',prodToken)).reason,'engineering_only_reference_method');
  eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),n,'generic refusal creates no debit');
 }
 // A caller-controlled GUC never supplies helper authority.
 await service.query("select set_config('doom404.reference_reserved','true',false)");
 eq((await debit(service,engId,'getProgramAccountsV2')).reason,'dedicated_reference_reservation_required');
 for(const [lane,id,token]of [['production',prodId,prodToken],['engineering',engId,engToken]]){const d=await debit(service,id,'getAccountInfo',token);eq({status:d.status,billing:d.billingUnits,tcu:d.throughputUnits},ordinaryBefore[lane],'ordinary method parity '+lane);}
 const before=await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log');
 const p=await plan(service);eq(p.status,'PLANNED');
 const backends=await Promise.all([scalar(service,'select pg_backend_pid()'),scalar(racer,'select pg_backend_pid()')]);assert.notEqual(...backends);checks++;
 const both=await Promise.all([reserve(service,p.request),reserve(racer,p.request)]);eq(both.map(x=>x.status).sort(),['NO_RETRY_OR_CONTINUATION','RESERVED']);
 let r=both.find(x=>x.status==='RESERVED');eq(r.billingCU,20);eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),before+1);
 const accept=async(res,page)=>{const raw=JSON.stringify({jsonrpc:'2.0',id:page,result:{context:{slot:123+page},value:{accounts:[],paginationKey:'fixture-continuation-'+page}}});return scalar(service,'select public.scanner_reference_v2_complete($1,$2,$3,$4,$5,$6,$7,$8,$9)',[res.attemptId,engToken,sha,deployment,Buffer.from(raw).toString('base64'),'accepted',200,true,'CAPTURED']);};
 eq((await accept(r,1)).status,'ACCEPTED');const alternateLease=randomUUID();eq((await admit(service,alternateLease)).status,'ADMITTED');const p2=await plan(service,alternateLease);eq(p2.page,2);r=await reserve(service,p2.request,alternateLease);eq(r.status,'RESERVED');eq((await accept(r,2)).status,'ACCEPTED');
 eq(await scalar(seed,'select sum(billing_cu)::int from scanner_reference_v2.reference_attempts'),40);eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),before+2);
 eq((await plan(service)).status,'FRAME_BUDGET_EXHAUSTED');eq((await reserve(service,p2.request,alternateLease)).status,'FRAME_BUDGET_EXHAUSTED');
 for(let i=0;i<3;i++)eq((await debit(service,engId,'getProgramAccountsV2')).reason,'dedicated_reference_reservation_required');
 eq(await scalar(operator,'select count(*)::int from scanner_security.capacity_debit_log'),before+2,'no generic escape beyond40CU');
 eq(await scalar(seed,"select bool_and(principal_id=(select id from scanner_security.server_principals where lane='engineering')) from scanner_reference_v2.reference_attempts"),true);
 eq(await scalar(seed,"select pg_has_role('postgres',$1,'SET') or pg_has_role('postgres',$1,'USAGE')",[owner]),false);
 console.log(JSON.stringify({status:'PASS',checks,providerRequests:0,hostedChanges:0,operatorSuperuser:false,independentBackends:backends,reservedPages:2,reservedCU:40,genericV2Admission:'REJECTED_BOTH_LANES',helper:'FIXED_PARAMETERS_NO_API_EXECUTE'}));
}finally{for(const c of [operator,ownerProbe,service,racer,anon,authenticated,authenticator,seed])if(c)await c.end();}
