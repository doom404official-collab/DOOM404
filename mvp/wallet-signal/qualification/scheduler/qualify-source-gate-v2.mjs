import {Client} from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';
const url=new URL(process.argv[2]||'');if(url.hostname!=='127.0.0.1'||url.port!=='55439'||url.pathname!=='/postgres')throw Error('ISOLATED_DATABASE_REQUIRED');
const root=new Client({connectionString:url.href});await root.connect();const name='scheduler_source_v2_'+Date.now();await root.query(`create database ${name}`);
const connect=async()=>{const u=new URL(url);u.pathname='/'+name;const c=new Client({connectionString:u.href});await c.connect();return c;};const c=await connect();let checks=0;const check=v=>{assert.ok(v);checks++;};
const query=async(sql,args=[])=>(await c.query(sql,args)).rows;const enter=async(source,id=randomUUID(),owner=randomUUID(),attempt=null,attemptOwner=null)=>(await query('select scanner_scheduler_private.enter_worker($1,$2,$3,$4,$5) as ok',[source,id,owner,attempt,attemptOwner]))[0].ok;
const finish=async(id,owner,certain)=>(await query('select scanner_scheduler_private.finish_worker($1,$2,$3) as ok',[id,owner,certain]))[0].ok;
const select=async(source,rev=1,time=null)=>(await query('select scanner_scheduler_private.select_source($1,$2,$3) as ok',[source,rev,time]))[0].ok;
try{
 for(const f of ['control.sql','seal.sql','source-gate-v2.sql']){if(f==='seal.sql')await c.query('create schema extensions;create extension pgcrypto with schema extensions');await c.query(fs.readFileSync(new URL(f,import.meta.url),'utf8'));}
 check(await enter('github')===false);check(await select('supabase')===false);check(await select('github')===true);check(await select('github',1)===false);check((await query('select enabled from scanner_scheduler_private.control'))[0].enabled===false);
 await c.query('update scanner_scheduler_private.control set enabled=true');check(await select('supabase',2,new Date())===false);
 const ids=Array.from({length:12},()=>({id:randomUUID(),owner:randomUUID()})),clients=await Promise.all(ids.map(connect));const results=await Promise.all(clients.map((p,i)=>p.query("select scanner_scheduler_private.enter_worker('github',$1,$2) as ok",[ids[i].id,ids[i].owner])));await Promise.all(clients.map(p=>p.end()));check(results.filter(r=>r.rows[0].ok).length===1);const winner=ids[results.findIndex(r=>r.rows[0].ok)];
 check(await enter('supabase')===false);check(await finish(winner.id,randomUUID(),true)===false);await c.query('update scanner_scheduler_private.control set enabled=false');check(await select('supabase',2,new Date())===false);check(await finish(winner.id,winner.owner,true)===true);check(await finish(winner.id,winner.owner,true)===false);check(await select('supabase',2,new Date())===true);
 await c.query('update scanner_scheduler_private.control set enabled=true,last_started_at=null');const a=(await query("select * from scanner_scheduler_private.claim('supabase')"))[0];const id=randomUUID(),owner=randomUUID();check(await enter('supabase',id,owner,a.id,a.owner)===false);
 await query('select scanner_scheduler_private.accept_ticket($1,$2)',[a.id,a.owner]);await query('select scanner_scheduler_private.mark_dispatch($1,$2)',[a.id,a.owner]);check(await enter('supabase',id,owner,a.id,a.owner)===true);check(await finish(id,owner,true)===true);check(await enter('supabase',randomUUID(),randomUUID(),a.id,a.owner)===false);check(await enter('github')===false);
 await c.query('update scanner_scheduler_private.control set enabled=false');check(await select('github',3)===false);await query("select scanner_scheduler_private.finish($1,$2,'IDLE',200)",[a.id,a.owner]);check(await select('github',3)===true);await c.query('update scanner_scheduler_private.control set enabled=true');
 const u=randomUUID(),o=randomUUID();check(await enter('github',u,o)===true);check(await finish(u,o,false)===false);check((await query('select enabled from scanner_scheduler_private.control'))[0].enabled===false);check(await select('supabase',4,new Date())===false);check(await finish(u,o,true)===false); // uncertainty cannot be retrospectively cleared
 // Non-destructive rollback: uncertainty and all historical permits retained.
 check((await query('select count(*)::int n from scanner_scheduler_private.worker_permits'))[0].n===3);
 // Concurrent stale switch requests: one revision wins; disabled throughout.
 await c.query("update scanner_scheduler_private.worker_permits set completed_at=clock_timestamp(),outcome='MANUAL_FIXTURE_RECONCILED' where completed_at is null");
 const switches=await Promise.all(Array.from({length:12},connect));const switched=await Promise.all(switches.map(p=>p.query("select scanner_scheduler_private.select_source('github',4) as ok")));await Promise.all(switches.map(p=>p.end()));check(switched.filter(r=>r.rows[0].ok).length===1);check((await query('select enabled from scanner_scheduler_private.control'))[0].enabled===false);
 await c.query('create role '+name+'_untrusted');await c.query('set role '+name+'_untrusted');try{await enter('github');assert.fail('untrusted allowed');}catch(e){check(e.code==='42501');}await c.query('reset role');
 // Expired worker uncertainty cannot be released or used for source renewal.
 await c.query('update scanner_scheduler_private.control set enabled=true');const expiredId=randomUUID(),expiredOwner=randomUUID();check(await enter('github',expiredId,expiredOwner)===true);
 await c.query("update scanner_scheduler_private.worker_permits set lease_until=clock_timestamp()-interval '1 second' where id=$1",[expiredId]);check(await enter('github')===false);check((await query('select enabled from scanner_scheduler_private.control'))[0].enabled===false);check(await finish(expiredId,expiredOwner,true)===false);check(await select('supabase',5,new Date())===false);
 // Explicit fixture-only adjudication to let unrelated negative tests proceed;
 // production has no automatic reconciliation or permit-deletion function.
 await c.query("update scanner_scheduler_private.worker_permits set completed_at=clock_timestamp(),outcome='MANUAL_FIXTURE_RECONCILED' where id=$1",[expiredId]);
 // Effective hosted-style ACLs: inherited privilege must abort the entire RPC proposal.
 for(const role of ['anon','authenticated','service_role'])await c.query(`do $$begin if not exists(select 1 from pg_roles where rolname='${role}') then create role ${role};end if;end$$;`);
 await c.query('grant service_role to anon');
 try{await c.query(fs.readFileSync(new URL('source-gate-v2-rpc.sql',import.meta.url),'utf8'));assert.fail('inherited anonymous privilege accepted');}catch(e){check(e.message==='SOURCE_GATE_ACL_INVALID');await c.query('rollback');}
 check((await query("select to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)') as f"))[0].f===null);
 await c.query('revoke service_role from anon');
 await c.query('grant usage on schema scanner_scheduler_private to anon');
 try{await c.query(fs.readFileSync(new URL('source-gate-v2-rpc.sql',import.meta.url),'utf8'));assert.fail('anonymous private schema usage accepted');}catch(e){check(e.message==='SOURCE_GATE_SCHEMA_ACL_INVALID');await c.query('rollback');}
 check((await query("select to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)') as f"))[0].f===null);await c.query('revoke usage on schema scanner_scheduler_private from anon');
 await c.query('alter default privileges grant execute on functions to anon,authenticated');
 await c.query(fs.readFileSync(new URL('source-gate-v2-rpc.sql',import.meta.url),'utf8'));
 check((await query("select has_function_privilege('anon','public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','EXECUTE') as ok"))[0].ok===false);
 check((await query("select has_function_privilege('authenticated','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)','EXECUTE') as ok"))[0].ok===false);
 await c.query('update scanner_scheduler_private.control set enabled=true');
 const rid=randomUUID(),rowner=randomUUID();await c.query('set role service_role');
 check((await query("select public.scanner_historical_scheduler_enter_v2('github',$1,$2) as ok",[rid,rowner]))[0].ok===true);
 try{await query('select * from scanner_scheduler_private.worker_permits');assert.fail('service role direct private ledger access');}catch(e){check(e.code==='42501');}
 check((await query('select public.scanner_historical_scheduler_finish_v2($1,$2,true) as ok',[rid,rowner]))[0].ok===true);await c.query('reset role');
 // A real transaction holds the common row lock across admission. A source change
 // waits for commit, then still refuses the durable in-flight worker permit.
 const entrant=await connect(),switcher=await connect();const raceId=randomUUID(),raceOwner=randomUUID();
 try{
  await entrant.query('begin');check((await entrant.query("select scanner_scheduler_private.enter_worker('github',$1,$2) as ok",[raceId,raceOwner])).rows[0].ok===true);
  let switchFinished=false;const switching=switcher.query("update scanner_scheduler_private.control set enabled=false;select scanner_scheduler_private.select_source('supabase',5,clock_timestamp()) as ok").then(r=>{switchFinished=true;return r;});
  const observer=await connect();try{let blocked=false;for(let n=0;n<30;n++){const q=await observer.query("select count(*)::int n from pg_stat_activity where datname=current_database() and wait_event_type='Lock'");if(q.rows[0].n>0){blocked=true;break;}await new Promise(r=>setTimeout(r,10));}check(blocked);check(switchFinished===false);}finally{await observer.end();}
  await entrant.query('commit');const switched=await switching;check(switched[1].rows[0].ok===false);check(await finish(raceId,raceOwner,true)===true);
 }finally{await entrant.query('rollback');await entrant.end();await switcher.end();}
 console.log(JSON.stringify({status:'PASS',checks,postgres:(await query('show server_version'))[0].server_version,concurrentEntrants:12,concurrentSwitches:12,providerRequests:0,hosted:false,automaticRecoveryQualified:false}));
}finally{await c.end();await root.query(`drop database ${name}`);await root.query(`drop role if exists ${name}_untrusted`);await root.end();}
