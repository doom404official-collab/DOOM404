import {Client} from 'pg';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const url=new URL(process.argv[2]||'');if(url.hostname!=='127.0.0.1'||!['55449','55469'].includes(url.port)||url.pathname!=='/postgres')throw Error('ISOLATED_DATABASE_REQUIRED');
const admin=new Client({connectionString:url.href});await admin.connect();
const suffix=process.pid+'_'+Date.now(),actor='github_ns_'+suffix,db='github_ns_db_'+suffix,password='isolated-nonsuperuser-fixture-only';
const temporary='doom404_scheduler_gate_installer_tmp',owner='doom404_scheduler_gate_owner';
let c,fixtureReserved=false,actorCreated=false,databaseCreated=false;const checks=[];const check=(v,label)=>{assert.ok(v,label);checks.push(label);};
const strict=fs.readFileSync(new URL('github-qualification-disabled-install.sql',import.meta.url),'utf8');
const sql=fs.readFileSync(new URL('github-qualification-disabled-install-nonsuperuser.sql',import.meta.url),'utf8');
const sha=s=>createHash('sha256').update(s).digest('hex');
const rows=async(connection,text,args=[])=>(await connection.query(text,args)).rows;
try{
 if((await rows(admin,'select rolname from pg_roles where rolname=any($1::text[])',[[temporary,owner,'github_ns_unexpected_grantee']])).length)throw Error('ISOLATED_FIXTURE_RESERVED_ROLE_COLLISION');
 fixtureReserved=true;
 for(const role of ['anon','authenticated','service_role'])await admin.query('do $$begin if not exists(select 1 from pg_roles where rolname=\''+role+'\') then create role '+role+';end if;end$$;');
 await admin.query('create role '+actor+' login noinherit nosuperuser createrole nocreatedb noreplication nobypassrls password \''+password+'\'');
 actorCreated=true;
 await admin.query('create database '+db+' owner '+actor);
 databaseCreated=true;
 const u=new URL(url);u.pathname='/'+db;u.username=actor;u.password=password;c=new Client({connectionString:u.href});await c.connect();
 const identity=(await rows(c,'select current_user,session_user,(select rolsuper from pg_roles where rolname=current_user) rolsuper'))[0];
 check(identity.current_user===actor&&identity.session_user===actor&&!identity.rolsuper,'actual LOGIN actor is non-superuser, not SET ROLE from a superuser connection');
 await c.query("create schema scanner_scheduler_qualification;create table scanner_scheduler_qualification.tickets(id int primary key,state text);insert into scanner_scheduler_qualification.tickets values(1,'PRESERVE_FIXTURE')");
 const baselineTicket=(await rows(c,'select row_to_json(t)::text value from scanner_scheduler_qualification.tickets t'))[0].value;
 const baselineMembership=(await rows(c,'select coalesce(jsonb_agg(to_jsonb(m) order by roleid,member,grantor),\'[]\'::jsonb)::text value from pg_auth_members m where member=(select oid from pg_roles where rolname=current_user) or roleid=(select oid from pg_roles where rolname=current_user)'))[0].value;
 const clean=async label=>{
  check((await rows(c,"select to_regnamespace('scanner_scheduler_private') value"))[0].value===null,label+' leaves no new private namespace');
  check((await rows(c,"select count(*)::int n from pg_roles where rolname in ($1,$2)",[temporary,owner]))[0].n===0,label+' leaves no fresh roles');
  check((await rows(c,'select row_to_json(t)::text value from scanner_scheduler_qualification.tickets t'))[0].value===baselineTicket,label+' preserves original qualification ticket');
  check((await rows(c,'select coalesce(jsonb_agg(to_jsonb(m) order by roleid,member,grantor),\'[]\'::jsonb)::text value from pg_auth_members m where member=(select oid from pg_roles where rolname=current_user) or roleid=(select oid from pg_roles where rolname=current_user)'))[0].value===baselineMembership,label+' preserves actor memberships');
 };
 const fail=async(text,message,label)=>{try{await c.query(text);assert.fail('expected '+message);}catch(error){check(error.message===message,label+' exact rejection: '+error.message);await c.query('rollback');}await clean(label);};
 await fail(strict,'GITHUB_DISABLED_INSTALL_SUPERUSER_DDL_REQUIRED','strict proposal');
 await admin.query('alter role '+actor+' nocreaterole');await fail(sql,'GITHUB_NON_SUPERUSER_ACTOR_REQUIRED','missing CREATEROLE');await admin.query('alter role '+actor+' createrole');
 await c.query('create schema scanner_scheduler_private');
 try{await c.query(sql);assert.fail('collision expected');}catch(e){check(e.message==='GITHUB_DISABLED_INSTALL_COLLISION','preexisting namespace rejected');await c.query('rollback');}
 check((await rows(c,"select to_regnamespace('scanner_scheduler_private') value"))[0].value!==null,'preexisting namespace survives');await c.query('drop schema scanner_scheduler_private');await clean('namespace collision');
 await admin.query('create role '+temporary+' nologin');
 try{await c.query(sql);assert.fail('collision expected');}catch(e){check(e.message==='GITHUB_DISABLED_INSTALL_COLLISION','preexisting intermediary rejected');await c.query('rollback');}
 check((await rows(c,'select count(*)::int n from pg_roles where rolname=$1',[temporary]))[0].n===1,'preexisting intermediary survives');await admin.query('drop role '+temporary);await clean('role collision');
 await admin.query('grant service_role to anon');await fail(sql,'SOURCE_GATE_ACL_INVALID','inherited public RPC exposure');await admin.query('revoke service_role from anon');
 const early=sql.replace('-- Every durable object and ACL grant below is authored by the final owner.',()=>"do $$begin raise exception 'FIXTURE_EARLY_ROLLBACK';end$$;\n-- Every durable object and ACL grant below is authored by the final owner.");
 await fail(early,'FIXTURE_EARLY_ROLLBACK','rollback after both fresh roles');
 const late=sql.replace('commit;\n',()=>"do $$begin raise exception 'FIXTURE_LATE_ROLLBACK';end$$;\ncommit;\n");
 await fail(late,'FIXTURE_LATE_ROLLBACK','rollback after intermediary drop and final assertions');
 await admin.query('create role github_ns_unexpected_grantee nologin');
 const unexpected=sql.replace('-- Every durable object and ACL grant below is authored by the final owner.',()=>"alter default privileges grant select on tables to github_ns_unexpected_grantee;\n-- Every durable object and ACL grant below is authored by the final owner.");
 await fail(unexpected,'GITHUB_NON_SUPERUSER_DEFAULT_ACL_INVALID','unreviewed default ACL');await admin.query('drop role github_ns_unexpected_grantee');
 // Exercise hostile owner defaults in a transaction that is rolled back after
 // all real final assertions. The exact reviewed file is executed separately.
 const hostile=sql.replace('-- Every durable object and ACL grant below is authored by the final owner.',()=>"alter default privileges grant select,insert,update,delete on tables to anon,authenticated,service_role;\nalter default privileges grant execute on functions to anon,authenticated,service_role;\nalter default privileges grant usage,create on schemas to anon,authenticated,service_role;\n-- Every durable object and ACL grant below is authored by the final owner.").replace('commit;\n',()=>"do $$begin raise exception 'FIXTURE_HOSTILE_DEFAULTS_ASSERTIONS_PASSED';end$$;\ncommit;\n");
 await fail(hostile,'FIXTURE_HOSTILE_DEFAULTS_ASSERTIONS_PASSED','hostile owner defaults');
 await c.query('alter default privileges grant select,insert,update,delete on tables to anon,authenticated,service_role;alter default privileges grant execute on functions to anon,authenticated');
 await c.query(sql);check(true,'exact non-superuser proposal commits with hostile actor defaults');
 check((await rows(c,'select current_user,session_user'))[0].current_user===actor,'session returns to original non-superuser actor');
 const adminDb=new URL(url);adminDb.pathname='/'+db;const audit=new Client({connectionString:adminDb.href});await audit.connect();
 try{
  const attributes=(await rows(audit,'select rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls from pg_roles where rolname=$1',[owner]))[0];check(Object.values(attributes).every(v=>v===false),'final owner has all strict role attributes disabled');
  check((await rows(audit,'select count(*)::int n from pg_auth_members where roleid=(select oid from pg_roles where rolname=$1) or member=(select oid from pg_roles where rolname=$1)',[owner]))[0].n===0,'final owner has zero incoming and outgoing membership rows');
  check((await rows(audit,'select count(*)::int n from pg_roles where rolname=$1',[temporary]))[0].n===0,'fresh intermediary role is absent');
  check(!(await rows(audit,"select has_database_privilege($1,current_database(),'CREATE') value",[owner]))[0].value,'owner database CREATE removed');
  check(!(await rows(audit,"select has_schema_privilege($1,'public','CREATE') value",[owner]))[0].value,'owner public CREATE removed');
  const control=(await rows(audit,'select * from scanner_scheduler_private.control'))[0];check(control.enabled===false&&control.source==='none'&&control.revision==='1'&&control.active_attempt===null&&control.last_started_at===null,'exact disabled control state retained');
  for(const table of ['attempts','worker_permits','github_qualification_policies','github_invocations'])check((await rows(audit,'select count(*)::int n from scanner_scheduler_private.'+table))[0].n===0,table+' remains empty');
  for(const role of ['anon','authenticated','service_role']){
   check(!(await rows(audit,"select has_schema_privilege($1,'scanner_scheduler_private','USAGE,CREATE') value",[role]))[0].value,role+' private namespace inaccessible');
   for(const table of ['control','attempts','worker_permits','github_qualification_policies','github_invocations'])check(!(await rows(audit,"select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') value",[role,'scanner_scheduler_private.'+table]))[0].value,role+' private '+table+' inaccessible');
  }
  await audit.query('set role service_role');
  check((await rows(audit,"select public.scanner_historical_scheduler_enter_v2('github','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002',null,null) value"))[0].value===false,'public boolean entry remains disabled under service_role');
  await audit.query('reset role');
  check((await rows(audit,"select count(*)::int n from pg_extension where extname in ('pgcrypto','pg_net','pg_cron')"))[0].n===0,'no extension or Cron dependency added');
 }finally{await audit.query('reset role').catch(()=>{});await audit.end();}
 for(const text of ['set role '+owner,'alter role '+owner+' login','select * from scanner_scheduler_private.control']){try{await c.query(text);assert.fail('isolation expected');}catch(e){check(e.code==='42501','original actor cannot regain owner privilege: '+text.split(' ')[0]);}}
 check((await rows(c,'select row_to_json(t)::text value from scanner_scheduler_qualification.tickets t'))[0].value===baselineTicket,'existing qualification ticket survives committed setup');
 check(sha(strict)==='d446233775486d4a9751e67d06fda77dc48dfd5291ab473f2a7f655ef622c338','strict variant hash unchanged');
 console.log(JSON.stringify({status:'PASS',checks:checks.length,checkLabels:checks,postgres:(await rows(c,'show server_version'))[0].server_version,actualNonSuperuserLogin:true,sqlSHA256:sha(sql),strictSQLSHA256:sha(strict),zeroFinalOwnerMemberships:true,ephemeralRoleDropped:true,hostileDefaultsAndRollback:true,providerRequests:0,hostedQueries:0,activation:false,scope:'Separate alternative only; no original59/47 or4433 suite rerun.'}));
}finally{
 await c?.query('reset role').catch(()=>{});await c?.end();
 if(databaseCreated)await admin.query('drop database '+db+' with (force)').catch(()=>{});
 if(fixtureReserved){await admin.query('drop role if exists '+owner).catch(()=>{});await admin.query('drop role if exists '+temporary).catch(()=>{});await admin.query('drop role if exists github_ns_unexpected_grantee').catch(()=>{});}
 if(actorCreated)await admin.query('drop role '+actor).catch(()=>{});await admin.end();
}
