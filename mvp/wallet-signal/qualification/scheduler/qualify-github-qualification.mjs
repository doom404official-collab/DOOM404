import {Client} from 'pg';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
const url=new URL(process.argv[2]||'');
if(url.hostname!=='127.0.0.1'||url.port!=='55449'||url.pathname!=='/postgres')throw Error('ISOLATED_DATABASE_REQUIRED');
const admin=new Client({connectionString:url.href});await admin.connect();
const name='github_qualification_'+process.pid+'_'+Date.now(),ownerRole=name+'_owner';
await admin.query('create database '+name);
const connect=async()=>{const u=new URL(url);u.pathname='/'+name;const c=new Client({connectionString:u.href});await c.connect();return c;};
const c=await connect();let checks=0;
const q=async(sql,args=[])=>(await c.query(sql,args)).rows;
const check=(value,label)=>{assert.ok(value,label);checks++;};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sql=fs.readFileSync(new URL('github-qualification.sql',import.meta.url),'utf8');
const sourceSHA='a'.repeat(40),deployment='dpl_FixtureOnly',policySHA='b'.repeat(64),mints=['So11111111111111111111111111111111111111112','TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'];
const entry=(policy,options={},client=c)=>client.query('select public.scanner_historical_scheduler_enter_github_qualification_v1($1,$2,$3,$4,$5,$6,$7,$8,$9) ok',[
 policy,options.policySHA===undefined?policySHA:options.policySHA,options.runId===undefined?'123456789':options.runId,
 options.runAttempt===undefined?1:options.runAttempt,options.runtimeSHA===undefined?sourceSHA:options.runtimeSHA,
 options.deployment===undefined?deployment:options.deployment,options.workerId===undefined?randomUUID():options.workerId,options.workerOwner===undefined?randomUUID():options.workerOwner,options.cohortSHA===undefined?hash(mints):options.cohortSHA
]).then(x=>x.rows[0].ok);
const addPolicy=async(options={})=>{const id=randomUUID(),tokens=options.mints||mints;await q(
 'insert into scanner_scheduler_private.github_qualification_policies(id,policy_sha256,runtime_sha,deployment_id,cohort_sha256,mints,not_before,expires_at,max_ticks,enabled) values($1,$2,$3,$4,$5,$6,clock_timestamp()+$7::interval,clock_timestamp()+$8::interval,$9,$10)',
 [id,policySHA,sourceSHA,deployment,options.cohortSHA||hash(tokens),tokens,options.notBefore||'-1 second',options.expires||'20 minutes',options.maxTicks||2,options.enabled===undefined?true:options.enabled]);return id;};
