import test from 'node:test';
import assert from 'node:assert/strict';
import {saveReport,loadReport,claimReportFirstRender,updateReport,subscribeReportCommits} from '../lib/completedReport.mjs';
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
