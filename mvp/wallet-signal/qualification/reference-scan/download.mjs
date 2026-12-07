// New source-only caller wiring; no route, flag or provider authority is enabled.
// The production export binds the accepted private transport directly. It has no
// caller/dependency-injected generic fetch or arbitrary execution callback.
import {engineeringScanEnabled,createEngineeringScanTransport} from './server-transport.mjs';
import {scanHash,scanCanonical,initialScanOperation,parseScanRaw,SCAN_LIMITS} from '../../lib/engineeringScanContract.mjs';
import {scanDownloadSelection} from './download-selector.mjs';
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const fields=new Set(['kind','sourceSha','deploymentId','policyId','principalId','candidateSha','expiresAt','plannedExpiresAt','stratum','page','bodyHash','bodyBytes','request','parent','attemptId','debitId','status','durableCompletion','diagnostic','httpStatus','responseComplete','rawBase64','responseHash','scan','maximumReservedCredits','unusedReserveRecycled','guardInvocations','selectionQualified','independentAccuracyTruth','creatorIdentityVerified','controlVerified']);
const noStore={'cache-control':'no-store','x-content-type-options':'nosniff'};
const invalid=()=>{throw Error('INVALID_SCAN_DOWNLOAD_ARTIFACT');};
function validateArtifact(a,selection,env){
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!fields.has(k))||a.kind!=='targeted_discovery_scan'||a.sourceSha!==env.VERCEL_GIT_COMMIT_SHA||a.candidateSha!==env.VERCEL_GIT_COMMIT_SHA||a.deploymentId!==env.VERCEL_DEPLOYMENT_ID||!uuid(a.policyId)||!uuid(a.principalId)||!uuid(a.attemptId)||typeof a.debitId!=='string'||!/^[1-9][0-9]{0,18}$/.test(a.debitId)||a.stratum!==selection.stratum||a.page!==(selection.continuation?2:1)||!hash(a.bodyHash)||a.maximumReservedCredits!==20||a.unusedReserveRecycled!==false||a.guardInvocations!==1)invalid();
 if(['selectionQualified','independentAccuracyTruth','creatorIdentityVerified','controlVerified'].some(k=>a[k]!==false))invalid();
 const expires=typeof a.expiresAt==='string'&&a.expiresAt.length<=64?Date.parse(a.expiresAt):NaN,planned=typeof a.plannedExpiresAt==='string'&&a.plannedExpiresAt.length<=64?Date.parse(a.plannedExpiresAt):NaN;
 if(!Number.isFinite(expires)||!Number.isFinite(planned)||expires>planned||!['ACCEPTED','FAILED','AMBIGUOUS','PERSISTENCE_UNKNOWN'].includes(a.status)||!['CONFIRMED','UNKNOWN'].includes(a.durableCompletion))invalid();
 if(a.status==='PERSISTENCE_UNKNOWN'&&a.durableCompletion!=='UNKNOWN')invalid();
 if(a.status!=='PERSISTENCE_UNKNOWN'&&a.durableCompletion!=='CONFIRMED')invalid();
 const first=initialScanOperation(selection.stratum),rawBody=scanCanonical(a.request);
 if(Buffer.byteLength(rawBody)>16384||a.bodyHash!==scanHash(rawBody)||a.bodyBytes!==Buffer.byteLength(rawBody))invalid();
 if(a.page===1){if(rawBody!==first.rawBody||a.parent!==null)invalid();}
 else{
  const p=a.parent;
  if(!p||typeof p!=='object'||Object.keys(p).some(k=>!['attemptId','responseHash','responseBytes','cursor','initialBodyHash'].includes(k))||!uuid(p.attemptId)||!hash(p.responseHash)||!Number.isSafeInteger(p.responseBytes)||p.responseBytes<0||p.responseBytes>SCAN_LIMITS.responseBytes||p.initialBodyHash!==first.bodyHash||typeof p.cursor!=='string'||p.cursor.includes('\0')||Buffer.byteLength(p.cursor)<1||Buffer.byteLength(p.cursor)>2048||rawBody!==scanCanonical({...JSON.parse(first.rawBody),paginationToken:p.cursor}))invalid();
 }
 if(typeof a.responseComplete!=='boolean'||a.httpStatus!==null&&(!Number.isSafeInteger(a.httpStatus)||a.httpStatus<100||a.httpStatus>599)||typeof a.diagnostic!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(a.diagnostic))invalid();
 let wire=null;
 if(a.rawBase64===null){if(a.responseHash!==null||a.httpStatus!==null||a.responseComplete)invalid();}
 else{
  if(typeof a.rawBase64!=='string'||a.rawBase64.length>Math.ceil(SCAN_LIMITS.responseBytes/3)*4||!hash(a.responseHash))invalid();
  wire=Buffer.from(a.rawBase64,'base64');if(wire.length>SCAN_LIMITS.responseBytes||wire.toString('base64')!==a.rawBase64||scanHash(wire)!==a.responseHash)invalid();
 }
 if(a.scan!==null){
  if(typeof a.scan!=='object'||a.scan.selectionQualified!==false||a.scan.independentTruth!==false||!wire)invalid();
  const parsed=parseScanRaw(new TextDecoder('utf-8',{fatal:true}).decode(wire));if(scanCanonical(parsed)!==scanCanonical(a.scan))invalid();
 }
 if(a.status==='ACCEPTED'){
  if(a.httpStatus!==200||!a.responseComplete||!wire||a.diagnostic!=='CAPTURED'||!a.scan)invalid();
 }
 return a;
}
export async function createEngineeringScanDownload({request,env,guardedFetch,signal=request?.signal}={}){
 if(!engineeringScanEnabled(env))return new Response(null,{status:404,headers:noStore});
 let selection;try{selection=scanDownloadSelection(request);}catch{return Response.json({error:'INVALID_REFERENCE_REQUEST'},{status:400,headers:noStore});}
 if(signal?.aborted)return Response.json({error:'SCAN_DOWNLOAD_UNAVAILABLE',retry:false},{status:503,headers:noStore});
 try{
  const execute=createEngineeringScanTransport({env,guardedFetch});
  const artifact=validateArtifact(await execute({...selection,signal}),selection,env);
  // Only the accepted transport's bounded artifact is serialized. Environment,
  // bypass parameters, credential values and live request URLs are excluded.
  const bytes=Buffer.from(JSON.stringify(artifact)),digest=scanHash(bytes);
  if(bytes.length>3000000)invalid();
  return new Response(bytes,{status:artifact.status==='ACCEPTED'?200:503,headers:{...noStore,'content-type':'application/octet-stream','content-disposition':'attachment; filename="glitch-scan-reference-'+digest.slice(0,20)+'.json"','content-length':String(bytes.length),'x-glitch-reference-sha256':digest}});
 }catch{return Response.json({error:'SCAN_DOWNLOAD_UNAVAILABLE',retry:false},{status:503,headers:noStore});}
}
