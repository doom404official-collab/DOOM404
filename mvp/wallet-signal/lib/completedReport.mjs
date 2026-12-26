import {initialReportFailure,projectInitialReportFailure} from './initialReportFailure.mjs';
const DB='glitch-completed-reports';
function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);const timer=setTimeout(()=>reject(Error('REPORT_STORAGE_TIMEOUT')),5000);r.onblocked=()=>{clearTimeout(timer);reject(Error('REPORT_STORAGE_BLOCKED'));};r.onupgradeneeded=()=>r.result.createObjectStore('reports');r.onsuccess=()=>{clearTimeout(timer);resolve(r.result);};r.onerror=()=>{clearTimeout(timer);reject(r.error);};});}
const reportId=id=>typeof id==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(id);
function notifyCommitted(id,props,mint=props?.result?.mint){
 if(typeof BroadcastChannel==='undefined')return;let channel;try{channel=new BroadcastChannel('glitch-report-commits-v1');channel.postMessage({type:'report_committed',id,mint,evidenceRevision:Number.isSafeInteger(props?.evidenceRevision)?props.evidenceRevision:null});}catch{}finally{channel?.close();}
}
/** Invalidation only: consumers must reload the committed IndexedDB record. */
export function subscribeReportCommits(id,onCommit){
 if(!reportId(id)||typeof onCommit!=='function'||typeof BroadcastChannel==='undefined')return()=>{};let channel;try{channel=new BroadcastChannel('glitch-report-commits-v1');channel.onmessage=event=>{const data=event.data;if(data?.type==='report_committed'&&data.id===id&&typeof data.mint==='string'&&data.mint.length<=44&&(data.evidenceRevision===null||Number.isSafeInteger(data.evidenceRevision)&&data.evidenceRevision>=0))onCommit({id:data.id,mint:data.mint,evidenceRevision:data.evidenceRevision});};}catch{}return()=>channel?.close();
}
// window.open with noopener can return null even on success. Only use
// the same-browser, committed first-render marker to decide on inline display.
export async function reportAwaitingView(id){
 if(!reportId(id))return false;
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('reports'),r=tx.objectStore('reports').get(id);
  r.onsuccess=()=>resolve(r.result?.version===1&&r.result.firstRender?.claimedAt===null);
  tx.onabort=tx.onerror=()=>reject(tx.error||Error('REPORT_READ_ABORTED'));
 });}finally{db.close();}
}
function guardWrite(tx,resolve,reject){
 const timer=setTimeout(()=>{try{tx.abort();}catch{}reject(Error('REPORT_STORAGE_TIMEOUT'));},5000);
 tx.oncomplete=()=>{clearTimeout(timer);resolve();};
 tx.onerror=tx.onabort=()=>{clearTimeout(timer);reject(tx.error||Error('REPORT_STORAGE_ABORTED'));};
}
export async function saveReport(props,{id=crypto.randomUUID()}={}){
 if(!reportId(id)||!props?.result?.mint)throw Error('INVALID_REPORT_CREATE');const db=await open();
 try{await new Promise((resolve,reject)=>{const tx=db.transaction('reports','readwrite');tx.objectStore('reports').add({version:1,createdAt:Date.now(),mint:props.result.mint,props,...(Number.isFinite(props.inspectionTiming?.submittedAtUnixMs)&&props.inspectionTiming.submittedAtUnixMs>0?{firstRender:{version:1,submittedAtUnixMs:props.inspectionTiming.submittedAtUnixMs,claimedAt:null}}:{})},id);guardWrite(tx,resolve,reject);});notifyCommitted(id,props);return id;}finally{db.close();}
}
export async function loadReport(id){
 if(!/^[a-f0-9-]{36}$/.test(id))return null;
 const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('reports'),r=tx.objectStore('reports').get(id);const timer=setTimeout(()=>{try{tx.abort?.();}catch{}reject(Error('REPORT_STORAGE_TIMEOUT'));},5000),done=value=>{clearTimeout(timer);resolve(value);},failed=error=>{clearTimeout(timer);reject(error);};r.onsuccess=()=>{const v=r.result;if(v?.version===1&&v.kind==='initial_inspection_failure'){const failure=projectInitialReportFailure(v.failure,v.mint);done(failure?{reportFailure:failure}:null);return;}if(v?.version!==1||v.mint!==v.props?.result?.mint){done(null);return;}const {savedAssessmentAt:ignored,...props}=v.props;const at=v.updatedAt??v.createdAt;done({...props,...(Number.isSafeInteger(at)&&at>0&&at<=Date.now()+5000?{savedAssessmentAt:at}:{})});};r.onerror=()=>failed(r.error);tx.onabort=()=>failed(tx.error||Error('REPORT_STORAGE_ABORTED'));});}finally{db.close();}
}
/** Deliver terminal initial failures to the already opened report ID. Create
 * only: an uncertain or previously committed assessment can never be replaced. */
