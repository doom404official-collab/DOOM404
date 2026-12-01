import test from 'node:test';
import assert from 'node:assert/strict';
import {saveReport,saveFailedReport,loadReport,claimReportFirstRender,updateReport,subscribeReportCommits} from '../lib/completedReport.mjs';
import {initialReportFailureMessage} from '../lib/initialReportFailure.mjs';
function database(){const rows=new Map();globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={close(){},transaction(){const tx={objectStore(){return {add(value,id){if(rows.has(id)){queueMicrotask(()=>{tx.error=Error('ConstraintError');tx.onerror?.();});return;}rows.set(id,structuredClone(value));queueMicrotask(()=>tx.oncomplete());},put(value,id){rows.set(id,structuredClone(value));queueMicrotask(()=>tx.oncomplete());},get(id){const request={};queueMicrotask(()=>{request.result=rows.get(id);request.onsuccess();queueMicrotask(()=>tx.oncomplete?.());});return request;}};}};return tx;}};r.onsuccess();});return r;}};return rows;}
test('completed reports isolate sequential mints and reload without fetch',async()=>{
 database();let fetches=0;globalThis.fetch=()=>{fetches++;throw Error('Unexpected provider request');};
 const a=await saveReport({result:{mint:'A'},workerEvidence:{risk:'critical'}}),b=await saveReport({result:{mint:'B'}});
 assert.notEqual(a,b);assert.equal((await loadReport(a)).result.mint,'A');assert.equal((await loadReport(b)).result.mint,'B');assert.equal((await loadReport(a)).workerEvidence.risk,'critical');assert.equal(fetches,0);
});
test('missing, malformed and mismatched saved report identities fail closed',async()=>{
 const rows=database();assert.equal(await loadReport('../A'),null);const id=crypto.randomUUID();assert.equal(await loadReport(id),null);rows.set(id,{version:1,mint:'A',props:{result:{mint:'B'}}});assert.equal(await loadReport(id),null);
});
test('progressive updates retain report identity and reject cross-token replacement',async()=>{
 const {updateReport}=await import('../lib/completedReport.mjs');database();
 const id=await saveReport({result:{mint:'A'},evidenceRevision:1,investigationProgress:{stage:'deep_in_progress'}});
 await updateReport(id,{result:{mint:'A'},evidenceRevision:2,workerEvidence:{history:'bounded'},investigationProgress:{stage:'bounded_complete'}});
 assert.equal((await loadReport(id)).evidenceRevision,2);assert.equal((await loadReport(id)).workerEvidence.history,'bounded');
 await assert.rejects(updateReport(id,{result:{mint:'B'}}),/MINT_MISMATCH/);assert.equal((await loadReport(id)).result.mint,'A');
});

test('one-time first render eligibility survives progressive updates and excludes reopens and legacy records',async()=>{
 const rows=database(),submittedAtUnixMs=1234567;
 const props={result:{mint:'A'},inspectionTiming:{submittedAtUnixMs},investigationProgress:{stage:'bounded_complete'}};
 const id=await saveReport(props);assert.deepEqual(await claimReportFirstRender(id),{eligible:true,submittedAtUnixMs});
 await updateReport(id,{...props,inspectionTiming:{submittedAtUnixMs:9999999}});
 assert.deepEqual(await claimReportFirstRender(id),{eligible:false});assert.equal(rows.get(id).firstRender.submittedAtUnixMs,submittedAtUnixMs);
 const legacy=await saveReport({result:{mint:'B'}});assert.deepEqual(await claimReportFirstRender(legacy),{eligible:false});
 const missing=crypto.randomUUID();assert.deepEqual(await claimReportFirstRender(missing),{eligible:false});
 rows.set(missing,{version:1,mint:'A',props:{result:{mint:'B'}},firstRender:{version:1,submittedAtUnixMs,claimedAt:null}});assert.deepEqual(await claimReportFirstRender(missing),{eligible:false});
});

