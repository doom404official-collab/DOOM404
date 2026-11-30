import test from 'node:test';
import assert from 'node:assert/strict';
import {createScanReadScheduler} from '../lib/scanReadScheduler.mjs';
const duplicate=()=>Object.assign(Error('DUPLICATE'),{status:429,code:'DUPLICATE',retryAfterSeconds:1});

test('independent client joins a positively denied worker using admitted observation reads only',async()=>{
 let started=0,release;const running=new Promise(resolve=>release=resolve),seen=[];
 const read=async path=>{
  const u=new URL(path,'https://fixture.invalid');seen.push(u);
  if(u.pathname!=='/api/token-investigation')return {current:true};
  if(u.searchParams.get('run')==='1'){
   if(++started>1)throw duplicate();
   return running;
  }
  assert.equal(u.searchParams.get('mint'),'fixture-mint');
  assert.equal(u.searchParams.get('dashboard'),'1');
  return {mint:'fixture-mint',status:'investigation_completed',creator:{status:'attribution_inconclusive'}};
 };
 const leader=createScanReadScheduler({read}),follower=createScanReadScheduler({read,limit:1});
 const first=leader('/api/token-investigation?run=1&dashboard=1&mint=fixture-mint');
 const second=follower('/api/token-investigation?run=1&dashboard=1&mint=fixture-mint');
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.deepEqual(await follower('/api/token-current?mint=fixture-mint'),{current:true});
 const joined=await second;release(joined);assert.deepEqual(await first,joined);
 assert.equal(started,2,'one admitted leader and one positively denied follower; no rerun');
 assert.equal(seen.filter(u=>u.pathname==='/api/token-investigation'&&!u.searchParams.has('run')).length,1);
});

test('ambiguous worker transport failure cannot join, retry or infer an existing worker',async()=>{
 let calls=0;const error=Object.assign(Error('QUOTA_STORE_UNAVAILABLE'),{status:503,code:'QUOTA_STORE_UNAVAILABLE',retryAfterSeconds:1});
 const schedule=createScanReadScheduler({read:async()=>{calls++;throw error;}});
 await assert.rejects(schedule('/api/token-investigation?run=1&mint=fixture'),e=>e===error);
 assert.equal(calls,1);
});

test('cancelling a duplicate wait cannot dispatch an observation read',async()=>{
 let calls=0;const controller=new AbortController();
 const schedule=createScanReadScheduler({signal:controller.signal,read:async()=>{calls++;throw duplicate();}});
 const joined=schedule('/api/token-investigation?run=1&mint=fixture');
 await new Promise(resolve=>setTimeout(resolve,20));controller.abort();
 await assert.rejects(joined,{name:'AbortError'});assert.equal(calls,1);
});

test('a slow duplicate current read waits without blocking unrelated evidence',async()=>{
 let calls=0;const started=Date.now();
 const schedule=createScanReadScheduler({limit:1,read:async path=>{
  if(path.startsWith('/api/token-current')&&++calls<4)throw duplicate();
  return path;
 }});
 const pending=schedule('/api/token-current?mint=fixture');
 await new Promise(resolve=>setTimeout(resolve,20));
 assert.equal(await schedule('/api/scoring-evidence?mint=fixture'),'/api/scoring-evidence?mint=fixture');
 assert.ok(Date.now()-started<500);
 assert.equal(await pending,'/api/token-current?mint=fixture');assert.equal(calls,4);
});
