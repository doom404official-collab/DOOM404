import {traceSpan,traceEvent} from './scannerTrace.mjs';
import {ScannerDenied} from './scannerRequestContext.mjs';
// Bypass provider instrumentation for the quota store itself, never for a provider.
// Observed database admission RPC execution reaches 3,164 ms before network overhead.
// Keep a finite transport bound without retrying an unknown committed mutation.
function quotaTransport({env=process.env,fetchImpl,timeoutMs=4000}={}){
 const endpoint=env.SUPABASE_URL?.replace(/\/$/,''),secret=env.SUPABASE_SERVICE_ROLE_KEY;
 const native=fetchImpl||globalThis[Symbol.for('doom404.scanner.provider-usage.v2')]?.original||globalThis.fetch;
 async function rpc(name,args){return traceSpan(name.startsWith('scanner_debit_')?'quota_debit':name.startsWith('scanner_finish_')?'quota_finish':'quota_admit',async()=>{
  if(!secret||!endpoint||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(endpoint))throw new ScannerDenied('QUOTA_STORE_UNAVAILABLE');
  try{
   const response=await native(endpoint+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(timeoutMs),redirect:'error',cache:'no-store'});
   if(!response.ok){traceEvent('quota_http_unavailable');throw Error('STORE_HTTP');}
   const data=await response.json();
   if(name.startsWith('scanner_finish_')&&typeof data==='boolean')return data;
   if(!data||typeof data!=='object'){traceEvent('quota_shape_unavailable');throw Error('STORE_SHAPE');}
   return data;
  }catch(error){traceEvent(error?.name==='TimeoutError'?'quota_transport_timeout':'quota_transport_unavailable');throw new ScannerDenied('QUOTA_STORE_UNAVAILABLE');}
 });}
 return rpc;
}

function credential(value){if(typeof value!=='string'||! /^[A-Za-z0-9_-]{43,128}$/.test(value))throw new ScannerDenied('CAPACITY_CREDENTIAL_UNAVAILABLE');return value;}
function providerStore(rpc,secret,admit){
 return {capacityMode:'provider',
  admit:args=>admit(args,credential(secret)),
  debit:args=>rpc('scanner_debit_v2',{p_id:args.p_id,p_kind:args.p_kind,p_provider:args.p_provider,p_methods:args.p_methods||[],p_credential:credential(secret)}),
  finish:async args=>{const result=await rpc('scanner_finish_v2',{p_id:args.p_id,p_credential:credential(secret),p_body:args.p_body??null,p_status:args.p_status??200});if(result!==true)throw new ScannerDenied('CAPACITY_FINALIZATION_UNAVAILABLE');return true;},
  capacityStatus:()=>rpc('scanner_capacity_status_v1',{p_credential:credential(secret)})};
}
/** Explicit staged rollout: legacy mode cannot gain provider-policy privileges.
 * Once DB enforcement activates, every legacy RPC fails closed server-side. */
