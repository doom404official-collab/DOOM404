import test from 'node:test';
import assert from 'node:assert/strict';
import {probeOfflineV2Admission,OFFLINE_IDENTITY} from './admission.mjs';
const request={jsonrpc:'2.0',id:1,method:'getProgramAccountsV2',params:['fixture',{}]};
// Explicit simulated RPC backend. Capacity math here is a fixture, not a second
// production implementation or a substitute for the PostgreSQL integration suite.
function backend({registered=true,authorized=true,total=100,reserve=60,limit=40,enabled=true}={}){
 const state={used:0,billing:0,tcu:0,debits:0};
 const respond=async(name,args)=>{
  if(name==='scanner_admit_engineering_v1')return {status:authorized?'ADMITTED':'SERVER_AUTH_REQUIRED'};
  assert.equal(name,'scanner_debit_v2');state.debits++;
  assert.equal(args.p_credential,OFFLINE_IDENTITY.GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN);
  assert.deepEqual(args.p_methods,[{method:'getProgramAccountsV2',calls:1}]);
  if(!enabled)return {status:'CAPACITY_NOT_ACTIVE'};
  if(!registered)return {status:'POLICY_UNAVAILABLE',reason:'unpriced_method'};
  if(state.used+20>limit||state.used+20>total-reserve)return {status:'CAPACITY_EXHAUSTED'};
  // Synchronous decision+mutation is atomic in this single-process fixture.
  state.used+=20;state.billing+=20;state.tcu+=20;
  return {status:'ADMITTED',billingUnits:'20',throughputUnits:'20'};
 };
 return {state,respond};
}
const probe=(b,extra={})=>probeOfflineV2Admission({request,quotaResponder:b.respond,...extra});
test('real engineering factory binds trusted identity and credentials; actual guard debits before fixture dispatch',async()=>{
 const b=backend(),r=await probe(b);assert.equal(r.status,'COMPLETED');assert.equal(r.networkRequests,0);
 assert.deepEqual(r.events.map(e=>e.type==='quota'?e.name:e.type),['scanner_admit_engineering_v1','scanner_debit_v2','fixture-dispatch']);
 const a=r.events[0].args;assert.equal(a.p_sha,OFFLINE_IDENTITY.VERCEL_GIT_COMMIT_SHA);assert.equal(a.p_run,'hosted:'+OFFLINE_IDENTITY.VERCEL_DEPLOYMENT_ID);assert.equal(a.p_credential,'E'.repeat(64));assert.equal(b.state.billing,20);assert.equal(b.state.tcu,20);
});
test('unregistered V2 method rejected before provider dispatch and without charge',async()=>{const b=backend({registered:false}),r=await probe(b);assert.equal(r.status,'POLICY_UNAVAILABLE');assert.equal(r.providerDispatches,0);assert.equal(b.state.used,0);});
test('unauthorized engineering admission never debits or dispatches',async()=>{const b=backend({authorized:false}),r=await probe(b);assert.equal(r.status,'SERVER_AUTH_REQUIRED');assert.equal(r.providerDispatches,0);assert.equal(b.state.debits,0);});
test('production reserves prevent engineering spending despite remaining total capacity',async()=>{const b=backend({total:100,reserve:90,limit:40}),r=await probe(b);assert.equal(r.status,'CAPACITY_EXHAUSTED');assert.equal(r.providerDispatches,0);assert.equal(b.state.used,0);});
test('concurrent fixture attempts contend for final capacity through actual guard',async()=>{const b=backend({limit:20}),r=await Promise.all([probe(b),probe(b)]);assert.deepEqual(r.map(x=>x.status).sort(),['CAPACITY_EXHAUSTED','COMPLETED']);assert.equal(b.state.used,20);assert.equal(r.reduce((n,x)=>n+x.providerDispatches,0),1);});
for(const delivery of ['rpc-error','ambiguous'])test(delivery+' preserves debit and makes exactly one dispatch',async()=>{const b=backend(),r=await probe(b,{delivery});assert.equal(r.status,delivery==='rpc-error'?'FAILED_RPC':'AMBIGUOUS');assert.equal(r.providerDispatches,1);assert.equal(b.state.debits,1);assert.equal(b.state.used,20);});
test('cumulative budget exhaustion rejects third attempt without resetting prior accounting',async()=>{const b=backend();assert.equal((await probe(b)).status,'COMPLETED');assert.equal((await probe(b)).status,'COMPLETED');assert.equal((await probe(b)).status,'CAPACITY_EXHAUSTED');assert.equal(b.state.used,40);});
test('disable blocks local admission; backend disable blocks dispatch and preserves prior debit history',async()=>{const b=backend();await probe(b);await assert.rejects(probe(b,{enabled:false}),/V2_DISABLED/);assert.equal(b.state.used,20);const d=backend({enabled:false});assert.equal((await probe(d)).status,'CAPACITY_NOT_ACTIVE');assert.equal(d.state.used,0);});
test('production identity cannot use hosted engineering factory',async()=>{const b=backend();await assert.rejects(probe(b,{identity:{VERCEL_ENV:'production'}}),/ENGINEERING_IDENTITY_UNAVAILABLE/);assert.equal(b.state.debits,0);});
test('fixture transport never invokes ambient network fetch',async()=>{const original=globalThis.fetch;globalThis.fetch=()=>{throw Error('NETWORK_FORBIDDEN');};try{assert.equal((await probe(backend())).status,'COMPLETED');}finally{globalThis.fetch=original;}});

test('one-second capacity denial is never automatically retried by bounded probe',async()=>{
 let debits=0;const r=await probeOfflineV2Admission({request,quotaResponder:async name=>name==='scanner_admit_engineering_v1'?{status:'ADMITTED'}:(debits++,{status:'CAPACITY_RATE_LIMIT',quotaWindowSeconds:1,retryAfter:1})});
 assert.equal(r.status,'CAPACITY_RATE_LIMIT');assert.equal(debits,1);assert.equal(r.providerDispatches,0);
});
