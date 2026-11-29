import test from 'node:test';
import assert from 'node:assert/strict';
import {saveReport,loadReport,claimReportFirstRender,updateReport} from '../lib/completedReport.mjs';
function database(){const rows=new Map();globalThis.indexedDB={open(){const r={};queueMicrotask(()=>{r.result={close(){},transaction(){const tx={objectStore(){return {put(value,id){rows.set(id,structuredClone(value));queueMicrotask(()=>tx.oncomplete());},get(id){const request={};queueMicrotask(()=>{request.result=rows.get(id);request.onsuccess();queueMicrotask(()=>tx.oncomplete?.());});return request;}};}};return tx;}};r.onsuccess();});return r;}};return rows;}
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
