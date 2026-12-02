import {handleRelay} from './handler.mjs';
import {openEnvelope,AUDIENCE} from './envelope.mjs';import {TARGET,IDENTITY} from './relay.mjs';
import {Client} from 'pg';import fs from 'node:fs';import assert from 'node:assert/strict';
// Explicit isolated loopback database only. Never accepts hosted connection URLs.
const url=new URL(process.argv[2]||'');if(url.hostname!=='127.0.0.1'||url.port!=='55439'||url.pathname!=='/postgres')throw Error('ISOLATED_DATABASE_REQUIRED');
const root=new Client({connectionString:url.href});await root.connect();
const name='scheduler_qualification_'+Date.now();await root.query(`create database ${name}`);
const connect=async()=>{const u=new URL(url);u.pathname='/'+name;const c=new Client({connectionString:u.href});await c.connect();return c;};
const c=await connect();let checks=0;const check=(value)=>{assert.ok(value);checks++;};
const rows=async(sql,args=[])=>(await c.query(sql,args)).rows;
try{
 await c.query(fs.readFileSync(new URL('./control.sql',import.meta.url),'utf8'));
 const claim=()=>rows("select * from scanner_scheduler_private.claim('supabase')");
 check((await claim()).length===0);
 await c.query("update scanner_scheduler_private.control set enabled=true,source='supabase',github_disabled_verified_at=clock_timestamp()");
 const clients=await Promise.all(Array.from({length:12},connect));
 const concurrentClaims=await Promise.all(clients.map(p=>p.query("select * from scanner_scheduler_private.claim('supabase')")));await Promise.all(clients.map(p=>p.end()));
 check(concurrentClaims.reduce((n,r)=>n+r.rows.length,0)===1);const a=concurrentClaims.flatMap(r=>r.rows)[0];
 check((await claim()).length===0);
 check((await rows('select scanner_scheduler_private.mark_dispatch($1,$2) as ok',[a.id,'00000000-0000-0000-0000-000000000000']))[0].ok===false);
 check((await rows('select scanner_scheduler_private.mark_dispatch($1,$2) as ok',[a.id,a.owner]))[0].ok===true);
 check((await rows('select scanner_scheduler_private.mark_dispatch($1,$2) as ok',[a.id,a.owner]))[0].ok===false);
 check((await rows("select scanner_scheduler_private.finish($1,$2,'BATCH_RETURNED_UNRECONCILED',200) as ok",[a.id,a.owner]))[0].ok===true);
 check((await claim()).length===0); // minimum cadence after completed tick
 check((await rows("select scanner_scheduler_private.finish($1,$2,'IDLE',200) as ok",[a.id,a.owner]))[0].ok===false);
 const baseline=JSON.stringify(await rows('select * from scanner_scheduler_private.attempts order by id'));
 await c.query('update scanner_scheduler_private.control set enabled=false');
 check((await claim()).length===0);check(JSON.stringify(await rows('select * from scanner_scheduler_private.attempts order by id'))===baseline);
 const next=async()=>{await c.query("update scanner_scheduler_private.control set enabled=true,last_started_at=null,active_attempt=null,source='supabase',expires_at='2026-12-30T00:00Z',github_disabled_verified_at=clock_timestamp()");return (await claim())[0];};
 let b=await next();await c.query('update scanner_scheduler_private.control set enabled=false');
 check((await rows('select scanner_scheduler_private.mark_dispatch($1,$2) as ok',[b.id,b.owner]))[0].ok===false);
 check((await rows("select scanner_scheduler_private.finish($1,$2,'DISABLED_BEFORE_DISPATCH',null) as ok",[b.id,b.owner]))[0].ok===true);
 b=await next();await c.query("update scanner_scheduler_private.attempts set lease_until=clock_timestamp()-interval '1 second' where id=$1",[b.id]);
 check((await claim()).length===0);check((await rows('select enabled from scanner_scheduler_private.control'))[0].enabled===false);
 check((await rows('select outcome from scanner_scheduler_private.attempts where id=$1',[b.id]))[0].outcome==='LEASE_EXPIRED_UNCERTAIN');
 check((await rows("select scanner_scheduler_private.finish($1,$2,'IDLE',200) as ok",[b.id,b.owner]))[0].ok===false);
 for(const outcome of ['AUTHENTICATION_FAILURE','DISABLED_OR_INFRASTRUCTURE_FAILURE','CAPACITY_DEFERRED','DISPATCH_UNCERTAIN']){b=await next();await rows('select scanner_scheduler_private.finish($1,$2,$3,null)',[b.id,b.owner,outcome]);check((await rows('select enabled from scanner_scheduler_private.control'))[0].enabled===false);}
 await c.query("update scanner_scheduler_private.control set active_attempt=null,enabled=true,source='github',last_started_at=null");check((await claim()).length===0);
 await c.query("update scanner_scheduler_private.control set source='supabase',expires_at=clock_timestamp()-interval '1 second'");check((await claim()).length===0);
 await c.query("update scanner_scheduler_private.control set expires_at='2026-12-30T00:00Z',github_disabled_verified_at=null");check((await claim()).length===0);
 await c.query('create role '+name+'_untrusted');await c.query('set role '+name+'_untrusted');
 try{await claim();assert.fail('untrusted claim allowed');}catch(e){check(e.code==='42501');}
 await c.query('reset role');
 check((await rows('select count(*)::int as n from scanner_scheduler_private.attempts'))[0].n===7);
 await c.query('create schema extensions;create extension pgcrypto with schema extensions');
 await c.query(fs.readFileSync(new URL('./seal.sql',import.meta.url),'utf8'));
 const ticket=await next(),now=Math.floor(Date.now()/1000),key={enc:'11'.repeat(32),mac:'22'.repeat(32)};
 const claims={...ticket,aud:AUDIENCE,target:TARGET,commit:IDENTITY['x-glitch-commit'],deployment:IDENTITY['x-glitch-deployment'],source:'supabase',iat:now,exp:now+60};
 const seal=async(claim)=> (await rows('select scanner_scheduler_private.seal_envelope($1,$2) as envelope',[claim,key]))[0].envelope;
 const envelope=await seal(claims);
 check(JSON.stringify(envelope).includes(ticket.owner)===false);
 check(JSON.stringify(envelope).includes(key.enc)===false);
 check((await openEnvelope(envelope,key)).id===ticket.id);
 check((await rows('select scanner_scheduler_private.accept_ticket($1,$2) as ok',[ticket.id,ticket.owner]))[0].ok===true);
 check((await rows('select scanner_scheduler_private.accept_ticket($1,$2) as ok',[ticket.id,ticket.owner]))[0].ok===false);
 for(const field of ['iv','ciphertext','mac']){const bad={...envelope,[field]:(envelope[field][0]==='f'?'e':'f')+envelope[field].slice(1)};await assert.rejects(openEnvelope(bad,key),{message:'ENVELOPE_REJECTED'});checks++;}
 for(const altered of [{aud:'https://attacker.invalid/'},{target:TARGET+'?lane=production'},{deployment:'other'},{exp:now-1},{iat:now+1,exp:now+61}]){await assert.rejects(openEnvelope(await seal({...claims,...altered}),key),{message:'ENVELOPE_REJECTED'});checks++;}
 await assert.rejects(openEnvelope(envelope,{enc:'33'.repeat(32),mac:'44'.repeat(32)}),{message:'ENVELOPE_REJECTED'});checks++;
 const request=body=>new Request(AUDIENCE,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 let providerCalls=0,secretReads=0;
 const adapter={acceptTicket:async(id,owner)=>(await rows('select scanner_scheduler_private.accept_ticket($1,$2) as ok',[id,owner]))[0].ok,markDispatch:async(id,owner)=>(await rows('select scanner_scheduler_private.mark_dispatch($1,$2) as ok',[id,owner]))[0].ok,finish:async(id,owner,r)=>(await rows('select scanner_scheduler_private.finish($1,$2,$3,$4) as ok',[id,owner,r.outcome,r.status]))[0].ok};
 const secrets={relayKey:async()=>key,preview:async()=>{secretReads++;return 'fixture-preview';},worker:async()=>{secretReads++;return 'fixture-worker-'.padEnd(43,'x');}};
 const fetchImpl=async(url,o)=>{providerCalls++;check(url===TARGET&&o.redirect==='manual');return Response.json(o.method==='GET'?{error:'INVALID_ADDRESS'}:{status:'idle'},{status:o.method==='GET'?400:200,headers:IDENTITY});};
 check((await handleRelay(request({...envelope,mac:'0'.repeat(64)}),{store:adapter,secrets,fetchImpl})).status===401);
 check(providerCalls===0&&secretReads===0);
 check((await handleRelay(request(envelope),{store:adapter,secrets,fetchImpl})).status===409); // already accepted
 const live=await next(),liveClaims={...claims,...live,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+60},liveEnvelope=await seal(liveClaims);
 check((await handleRelay(request(liveEnvelope),{store:adapter,secrets,fetchImpl})).status===200);
 check(providerCalls===2&&secretReads===2);
 check((await handleRelay(request(liveEnvelope),{store:adapter,secrets,fetchImpl})).status===409);
 check(providerCalls===2); // ciphertext replay/redirect cannot dispatch again
 // Vault/net fixtures isolate the issuer; no extension or real network call.
 await c.query(`create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);create schema net;create table net.fixture_queue(id bigint generated always as identity,url text,body jsonb,headers jsonb,timeout_ms int);create function net.http_post(url text,body jsonb,headers jsonb,timeout_milliseconds int) returns bigint language plpgsql as $$declare n bigint;begin insert into net.fixture_queue(url,body,headers,timeout_ms) values(url,body,headers,timeout_milliseconds) returning id into n;return n;end$$;`);
 await c.query(fs.readFileSync(new URL('./issuer.sql',import.meta.url),'utf8'));
 await c.query("insert into vault.decrypted_secrets values('doom404_historical_relay_seal_v1',$1)",[JSON.stringify(key)]);
 await c.query("update scanner_scheduler_private.control set enabled=true,active_attempt=null,last_started_at=null");
 const issued=(await rows('select scanner_scheduler_private.issue_tick() as id'))[0].id;check(!!issued);
 const queued=(await rows('select * from net.fixture_queue'))[0];
 check(queued.url===AUDIENCE&&queued.timeout_ms===90000);
 check(Object.keys(queued.headers).join(',')==='Content-Type');
 check((await openEnvelope(queued.body,key)).id===issued);
 check(!JSON.stringify(queued).includes(key.enc)&&!JSON.stringify(queued).includes('fixture-worker'));
 check((await rows('select scanner_scheduler_private.issue_tick() as id'))[0].id===null);
 check((await rows('select count(*)::int n from net.fixture_queue'))[0].n===1);
 await c.query('delete from vault.decrypted_secrets');
 await c.query("update scanner_scheduler_private.control set active_attempt=null,last_started_at=null");
 const failed=(await rows('select scanner_scheduler_private.issue_tick() as id'))[0].id;
 check((await rows('select outcome from scanner_scheduler_private.attempts where id=$1',[failed]))[0].outcome==='ISSUE_FAILED');
 check((await rows('select enabled from scanner_scheduler_private.control'))[0].enabled===false);
 await c.query(fs.readFileSync(new URL('./source-gate.sql',import.meta.url),'utf8'));
 const gate=async(source,id=null,owner=null)=>(await rows('select public.scanner_historical_scheduler_gate_v1($1,$2,$3) as ok',[source,id,owner]))[0].ok;
 const gated=await next();
 check(await gate('github')===false);check(await gate('supabase',gated.id,gated.owner)===false);
 await rows('select scanner_scheduler_private.accept_ticket($1,$2)',[gated.id,gated.owner]);
 await rows('select scanner_scheduler_private.mark_dispatch($1,$2)',[gated.id,gated.owner]);
 check(await gate('supabase',gated.id,gated.owner)===true);
 check(await gate('supabase',gated.id,'00000000-0000-0000-0000-000000000000')===false);
 await c.query("update scanner_scheduler_private.control set source='github'");check(await gate('github')===false); // active alternative lease blocks handover
 await c.query('update scanner_scheduler_private.control set active_attempt=null');check(await gate('github')===true);
 await c.query('update scanner_scheduler_private.control set enabled=false');check(await gate('github')===false);
 await c.query('set role '+name+'_untrusted');try{await gate('github');assert.fail('public gate allowed');}catch(e){check(e.code==='42501');}await c.query('reset role');
 for(const role of ['anon','authenticated','service_role'])await c.query(`do $$begin if not exists(select 1 from pg_roles where rolname='${role}') then create role ${role};end if;end$$;`);
 await c.query(`create function vault.create_secret(value text,secret_name text,description text) returns uuid language plpgsql as $$begin insert into vault.decrypted_secrets values(secret_name,value);return gen_random_uuid();end$$;`);
 await c.query(fs.readFileSync(new URL('./hosted/qualification.sql',import.meta.url),'utf8'));
 check((await rows("select public.scanner_scheduler_qualification_rpc_v1('key') as r"))[0].r.outcome==='DISABLED');
 await c.query('update scanner_scheduler_qualification.control set enabled=true');
 const qkey=(await rows("select public.scanner_scheduler_qualification_rpc_v1('key') as r"))[0].r;check(qkey.enc.length===64&&qkey.mac.length===64);
 await c.query('set role anon');try{await rows("select public.scanner_scheduler_qualification_rpc_v1('key')");assert.fail('anon key read');}catch(e){check(e.code==='42501');}await c.query('reset role');
 await c.query('set role service_role');check((await rows("select public.scanner_scheduler_qualification_rpc_v1('key') as r"))[0].r.enc===qkey.enc);await c.query('reset role');
 const qi=crypto.randomUUID(),qo=crypto.randomUUID();await c.query("insert into scanner_scheduler_qualification.tickets(id,owner,revision,expires_at) values($1,$2,1,clock_timestamp()+interval '60seconds')",[qi,qo]);
 check((await rows("select public.scanner_scheduler_qualification_rpc_v1('accept',$1,$2) as r",[qi,qo]))[0].r.allowed===true);
 check((await rows("select public.scanner_scheduler_qualification_rpc_v1('accept',$1,$2) as r",[qi,qo]))[0].r.allowed===false);
 await c.query('update scanner_scheduler_qualification.control set enabled=false');check((await rows("select public.scanner_scheduler_qualification_rpc_v1('accept',$1,$2) as r",[qi,qo]))[0].r.outcome==='DISABLED');
 check((await rows('select count(*)::int n from scanner_scheduler_qualification.tickets'))[0].n===1);
 console.log(JSON.stringify({status:'PASS',checks,concurrentClaimants:12,postgres:(await rows('show server_version'))[0].server_version,hosted:false,schedulerExtensionsInstalled:false,isolatedPgcryptoInstalled:true,realProviderCalls:0,simulatedTargetRequests:providerCalls}));
}finally{await c.end();await root.query(`drop database ${name}`);await root.end();}
