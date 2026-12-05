import pg from 'pg';
import {dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';import assert from 'node:assert/strict';
const root=dirname(fileURLToPath(import.meta.url));
const raw=process.env.SCANNER_TEST_DATABASE_URL;
assert.ok(raw,'SCANNER_TEST_DATABASE_URL required for a fresh disposable local database');
const url=new URL(raw);
assert.ok(['postgres:','postgresql:'].includes(url.protocol)&&url.hostname==='127.0.0.1'&&url.pathname==='/doom404_rc15_isolated_test'&&!url.search&&!url.hash,'Refuse non-fixture or non-loopback database');
let client;let passed=0;const tests=[];
async function check(name,fn){await fn();tests.push(name);passed++;console.log('PASS '+name);}
const metadata=`select p.proname,md5(pg_get_functiondef(p.oid)) hash,p.proconfig,p.proacl::text acl,r.rolname owner,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace join pg_roles r on r.oid=p.proowner where n.nspname='public' and p.proname like 'rc15_validation_%' order by p.proname,p.oid`;
const fixture=`create or replace function public.rc15_validation_denied() returns jsonb language sql as $function$select jsonb_build_object('status','ADMITTED')$function$;
create or replace function public.rc15_validation_slow() returns jsonb language plpgsql as $function$ begin perform pg_sleep(8);return jsonb_build_object('status','ADMITTED');end $function$;
create or replace function public.rc15_validation_unexpected() returns jsonb language sql as $function$select jsonb_build_object('unexpected',true)$function$;
revoke all on function public.rc15_validation_denied(),public.rc15_validation_slow(),public.rc15_validation_unexpected() from public,service_role,anon,authenticated;
grant execute on function public.rc15_validation_slow(),public.rc15_validation_unexpected() to service_role;
alter function public.rc15_validation_denied() reset all;alter function public.rc15_validation_slow() reset all;alter function public.rc15_validation_unexpected() reset all;`;
try{
 client=new pg.Client({connectionString:raw});await client.connect();const version=(await client.query('select version()')).rows[0].version;
 await client.query('create role service_role nologin;create role anon nologin;create role authenticated nologin;create table public.untouched_sentinel(value text);insert into public.untouched_sentinel values(\'unchanged\')');await client.query(fixture);
 const expected={"rc15_validation_denied":{"hash":"5b5387d9a82143d624acd2f200d228a6","acl":"{postgres=X/postgres}","lang":"sql","service":false,"body":"select jsonb_build_object('status','ADMITTED')"},"rc15_validation_slow":{"hash":"2dc88a69b5cc09861feaeda51cd193e9","acl":"{postgres=X/postgres,service_role=X/postgres}","lang":"plpgsql","service":true,"body":" begin perform pg_sleep(8);return jsonb_build_object('status','ADMITTED');end "},"rc15_validation_unexpected":{"hash":"57fda4ef46c5185de71f8b82e1376f03","acl":"{postgres=X/postgres,service_role=X/postgres}","lang":"sql","service":true,"body":"select jsonb_build_object('unexpected',true)"}};const original=(await client.query(metadata)).rows;
 await check('native PostgreSQL17 matches all3 approved definition hashes and ACL fixtures',async()=>{assert.match(version,/PostgreSQL 17\./);assert.equal(original.length,3);for(const row of original){assert.equal(row.hash,expected[row.proname].hash);assert.equal(row.acl,expected[row.proname].acl);}});
 const forward=await readFile(root+'/guarded-invoker-search-path.sql','utf8');await client.query(forward);const patched=(await client.query(metadata)).rows;
 await check('only3 invoker search_path configs change;owner ACL and sentinel retained',async()=>{for(const row of patched){assert.deepEqual(row.proconfig,['search_path=pg_catalog']);assert.equal(row.owner,'postgres');assert.equal(row.prosecdef,false);assert.equal(row.acl,expected[row.proname].acl);}assert.deepEqual((await client.query('select * from public.untouched_sentinel')).rows,[{value:'unchanged'}]);});
 await check('valid builtin-only result semantics retained',async()=>{assert.deepEqual((await client.query('select public.rc15_validation_denied() a,public.rc15_validation_unexpected() b')).rows[0],{a:{status:'ADMITTED'},b:{unexpected:true}});});
 for(const role of ['anon','authenticated'])await check(role+' remains unable to execute every fixture',async()=>{await client.query('set role '+role);try{for(const name of Object.keys(expected))await assert.rejects(client.query('select public.'+name+'()'),e=>e.code==='42501');}finally{await client.query('reset role');}});
 await check('service role retained unexpected access and denied-fixture rejection',async()=>{await client.query('set role service_role');try{assert.deepEqual((await client.query('select public.rc15_validation_unexpected() x')).rows[0].x,{unexpected:true});await assert.rejects(client.query('select public.rc15_validation_denied()'),e=>e.code==='42501');}finally{await client.query('reset role');}});
 await check('slow fixture still sleeps and remains cancellable without waiting8seconds',async()=>{await client.query("set statement_timeout='40ms'");try{await assert.rejects(client.query('select public.rc15_validation_slow()'),e=>e.code==='57014');}finally{await client.query('set statement_timeout=0');}});
 await client.query(`create schema hijack;create function hijack.jsonb_build_object(text,text) returns jsonb language sql as $$select '{"HIJACKED":true}'::jsonb$$;set search_path=hijack,pg_catalog`);
 await check('function-local pg_catalog defeats caller search-path shadow',async()=>{assert.deepEqual((await client.query('select public.rc15_validation_denied() x')).rows[0].x,{status:'ADMITTED'});});await client.query('set search_path=public');
 const rollback=await readFile(root+'/rollback-invoker-search-path.sql','utf8');await client.query(rollback);
 await check('guarded rollback restores exact original definitions ACLs owner configs',async()=>assert.deepEqual((await client.query(metadata)).rows,original));
 async function rejectGuard(name,mutation){await client.query(fixture);await client.query(mutation);const before=(await client.query(metadata)).rows;await check(name,async()=>{await assert.rejects(client.query(forward),/LEGACY_VALIDATION/);await client.query('rollback');assert.deepEqual((await client.query(metadata)).rows,before);});}
 await rejectGuard('changed body aborts atomically',"create or replace function public.rc15_validation_unexpected() returns jsonb language sql as $$select '{}'::jsonb$$");
 await rejectGuard('changed ACL aborts atomically','grant execute on function public.rc15_validation_unexpected() to anon');
 await rejectGuard('SECURITY DEFINER mismatch aborts atomically','alter function public.rc15_validation_slow() security definer');
 await rejectGuard('existing unrelated function config is not overwritten',"alter function public.rc15_validation_slow() set statement_timeout='1s'");
 await rejectGuard('unexpected overload aborts entire scope',"create function public.rc15_validation_unexpected(integer) returns jsonb language sql as $$select '{}'::jsonb$$");
 await client.query('drop function public.rc15_validation_unexpected(integer)');await client.query(fixture);await client.query(forward);
 await check('repeat application rejected without changing already patched state',async()=>{const before=(await client.query(metadata)).rows;await assert.rejects(client.query(forward),/LEGACY_VALIDATION/);await client.query('rollback');assert.deepEqual((await client.query(metadata)).rows,before);});await client.query(rollback);
 console.log('SUMMARY '+JSON.stringify({passed,failed:0,postgres:version}));
}finally{if(client)await client.end();}
