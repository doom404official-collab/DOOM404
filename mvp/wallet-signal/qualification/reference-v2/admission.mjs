// Offline integration probe only. There is deliberately no provider transport.
// Uses the real hosted engineering store, request classifier and provider guard.
// A fixture quota RPC responder supplies simulated admission/accounting decisions;
// this is not evidence that hosted policy, credentials or billing are qualified.
import {createScannerHostedEngineeringQuotaStore} from '../../lib/scannerQuotaStore.mjs';
import {scannerContext,ScannerDenied} from '../../lib/scannerRequestContext.mjs';
import {guardedProviderFetch} from '../../lib/scannerProviderGuard.mjs';
export const OFFLINE_ENDPOINT='https://solana-mainnet.g.alchemy.com/v2/offline-fixture';
export const OFFLINE_IDENTITY=Object.freeze({
 GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',
 VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',
 VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',
 VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_offlinefixture12345',
 GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN:'E'.repeat(64),
 SUPABASE_URL:'https://offline-fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'offline-only',
 ALCHEMY_RPC_URL:OFFLINE_ENDPOINT
});
export async function probeOfflineV2Admission({request,quotaResponder,delivery='success',enabled=true,identity={}}={}){
 if(!enabled)throw Error('V2_DISABLED');
 if(!request||request.jsonrpc!=='2.0'||request.method!=='getProgramAccountsV2'||!Array.isArray(request.params))throw Error('INVALID_V2_PROBE');
 if(typeof quotaResponder!=='function'||!['success','rpc-error','ambiguous'].includes(delivery))throw Error('INVALID_OFFLINE_FIXTURE');
 const env={...OFFLINE_IDENTITY,...identity},events=[];
 // Both transports are local closures. Native/global fetch is never used.
 const store=createScannerHostedEngineeringQuotaStore({env,fetchImpl:async(input,init)=>{
  const name=new URL(input).pathname.split('/').at(-1),args=JSON.parse(init.body);
  events.push({type:'quota',name,args});
  return Response.json(await quotaResponder(name,args));
 }});
 const lease='00000000-0000-4000-8000-000000000001';
 const admitted=await store.admit({p_client:'C'.repeat(64),p_key:'K'.repeat(64),p_route:'token-investigation',p_id:lease,p_sha:'forged',p_run:'forged'});
 if(admitted.status!=='ADMITTED')return {status:admitted.status,events,providerDispatches:0,networkRequests:0};
 const ctx={lease,store,providerPolicyEnv:env,controller:new AbortController(),closed:false};
 // The general guard can wait/re-debit for a positively identified 1s burst.
 // This bounded qualification probe instead stops on the first denial.
 const durableDebit=store.debit;
 store.debit=async args=>{const result=await durableDebit(args);if(result.status!=='ADMITTED'){ctx.denial=new ScannerDenied(result.status||'POLICY_UNAVAILABLE');ctx.controller.abort(ctx.denial);}return result;};
 try{
  const response=await scannerContext.run(ctx,()=>guardedProviderFetch(async()=>{
   events.push({type:'fixture-dispatch'});
   if(delivery==='ambiguous')throw Error('OFFLINE_AMBIGUOUS_DELIVERY');
   return Response.json(delivery==='rpc-error'?{jsonrpc:'2.0',id:request.id,error:{code:-32000,message:'fixture'}}:{jsonrpc:'2.0',id:request.id,result:null});
  },OFFLINE_ENDPOINT,{method:'POST',body:JSON.stringify(request)}));
  const body=await response.json();
  return {status:body.error?'FAILED_RPC':'COMPLETED',events,providerDispatches:1,networkRequests:0};
 }catch(error){
  return {status:events.some(e=>e.type==='fixture-dispatch')?'AMBIGUOUS':error.code||error.message,events,providerDispatches:events.filter(e=>e.type==='fixture-dispatch').length,networkRequests:0};
 }
}
