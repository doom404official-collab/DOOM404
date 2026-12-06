import {Client} from 'pg';
import fs from 'node:fs';
import assert from 'node:assert/strict';
const url=new URL(process.argv[2]||'');if(url.hostname!=='127.0.0.1'||url.port!=='55449'||url.pathname!=='/postgres')throw Error('ISOLATED_DATABASE_REQUIRED');
const admin=new Client({connectionString:url.href});await admin.connect();
const name='github_install_'+process.pid+'_'+Date.now(),executor=name+'_executor';
await admin.query('create role '+executor+' nologin noinherit nosuperuser createrole nocreatedb noreplication nobypassrls');
await admin.query('create database '+name+' owner '+executor);
const u=new URL(url);u.pathname='/'+name;const c=new Client({connectionString:u.href});await c.connect();
const q=async(sql,args=[])=>(await c.query(sql,args)).rows;let checks=0;const check=(v,label)=>{assert.ok(v,label);checks++;};
const sql=fs.readFileSync(new URL('github-qualification-disabled-install.sql',import.meta.url),'utf8');
const fail=async(expected)=>{try{await c.query(sql);assert.fail('expected '+expected);}catch(e){check(e.message===expected,e.message);await c.query('rollback');}};
try{
 for(const role of ['anon','authenticated','service_role'])await c.query('do $$begin if not exists(select 1 from pg_roles where rolname=\''+role+'\') then create role '+role+';end if;end$$;');
 await c.query('create schema scanner_scheduler_private');await fail('GITHUB_DISABLED_INSTALL_COLLISION');
 check((await q("select to_regnamespace('scanner_scheduler_private') v"))[0].v!==null,'collision preserves prior namespace');await c.query('drop schema scanner_scheduler_private');
 await c.query('create role doom404_scheduler_gate_owner nologin');await fail('GITHUB_DISABLED_INSTALL_COLLISION');
 check((await q("select count(*)::int n from pg_roles where rolname='doom404_scheduler_gate_owner'"))[0].n===1,'collision preserves prior role');await c.query('drop role doom404_scheduler_gate_owner');
 await c.query('create schema scanner_scheduler_qualification;create table scanner_scheduler_qualification.tickets(id int primary key,state text);insert into scanner_scheduler_qualification.tickets values(1,\'PRESERVE_FIXTURE\')');
 const before=(await q("select row_to_json(t)::text data from scanner_scheduler_qualification.tickets t"))[0].data;
 await c.query('set role '+executor);await fail('GITHUB_DISABLED_INSTALL_SUPERUSER_DDL_REQUIRED');await c.query('reset role');
 check((await q("select to_regnamespace('scanner_scheduler_private') v"))[0].v===null,'non-superuser rejection makes no namespace');
 check((await q("select count(*)::int n from pg_roles where rolname='doom404_scheduler_gate_owner'"))[0].n===0,'non-superuser rejection makes no owner role');
 await c.query('grant service_role to anon');await fail('SOURCE_GATE_ACL_INVALID');await c.query('revoke service_role from anon');
 check((await q("select to_regnamespace('scanner_scheduler_private') v"))[0].v===null,'inherited ACL abort removes entire private namespace');
 check((await q("select count(*)::int n from pg_roles where rolname='doom404_scheduler_gate_owner'"))[0].n===0,'inherited ACL abort removes new role');
 check((await q("select to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)') v"))[0].v===null,'inherited ACL abort removes RPC');
 await c.query('alter default privileges grant select,insert,update,delete on tables to anon,authenticated,service_role');
 await c.query('alter default privileges grant execute on functions to anon,authenticated');
 await c.query(sql);
 await c.query('reset role');
 check((await q("select row_to_json(t)::text data from scanner_scheduler_qualification.tickets t"))[0].data===before,'existing qualification ticket preserved');
 const owner=(await q("select rolcanlogin,rolinherit,rolsuper,rolcreaterole,rolcreatedb,rolreplication,rolbypassrls from pg_roles where rolname='doom404_scheduler_gate_owner'"))[0];
 check(Object.values(owner).every(v=>v===false),'owner all elevated/login attributes disabled');
 check((await q("select count(*)::int n from pg_auth_members m join pg_roles r on r.oid=m.member or r.oid=m.roleid where r.rolname='doom404_scheduler_gate_owner'"))[0].n===0,'temporary role membership removed');
 check((await q("select has_database_privilege('doom404_scheduler_gate_owner',current_database(),'CREATE') ok"))[0].ok===false,'temporary database CREATE removed');
 check((await q("select has_schema_privilege('doom404_scheduler_gate_owner','public','CREATE') ok"))[0].ok===false,'temporary public CREATE removed');
 const control=(await q('select * from scanner_scheduler_private.control'))[0];
 check(control.enabled===false&&control.source==='none'&&control.revision==='1'&&control.active_attempt===null,'disabled control exact');
 for(const t of ['attempts','worker_permits','github_qualification_policies','github_invocations'])check((await q('select count(*)::int n from scanner_scheduler_private.'+t))[0].n===0,t+' empty');
 for(const role of ['anon','authenticated','service_role']){
  check((await q("select has_schema_privilege($1,'scanner_scheduler_private','USAGE,CREATE') ok",[role]))[0].ok===false,role+' private schema denied');
  for(const t of ['control','attempts','worker_permits','github_qualification_policies','github_invocations'])check((await q("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') ok",[role,'scanner_scheduler_private.'+t]))[0].ok===false,role+' '+t+' denied');
 }
 for(const f of ['public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)','public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)']){
  check((await q("select has_function_privilege('service_role',$1,'EXECUTE') ok",[f]))[0].ok===true,'service role boolean RPC execute');
  check((await q("select has_function_privilege('anon',$1,'EXECUTE') a,has_function_privilege('authenticated',$1,'EXECUTE') b",[f]))[0].a===false,'anon denied');
 }
 check((await q("select count(*)::int n from pg_extension where extname in ('pgcrypto','pg_net','pg_cron')"))[0].n===0,'no extension install');
 await fail('GITHUB_DISABLED_INSTALL_COLLISION');
 console.log(JSON.stringify({status:'PASS',checks,postgres:(await q('show server_version'))[0].server_version,nonSuperuserExecutorRejected:true,superuserDDLScopeRequired:true,hostileDefaultACLs:true,providerRequests:0,hosted:false,activation:false,scope:'New atomic disabled installation only; no original scheduler suite rerun.'}));
}finally{
 await c.query('reset role').catch(()=>{});await c.end();await admin.query('drop database '+name+' with (force)');
 await admin.query('drop role if exists doom404_scheduler_gate_owner');await admin.query('drop role if exists '+executor);await admin.end();
}