const setControl=async(enabled=true,source='github')=>q('update scanner_scheduler_private.control set enabled=$1,source=$2,active_attempt=null',[enabled,source]);
const expectedError=async(action,code,label)=>{try{await action();assert.fail(label);}catch(e){check(e.message===code||e.code===code,label+': '+e.message);await c.query('rollback');}};
try{
 for(const role of ['anon','authenticated','service_role'])await c.query('do $$begin if not exists(select 1 from pg_roles where rolname=\''+role+'\') then create role '+role+';end if;end$$;');
 for(const file of ['control.sql','source-gate-v2.sql','source-gate-v2-rpc.sql'])await c.query(fs.readFileSync(new URL(file,import.meta.url),'utf8'));
 await expectedError(()=>c.query(sql),'GITHUB_QUALIFICATION_OWNER_INVALID','superuser owner rejected');
 check((await q("select to_regclass('scanner_scheduler_private.github_qualification_policies') v"))[0].v===null,'owner failure leaves no objects');
 await c.query('create role '+ownerRole+' nologin noinherit nosuperuser nocreaterole nocreatedb noreplication nobypassrls');
 await c.query('grant usage,create on schema public to '+ownerRole);
 await c.query('alter schema scanner_scheduler_private owner to '+ownerRole);
 for(const t of ['control','attempts','worker_permits'])await c.query('alter table scanner_scheduler_private.'+t+' owner to '+ownerRole);
 const functions=await q("select p.oid::regprocedure::text signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='scanner_scheduler_private' or n.nspname='public' and p.proname in ('scanner_historical_scheduler_enter_v2','scanner_historical_scheduler_finish_v2')");
 for(const f of functions)await c.query('alter function '+f.signature+' owner to '+ownerRole);
 await c.query('grant '+ownerRole+' to anon');
 await expectedError(()=>c.query(sql),'GITHUB_QUALIFICATION_PRIVATE_ACL_INVALID','inherited owner membership rejected');await c.query('revoke '+ownerRole+' from anon');
 await c.query('grant service_role to anon');
 await expectedError(()=>c.query(sql),'GITHUB_QUALIFICATION_RPC_ACL_INVALID','inherited public RPC privilege rejected');await c.query('revoke service_role from anon');
 check((await q("select to_regclass('scanner_scheduler_private.github_invocations') v"))[0].v===null,'ACL failure rolls back new tables and RPC');
 await c.query('alter default privileges grant select,insert,update,delete on tables to anon,authenticated,service_role');
 await c.query('alter default privileges grant execute on functions to anon,authenticated');
 await c.query(sql);await c.query('revoke create on schema public from '+ownerRole);
 check((await q('select count(*)::int n from scanner_scheduler_private.github_qualification_policies'))[0].n===0,'install no policy');
 check((await q("select enabled,source from scanner_scheduler_private.control"))[0].enabled===false,'install control stays disabled');
 check((await q("select source from scanner_scheduler_private.control"))[0].source==='none','install source stays none');
 check((await q("select count(*)::int n from pg_extension where extname in ('pgcrypto','pg_net','pg_cron')"))[0].n===0,'no extensions installed');
 for(const role of ['anon','authenticated','service_role']){
  await c.query('set role '+role);
  try{await c.query('select * from scanner_scheduler_private.github_qualification_policies');assert.fail('private policy exposed');}catch(e){check(e.code==='42501',role+' no direct private access');}
  if(role!=='service_role')try{await entry(randomUUID());assert.fail('public entry exposed');}catch(e){check(e.code==='42501',role+' no execute');}
  await c.query('reset role');
 }
 await expectedError(()=>c.query(sql),'GITHUB_QUALIFICATION_COLLISION','repeat installation refuses collision');
 for(const [label,options] of [['max3',{maxTicks:3}],['3mints',{mints:[...mints,'11111111111111111111111111111111']}],['longwindow',{notBefore:'-1 second',expires:'31 minutes'}]]){
  await expectedError(()=>addPolicy(options),'23514',label+' rejected by constraint');
 }
 await setControl();
 const disabled=await addPolicy({enabled:false});check(await entry(disabled)===false,'disabled policy denies');
 const future=await addPolicy({notBefore:'10 minutes',expires:'20 minutes'});check(await entry(future)===false,'not before denies');
 const expired=await addPolicy({notBefore:'-20 minutes',expires:'-1 minute'});check(await entry(expired)===false,'expired policy denies');
 const badHash=await addPolicy({cohortSHA:'c'.repeat(64)});check(await entry(badHash)===false,'cohort hash mismatch denies');
 const duplicate=await addPolicy({mints:[mints[0],mints[0]]});check(await entry(duplicate)===false,'duplicate cohort denies');
 const badMint=await addPolicy({mints:['invalid-mint']});check(await entry(badMint)===false,'malformed cohort denies');
 const p=await addPolicy();
 const invalids=[['wrong policy',{policySHA:'0'.repeat(64)}],['null policy hash',{policySHA:null}],['wrong cohort',{cohortSHA:'0'.repeat(64)}],['null cohort',{cohortSHA:null}],['wrong runtime',{runtimeSHA:'0'.repeat(40)}],['wrong deployment',{deployment:'dpl_Other'}],['attempt2',{runAttempt:2}],['null attempt',{runAttempt:null}],['bad run',{runId:'123x'}],['zero run',{runId:'0'}],['null run',{runId:null}],['null worker',{workerId:null}],['null owner',{workerOwner:null}]];
 for(const [label,options] of invalids)check(await entry(p,options)===false,label+' denies');
 check((await q('select ticks_used from scanner_scheduler_private.github_qualification_policies where id=$1',[p]))[0].ticks_used===0,'denials consume no tick');
 await setControl(false);check(await entry(p)===false,'disabled common control denies');
 await setControl(true,'supabase');check(await entry(p)===false,'other source denies');
 await setControl();const pending=await connect();
 const ids=Array.from({length:8},(_,i)=>({id:randomUUID(),owner:randomUUID(),runId:String(1000+i)}));
 const clients=await Promise.all(ids.map(connect));
 const results=await Promise.all(clients.map((x,i)=>entry(p,{workerId:ids[i].id,workerOwner:ids[i].owner,runId:ids[i].runId},x)));
 await Promise.all(clients.map(x=>x.end()));
 check(results.filter(Boolean).length===1,'concurrent policy entry has one winner');
 const winner=ids[results.findIndex(Boolean)];
 check((await q('select ticks_used from scanner_scheduler_private.github_qualification_policies where id=$1',[p]))[0].ticks_used===1,'first entry consumes one');
 check((await q('select count(*)::int n from scanner_scheduler_private.github_invocations where policy=$1',[p]))[0].n===1,'first durable invocation exists');
 check(await entry(p,{runId:'2000'})===false,'active permit excludes concurrent work');
 check((await q('select public.scanner_historical_scheduler_finish_v2($1,$2,true) ok',[winner.id,winner.owner]))[0].ok===true,'certain finish uses unchanged v2');
 check(await entry(p,{runId:winner.runId})===false,'same GitHub run one use');
 check(await entry(p,{runId:'2001'})===false,'under 300sec cadence denies');
 await q("update scanner_scheduler_private.github_qualification_policies set last_started_at=clock_timestamp()-interval '301 seconds' where id=$1",[p]);
 const secondId=randomUUID(),secondOwner=randomUUID();
 check(await entry(p,{runId:'2002',workerId:secondId,workerOwner:secondOwner})===true,'second entry after fixture clock aging');
 const used=(await q('select ticks_used,enabled from scanner_scheduler_private.github_qualification_policies where id=$1',[p]))[0];
 check(used.ticks_used===2&&used.enabled===false,'max two consumes and disables authorization');
 check((await q('select public.scanner_historical_scheduler_finish_v2($1,$2,true) ok',[secondId,secondOwner]))[0].ok===true,'second certain finish');
 check(await entry(p,{runId:'2003'})===false,'third tick denied');
 check((await q('select count(*)::int n from scanner_scheduler_private.github_invocations where policy=$1',[p]))[0].n===2,'exact two invocation records preserved');
 const one=await addPolicy({maxTicks:1});const oneId=randomUUID(),oneOwner=randomUUID();
 check(await entry(one,{runId:'3001',workerId:oneId,workerOwner:oneOwner})===true,'one-tick policy entry');
 check((await q('select enabled from scanner_scheduler_private.github_qualification_policies where id=$1',[one]))[0].enabled===false,'one-tick disables immediately');
 check((await q('select public.scanner_historical_scheduler_finish_v2($1,$2,false) ok',[oneId,oneOwner]))[0].ok===false,'uncertain finish retained');
 check((await q('select enabled from scanner_scheduler_private.control'))[0].enabled===false,'uncertainty disables common control');
 check(await entry(await addPolicy(),{runId:'4001'})===false,'uncertainty blocks later policy');
 check((await q('select outcome,completed_at from scanner_scheduler_private.worker_permits where id=$1',[oneId]))[0].outcome==='COMPLETION_UNCERTAIN','uncertainty record retained');
 check((await q('select public.scanner_historical_scheduler_finish_v2($1,$2,true) ok',[oneId,oneOwner]))[0].ok===false,'later success cannot rewrite uncertainty');
 await pending.end();
 console.log(JSON.stringify({status:'PASS',checks,postgres:(await q('show server_version'))[0].server_version,concurrentEntrants:8,providers:0,hosted:false,automaticTrigger:false,scope:'New bounded GitHub qualification policy only; fixture clock aging; original scheduler suites not rerun.'}));
}finally{
 await c.query('reset role').catch(()=>{});await c.end();await admin.query('drop database '+name+' with (force)');
 await admin.query('drop role if exists '+ownerRole);await admin.end();
}
