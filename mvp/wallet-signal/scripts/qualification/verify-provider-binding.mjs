// Owner-local only. Independently trusted existing-key records arrive on stdin,
// never command-line arguments, environment dumps, report files or stdout.
import {readFileSync,mkdirSync,lstatSync,openSync,writeFileSync,fsyncSync,closeSync,constants} from 'node:fs';
import {join} from 'node:path';
import {verifyBindingReceipt} from '../../lib/providerBindingAttestation.mjs';

try{
 if(process.argv.length!==5)throw Error('BINDING_ARGUMENTS_INVALID');
 if(process.stdin.isTTY)throw Error('BINDING_PRIVATE_REFERENCE_STREAM_REQUIRED');
 const receipt=JSON.parse(readFileSync(process.argv[2],'utf8'));
 const expected=JSON.parse(readFileSync(process.argv[3],'utf8'));
 const references=JSON.parse(readFileSync(0,'utf8'));
 const directory=process.argv[4];
 mkdirSync(directory,{recursive:true,mode:0o700});
 const stat=lstatSync(directory);if(!stat.isDirectory()||stat.isSymbolicLink()||(stat.mode&0o077)!==0)throw Error('BINDING_LEDGER_PRIVACY_REQUIRED');
 const result=verifyBindingReceipt(receipt,expected,{keyForSlot:slot=>references[slot],claim:(challenge,record)=>{
  if(!/^[a-f0-9]{64}$/.test(challenge))throw Error('BINDING_CHALLENGE_INVALID');
  let fd;
  try{fd=openSync(join(directory,challenge+'.json'),constants.O_CREAT|constants.O_EXCL|constants.O_WRONLY|constants.O_NOFOLLOW,0o600);}
  catch(error){throw Error(error?.code==='EEXIST'?'BINDING_CHALLENGE_ALREADY_CONSUMED':'BINDING_LEDGER_UNAVAILABLE');}
  try{writeFileSync(fd,JSON.stringify(record)+'\n');fsyncSync(fd);}finally{closeSync(fd);}
  const d=openSync(directory,constants.O_RDONLY);try{fsyncSync(d);}finally{closeSync(d);}
  return true;
 }});
 process.stdout.write(JSON.stringify(result)+'\n');
}catch(error){
 // Never serialize exception inputs, references, provider URLs or arbitrary text.
 const code=typeof error?.message==='string'&&/^BINDING_[A-Z_]+$/.test(error.message)?error.message:'BINDING_VERIFICATION_FAILED';
 process.stderr.write(code+'\n');process.exitCode=1;
}
