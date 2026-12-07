import {engineeringLayoutEnabled,createEngineeringLayoutTransport} from './server-transport.mjs';
import {layoutHash,layoutCanonical,layoutOperation,layoutUUID,parseLayoutRaw,LAYOUT_LIMITS} from '../../lib/engineeringLayoutContract.mjs';
import {layoutDownloadSelection} from './download-selector.mjs';
const fields=new Set(['kind','sourceSha','deploymentId','policyId','principalId','candidateSha','expiresAt','plannedExpiresAt','bodyHash','bodyBytes','orderedMintListHash','frozenCaptureLineageHash','mintCount','request','attemptId','debitId','status','durableCompletion','diagnostic','httpStatus','responseComplete','rawBase64','responseHash','layout','maximumReservedCU','maximumReservedThroughput','unusedReserveRecycled','guardInvocations','primaryOriginVerified','positiveFungibilityVerified','selectionQualified','independentAccuracyTruth','creatorIdentityVerified','controlVerified']);
const noStore={'cache-control':'no-store','x-content-type-options':'nosniff'};
const invalid=()=>{throw Error('INVALID_LAYOUT_DOWNLOAD_ARTIFACT');};
function validate(a,env){
 if(!a||typeof a!=='object'||Array.isArray(a)||Object.keys(a).some(k=>!fields.has(k))||a.kind!=='targeted_discovery_layout'||a.sourceSha!==env.VERCEL_GIT_COMMIT_SHA||a.candidateSha!==env.VERCEL_GIT_COMMIT_SHA||a.deploymentId!==env.VERCEL_DEPLOYMENT_ID||![a.policyId,a.principalId,a.attemptId].every(layoutUUID)||typeof a.debitId!=='string'||!/^[1-9][0-9]{0,18}$/.test(a.debitId)||a.maximumReservedCU!==20||a.maximumReservedThroughput!==20||a.unusedReserveRecycled!==false||a.guardInvocations!==1)invalid();
 if(['primaryOriginVerified','positiveFungibilityVerified','selectionQualified','independentAccuracyTruth','creatorIdentityVerified','controlVerified'].some(k=>a[k]!==false))invalid();
 const end=typeof a.expiresAt==='string'&&a.expiresAt.length<=64?Date.parse(a.expiresAt):NaN,plan=typeof a.plannedExpiresAt==='string'&&a.plannedExpiresAt.length<=64?Date.parse(a.plannedExpiresAt):NaN;
 if(!Number.isFinite(end)||!Number.isFinite(plan)||end>plan||!['ACCEPTED','FAILED','AMBIGUOUS','PERSISTENCE_UNKNOWN'].includes(a.status)||a.durableCompletion!==(a.status==='PERSISTENCE_UNKNOWN'?'UNKNOWN':'CONFIRMED'))invalid();
 const op=layoutOperation(layoutCanonical(a.request),a.orderedMintListHash,a.frozenCaptureLineageHash);
 if(op.bodyHash!==a.bodyHash||op.bodyBytes!==a.bodyBytes||op.mintCount!==a.mintCount||typeof a.responseComplete!=='boolean'||a.httpStatus!==null&&(!Number.isSafeInteger(a.httpStatus)||a.httpStatus<100||a.httpStatus>599)||typeof a.diagnostic!=='string'||!/^[A-Z][A-Z0-9_]{0,95}$/.test(a.diagnostic))invalid();
 let raw=null;
 if(a.rawBase64===null){if(a.responseHash!==null||a.httpStatus!==null||a.responseComplete)invalid();}
 else{if(typeof a.rawBase64!=='string'||a.rawBase64.length>Math.ceil(LAYOUT_LIMITS.responseBytes/3)*4)invalid();raw=Buffer.from(a.rawBase64,'base64');if(raw.length>LAYOUT_LIMITS.responseBytes||raw.toString('base64')!==a.rawBase64||layoutHash(raw)!==a.responseHash)invalid();}
 if(a.layout!==null){if(!raw)invalid();const parsed=parseLayoutRaw(new TextDecoder('utf-8',{fatal:true}).decode(raw),op);if(layoutCanonical(parsed)!==layoutCanonical(a.layout))invalid();}
 if(a.status==='ACCEPTED'&&(a.httpStatus!==200||!a.responseComplete||!raw||a.diagnostic!=='CAPTURED'||!a.layout))invalid();
 return a;
}
export async function createEngineeringLayoutDownload({request,env,guardedFetch,signal=request?.signal}={}){
 if(!engineeringLayoutEnabled(env))return new Response(null,{status:404,headers:noStore});
 try{layoutDownloadSelection(request);}catch{return Response.json({error:'INVALID_REFERENCE_REQUEST'},{status:400,headers:noStore});}
 if(signal?.aborted)return Response.json({error:'LAYOUT_DOWNLOAD_UNAVAILABLE',retry:false},{status:503,headers:noStore});
 try{
  const a=validate(await createEngineeringLayoutTransport({env,guardedFetch})({signal}),env),bytes=Buffer.from(JSON.stringify(a)),digest=layoutHash(bytes);
  if(bytes.length>3000000)invalid();
  return new Response(bytes,{status:a.status==='ACCEPTED'?200:503,headers:{...noStore,'content-type':'application/octet-stream','content-disposition':'attachment; filename="glitch-layout-reference-'+digest.slice(0,20)+'.json"','content-length':String(bytes.length),'x-glitch-reference-sha256':digest}});
 }catch{return Response.json({error:'LAYOUT_DOWNLOAD_UNAVAILABLE',retry:false},{status:503,headers:noStore});}
}
