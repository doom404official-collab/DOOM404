// Separate source lock. No runtime input can provide or replace this trust root.
import {createPublicKey} from 'node:crypto';
import {openSync,writeFileSync,fsyncSync,closeSync,constants} from 'node:fs';
import {join} from 'node:path';
const authorityPEM=null;
try{
 if(!authorityPEM)throw Error('UNARMED');
 const e=process.env;
 e.J56_APP=join(e.GITHUB_WORKSPACE,'frozen/mvp/wallet-signal');
 const {observe}=await import('./observation.mjs');
 const write=(file,value)=>{
   const fd=openSync(join(e.RUNNER_TEMP,file),constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);
   try{writeFileSync(fd,JSON.stringify(value));fsyncSync(fd)}finally{closeSync(fd)}
   return true;
  };
 const result=await observe(e,createPublicKey(authorityPEM),{
  clock:Date.now,transport:req=>fetch(req),
  reserveAttempt:value=>write('j56-consume.json',value),
  stage:value=>write('j56-provisional.json',value)
 });
 process.stdout.write(JSON.stringify(result)+'\n');
}catch{
 process.stderr.write('ATTESTATION_HELD_NO_RETRY\n');process.exitCode=1;
}