export function createScannerQuotaStore(options={}){
 const env=options.env||process.env,rpc=quotaTransport({...options,env});
 if(env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering')return createScannerHostedEngineeringQuotaStore({...options,env});
 if(env.GLITCH_SCANNER_CAPACITY_CHANNEL&&env.GLITCH_SCANNER_CAPACITY_CHANNEL!=='production')throw new ScannerDenied('CAPACITY_CONFIGURATION_UNAVAILABLE');
 if(env.GLITCH_SCANNER_CAPACITY_MODE==='provider')return providerStore(rpc,env.GLITCH_SCANNER_PRODUCTION_CAPACITY_TOKEN,(a,secret)=>rpc('scanner_admit_v3',{
  p_client:a.p_client,p_key:a.p_key,p_route:a.p_route,p_id:a.p_id,p_environment:a.p_environment,p_sha:a.p_sha,p_deployment:a.p_deployment,
  p_project:env.VERCEL_PROJECT_ID,p_branch:env.VERCEL_GIT_COMMIT_REF,p_credential:secret}));
 if(env.GLITCH_SCANNER_CAPACITY_MODE&&env.GLITCH_SCANNER_CAPACITY_MODE!=='legacy')throw new ScannerDenied('CAPACITY_CONFIGURATION_UNAVAILABLE');
 return {capacityMode:'legacy',admit:args=>rpc('scanner_admit_v2',args),debit:a=>rpc('scanner_debit_v1',{p_id:a.p_id,p_kind:a.p_kind,p_provider:a.p_provider,p_calls:a.p_calls}),finish:args=>rpc('scanner_finish_v1',args)};
}
/** No production fallback. GitHub metadata scopes a separately provisioned
 * credential; metadata alone is never treated as authentication. */
export function createScannerEngineeringQuotaStore(options={}){
 const env=options.env||process.env;
 if(env.GITHUB_ACTIONS!=='true'||env.GITHUB_EVENT_NAME!=='push'||env.GITHUB_REPOSITORY!=='doom404official-collab/DOOM404'||env.GITHUB_REF!=='refs/heads/qualification/autonomous-engine-20261128'||! /^[a-f0-9]{40}$/.test(env.GITHUB_SHA||'')||! /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ID||'')||! /^[1-9][0-9]*$/.test(env.GITHUB_RUN_ATTEMPT||''))throw new ScannerDenied('ENGINEERING_IDENTITY_UNAVAILABLE');
 const secret=credential(env.GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN),rpc=quotaTransport({...options,env});
 return providerStore(rpc,secret,(a,key)=>rpc('scanner_admit_engineering_v1',{
  p_client:a.p_client,p_key:a.p_key,p_route:a.p_route,p_id:a.p_id,p_sha:env.GITHUB_SHA,p_run:env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT,
  p_project:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',p_branch:'integration/glitch-app-main-20261118',p_credential:key}));
}

/** Hosted qualification is selected only by protected deployment configuration.
 * A public request cannot choose its capacity lane or its credential. */
export function createScannerHostedEngineeringQuotaStore(options={}){
 const env=options.env||process.env;
 if(env.GLITCH_SCANNER_CAPACITY_MODE!=='provider'||env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_PROJECT_ID!=='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'||env.VERCEL_GIT_COMMIT_REF!=='integration/glitch-app-main-20261118'||! /^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')||! /^dpl_[A-Za-z0-9]{10,100}$/.test(env.VERCEL_DEPLOYMENT_ID||''))throw new ScannerDenied('ENGINEERING_IDENTITY_UNAVAILABLE');
 const secret=credential(env.GLITCH_SCANNER_ENGINEERING_CAPACITY_TOKEN),rpc=quotaTransport({...options,env});
 const store=providerStore(rpc,secret,(a,key)=>rpc('scanner_admit_engineering_v1',{
  p_client:a.p_client,p_key:a.p_key,p_route:a.p_route,p_id:a.p_id,p_sha:env.VERCEL_GIT_COMMIT_SHA,p_run:'hosted:'+env.VERCEL_DEPLOYMENT_ID,
  p_project:env.VERCEL_PROJECT_ID,p_branch:env.VERCEL_GIT_COMMIT_REF,p_credential:key}));
 // Private server methods only. Existing route admission supplies the lease;
 // SQL independently verifies that lease and the exact bound engineering identity.
 const identity=()=>({p_credential:credential(secret),p_sha:env.VERCEL_GIT_COMMIT_SHA,p_deployment:env.VERCEL_DEPLOYMENT_ID});
 store.referenceV2Plan=lease=>rpc('scanner_reference_v2_plan',{...identity(),p_lease:lease});
 store.referenceV2Reserve=(lease,request)=>rpc('scanner_reference_v2_reserve',{...identity(),p_lease:lease,p_request:request});
 store.referenceV2Complete=(attempt,record)=>rpc('scanner_reference_v2_complete',{...identity(),p_attempt:attempt,p_raw_base64:record.rawBase64,p_outcome:record.outcome,p_http_status:record.httpStatus,p_response_complete:record.responseComplete,p_diagnostic:record.diagnostic});
 // Separate Scan-only proposal. No old V2 frame, generic debit or credential
 // fallback. The disabled flag and absent dedicated SQL fail before providers.
 if(env.GLITCH_REFERENCE_SCAN_ENABLED==='1'){
  store.scanPlan=(lease,request)=>rpc('scanner_scan_reference_plan_v1',{...identity(),p_lease:lease,p_stratum:request.stratum,p_continuation:request.continuation});
  store.scanReserveAndDebit=(lease,operation)=>rpc('scanner_scan_reference_reserve_v1',{...identity(),p_lease:lease,p_policy:operation.policyId,p_stratum:operation.stratum,p_page:operation.page,p_body_raw:operation.rawBody});
  store.scanComplete=(attempt,owner,record)=>rpc('scanner_scan_reference_complete_v1',{...identity(),p_attempt:attempt,p_owner:owner,p_body_hash:record.bodyHash,p_outcome:record.outcome,p_raw_base64:record.rawBase64,p_http_status:record.httpStatus,p_response_complete:record.responseComplete,p_diagnostic:record.diagnostic});
 }
 if(env.GLITCH_REFERENCE_LAYOUT_ENABLED==='1'){
  store.layoutPlan=lease=>rpc('scanner_layout_reference_plan_v1',{...identity(),p_lease:lease});
  store.layoutReserveAndDebit=(lease,operation)=>rpc('scanner_layout_reference_reserve_v1',{...identity(),p_lease:lease,p_policy:operation.policyId,p_body_raw:operation.rawBody});
  store.layoutComplete=(attempt,owner,record)=>rpc('scanner_layout_reference_complete_v1',{...identity(),p_attempt:attempt,p_owner:owner,p_body_hash:record.bodyHash,p_outcome:record.outcome,p_raw_base64:record.rawBase64,p_http_status:record.httpStatus,p_response_complete:record.responseComplete,p_diagnostic:record.diagnostic});
 }
 return store;
}