export async function saveFailedReport({requestedMint,failure},{id=crypto.randomUUID()}={}){
 if(!reportId(id))throw Error('INVALID_FAILED_REPORT_CREATE');const snapshot=initialReportFailure(requestedMint,failure),db=await open();
 try{await new Promise((resolve,reject)=>{const tx=db.transaction('reports','readwrite');let timedOut=false;const timer=setTimeout(()=>{timedOut=true;try{tx.abort?.();}catch{}reject(Error('REPORT_STORAGE_TIMEOUT'));},5000),failed=()=>{clearTimeout(timer);reject(timedOut?Error('REPORT_STORAGE_TIMEOUT'):tx.error||Error('FAILED_REPORT_SAVE_UNCONFIRMED'));};tx.objectStore('reports').add({version:1,kind:'initial_inspection_failure',createdAt:Date.now(),mint:requestedMint,failure:snapshot},id);tx.oncomplete=()=>{clearTimeout(timer);if(!timedOut)resolve();};tx.onerror=failed;tx.onabort=failed;});notifyCommitted(id,null,requestedMint);return id;}finally{db.close();}
}
/** Replace one mint-bound saved snapshot as bounded investigation progresses.
 * The identity read and update share a transaction; another token can never be
 * written over an existing report, even after cancellation or a late response. */
export async function updateReport(id,props){
 if(!/^[a-f0-9-]{36}$/.test(id)||!props?.result?.mint)throw Error('INVALID_REPORT_UPDATE');
 const db=await open();try{const result=await new Promise((resolve,reject)=>{
  const tx=db.transaction('reports','readwrite'),store=tx.objectStore('reports'),r=store.get(id);let written=false;
  r.onsuccess=()=>{const previous=r.result;if(previous?.version!==1||previous.kind==='initial_inspection_failure'||previous.mint!==props.result.mint||previous.props?.result?.mint!==props.result.mint){reject(Error('REPORT_MINT_MISMATCH'));return;}
   store.put({...previous,updatedAt:Date.now(),props},id);written=true;};
  r.onerror=()=>reject(r.error);guardWrite(tx,()=>written?resolve(true):reject(Error('REPORT_UPDATE_UNCONFIRMED')),reject);
 });notifyCommitted(id,props);return result;}finally{db.close();}
}

/** One first-view measurement per newly created report. This claim lives outside
 * progressive props, and the read/write transaction serializes concurrent tabs.
 * Legacy records and reloads remain readable but cannot become live samples. */
export async function claimReportFirstRender(id){
 if(!/^[a-f0-9-]{36}$/.test(id))return {eligible:false};
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('reports','readwrite'),store=tx.objectStore('reports'),r=store.get(id);let claim={eligible:false};
  r.onsuccess=()=>{const row=r.result,marker=row?.firstRender;
   if(row?.version!==1||row.kind==='initial_inspection_failure'||row.mint!==row.props?.result?.mint||marker?.version!==1||marker.claimedAt!==null||!Number.isFinite(marker.submittedAtUnixMs)||marker.submittedAtUnixMs<=0)return;
   store.put({...row,firstRender:{...marker,claimedAt:Date.now()}},id);claim={eligible:true,submittedAtUnixMs:marker.submittedAtUnixMs};
  };
  r.onerror=()=>reject(r.error);tx.oncomplete=()=>resolve(claim);tx.onerror=tx.onabort=()=>reject(tx.error||Error('REPORT_STORAGE_ABORTED'));
 });}finally{db.close();}
}
