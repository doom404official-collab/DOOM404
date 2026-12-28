import {historicalWorkerAccess} from './historicalWorkerAccess.mjs';
import {runtimeHeader} from './bigintRuntimeWitness.mjs';
import {bindingRuntimeIdentity,providerBindingEnabled,bindingHash,canonicalBindingRequest,assertBindingFreshness} from './providerBindingAttestation.mjs';

// A metadata-only operation. No paid lease, route callback or scanner context.
const root='https://acwmtobcbpkjfqiatyke.supabase.co';
const headers={'Cache-Control':'private, no-store','Vary':'*'};
export async function runtimePreflight(request,env){
 const deny=()=>new Response(null,{status:403,headers});
 try{
  const url=new URL(request.url);
  if(!providerBindingEnabled(env)||historicalWorkerAccess(env,request)!==200||
     env.GLITCH_SCANNER_CAPACITY_MODE!=='provider'||env.GLITCH_SCANNER_CAPACITY_CHANNEL!=='engineering'||
     env.SUPABASE_URL!==root||!env.SUPABASE_SERVICE_ROLE_KEY||!env.VERCEL_URL||
     url.origin!=='https://'+env.VERCEL_URL||url.pathname!=='/api/token-investigation'||
     request.method!=='POST'||url.search!=='?providerBinding=runtime-v1'||
     request.headers.get('content-type')!=='application/json'||
     [...request.headers.keys()].some(k=>k.startsWith('x-glitch-')&&k!=='x-glitch-historical-worker-token'))return deny();
  const identity=bindingRuntimeIdentity(env);
  const length=Number(request.headers.get('content-length'));
  if(!Number.isInteger(length)||length<1||length>512)return deny();
  const raw=await request.text(),body=JSON.parse(raw);
  if(Buffer.byteLength(raw)!==length||canonicalBindingRequest(body)!==raw)return deny();
  assertBindingFreshness(body);
  // Separately provisioned digest. Only a committed single-use claim permits observation.
  const key=env.SUPABASE_SERVICE_ROLE_KEY;
  const result=await fetch(root+'/rest/v1/rpc/scanner_claim_runtime_v1',{
   method:'POST',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(4000),
   headers:{apikey:key,authorization:'Bearer '+key,'content-type':'application/json'},
   body:JSON.stringify({p_digest:bindingHash(raw),p_sha:identity.candidateSHA,p_deployment:identity.deploymentId,p_origin:url.origin})
  });
  if(result.status!==200||await result.json()!==true)return deny();
  assertBindingFreshness(body);
  const receipt={schema:'DOOM404_RUNTIME_ONLY_V1',identity,origin:url.origin,request:body,generatedAtUTC:new Date().toISOString()};
  const mac=runtimeHeader(request,env,receipt);
  assertBindingFreshness(body);
  if(!mac)return deny();
  return Response.json(receipt,{headers:{...headers,'X-Glitch-BigInt':mac}});
 }catch{return deny();}
}
