// Real SQL checks use only the caller's already-validated disposable CI database.
import assert from 'node:assert/strict';import fs from 'node:fs';
const base=new URL('../../db/migrations/20261127081939_scanner_quote_burst_budget.sql',import.meta.url),current=new URL('../../db/migrations/20261129034443_scanner_provider_budget_window_metadata.sql',import.meta.url);
const body=s=>s.slice(s.indexOf('create or replace function'));
export function verifyDebitMetadataOnlyChange(){
 const old=body(fs.readFileSync(base,'utf8')),changed=body(fs.readFileSync(current,'utf8'));
 assert.equal(changed.replace(",'quotaWindowSeconds',x.w,'quotaScope',x.s",''),old,'quota, lock, lease and charge logic must remain byte-identical');
 return changed;
}
export async function verifyDebitWindowMetadata(db){
 const p=db.connectionParameters;if(!p||!['127.0.0.1','localhost'].includes(p.host)||Number(p.port)!==5432||p.database!=='scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
 const migration=verifyDebitMetadataOnlyChange(),schema='scanner_debit_window_validation',name='scanner_debit_window_validation_v1',id='9c184d9a-2659-408a-a304-000000000009',sec=86399;
 const clone=s=>body(s).replaceAll('scanner_security',schema).replaceAll('scanner_debit_v1',name).replace('t:=clock_timestamp();sec:=floor(extract(epoch from t));','t:=clock_timestamp();sec:=86399;');
 await db.query('begin');
 try{
  await db.query(`create schema ${schema};create table ${schema}.leases(id uuid primary key,route text,expires_at timestamptz,rpc_used integer,market_used integer,other_used integer);create table ${schema}.policy(route text primary key,rpc_limit integer,market_limit integer,other_limit integer);create table ${schema}.counters(scope text,identity text,window_seconds integer,bucket bigint,used integer,primary key(scope,identity,window_seconds,bucket));alter table ${schema}.leases enable row level security;alter table ${schema}.policy enable row level security;alter table ${schema}.counters enable row level security;revoke all on schema ${schema} from public;grant usage on schema ${schema} to service_role;revoke all on all tables in schema ${schema} from public,anon,authenticated,service_role;grant select,insert,update on ${schema}.leases,${schema}.counters to service_role;grant select on ${schema}.policy to service_role;`);
  await db.query(`insert into ${schema}.policy values('fixture',1000,1000,1000)`);await db.query(`insert into ${schema}.leases values($1,'fixture',clock_timestamp()+interval '5 minutes',0,0,0)`,[id]);
  await db.query(clone(fs.readFileSync(base,'utf8')));
  await db.query(`revoke all on function public.${name}(uuid,text,text,integer) from public,anon,authenticated;grant execute on function public.${name}(uuid,text,text,integer) to service_role;`);
  const acl=(await db.query(`select proacl::text acl,prosecdef from pg_proc where oid='public.${name}(uuid,text,text,integer)'::regprocedure`)).rows[0];
  await db.query(clone(migration));
  assert.deepEqual((await db.query(`select proacl::text acl,prosecdef from pg_proc where oid='public.${name}(uuid,text,text,integer)'::regprocedure`)).rows[0],acl,'CREATE OR REPLACE must preserve existing execution ACL and invoker mode');
  const debit=async(kind='rpc',provider='alchemy',calls=1)=>(await db.query(`select public.${name}($1,$2,$3,$4) r`,[id,kind,provider,calls])).rows[0].r;
  const state=async()=>({counters:(await db.query(`select * from ${schema}.counters order by scope,identity,window_seconds,bucket`)).rows,lease:(await db.query(`select rpc_used,market_used,other_used from ${schema}.leases where id=$1`,[id])).rows[0]});
  const reset=async()=>{await db.query('reset role');await db.query(`truncate ${schema}.counters`);await db.query(`update ${schema}.leases set rpc_used=0,market_used=0,other_used=0 where id=$1`,[id]);};
  const cases=[['rpc','alchemy','rpc','global',1,4],['rpc','alchemy','rpc','global',60,120],['rpc','alchemy','rpc','global',3600,1800],['rpc','alchemy','rpc','global',86400,6000],['rpc','helius','provider','helius',60,30],['rpc','helius','provider','helius',86400,1000],['market','market','market','global',1,2],['market','market','market','global',60,60],['other','other','other','global',1,4],['other','other','other','global',60,30]];
  for(const [kind,provider,scope,identity,window,cap] of cases){
   await reset();await db.query(`insert into ${schema}.counters values($1,$2,$3,$4,$5)`,[scope,identity,window,Math.floor(sec/window),cap]);const before=await state();await db.query('set local role service_role');
   const r=await debit(kind,provider);assert.deepEqual(r,{status:'PROVIDER_BUDGET',retryAfter:1,quotaWindowSeconds:window,quotaScope:scope},'one-second retryAfter must identify the actual exhausted window');assert.deepEqual(await state(),before,'denial must not charge lease or any quota counter');
  }
  await reset();await db.query('set local role service_role');
  for(let i=0;i<4;i++)assert.equal((await debit('rpc','alchemy',3)).status,'ADMITTED');
  const before=await state();assert.equal(before.lease.rpc_used,12);assert.equal(before.counters.find(c=>c.scope==='rpc'&&c.window_seconds===1).used,4);assert.equal(before.counters.find(c=>c.scope==='rpc'&&c.window_seconds===60).used,12);
  assert.deepEqual(await debit('rpc','alchemy',3),{status:'PROVIDER_BUDGET',retryAfter:1,quotaWindowSeconds:1,quotaScope:'rpc'});assert.deepEqual(await state(),before);
  await reset();await db.query(`update ${schema}.leases set rpc_used=999 where id=$1`,[id]);await db.query('set local role service_role');assert.equal((await debit('rpc','alchemy',2)).status,'REQUEST_BUDGET');assert.equal((await state()).lease.rpc_used,999);
  await db.query('reset role');for(const role of ['anon','authenticated']){await db.query('savepoint denied_role');await db.query('set local role '+role);await assert.rejects(debit(),/permission denied/);await db.query('rollback to savepoint denied_role');await db.query('release savepoint denied_role');await db.query('reset role');}
  return {status:'PASS',suite:'provider denial-window metadata',nearResetWindows:[1,60,3600,86400],denialsUncharged:true,batchDebitUnchanged:true,executionPrivilegesUnchanged:true,providerRequests:0};
 }finally{await db.query('rollback');}
}
