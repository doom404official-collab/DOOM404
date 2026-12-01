import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {collectPostScanReference,validatePostCaptureSet,readReferenceRpcResponse,REFERENCE_LIMITS} from '../../../tooling/glitch-qualification/independent-reference.mjs';
const mint='3'.repeat(32),creator='5'.repeat(32),account='6'.repeat(32),alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const sig=n=>'2'.repeat(84)+alphabet[Math.floor(n/58)%58]+alphabet[n%58];
const tx=(n,extra={})=>({version:'legacy',slot:100+n,blockTime:100+n,transaction:{signatures:[sig(n)],message:{accountKeys:[],instructions:[]}},meta:{err:null},...extra});
function pair(coldIds=[],warmIds=[]){const row=(phase,ids)=>({mint,phase,captured_at:phase==='cold'?'2026-11-29T00:00:00Z':'2026-11-29T00:00:01Z',observation:{mint,status:'investigation_completed',creator:{creator,events:ids.map(n=>({mint,creator,signature:sig(n)}))},creatorHistoryCheckpoint:{targetAddress:account}}});return {cold:row('cold',coldIds),warm:row('warm',warmIds)};}
const now=()=>Date.parse('2026-11-29T00:01:00Z'),empty=()=>({data:[],paginationToken:null});
test('cold/warm assertion union is sorted and deduplicated; discovery receipts avoid repeat requests',async()=>{
 const calls=[],p=pair([2,1,1],[3,2]);const r=await collectPostScanReference({mint,...p,now,rpc:async(method,params)=>{calls.push({method,params});return method==='getTransaction'?tx(3):params[0]===mint?{data:[tx(1)],paginationToken:null}:{data:[tx(2)],paginationToken:null};}});
 const v=r.reference.assertionVerification;assert.deepEqual(v.expectedSignatures,[sig(1),sig(2),sig(3)]);assert.equal(v.receipts.length,3);assert.equal(v.requestedCount,1);assert.equal(v.reusedCount,2);assert.equal(v.retrievedCount,1);assert.equal(v.complete,true);assert.equal(v.classificationPerformed,false);assert.equal(v.referenceScope,'assertion_selected_not_independent_discovery');assert.deepEqual(calls.map(x=>x.method),['getTransactionsForAddress','getTransactionsForAddress','getTransaction']);assert.equal(calls.at(-1).params[1].maxSupportedTransactionVersion,1);assert.equal(calls.at(-1).params[1].commitment,'finalized');assert.equal(v.receipts[2].transaction.transaction.signatures[0],sig(3));assert.ok(r.metrics.totalReferenceBytes<=REFERENCE_LIMITS.totalBytes);
});
test('collector stays within unchanged18call route budget and records every unfetched assertion',async()=>{
 const p=pair(Array.from({length:24},(_,i)=>i),[0,23]),calls=[];const r=await collectPostScanReference({mint,...p,now,rpc:async(method,params)=>{calls.push(method);if(method==='getTransactionsForAddress')return empty();return tx(Array.from({length:24},(_,i)=>i).find(n=>sig(n)===params[0]));}});
 const v=r.reference.assertionVerification;assert.equal(calls.length,18);assert.equal(r.metrics.requests,18);assert.equal(v.requestedCount,16);assert.equal(v.receipts.length,16);assert.equal(v.unfetched.length,8);assert.ok(v.unfetched.every(e=>e.reason==='reference_request_limit'));assert.equal(v.complete,false);
});
test('missing, failed, provider-error and mismatched transactions have distinct bounded reasons',async()=>{
 const p=pair([1,2,3,4],[]);const r=await collectPostScanReference({mint,...p,now,rpc:async(method,params)=>{if(method==='getTransactionsForAddress')return empty();if(params[0]===sig(1))return null;if(params[0]===sig(2))return tx(2,{meta:{err:{InstructionError:[0,'Custom']}}});if(params[0]===sig(3))throw Error('secret-provider-diagnostic');return tx(5);}});
 assert.deepEqual(r.reference.assertionVerification.unfetched.map(e=>e.reason),['transaction_unavailable','failed_transaction','reference_provider_unavailable','malformed_transaction']);assert.equal(r.reference.assertionVerification.complete,false);assert.ok(!JSON.stringify(r).includes('secret-provider-diagnostic'));
});
test('per-receipt and aggregate byte limits reject full receipts without producing truncated evidence',async()=>{
 const p=pair([1],[]),large=tx(1,{padding:'x'.repeat(5000)});
 const receipt=await collectPostScanReference({mint,...p,now,limits:{receiptBytes:1000},rpc:async method=>method==='getTransactionsForAddress'?empty():large});assert.equal(receipt.reference.assertionVerification.unfetched[0].reason,'receipt_byte_limit');assert.equal(receipt.reference.assertionVerification.receipts.length,0);
 const aggregate=await collectPostScanReference({mint,...p,now,limits:{totalBytes:9000},rpc:async method=>method==='getTransactionsForAddress'?empty():large});assert.equal(aggregate.reference.assertionVerification.unfetched[0].reason,'reference_total_byte_limit');assert.equal(aggregate.reference.assertionVerification.complete,false);assert.ok(aggregate.metrics.totalReferenceBytes<=9000);
});
test('duplicate discovery identities are suppressed and contradictory raw receipts cannot verify an assertion',async()=>{
 for(const conflict of [false,true]){const p=pair([1],[]),r=await collectPostScanReference({mint,...p,now,rpc:async(method,params)=>{assert.notEqual(method,'getTransaction');return params[0]===mint?{data:[tx(1),conflict?tx(1,{slot:999}):tx(1)],paginationToken:null}:empty();}});assert.equal(r.reference.originPage.data.length,1);assert.equal(r.reference.assertionVerification.complete,!conflict);if(conflict)assert.equal(r.reference.assertionVerification.unfetched[0].reason,'conflicting_discovery_receipts');}
});
test('malformed discovery page is diagnosed; assertion fetch completeness remains separately scoped',async()=>{
 const p=pair([1],[]),r=await collectPostScanReference({mint,...p,now,rpc:async(method,params)=>method==='getTransaction'?tx(1):params[0]===mint?{data:'not-a-page'}:empty()});assert.equal(r.reference.originPage,null);assert.equal(r.reference.failures[0].reason,'reference_json_invalid');assert.equal(r.reference.assertionVerification.complete,true);assert.equal(r.reference.assertionVerification.referenceScope,'assertion_selected_not_independent_discovery');
});
test('malformed or cross-token assertions make capture incomplete without probing their signature',async()=>{
 const p=pair([1],[]);p.warm.observation.creator.events=[{signature:'not-base58',mint,creator},{signature:sig(3),mint:'other',creator}];let txReads=0;const r=await collectPostScanReference({mint,...p,now,rpc:async method=>method==='getTransactionsForAddress'?empty():(txReads++,tx(1))});assert.equal(txReads,1);assert.equal(r.reference.assertionVerification.invalidAssertionCount,2);assert.equal(r.reference.assertionVerification.complete,false);
});
test('postcapture gate rejects missing/duplicate/wrong-mint/unfinished or reversed observations',()=>{
 const p=pair(),good=[p.cold,p.warm];assert.equal(validatePostCaptureSet({rows:good,selected:[mint],expected:1}).size,1);
 const variants=[good.slice(0,1),[p.cold,p.cold],[p.cold,{...p.warm,mint:'7'.repeat(32)}],[p.cold,{...p.warm,observation:{...p.warm.observation,status:'running'}}],[p.cold,{...p.warm,captured_at:'invalid'}],[p.cold,{...p.warm,captured_at:'2026-11-28T23:59:00Z'}],[p.cold,{...p.warm,observation:{...p.warm.observation,mint:'other'}}]];
 for(const rows of variants)assert.throws(()=>validatePostCaptureSet({rows,selected:[mint],expected:1}),/ALL_BLIND_RESULTS/);
});
test('no provider request executes when pair incomplete or collection precedes captures',async()=>{
 const p=pair();let calls=0;await assert.rejects(collectPostScanReference({mint,cold:p.cold,warm:null,now,rpc:async()=>calls++}),/ALL_BLIND_RESULTS/);await assert.rejects(collectPostScanReference({mint,...p,now:()=>Date.parse('2026-11-28'),rpc:async()=>calls++}),/ALL_BLIND_RESULTS/);assert.equal(calls,0);
});
test('transport rejects oversized/malformed JSON rather than retaining partial bytes',async()=>{
 await assert.rejects(readReferenceRpcResponse(new Response('x'.repeat(20)),{maxBytes:10}),/REFERENCE_RESPONSE_LIMIT/);await assert.rejects(readReferenceRpcResponse(new Response('{truncated')),/REFERENCE_JSON_INVALID/);await assert.rejects(readReferenceRpcResponse(Response.json({error:{message:'secret'}})),/REFERENCE_RPC_METHOD_UNAVAILABLE/);assert.equal(await readReferenceRpcResponse(Response.json({result:null})),null);
});
test('caller cannot increase limits and importing offline collector runs no live scan',async()=>{
 const p=pair();let calls=0;for(const limits of [{rpcCalls:19},{totalBytes:1000001},{receiptBytes:96001}])await assert.rejects(collectPostScanReference({mint,...p,now,limits,rpc:async()=>calls++}),/INVALID_REFERENCE_LIMIT/);assert.equal(calls,0);
 const source=fs.readFileSync(new URL('../../../tooling/glitch-qualification/independent-reference.mjs',import.meta.url),'utf8');assert.ok(!source.includes('boundedTokenInvestigation'));assert.ok(!source.includes('creatorSignedTransferBoundary'));assert.ok(source.includes("p_route:'token-investigation'"));assert.ok(source.includes('assertion_selected_not_independent_discovery'));
});

