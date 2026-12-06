import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {scannerContext} from '../../lib/scannerRequestContext.mjs';
import {createScannerHostedEngineeringQuotaStore,createScannerQuotaStore} from '../../lib/scannerQuotaStore.mjs';
import {createV2ReferenceTransport,referenceV2DeploymentEnabled,engineeringV2ReferenceForm} from './server-transport.mjs';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_localtransport12345',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN:'E'.repeat(64),SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'local-only',ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/fixture',GLITCH_REFERENCE_V2_ENABLED:'1'};
test('V2 defaults disabled and production identities cannot activate it',async()=>{
 assert.equal(referenceV2DeploymentEnabled({...env,GLITCH_REFERENCE_V2_ENABLED:undefined}),false);
 for(const invalid of [{GLITCH_REFERENCE_V2_ENABLED:'0'},{VERCEL_ENV:'production'},{GLITCH_SCANNER_CAPACITY_CHANNEL:'production'},{VERCEL_PROJECT_ID:'other'},{VERCEL_GIT_COMMIT_REF:'main'}])assert.equal(referenceV2DeploymentEnabled({...env,...invalid}),false);
 await assert.rejects(createV2ReferenceTransport({env:{...env,GLITCH_REFERENCE_V2_ENABLED:'0'},guardedFetch:()=>{throw Error('MUST_NOT_DISPATCH');}})(),/DISABLED/);
});
test('missing admission or arbitrary provider fetch cannot execute even with deployment flag',async()=>{
 let calls=0;const arbitrary=()=>{calls++;throw Error('NATIVE_DISPATCH_FORBIDDEN');};
 await assert.rejects(createV2ReferenceTransport({env,guardedFetch:arbitrary})(),/UNADMITTED/);
 const ctx={store:{capacityMode:'provider',referenceV2Plan(){calls++;}},lease:'fixture',controller:new AbortController(),providerPolicyEnv:env};
 await assert.rejects(scannerContext.run(ctx,()=>createV2ReferenceTransport({env,guardedFetch:arbitrary})()),/UNADMITTED/);assert.equal(calls,0);
});
test('engineering reference RPCs use trusted identity and credential; production store gains no methods',async()=>{
 const calls=[];const store=createScannerHostedEngineeringQuotaStore({env,fetchImpl:async(url,init)=>{calls.push({name:new URL(url).pathname.split('/').at(-1),args:JSON.parse(init.body),redirect:init.redirect});return Response.json({status:'fixture'});}});
 await store.referenceV2Plan('lease');await store.referenceV2Reserve('lease',{jsonrpc:'2.0'});await store.referenceV2Complete('attempt',{rawBase64:'AA==',outcome:'failed',httpStatus:200,responseComplete:true,diagnostic:'REFERENCE_INVALID_UTF8'});
 assert.deepEqual(calls.map(x=>x.name),['scanner_reference_v2_plan','scanner_reference_v2_reserve','scanner_reference_v2_complete']);
 for(const call of calls){assert.equal(call.redirect,'error');assert.equal(call.args.p_sha,env.VERCEL_GIT_COMMIT_SHA);assert.equal(call.args.p_deployment,env.VERCEL_DEPLOYMENT_ID);assert.equal(call.args.p_credential,env.GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN);}
 const production=createScannerQuotaStore({env:{...env,GLITCH_SCANNER_CAPACITY_CHANNEL:'production',GLITCH_SCANNER_PRODUCTION_CAPACITY_TOKEN:'P'.repeat(64)}});assert.equal(production.referenceV2Reserve,undefined);
});
const routeSource=fs.readFileSync(new URL('../../app/api/token-investigation/route.js',import.meta.url),'utf8');
const source=routeSource.replace(/^import .*;\n/gm,'').replaceAll("import('../../../qualification/reference-v2/server-transport.mjs')",'loadV2()');
const trustedScopedFetch=()=>{throw Error('ROUTE_TEST_MUST_NOT_DISPATCH');};
const fixture={createScannerScopedFetch:({signal})=>{fixture.scopedSignal=signal;return trustedScopedFetch;},imports:0,importTrap:false,loadV2:async()=>{fixture.imports++;if(fixture.importTrap)throw Error('V2_IMPORT_REACHED_RETAIL_PATH');return fixture;},createTokenInvestigationStore:()=>({read:async()=>null}),publicInvestigation:()=>({status:'fixture_retail_report'}),withScannerAdmission:(_request,handler)=>handler(_request),engineeringReferenceEnabled:e=>e.VERCEL_ENV==='preview'&&e.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering',referenceV2DeploymentEnabled,engineeringV2ReferenceForm:()=>new Response('v2-form'),engineeringReferenceForm:()=>new Response('v1-form'),createEngineeringReferenceDownload:()=>new Response('v1-download'),createEngineeringV2ReferenceDownload:async args=>{fixture.last=args;return new Response('v2-download');}};
globalThis[Symbol.for('doom404.v2.route-test')]=fixture;
const imported=await import('data:text/javascript;base64,'+Buffer.from("const {createScannerScopedFetch,withScannerAdmission,engineeringReferenceEnabled,referenceV2DeploymentEnabled,engineeringReferenceForm,createEngineeringReferenceDownload,createEngineeringV2ReferenceDownload,engineeringV2ReferenceForm,loadV2,createTokenInvestigationStore,publicInvestigation}=globalThis[Symbol.for('doom404.v2.route-test')];\n"+source).toString('base64'));
const url='https://preview.invalid/api/token-investigation?mint=So11111111111111111111111111111111111111112&reference=';
async function route(t,reference,patch={},headers={'sec-fetch-site':'same-origin'}){const prior={};for(const [k,v] of Object.entries({...env,...patch})){prior[k]=process.env[k];if(v===undefined)delete process.env[k];else process.env[k]=v;}t.after(()=>{for(const [k,v] of Object.entries(prior)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});return imported.GET(new Request(reference===null?url.slice(0,url.lastIndexOf('&reference=')):url+reference,{headers}));}
test('V2 route returns404 with absent activation flag',async t=>assert.equal((await route(t,'download-v2',{GLITCH_REFERENCE_V2_ENABLED:undefined})).status,404));
test('V2 route remains unavailable in production',async t=>assert.equal((await route(t,'download-v2',{VERCEL_ENV:'production'})).status,404));
test('V2 route rejects cross-origin requests',async t=>assert.equal((await route(t,'download-v2',{}, {'sec-fetch-site':'cross-site'})).status,400));
for(const query of ['operations=[]','frameHash=caller','raw=caller','cursor=caller','url=https://unconfigured.invalid','continuation=0','continuation=1&continuation=1','mint=So11111111111111111111111111111111111111112'])test('V2 route rejects caller input '+query.split('=')[0],async t=>assert.equal((await route(t,'download-v2&'+query)).status,400));
test('V2 route accepts only explicit continuation flag and server-owned transport',async t=>{assert.equal(await (await route(t,'download-v2&continuation=1')).text(),'v2-download');assert.equal(fixture.last.continuation,true);assert.equal(fixture.last.guardedFetch,trustedScopedFetch);assert.equal(fixture.scopedSignal,fixture.last.signal);assert.deepEqual(Object.keys(fixture.last).sort(),['continuation','env','guardedFetch','signal']);});
test('existing v1 reference path retains its original behavior',async t=>{assert.equal(await (await route(t,'form-v1')).text(),'v1-form');assert.equal(await (await route(t,'download-v1&operations=[]')).text(),'v1-download');});

test('engineering V2 form has fixed same-origin forms, no scripts or caller operation fields',()=>{
 const ctx={store:{capacityMode:'provider'},lease:'fixture',controller:new AbortController(),providerPolicyEnv:env};
 return scannerContext.run(ctx,async()=>{const r=engineeringV2ReferenceForm('So11111111111111111111111111111111111111112',{env});const body=await r.text();assert.equal(r.headers.get('cache-control'),'no-store');assert.match(r.headers.get('content-security-policy'),/form-action 'self'/);assert.equal((body.match(/<form /g)||[]).length,2);assert.match(body,/name="continuation" value="1"/);assert.doesNotMatch(body,/<script|name="(?:operations|frameHash|cursor|url|raw)"/);assert.throws(()=>engineeringV2ReferenceForm('"<script>alert(1)<\/script>',{env}),/INVALID_REFERENCE_MINT/);assert.throws(()=>engineeringV2ReferenceForm('So11111111111111111111111111111111111111112',{env:{...env,GLITCH_REFERENCE_V2_ENABLED:'0'}}),/DISABLED/);});
});
test('engineering form-v2 route remains behind activation and passes no mutable operation input',async t=>{assert.equal((await route(t,'form-v2',{GLITCH_REFERENCE_V2_ENABLED:undefined})).status,404);assert.equal(await (await route(t,'form-v2')).text(),'v2-form');assert.equal((await route(t,'form-v2&operations=[]')).status,400);});

test('retail and existing v1 requests never reach the V2 module importer',async t=>{
 assert.equal(routeSource.split('\n').some(line=>line.startsWith('import ')&&line.includes('qualification/reference-v2')),false);
 const before=fixture.imports;fixture.importTrap=true;t.after(()=>{fixture.importTrap=false;});
 for(const patch of [{},{VERCEL_ENV:'production'}]){const response=await route(t,null,patch);assert.equal(response.status,200);assert.equal((await response.json()).status,'fixture_retail_report');}
 assert.equal(await (await route(t,'form-v1')).text(),'v1-form');assert.equal(await (await route(t,'download-v1&operations=[]')).text(),'v1-download');
 assert.equal((await route(t,'download-v2',{GLITCH_REFERENCE_V2_ENABLED:undefined})).status,404);assert.equal((await route(t,'form-v2',{GLITCH_REFERENCE_V2_ENABLED:'0'})).status,404);assert.equal((await route(t,'download-v2',{VERCEL_ENV:'production'})).status,404);
 assert.equal(fixture.imports,before);
});
test('rejected V2 operator requests do not import the adapter',async t=>{
 const before=fixture.imports;fixture.importTrap=true;t.after(()=>{fixture.importTrap=false;});
 for(const reference of ['download-v2&cursor=caller','form-v2&operations=[]','download-v2&continuation=0'])assert.equal((await route(t,reference)).status,400);
 assert.equal((await route(t,'download-v2',{}, {'sec-fetch-site':'cross-site'})).status,400);assert.equal(fixture.imports,before);
});

test('credential-bearing quota RPC rejects redirects without retrying or exposing errors',async()=>{
 let calls=0;const marker='PRIVATE_CREDENTIAL_REDIRECT_MARKER';
 const store=createScannerHostedEngineeringQuotaStore({env,fetchImpl:async(url,init)=>{calls++;assert.equal(url,env.SUPABASE_URL+'/rest/v1/rpc/scanner_reference_v2_plan');assert.equal(init.redirect,'error');throw Error('redirect to unconfigured destination '+marker+' '+init.headers.apikey);}});
 await assert.rejects(store.referenceV2Plan('fixture'),error=>error.code==='QUOTA_STORE_UNAVAILABLE'&&!error.message.includes(marker)&&!error.message.includes(env.SUPABASE_SERVICE_ROLE_KEY));assert.equal(calls,1);
});
