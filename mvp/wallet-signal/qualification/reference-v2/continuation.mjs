// Private local qualification journal. Never imported by the retail runtime.
// A crash leaves the lock/reservation intact: recovery requires evidence review,
// never an automatic retry. One shared local filesystem is the coordination scope.
import {mkdir,open,readFile,rename,rmdir,lstat} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {assertPreparedFrame,replayPages,LIMITS} from './offline.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error(code);};
async function writeExclusive(path,value){const h=await open(path,'wx',0o600);try{await h.writeFile(JSON.stringify(value));await h.sync();}finally{await h.close();}}
async function syncDir(path){const h=await open(path,'r');try{await h.sync();}finally{await h.close();}}
export async function openContinuation(root,frame){
 assertPreparedFrame(frame);
 const base=resolve(root);check((await lstat(base)).isDirectory(),'EXISTING_TRUSTED_ROOT_REQUIRED');await syncDir(base);
 const dir=join(base,frame.frameHash);await mkdir(dir,{recursive:true,mode:0o700});await syncDir(base);
 async function locked(fn){
  const lock=join(dir,'lock');try{await mkdir(lock,{mode:0o700});}catch(e){if(e.code==='EEXIST')throw Error('CONTINUATION_BUSY_OR_UNREVIEWED_CRASH');throw e;}
  try{return await fn();}finally{await rmdir(lock);}
 }
 async function load(){
  let s;try{s=JSON.parse(await readFile(join(dir,'state.json'),'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;return {version:1,frameHash:frame.frameHash,attempts:[],pages:[]};}
  check(s.version===1&&s.frameHash===frame.frameHash&&Array.isArray(s.attempts)&&s.attempts.length<=LIMITS.pages&&Array.isArray(s.pages)&&s.pages.length<=s.attempts.length,'CONTINUATION_IDENTITY');
  for(const [i,a] of s.attempts.entries()){
   const marker=JSON.parse(await readFile(join(dir,'attempt-'+(i+1)+'.json'),'utf8'));
   check(a.ordinal===i+1&&a.frameHash===frame.frameHash&&a.id===hash(frame.frameHash+':'+(i+1))&&JSON.stringify({...a,status:'RESERVED',debitId:undefined})===JSON.stringify(marker),'ATTEMPT_LINEAGE');
  }
  const outcomes=[];
  for(const a of s.attempts){
   if(a.status==='RESERVED'){outcomes.push(null);continue;}
   const o=JSON.parse(await readFile(join(dir,'outcome-'+a.ordinal+'.json'),'utf8'));
   check(o.attemptId===a.id&&o.debitId===a.debitId&&['RESPONSE','FAILED','AMBIGUOUS','DENIED'].includes(o.status)&&a.status===(o.status==='RESPONSE'?(a.status==='CAPTURED'?'CAPTURED':'INVALID_RESPONSE'):o.status),'OUTCOME_LINEAGE');
   check(o.raw===undefined?o.sha256===undefined:typeof o.raw==='string'&&Buffer.byteLength(o.raw)<=LIMITS.bytes&&hash(o.raw)===o.sha256,'OUTCOME_INTEGRITY');outcomes.push(o);
  }
  const records=[];
  for(const [i,p] of s.pages.entries()){check(p.file==='page-'+(i+1)+'.json'&&s.attempts[i].status==='CAPTURED','PAGE_LINEAGE');const r=JSON.parse(await readFile(join(dir,p.file),'utf8'));check(hash(JSON.stringify(r))===p.sha256,'CONTINUATION_INTEGRITY');check(outcomes[i]?.raw===r.raw&&outcomes[i]?.sha256===r.sha256,'OUTCOME_PAGE_BINDING');records.push(r);}
  replayPages(frame,records);return s;
 }
 async function save(s){const tmp=join(dir,randomUUID()+'.tmp');await writeExclusive(tmp,s);await rename(tmp,join(dir,'state.json'));await syncDir(dir);}
 return Object.freeze({
  async inspect(){return locked(async()=>{const s=await load();return structuredClone(s);});},
  async reserve(){return locked(async()=>{
   const s=await load();check(s.attempts.length===s.pages.length,'PRIOR_ATTEMPT_UNRESOLVED_OR_FAILED');check(s.attempts.length<LIMITS.pages,'CUMULATIVE_BUDGET');
   let cursor=null;
   if(s.pages.length){const r=JSON.parse(await readFile(join(dir,s.pages.at(-1).file),'utf8'));cursor=JSON.parse(r.raw).result.value.paginationKey;check(cursor!==null,'ALREADY_EXHAUSTED');}
   const ordinal=s.attempts.length+1,request={jsonrpc:'2.0',id:ordinal,method:'getProgramAccountsV2',params:[frame.operation.params[0],{...frame.operation.params[1],limit:LIMITS.pageSize,...(cursor===null?{}:{paginationKey:cursor})}]};
   const attempt={id:hash(frame.frameHash+':'+ordinal),ordinal,frameHash:frame.frameHash,request,status:'RESERVED',reservedBillingCU:20,reservedThroughputCU:20};
   // Immutable marker survives a state write failure and prevents redispatch.
   await writeExclusive(join(dir,'attempt-'+ordinal+'.json'),attempt);await syncDir(dir);s.attempts.push(attempt);await save(s);return structuredClone(attempt);
  });},
  async settle(attemptId,{raw,status,debitId=null}={}){return locked(async()=>{
   const s=await load(),a=s.attempts.at(-1);check(a?.id===attemptId&&a.status==='RESERVED','ATTEMPT_NOT_PENDING');
   check(['RESPONSE','FAILED','AMBIGUOUS','DENIED'].includes(status),'INVALID_OUTCOME');
   check(raw===undefined||typeof raw==='string'&&Buffer.byteLength(raw)<=LIMITS.bytes,'RAW_BYTE_LIMIT');
   const outcome={attemptId,status,debitId,...(raw===undefined?{}:{raw,sha256:hash(raw)})};
   // Preserve native errors and invalid/ambiguous responses before validation.
   await writeExclusive(join(dir,'outcome-'+a.ordinal+'.json'),outcome);await syncDir(dir);
   let valid=false;
   if(status==='RESPONSE'&&raw!==undefined){
    const record={request:a.request,raw,sha256:hash(raw)};
    try{const prior=await Promise.all(s.pages.map(async p=>JSON.parse(await readFile(join(dir,p.file),'utf8'))));replayPages(frame,[...prior,record]);valid=true;}catch{}
    if(valid){const file='page-'+a.ordinal+'.json';await writeExclusive(join(dir,file),record);s.pages.push({file,sha256:hash(JSON.stringify(record))});}
   }
   a.status=valid?'CAPTURED':status==='RESPONSE'?'INVALID_RESPONSE':status;a.debitId=debitId;await save(s);return structuredClone(a);
  });}
 });
}