test('preallocated report ID uses create-only storage and cannot overwrite prior evidence',async()=>{database();const id=crypto.randomUUID();await saveReport({result:{mint:'A'},evidenceRevision:1},{id});await assert.rejects(saveReport({result:{mint:'B'}},{id}),/ConstraintError/);assert.equal((await loadReport(id)).result.mint,'A');await assert.rejects(saveReport({result:{mint:'A'}},{id:'invalid'}),/INVALID_REPORT_CREATE/);});
test('commit invalidations contain identity only and publish after successful transactions',async()=>{database();const original=globalThis.BroadcastChannel,messages=[];globalThis.BroadcastChannel=class{constructor(name){this.name=name;}postMessage(message){messages.push(structuredClone(message));}close(){}};try{const id=crypto.randomUUID();await saveReport({result:{mint:'A'},evidenceRevision:1,privateEvidence:'must-not-broadcast'},{id});assert.deepEqual(messages,[{type:'report_committed',id,mint:'A',evidenceRevision:1}]);assert.equal((await loadReport(id)).evidenceRevision,1);await updateReport(id,{result:{mint:'A'},evidenceRevision:2});assert.equal(messages.at(-1).evidenceRevision,2);await assert.rejects(updateReport(id,{result:{mint:'B'},evidenceRevision:3}));await assert.rejects(saveReport({result:{mint:'B'}},{id}));assert.equal(messages.length,2);assert.equal(JSON.stringify(messages).includes('must-not-broadcast'),false);}finally{globalThis.BroadcastChannel=original;}});
test('commit subscription filters unrelated identities and closes on cancellation; unsupported channel falls back',()=>{const original=globalThis.BroadcastChannel,channels=[];globalThis.BroadcastChannel=class{constructor(){channels.push(this);}close(){this.closed=true;}};try{const id=crypto.randomUUID(),seen=[],stop=subscribeReportCommits(id,data=>seen.push(data)),c=channels[0];for(const data of [{type:'wrong',id,mint:'A',evidenceRevision:1},{type:'report_committed',id:crypto.randomUUID(),mint:'A',evidenceRevision:1},{type:'report_committed',id,mint:'A',evidenceRevision:-1}])c.onmessage({data});assert.equal(seen.length,0);c.onmessage({data:{type:'report_committed',id,mint:'A',evidenceRevision:2,evidence:{forged:true}}});assert.deepEqual(seen,[{id,mint:'A',evidenceRevision:2}]);stop();assert.equal(c.closed,true);globalThis.BroadcastChannel=undefined;assert.doesNotThrow(()=>subscribeReportCommits(id,()=>{})());}finally{globalThis.BroadcastChannel=original;}});
test('no notification is emitted until the IndexedDB transaction actually commits',async()=>{const original=globalThis.BroadcastChannel,messages=[];let transaction;globalThis.BroadcastChannel=class{postMessage(data){messages.push(data);}close(){}};globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={close(){},transaction(){transaction={objectStore(){return {add(){}};}};return transaction;}};r.onsuccess();});return r;}};try{const saving=saveReport({result:{mint:'A'},evidenceRevision:1},{id:crypto.randomUUID()});await new Promise(resolve=>setImmediate(resolve));assert.ok(transaction);assert.equal(messages.length,0);transaction.oncomplete();await saving;assert.equal(messages.length,1);}finally{globalThis.BroadcastChannel=original;}});

test('saved assessment clock comes from committed row metadata and survives aging without changing live evidence',async()=>{const rows=database(),original=Date.now;let now=Date.parse('2026-11-29T12:00:00Z');Date.now=()=>now;try{const id=await saveReport({result:{mint:'A'},savedAssessmentAt:1});assert.equal((await loadReport(id)).savedAssessmentAt,now);now+=1000;await updateReport(id,{result:{mint:'A'},savedAssessmentAt:1});const committed=now;now+=86400000;assert.equal((await loadReport(id)).savedAssessmentAt,committed);assert.equal(rows.get(id).props.savedAssessmentAt,1);rows.get(id).updatedAt=now+60000;assert.equal((await loadReport(id)).savedAssessmentAt,undefined);}finally{Date.now=original;}});

