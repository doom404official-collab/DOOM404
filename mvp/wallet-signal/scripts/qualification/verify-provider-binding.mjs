// Owner-local only. Independently trusted existing-key records arrive on stdin,
// never command-line arguments, environment dumps, report files or stdout.
import {readFileSync,mkdirSync,lstatSync,openSync,writeFileSync,fsyncSync,closeSync,constants} from 'node:fs';
import {join} from 'node:path';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {verifyBindingReceipt,bindingHash,assertBindingFreshness,bindingRuntimeIdentity} from '../../lib/providerBindingAttestation.mjs';

try{
 const joint=process.argv.length===7&&process.argv[5]==='--runtime';
 if(!joint&&process.argv.length!==5)throw Error('BINDING_ARGUMENTS_INVALID');
 if(process.stdin.isTTY)throw Error('BINDING_PRIVATE_REFERENCE_STREAM_REQUIRED');
 const raw=readFileSync(process.argv[2],'utf8');
 const receipt=JSON.parse(raw);
 const expected=JSON.parse(readFileSync(process.argv[3],'utf8'));
 const references=JSON.parse(readFileSync(0,'utf8'));
 // Trusted collector only. Header file is the exact single field value, without newline.
 // The reviewed manifest, never the response, pins the expected deployed route digest.
 let evidence;
 if(joint){
  const header=readFileSync(process.argv[6],'utf8');
  const route=expected.runtimeRouteSHA256,token=references.workerToken;
  const match=/^v1\.pure-entry-observed\.([0-9a-f]{64})\.([0-9a-f]{64})$/.exec(header);
  if(!match||match[0]!==header||match[1]!==route||typeof token!=='string'||Buffer.byteLength(token)<43||
     raw!==JSON.stringify(receipt))throw Error('BINDING_RUNTIME_INVALID');
  const i=expected.identity;
  const pinned=bindingRuntimeIdentity({VERCEL:'1',VERCEL_ENV:i.environment,VERCEL_PROJECT_ID:i.projectId,
   VERCEL_GIT_COMMIT_REF:i.branch,VERCEL_GIT_COMMIT_SHA:i.candidateSHA,VERCEL_DEPLOYMENT_ID:i.deploymentId});
  if(JSON.stringify(pinned)!==JSON.stringify(i))throw Error('BINDING_RUNTIME_INVALID');
  const value='v1.pure-entry-observed.'+route;
  const mac=createHmac('sha256',token).update(JSON.stringify(['DOOM404_RUNTIME_BIGINT_V1',value,bindingHash(raw)])).digest();
  if(!timingSafeEqual(mac,Buffer.from(match[2],'hex')))throw Error('BINDING_RUNTIME_INVALID');
  evidence={routeSHA256:route,headerSHA256:bindingHash(header),state:'pure-entry-observed'};
 }else if(Object.hasOwn(expected,'runtimeRouteSHA256')||Object.hasOwn(references,'workerToken')){
  throw Error('BINDING_RUNTIME_REQUIRED');
 }
 const directory=process.argv[4];
 mkdirSync(directory,{recursive:true,mode:0o700});
 const stat=lstatSync(directory);if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)throw Error('BINDING_LEDGER_PRIVACY_REQUIRED');
 const result=verifyBindingReceipt(receipt,expected,{keyForSlot:slot=>references[slot],claim:(challenge,record)=>{
  if(!/^[a-f0-9]{64}$/.test(challenge))throw Error('BINDING_CHALLENGE_INVALID');
  if(joint){
   assertBindingFreshness(expected.request);
   record.runtime=evidence;
  }
  let fd;
  try{fd=openSync(join(directory,challenge+'.json'),constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);}
  catch(error){throw Error(error?.code==='EEXIST'?'BINDING_CHALLENGE_ALREADY_CONSUMED':'BINDING_LEDGER_UNAVAILABLE');}
  try{writeFileSync(fd,JSON.stringify(record)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  const d=openSync(directory,constants.O_RDONLY);try{fsyncSync(d);}finally{closeSync(d);}
  return true;
 }});
 if(joint){
  assertBindingFreshness(expected.request);
  result.status='JOINT_OBSERVATION_ACCEPTED_ONCE';
  result.runtimeMitigationEstablished=false;
 }
 process.stdout.write(JSON.stringify(result)+'\n');
}catch(error){
 // Never serialize exception inputs, references, provider URLs or arbitrary text.
 const code=typeof error?.message==='string'&&/^BINDING_[A-Z_]+$/.test(error.message)?error.message:'BINDING_VERIFICATION_FAILED';
 process.stderr.write(code+'\n');process.exitCode=1;
}
