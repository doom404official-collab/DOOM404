// Isolated candidate only: not imported by production or any deployed route.
export const TARGET='https://doom404-wallet-signal-nhobtvzw8-doom-404.vercel.app/api/token-investigation';
export const IDENTITY=Object.freeze({'x-glitch-commit':'55a126112afdc46453839f96e52381505f2d1840','x-glitch-deployment':'dpl_4nmAAqr4e73kcZLGXFACVhbFPKpL','x-glitch-project':'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','x-glitch-branch':'integration/glitch-app-main-20261118'});
const LIMIT=262144;
const fault=code=>Object.assign(new Error(code),{code});
async function bounded(operation,ms){let timer;try{return await Promise.race([operation(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(fault('LEDGER_TIMEOUT')),ms);})]);}finally{clearTimeout(timer);}}
async function payload(response,signal){
 if(!response.headers.get('content-type')?.includes('application/json'))throw fault('INVALID_CONTENT_TYPE');
 const reader=response.body?.getReader();if(!reader)throw fault('INVALID_BODY');
 const parts=[];let bytes=0;
 try{for(;;){if(signal.aborted)throw fault('DEADLINE');const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>LIMIT)throw fault('RESPONSE_LIMIT');parts.push(value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}
 const data=new Uint8Array(bytes);let i=0;for(const p of parts){data.set(p,i);i+=p.byteLength;}
 let body;try{body=JSON.parse(new TextDecoder().decode(data));}catch{throw fault('INVALID_JSON');}
 if(!body||Array.isArray(body)||typeof body!=='object')throw fault('INVALID_SCHEMA');return body;
}
/** Caller authentication is REQUIRED before this internal core is invoked.
 * store.claim must COMMIT a durable single-source lease before returning it.
 * store.finish never certifies recovery; provider/evidence reconciliation is separate.
 * Exceptions/results contain classification codes only, never response/secret text. */
export async function runRelayTick({store,secrets,fetchImpl=fetch,target=TARGET,timeoutMs=70000}={}){
 if(target!==TARGET||new URL(target).protocol!=='https:')return {outcome:'TARGET_REJECTED',dispatched:false};
 if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>70000)return {outcome:'CONFIGURATION_REJECTED',dispatched:false};
 // Claim refusal (disabled, other source, expiry, interval, prior uncertain tick)
 // means zero secret reads and zero target network calls.
 let claim;try{claim=await bounded(()=>store.claim('supabase'),5000);}catch{return {outcome:'LEDGER_CLAIM_UNAVAILABLE',dispatched:false,halt:true};}if(!claim)return {outcome:'NOT_ADMITTED',dispatched:false};
 let outcome='PREFLIGHT_FAILURE',dispatched=false,status=null;
 const controller=new AbortController();let timer;
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(fault('DEADLINE'));},timeoutMs);});
 const operation=async()=>{
  const preview=await secrets.preview();
  if(typeof preview!=='string'||!preview||/[\r\n]/.test(preview))throw fault('CREDENTIAL_CONFIGURATION');
  const call=async(method,headers,body)=>{
   const response=await fetchImpl(TARGET,{method,headers,body,redirect:'manual',signal:controller.signal,cache:'no-store'});
   if(controller.signal.aborted)throw fault('DEADLINE');
   if(response.status>=300&&response.status<400){await response.body?.cancel();throw fault('REDIRECT_REJECTED');}
   if(response.url&&response.url!==TARGET||response.redirected||Object.entries(IDENTITY).some(([k,v])=>response.headers.get(k)!==v)){await response.body?.cancel();throw fault('RUNTIME_IDENTITY_MISMATCH');}
   return {status:response.status,body:await payload(response,controller.signal)};
  };
  const preflight=await call('GET',{'x-vercel-protection-bypass':preview});
  if(preflight.status!==400||preflight.body.error!=='INVALID_ADDRESS')throw fault('PREFLIGHT_FAILURE');
  // Never load/transmit worker credential before exact identity preflight.
  const worker=await secrets.worker();
  if(typeof worker!=='string'||new TextEncoder().encode(worker).length<43||/[\r\n]/.test(worker))throw fault('CREDENTIAL_CONFIGURATION');
  // Atomic durable dispatch marker + current kill-switch/source recheck.
  if(!await store.markDispatch(claim.id,claim.owner))throw fault('DISABLED_BEFORE_DISPATCH');
  if(controller.signal.aborted)throw fault('DEADLINE');
  dispatched=true;
  const r=await call('POST',{'content-type':'application/json','x-vercel-protection-bypass':preview,'x-glitch-historical-worker-token':worker,'x-glitch-scheduler-source':'supabase','x-glitch-scheduler-attempt':claim.id,'x-glitch-scheduler-owner':claim.owner},'{}');
  status=r.status;
  if(status===401||status===403)return 'AUTHENTICATION_FAILURE';
  if(status===429)return 'CAPACITY_DEFERRED';
  if(status===503)return 'DISABLED_OR_INFRASTRUCTURE_FAILURE';
  if(status===200&&r.body.status==='idle')return 'IDLE';
  if([200,202].includes(status)&&r.body.status==='batch_returned'&&r.body.batchHttpStatus===status)return 'BATCH_RETURNED_UNRECONCILED';
  return 'UNEXPECTED_WORKER_RESULT';
 };
 try{outcome=await Promise.race([operation(),deadline]);}
 catch(error){outcome=['REDIRECT_REJECTED','RUNTIME_IDENTITY_MISMATCH','CREDENTIAL_CONFIGURATION','DISABLED_BEFORE_DISPATCH','RESPONSE_LIMIT','INVALID_CONTENT_TYPE','INVALID_BODY','INVALID_JSON','INVALID_SCHEMA','PREFLIGHT_FAILURE'].includes(error?.code)?error.code:dispatched?'DISPATCH_UNCERTAIN':'PREFLIGHT_TRANSPORT_FAILURE';}
 finally{clearTimeout(timer);controller.abort();}
 // A failed ledger finalization must halt, never release/retry uncertain work.
 try{if(await bounded(()=>store.finish(claim.id,claim.owner,{outcome,dispatched,status}),5000)!==true)throw fault('STALE_FINALIZATION');}
 catch{return {outcome:'LEDGER_FINALIZATION_UNCERTAIN',dispatched,halt:true};}
 return {outcome,dispatched,halt:!['IDLE','BATCH_RETURNED_UNRECONCILED'].includes(outcome)};
}