for(const [name,failure,outcome]of [
 ['rejected initial mint',{code:'NOT_A_SUPPORTED_TOKEN_MINT',status:422},'rejected'],
 ['provider unavailable',{code:'CURRENT_MINT_UNAVAILABLE',status:503},'unavailable'],
 ['admission denied',{code:'RATE_LIMIT',status:429,retryAfterSeconds:120},'denied'],
 ['cancelled attempt',{name:'AbortError',code:'SCAN_CANCELLED'},'cancelled'],
])test('failed report persists '+name+' without creating an assessment or making requests',async()=>{
 const rows=database(),requestedMint='1'.repeat(32),id=crypto.randomUUID(),originalFetch=globalThis.fetch;let fetches=0;
 globalThis.fetch=()=>{fetches++;throw Error('Unexpected admission/provider request');};
 try{await saveFailedReport({requestedMint,failure},{id});const saved=await loadReport(id),reopened=await loadReport(id);assert.deepEqual(saved,reopened);assert.equal(saved.reportFailure.requestedMint,requestedMint);assert.equal(saved.reportFailure.outcome,outcome);assert.equal(saved.result,undefined);assert.equal(saved.riskScore,undefined);assert.equal(saved.coveragePct,undefined);assert.equal(saved.inspectionTiming,undefined);assert.equal(rows.get(id).kind,'initial_inspection_failure');assert.equal(rows.get(id).firstRender,undefined);assert.deepEqual(await claimReportFirstRender(id),{eligible:false});assert.match(initialReportFailureMessage(saved.reportFailure),/No token assessment was completed|Evidence remains Unknown/);assert.equal(fetches,0);}finally{globalThis.fetch=originalFetch;}
});

test('failure handoff is create-only and cannot overwrite healthy reports or become a successful timing sample',async()=>{
 const rows=database(),mint='1'.repeat(32),id=await saveReport({result:{mint},evidenceRevision:7});await assert.rejects(saveFailedReport({requestedMint:mint,failure:{status:503}},{id}),/ConstraintError/);assert.equal((await loadReport(id)).evidenceRevision,7);
 const failed=await saveFailedReport({requestedMint:mint,failure:{status:503}});await assert.rejects(updateReport(failed,{result:{mint},evidenceRevision:99}),/MINT_MISMATCH/);assert.equal((await loadReport(failed)).reportFailure.outcome,'unavailable');
 rows.get(failed).props={result:{mint}};rows.get(failed).firstRender={version:1,submittedAtUnixMs:123,claimedAt:null};assert.deepEqual(await claimReportFirstRender(failed),{eligible:false});assert.equal((await loadReport(failed)).result,undefined);
});

test('malformed or cross-address failed snapshots fail closed and arbitrary error text never persists',async()=>{
 const rows=database(),mint='1'.repeat(32),id=await saveFailedReport({requestedMint:mint,failure:{code:'UNTRUSTED_PROVIDER_TEXT',status:503,message:'secret endpoint',riskScore:0,coveragePct:100}}),raw=rows.get(id);
 assert.equal(JSON.stringify(raw).includes('secret endpoint'),false);assert.equal(JSON.stringify(raw).includes('riskScore'),false);assert.equal(raw.failure.code,null);raw.failure.requestedMint='7'.repeat(32);assert.equal(await loadReport(id),null);raw.failure.requestedMint=mint;raw.failure.outcome='rejected';assert.equal(await loadReport(id),null);
});

test('failure notifications invalidate only after a durable commit and never broadcast error payloads',async()=>{
 database();const original=globalThis.BroadcastChannel,messages=[];globalThis.BroadcastChannel=class{postMessage(m){messages.push(m);}close(){}};
 try{const mint='1'.repeat(32),id=await saveFailedReport({requestedMint:mint,failure:{code:'RATE_LIMIT',status:429,retryAfterSeconds:120,message:'must not broadcast'}});assert.deepEqual(messages,[{type:'report_committed',id,mint,evidenceRevision:null}]);assert.equal(messages[0].failure,undefined);}finally{globalThis.BroadcastChannel=original;}
});

test('stalled failure writes and saved reads terminate without retrying uncertain storage outcomes',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});let calls=0,transaction,aborted=0;const original=globalThis.indexedDB;
 globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={close(){},transaction(){transaction={objectStore(){return{add(){calls++;},get(){calls++;return {};}};},abort(){aborted++;transaction.onabort?.();}};return transaction;}};r.onsuccess();});return r;}};
 try{const id=crypto.randomUUID(),saving=saveFailedReport({requestedMint:'1'.repeat(32),failure:{status:503}},{id});const rejected=assert.rejects(saving,/REPORT_STORAGE_TIMEOUT/);await new Promise(resolve=>setImmediate(resolve));t.mock.timers.tick(5000);await rejected;assert.equal(calls,1);assert.equal(aborted,1);transaction.oncomplete();
 const loading=loadReport(id),failed=assert.rejects(loading,/REPORT_STORAGE_ABORTED|REPORT_STORAGE_TIMEOUT/);await new Promise(resolve=>setImmediate(resolve));t.mock.timers.tick(5000);await failed;assert.equal(calls,2);assert.equal(aborted,2);
 }finally{globalThis.indexedDB=original;}
});
