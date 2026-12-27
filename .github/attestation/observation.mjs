import {authorize,check,policy,sha,target} from './policy.mjs';
import {once,identity} from './controller.mjs';
import {isDeepStrictEqual} from 'node:util';

// No authority to finalize acceptance on ephemeral disk. Return only a provisional digest.
export async function observe(e,pub,{clock,transport,stage,reserveAttempt}){
 const {key,stop,ticket}=authorize(e,pub,clock());
 const {projectId,deploymentId,candidateSHA,branch,environment}=policy;
 check(isDeepStrictEqual(identity,{projectId,deploymentId,candidateSHA,branch,environment}));
 let consumed=false,posted=false,pending,expires,challenge;
 const result=await once({manifest:policy.manifest,now:clock,keyForSlot:()=>key,
  consumeGrant:(_identity,id,expected)=>{
   check(!consumed&&/^[a-f0-9]{64}$/.test(id)&&clock()<stop);
   challenge=id;expires=Date.parse(expected.request.expiresAtUTC);
   check(expires<=stop);
   check(reserveAttempt({ticket,challengeDigest:sha(id)})===true);
   consumed=true;return true;
  },
  sendProtected:async request=>{
   check(consumed&&!posted&&clock()<expires&&request.url===target&&request.method==='POST'&&request.redirect==='error'&&request.credentials==='omit');
   posted=true;
   request.headers.set('x-glitch-historical-worker-token',e.WORKER);
   request.headers.set('x-vercel-protection-bypass',e.PREVIEW);
   const response=await transport(request);
   check(response.status===200&&response.url===target&&!response.redirected);
   check(!response.headers.has('x-glitch-admission-cache')&&
    !response.headers.has('location')&&clock()<expires);
   // Reject duplicate fields, extra JSON whitespace or incorrect wire encoding
   // before the controller parses the bounded response. Do not log the body.
   const chunks=[];let bytes=0;
   for await(const part of response.body){
    bytes+=part.byteLength;check(bytes<=32768);chunks.push(part);
   }
   const raw=Buffer.concat(chunks);
   check(raw.equals(Buffer.from(JSON.stringify(JSON.parse(raw.toString('utf8')))))&&clock()<expires);
   return Object.defineProperty(new Response(raw,{status:200,headers:response.headers}),'url',{value:target});
  },
  claim:(id,record)=>{
   check(posted&&challenge===id&&!pending&&clock()<expires&&record.proofSlots.length===3);
   pending={ticket,challengeDigest:sha(id),receiptDigest:record.receiptSHA256};
   check(stage(pending)===true);return true;
  }
 });
 check(pending&&result.proofCount===3&&result.providerRequests===0&&clock()<expires);
 return {state:'PENDING_PRIVATE_RECONCILIATION',...pending};
}
