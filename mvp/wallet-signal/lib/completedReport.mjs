import {initialReportFailure,projectInitialReportFailure} from './initialReportFailure.mjs';
import {activeSession,checkSession,duringEpoch} from './reportSession.mjs';
const valid=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
const encoder=new TextEncoder();
function open(){
 return new Promise((resolve,reject)=>{
  const r=indexedDB.open('glitch-private-reports-v2',1);
  let expired=false;
  const timer=setTimeout(()=>{expired=true;reject(Error('REPORT_STORAGE_TIMEOUT'))},5000);
  r.onupgradeneeded=()=>r.result.createObjectStore('reports');
  r.onsuccess=()=>{clearTimeout(timer);if(expired)r.result.close();else resolve(r?.result)};
  r.onerror=()=>{clearTimeout(timer);reject(r.error)};
 });
}
// Read-only proof of possession. Never consult the legacy plaintext store.
export async function verifyRecovery(vault,key,id){
 if(id!==null&&!valid(id))return false;
 const db=await open();
 try{
  const prefix=vault+':';
  const cursor=await new Promise((resolve,reject)=>{
   const tx=db.transaction('reports','readonly');
   const range=id?IDBKeyRange.only(prefix+id):IDBKeyRange.bound(prefix,prefix+'~');
   const r=tx.objectStore('reports').openCursor(range);
   r.onsuccess=()=>resolve(r.result);
   r.onerror=()=>reject(r.error);
   tx.onabort=()=>reject(Error('REPORT_LOCKED'));
  });
  if(!cursor||!valid(cursor.key.slice(prefix.length)))return false;
  const {iv,data}=cursor.value;
  const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode('v2:'+cursor.key)},key,data);
  return JSON.parse(new TextDecoder().decode(raw))?.version===2;
 }finally{db.close()}
}
function transact(db,s,key,write=null,create=false){
 checkSession(s);
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('reports',write?'readwrite':'readonly'),store=tx.objectStore('reports');
  const r=write?(create?store.add(write,key):store.put(write,key)):store.get(key);
  const timer=setTimeout(()=>{reject(Error('REPORT_STORAGE_TIMEOUT'));try{tx.abort()}catch{}},5000);
  tx.oncomplete=()=>{clearTimeout(timer);resolve(r?.result)};
  tx.onerror=tx.onabort=()=>{clearTimeout(timer);reject(tx.error||Error('REPORT_STORAGE_ABORTED'))};
 });
}
// Web Locks serialize the asynchronous decrypt/modify/encrypt sequence across tabs.
async function access(id,change,create=false){
 if(!valid(id))throw Error('INVALID_REPORT_ID');
 const s=activeSession(),key=s.vault+':'+id;
 return navigator.locks.request(key,{mode:change?'exclusive':'shared',signal:AbortSignal.timeout(5000)},async()=>{
  const db=await open();
  try{
   const additionalData=encoder.encode('v2:'+key);
   const stored=create?null:await transact(db,s,key);
   let row=null;
   if(stored){
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:stored.iv,additionalData},s.key,stored.data);
    row=JSON.parse(new TextDecoder().decode(plain));
   }
   checkSession(s);
   if(!change)return row;
   const {next,result}=change(row);
   if(next){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},s.key,encoder.encode(JSON.stringify(next)));
    await duringEpoch(s,()=>transact(db,s,key,{iv,data},create));
    checkSession(s);
   }
   return result;
  }finally{db.close()}
 });
}
function notify(id){
 try{const c=new BroadcastChannel('report:'+activeSession().epoch);c.postMessage(id);c.close()}catch{}
}
export function subscribeReportCommits(id,onCommit){
 const s=activeSession();
 if(typeof BroadcastChannel==='undefined')return ()=>{};
 const c=new BroadcastChannel('report:'+s.epoch);
 c.onmessage=e=>{if(e.data===id){checkSession(s);onCommit({id})}};
 return ()=>c.close();
}
export async function saveReport(props,{id=crypto.randomUUID()}={}){
 if(!valid(id)||!props?.result?.mint)throw Error('INVALID_REPORT_CREATE');
 const submittedAtUnixMs=props.inspectionTiming?.submittedAtUnixMs;
 const row={version:2,createdAt:Date.now(),mint:props.result.mint,props};
 if(Number.isFinite(submittedAtUnixMs)&&submittedAtUnixMs>0)row.firstRender={submittedAtUnixMs,claimedAt:null};
 await access(id,()=>({next:row}),true);notify(id);return id;
}
export async function saveFailedReport({requestedMint,failure},{id=crypto.randomUUID()}={}){
 const snapshot=initialReportFailure(requestedMint,failure);
 await access(id,()=>({next:{version:2,kind:'initial_inspection_failure',createdAt:Date.now(),mint:requestedMint,failure:snapshot}}),true);
 notify(id);return id;
}
export async function loadReport(id){
 if(!valid(id))return null;
 const s=activeSession(),row=await access(id);checkSession(s);
 if(row?.version!==2)return null;
 if(row.failure){
  const failure=projectInitialReportFailure(row.failure,row.mint);
  return failure?{reportFailure:failure}:null;
 }
 if(!row.mint||row.mint!==row.props?.result?.mint)return null;
 const {savedAssessmentAt:ignored,...props}=row.props;
 const at=row.updatedAt??row.createdAt;
 return {...props,...(Number.isSafeInteger(at)&&at>0&&at<=Date.now()+5000?{savedAssessmentAt:at}:{})};
}
export async function updateReport(id,props){
 await access(id,row=>{
  if(!props?.result?.mint||row?.version!==2||row.failure||row.mint!==props.result.mint)throw Error('REPORT_MINT_MISMATCH');
  return {next:{...row,updatedAt:Date.now(),props}};
 });
 notify(id);return true;
}
export async function reportAwaitingView(id){
 return valid(id)&&(await access(id))?.firstRender?.claimedAt===null;
}
export async function claimReportFirstRender(id){
 if(!valid(id))return {eligible:false};
 return access(id,row=>{
  const marker=row?.firstRender;
  if(row?.version!==2||row.failure||!row.mint||row.mint!==row.props?.result?.mint||marker?.claimedAt!==null||!Number.isFinite(marker.submittedAtUnixMs)||marker.submittedAtUnixMs<=0)return {result:{eligible:false}};
  return {next:{...row,firstRender:{...marker,claimedAt:Date.now()}},result:{eligible:true,submittedAtUnixMs:marker.submittedAtUnixMs}};
 });
}