test('all selected tokens must have exactly one completed cold and warm capture before any collection',()=>{
 const a=pair(),other='7'.repeat(32),b=pair();for(const row of [b.cold,b.warm]){row.mint=other;row.observation.mint=other;}
 const selected=[mint,other],rows=[a.cold,a.warm,b.cold,b.warm];assert.equal(validatePostCaptureSet({rows,selected,expected:2}).size,2);
 assert.throws(()=>validatePostCaptureSet({rows:rows.slice(0,-1),selected,expected:2}),/ALL_BLIND_RESULTS/);assert.throws(()=>validatePostCaptureSet({rows:[a.cold,a.warm,b.cold,b.cold],selected,expected:2}),/ALL_BLIND_RESULTS/);
});

test('offline minute scheduling waits before lease planning and never exceeds30 own attempts in a UTC minute',async()=>{
 const {createReferenceMinuteScheduler,plannedReferenceCalls}=await import('../../../tooling/glitch-qualification/independent-reference.mjs');let clock=Date.parse('2026-11-29T00:00:00Z');const waits=[],scheduler=createReferenceMinuteScheduler({now:()=>clock,sleep:async ms=>{assert.ok(ms>0&&ms<=1000);waits.push(ms);clock+=ms;}});
 assert.equal(plannedReferenceCalls(pair([1,1],[2])),4);assert.equal(plannedReferenceCalls(pair(Array.from({length:30},(_,i)=>i),[])),18);
 const records=[];for(let mintIndex=0;mintIndex<4;mintIndex++){const plan=await scheduler.beforeAdmission(18);if(mintIndex>0)assert.equal(plan.waitedMs,60000);for(let n=0;n<18;n++)records.push(scheduler.recordAttempt());}
 assert.equal(records.length,72);assert.ok(scheduler.snapshot().every(x=>x.attempts<=30));assert.equal(new Set(records.map(r=>r.minute)).size,4);assert.equal(waits.length,180);
 // Cross-minute request duration is tracked at actual attempt start, not an
 // average inter-mint delay or a stale upfront count.
 clock+=59000;for(let n=0;n<12;n++)scheduler.recordAttempt();clock+=1000;const next=await scheduler.beforeAdmission(18);assert.equal(next.waitedMs,0);for(let n=0;n<18;n++)scheduler.recordAttempt();assert.ok(scheduler.snapshot().every(x=>x.attempts<=30));
});
test('local minute accounting fails closed if an unexpected extra request exceeds its planned headroom',async()=>{
 const {createReferenceMinuteScheduler}=await import('../../../tooling/glitch-qualification/independent-reference.mjs');const scheduler=createReferenceMinuteScheduler({now:()=>60000});for(let n=0;n<30;n++)scheduler.recordAttempt();assert.throws(()=>scheduler.recordAttempt(),/REFERENCE_LOCAL_MINUTE_LIMIT/);assert.equal(scheduler.snapshot()[0].attempts,30);await assert.rejects(scheduler.beforeAdmission(19),/INVALID_REFERENCE_PLAN/);assert.throws(()=>createReferenceMinuteScheduler({minuteLimit:31}),/INVALID_REFERENCE_MINUTE_LIMIT/);
});

test('CLI transport binds the JSON-RPC response identity before retaining provider evidence',async()=>{
 assert.equal(await readReferenceRpcResponse(Response.json({jsonrpc:'2.0',id:7,result:null}),{expectedId:7}),null);await assert.rejects(readReferenceRpcResponse(Response.json({jsonrpc:'2.0',id:8,result:tx(1)}),{expectedId:7}),/REFERENCE_JSON_INVALID/);await assert.rejects(readReferenceRpcResponse(Response.json({id:7,result:tx(1)}),{expectedId:7}),/REFERENCE_JSON_INVALID/);
});
