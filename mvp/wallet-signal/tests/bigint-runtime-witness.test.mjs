import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,createHmac} from 'node:crypto';
import {createRequire} from 'node:module';
import {startRuntimeWitness} from '../lib/bigintRuntimeWitness.mjs';
import {providerBindingResponse,canonicalBindingRequest,BINDING_NAMESPACE} from '../lib/providerBindingAttestation.mjs';
import {makeScannerAdmission} from '../lib/scannerAdmission.mjs';
const now=Date.parse('2026-12-07T09:00:00.000Z');
const body={schema:BINDING_NAMESPACE,challengeHex:'1'.repeat(64),notBeforeUTC:new Date(now-1000).toISOString(),expiresAtUTC:new Date(now+299000).toISOString()};
const key='synthetic-secret-never-real';
const helius='https://mainnet.helius-rpc.com/?api-key='+key;
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixtureAttestation123',GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED:'1',SCANNER_PROGRESSIVE_CONTINUATION_ENABLED:'1',SCANNER_HISTORICAL_WORKER_ENABLED:'1',GLITCH_HISTORICAL_WORKER_TOKEN:'h'.repeat(48),GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',HELIUS_RPC_URL:helius,ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/synthetic-alchemy',SUPABASE_SERVICE_ROLE_KEY:'synthetic-service-key'};
const request=(payload=body,query='providerBinding=attest-v1',token=env.GLITCH_HISTORICAL_WORKER_TOKEN)=>new Request('https://doom404-wallet-signal-fixture123-doom-404.vercel.app/api/token-investigation?'+query,{method:'POST',headers:{'content-type':'application/json','x-forwarded-for':'203.0.113.7','x-glitch-historical-worker-token':token},body:typeof payload==='string'?payload:canonicalBindingRequest(payload)});
const ctx=()=>({store:{capacityMode:'provider'},capacityLane:'engineering',lease:'synthetic',requestDeadlineAt:now+3000});
const run=(r=request(),context=ctx())=>providerBindingResponse(r,{env,context,clock:()=>now});
const hash=x=>createHash('sha256').update(x).digest('hex');
const name='X-Glitch-BigInt';
function verify(value,receipt){
 const [version,state,route,mac,...extra]=value.split('.');
 assert.equal(extra.length,0);
 assert.equal(version,'v1');assert.match(route,/^(unobserved|[a-f0-9]{64})$/);
 assert.equal(mac,createHmac('sha256',env.GLITCH_HISTORICAL_WORKER_TOKEN).update(JSON.stringify(['DOOM404_RUNTIME_BIGINT_V1',[version,state,route].join('.'),hash(JSON.stringify(receipt))])).digest('hex'));
 return state;
}
test('no unauthenticated or failed-lease diagnostic',async()=>{
 const missing=await run(request(body,'providerBinding=attest-v1',''));
 assert.equal(missing.headers.has(name),false);
 for(const change of [{closed:true},{capacityLane:'production'},{lease:null},{denial:true},{requestDeadlineAt:now}]){
  await assert.rejects(run(request(),{...ctx(),...change}));
 }
 await assert.rejects(run(request({...body,expiresAtUTC:new Date(now).toISOString()})));
 await assert.rejects(providerBindingResponse(request(),{env:{...env,VERCEL_ENV:'production'},clock:()=>now,context:ctx()}));
});
test('real admission rejects missing worker and suppresses diagnostic on finish failure',async()=>{
 for(const authenticated of [false,true]){
  let admissions=0;
  const store={capacityMode:'provider',admit:async a=>{admissions++;return {status:'ADMITTED',lease:a.p_id,capacityLane:'engineering',deadlineMs:5000}},finish:async()=>{throw Error('fixture')},debit:()=>assert.fail()};
  const handler=makeScannerAdmission({env,store});
  const t=Date.now(),fresh={...body,notBeforeUTC:new Date(t-1000).toISOString(),expiresAtUTC:new Date(t+90000).toISOString()};
  const r=await handler(request(fresh,'providerBinding=attest-v1',authenticated?env.GLITCH_HISTORICAL_WORKER_TOKEN:''),q=>providerBindingResponse(q,{env}),'token-investigation');
  assert.equal(r.status,authenticated?503:401);assert.equal(r.headers.has(name),false);assert.equal(admissions,Number(authenticated));
 }
});
test('fresh challenge and identity bind the verdict without disclosing paths or loading a converter',async()=>{
 const unsupported=await run();
 assert.equal(verify(unsupported.headers.get(name),await unsupported.json()),'unsupported');
 startRuntimeWitness();startRuntimeWitness();
 const r=await run(),value=r.headers.get(name),receipt=await r.json();
 assert.match(r.headers.get('cache-control'),/private.*no-store/);
 assert.equal(verify(value,receipt),'not-observed');
 assert.match(value,/^v1\.not-observed\.unobserved\.[a-f0-9]{64}$/);
 const other=await run(request({...body,challengeHex:'2'.repeat(64)}));
 const changed=await other.json();
 assert.throws(()=>verify(value,changed));
 receipt.identity.deploymentId='changed';
 assert.throws(()=>verify(value,receipt));
});
test('pre-binding observation only consumes a deployment-specific runtime grant, once',async t=>{
 const {runtimePreflight}=await import('../lib/runtimePreflight.mjs');
 const config={...env,VERCEL_URL:'test.vercel.app',SUPABASE_URL:'https://acwmtobcbpkjfqiatyke.supabase.co'};
 const fresh={...body,notBeforeUTC:new Date(Date.now()-1000).toISOString(),expiresAtUTC:new Date(Date.now()+90000).toISOString()};
 const calls=[];
 t.mock.method(globalThis[Symbol.for('doom404.scanner.provider-usage.v2')],'original',async(url,opt)=>{
  calls.push(url);
  const args=JSON.parse(opt.body);
  assert.equal(args.p_sha,config.VERCEL_GIT_COMMIT_SHA);
  assert.equal(args.p_deployment,config.VERCEL_DEPLOYMENT_ID);
  assert.equal(args.p_origin,'https://test.vercel.app');
  return Response.json(calls.length===1);
 });
 const runProbe=(payload=fresh,h={},extra='',e=config)=>{
  const raw=canonicalBindingRequest(payload);
  return runtimePreflight(new Request('https://test.vercel.app/api/token-investigation?providerBinding=runtime-v1'+extra,{method:'POST',body:raw,headers:{'content-type':'application/json','content-length':String(raw.length),'x-glitch-historical-worker-token':config.GLITCH_HISTORICAL_WORKER_TOKEN,...h}}),e);
 };
 for(const r of [await runProbe(body),await runProbe(fresh,{'x-glitch-historical-worker-token':'bad'}),await runProbe(fresh,{},'&run=1'),await runProbe(fresh,{'x-glitch-scheduler-source':'supabase'}),await runProbe(fresh,{},'',{...config,VERCEL_ENV:'production'})])assert.equal(r.status,403);
 assert.equal(calls.length,0);
 const r=await runProbe();assert.equal(r.status,200);
 const receipt=await r.json();assert.equal(receipt.schema,'DOOM404_RUNTIME_ONLY_V1');
 assert.match(verify(r.headers.get(name),receipt),/^(unsupported|not-observed)$/);
 assert.throws(()=>verify(r.headers.get(name),{...receipt,origin:'https://other.invalid'}));
 assert.equal((await runProbe()).status,403);
 assert.deepEqual(calls,Array(2).fill(config.SUPABASE_URL+'/rest/v1/rpc/scanner_claim_runtime_v1'));
});

