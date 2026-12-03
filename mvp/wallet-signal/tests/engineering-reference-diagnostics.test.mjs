import test from 'node:test';
import assert from 'node:assert/strict';
import {makeScannerAdmission} from '../lib/scannerAdmission.mjs';
import {guardedProviderFetch} from '../lib/scannerProviderGuard.mjs';
import {createEngineeringReferenceDownload} from '../lib/engineeringReferenceDownload.mjs';
const mint='11111111111111111111111111111111';
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixture123456789',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',SUPABASE_SERVICE_ROLE_KEY:'fixture-secret',ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/fixture-secret'};
const operation={method:'getProgramAccounts',params:['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:0,length:0},filters:[{dataSize:82},{memcmp:{offset:45,bytes:'2'}},{memcmp:{offset:0,bytes:'VtB5huG'}}]}],provider:'alchemy'};
async function invoke(provider){
 const order=[],finishes=[];
 const store={admit:async args=>({status:'ADMITTED',lease:args.p_id,deadlineMs:1000}),debit:async()=>{order.push('debit');return {status:'ADMITTED'};},finish:async args=>{finishes.push(args);return true;}};
 const run=makeScannerAdmission({env,store,identify:()=> 'fixture-client',reportUsage:(fn,req)=>fn(req)});
 const request=new Request('https://fixture.invalid/api/token-investigation?mint='+mint);
 const response=await run(request,()=>createEngineeringReferenceDownload({env,mint,operations:[operation],fetchImpl:(u,o)=>guardedProviderFetch(async()=>{order.push('provider');return provider();},u,o)}),'token-investigation');
 return {response,order,finishes};
}
for(const [name,provider,expected] of [
 ['provider RPC error envelope',()=>Response.json({jsonrpc:'2.0',id:1,error:{code:-32000,message:'private-provider-body fixture-secret'}}),'REFERENCE_RPC_ERROR'],
 ...[[-32601,'METHOD_NOT_FOUND'],[-32602,'INVALID_PARAMS'],[-32010,'INDEX_EXCLUDED'],[-32005,'NODE_UNHEALTHY'],[-32603,'INTERNAL_ERROR']].map(([code,suffix])=>['numeric RPC error '+code,()=>Response.json({jsonrpc:'2.0',id:1,error:{code,message:'private-provider-body fixture-secret',data:{url:'api-key fixture-secret'}}}),'REFERENCE_RPC_'+suffix]),
 ['string error code is not trusted',()=>Response.json({jsonrpc:'2.0',id:1,error:{code:'-32010',message:'private-provider-body fixture-secret'}}),'REFERENCE_RPC_ERROR'],
 ['malformed error is not forwarded',()=>Response.json({jsonrpc:'2.0',id:1,error:'private-provider-body fixture-secret'}),'REFERENCE_RPC_ERROR'],
 ['wrong RPC version',()=>Response.json({jsonrpc:'1.0',id:1,result:null}),'REFERENCE_RPC_VERSION_INVALID'],
 ['wrong response binding',()=>Response.json({jsonrpc:'2.0',id:'1',result:null}),'REFERENCE_RPC_ID_MISMATCH'],
 ['missing result',()=>Response.json({jsonrpc:'2.0',id:1}),'REFERENCE_RPC_RESULT_MISSING'],
 ['unbound program metadata',()=>Response.json({jsonrpc:'2.0',id:1,result:{context:{slot:1},value:[{pubkey:mint,account:{owner:mint,data:['','base64'],executable:false,space:82}}]}}),'REFERENCE_PROGRAM_METADATA_BINDING_FAILURE'],
 ['malformed JSON response',()=>new Response('{private-provider-body fixture-secret'),'REFERENCE_JSON_INVALID'],
 ['unknown transport exception',()=>{throw Object.assign(Error('private-provider-body fixture-secret'),{code:'REFERENCE_UNREVIEWED_SECRET'});},'SCANNER_UNAVAILABLE']
])test(name+' returns only safe diagnostic after one admitted attempt',async()=>{
 const {response,order,finishes}=await invoke(provider);
 assert.equal(response.status,503);
 const body=await response.text();assert.equal(JSON.parse(body).error,expected);
 assert.doesNotMatch(body,/fixture-secret|private-provider-body|REFERENCE_UNREVIEWED_SECRET|alchemy|api-key/);
 assert.deepEqual(order,['debit','provider']);assert.equal(finishes.length,1);assert.equal(finishes[0].p_status,503);assert.equal(finishes[0].p_body,null);
 assert.equal(response.headers.get('X-Glitch-Rpc-Requests'),'1');
});