test('actual patched entry observed and altered export rejected',async()=>{
 const m=createRequire(import.meta.url)('bigint-buffer');
 const original=m.toBufferBE;
 try{
  const r=await run();assert.equal(verify(r.headers.get(name),await r.json()),'pure-entry-observed');
  m.toBufferBE=()=>{};
  const bad=await run();assert.equal(verify(bad.headers.get(name),await bad.json()),'mismatch');
 }finally{m.toBufferBE=original}
});
test('actual investigation route admits only the fixed runtime metadata call while provider guard is installed',async()=>{
 const {spawnSync}=await import('node:child_process');
 const code=`import assert from 'node:assert/strict';
 Object.assign(process.env,${JSON.stringify(env)},{SUPABASE_URL:'https://acwmtobcbpkjfqiatyke.supabase.co',VERCEL_URL:'test.vercel.app'});
 const outbound=[];
 globalThis.fetch=async(u,opts)=>{outbound.push(u);return Response.json(true)};
 const {POST}=await import('./app/api/token-investigation/route.js');
 const now=Date.now(),raw=JSON.stringify({... ${JSON.stringify(body)},notBeforeUTC:new Date(now-1000).toISOString(),expiresAtUTC:new Date(now+60000).toISOString()});
 const response=await POST(new Request('https://test.vercel.app/api/token-investigation?providerBinding=runtime-v1',{method:'POST',body:raw,headers:{'content-type':'application/json','content-length':String(raw.length),'x-glitch-historical-worker-token':'h'.repeat(48)}}));
 assert.deepEqual(outbound,['https://acwmtobcbpkjfqiatyke.supabase.co/rest/v1/rpc/scanner_claim_runtime_v1']);
 assert.equal(response.status,200);
 await assert.rejects(fetch('https://provider.invalid/'));
 assert.equal(outbound.length,1);`;
 const r=spawnSync(process.execPath,['--input-type=module','-e',code],{cwd:new URL('..',import.meta.url),encoding:'utf8',env:{PATH:process.env.PATH}});
 assert.equal(r.status,0,r.stderr);
});
