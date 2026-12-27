import test from 'node:test';import assert from 'node:assert/strict';
import {runStagedTokenScan} from '../lib/stagedTokenScan.mjs';
import {parseServerTiming,scanRequestTiming,reportRenderTiming} from '../lib/scanTiming.mjs';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const result={mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,supplyRaw:'1000'};
const concentration={mint,sampledWalletObservation:{version:2,atomicSubset:true,eligibleWallets:1,observedAt:new Date().toISOString(),supplyRaw:'1000',wallets:[{wallet:'wallet',amountRaw:'10'}],observedSharePct:1,largestSharePct:1,contextSlots:{mint:1,sampledAccounts:1}}};
function adapter(overrides={}){const calls=[];return {calls,read:async path=>{calls.push(path);const route=path.split('?')[0];if(Object.hasOwn(overrides,route))return typeof overrides[route]==='function'?overrides[route](path):overrides[route];if(route==='/api/token-current')return result;if(route==='/api/token-concentration')return concentration;if(route==='/api/token-liquidity')return {mint,pools:[{pairAddress:'pool'}]};if(route==='/api/current-liquidity')return {mint,observation:{mint,version:2,executableDepth:{verified:true}}};if(route==='/api/token-investigation')return {mint,status:'investigation_completed',creator:{creator:'creator'}};if(route==='/api/current-creator')return {version:2,mint,creator:'creator',status:'verified_current_wallet'};return {mint};}};}
test('current investigations start together and initial report is not gated by history',async()=>{
 const held=deferred(),initial=deferred(),a=adapter({'/api/token-investigation':()=>held.promise}),updates=[];
 const run=runStagedTokenScan({mint,read:a.read,onInitial:s=>{initial.resolve(s);},onUpdate:s=>updates.push(s)});
 const first=await initial.promise;
 assert.equal(first.result.mint,mint);assert.ok(first.investigationProgress.pending.length>0);assert.ok(first.investigationProgress.pending.includes('bounded_history'));
 await new Promise(r=>setImmediate(r));assert.ok(a.calls.some(p=>p.startsWith('/api/token-investigation')));
 assert.ok(a.calls.some(p=>p.startsWith('/api/current-liquidity')),'independent current liquidity still executes');
 held.resolve({mint,status:'investigation_completed',creator:{creator:'creator'}});const final=await run;
 assert.equal(final.investigationProgress.stage,'bounded_complete');assert.equal(final.investigationProgress.historyComplete,false);
 assert.ok(final.inspectionTiming.boundedReportMs>=first.inspectionTiming.initialReportMs);
 assert.equal(a.calls.filter(p=>p.startsWith('/api/current-creator')).length,1,'same fresh current creator is reused');
 assert.equal(a.calls.filter(p=>p.includes('extend=1')).length,1);
});
test('a verified critical mint publishes before a slow holder/history dependency',async()=>{
 const holders=deferred(),initial=deferred();
 // Mint authority is high, not critical; use verified freeze control only doesn't
 // manufacture a critical. A Token-2022 permanent delegate has an explicit proof.
 const ext={mint,verified:true,observedAt:new Date().toISOString(),configuration:{version:2,slot:1,commitment:'finalized',mintAuthority:null,freezeAuthority:null,permissions:{delegate:'6RKsroTt2NgJvyUyhUcKqANrpHwDw6eE52X9TMBsQ7WC'},unknownExtensions:[],extensionTypes:['permanentDelegate'],scope:'mint'},transferFee:{status:'not_observed'}};
 const b=adapter({'/api/token-current':{...result,tokenProgram:'spl-token-2022',currentExtensions:ext},'/api/token-concentration':()=>holders.promise});
 const run=runStagedTokenScan({mint,read:b.read,onInitial:s=>initial.resolve(s)});const first=await initial.promise;
 assert.equal(first.investigationProgress.decisionReady,true);assert.equal(first.concentration,null);
 holders.resolve(concentration);await run;
});
test('missing dynamic liquidity is never relabelled decision ready',async()=>{
 const a=adapter({'/api/token-liquidity':{mint,pools:[]},'/api/current-liquidity':{mint,status:'quote_unavailable',poolIdentityObservations:[]}});const final=await runStagedTokenScan({mint,read:a.read});
 assert.equal(final.currentLiquidity,null);assert.equal(final.investigationProgress.decisionReady,false);assert.equal(final.inspectionTiming.decisionReadyMs,undefined);
});
test('provider failures remain explicit and do not erase verified mint data',async()=>{
 const a=adapter({'/api/token-concentration':()=>{throw Error('provider unavailable');}});const final=await runStagedTokenScan({mint,read:a.read,initialBudgetMs:5});
 assert.equal(final.result.mint,mint);assert.ok(final.investigationProgress.unavailable.includes('holder_classification'));assert.equal(final.concentration,null);
});
test('abort prevents later cross-token evidence publication',async()=>{
 const late=deferred(),a=adapter({'/api/token-current':()=>late.promise}),controller=new AbortController(),updates=[];
 const run=runStagedTokenScan({mint,read:a.read,signal:controller.signal,onUpdate:s=>updates.push(s)});controller.abort();late.resolve(result);await assert.rejects(run,{name:'AbortError'});
 assert.equal(updates.some(s=>s.result),false);
});
test('timing trace sanitizes route and server labels and never records URL credentials',()=>{
 assert.deepEqual(parseServerTiming('admission;dur=8.25,provider;dur=14;desc="rpc"'),[{name:'admission',durationMs:8.25},{name:'provider',durationMs:14,description:'rpc'}]);
 assert.deepEqual(parseServerTiming('https://secret.example/key;dur=2,query;dur=-1'),[]);
 const r=scanRequestTiming({path:'/api/token-current?mint=private',startedAt:1,headersAt:5,finishedAt:9,response:new Response('{}',{headers:{'Server-Timing':'db;dur=3','X-Glitch-Admission-Cache':'HIT'}})});
 assert.equal(r.route,'/api/token-current');assert.equal(r.totalMs,8);assert.equal(r.cache,'durable_hit');assert.doesNotMatch(JSON.stringify(r),/private/);
});

test('malformed or stale holder observations cannot declare decision-ready evidence',async()=>{
 for(const sample of [{...concentration.sampledWalletObservation,wallets:[]},{...concentration.sampledWalletObservation,observedAt:'2020-01-01T00:00:00Z'}]){
  const a=adapter({'/api/token-concentration':{mint,sampledWalletObservation:sample}}),r=await runStagedTokenScan({mint,read:a.read,initialBudgetMs:1});assert.equal(r.investigationProgress.decisionReady,false);assert.equal(r.inspectionTiming.decisionReadyMs,undefined);
 }
});
test('hung transports terminate at the total pipeline deadline without late publication',async()=>{
 const a=adapter({'/api/token-investigation':()=>new Promise(()=>{})});let initial=false;
 const started=Date.now();await assert.rejects(runStagedTokenScan({mint,read:a.read,completionBudgetMs:30,onInitial:()=>{initial=true;}}),{name:'AbortError'});assert.equal(initial,true);assert.ok(Date.now()-started<1000);
});
test('initial and deep sources fit three slots within the unchanged eight-lease client ceiling',async()=>{
 const {createScanReadScheduler}=await import('../lib/scanReadScheduler.mjs');let active=0,max=0;const held=[];
 const read=createScanReadScheduler({read:async path=>{active++;max=Math.max(max,active);await new Promise(r=>held.push(r));active--;return path;}});
 const work=Array.from({length:12},(_,i)=>read('/api/source-'+i));await new Promise(r=>setImmediate(r));assert.equal(max,3);
 for(let i=0;i<3;i++){for(const done of held.splice(0))done();await new Promise(r=>setImmediate(r));}
 for(const done of held.splice(0))done();await Promise.all(work);assert.equal(max,3);
});

test('fatal mint admission failure preserves quota code and retry window without publishing an assessment',async()=>{const failure=Object.assign(Error('unavailable'),{code:'RATE_LIMIT',status:429,retryAfterSeconds:120});let published=0;await assert.rejects(runStagedTokenScan({mint:'test',read:async path=>{if(path.startsWith('/api/token-current'))throw failure;return{mint:'test'};},onInitial:()=>published++}),e=>e===failure&&e.code==='RATE_LIMIT'&&e.retryAfterSeconds===120);assert.equal(published,0);});

test('failed historical investigation cannot be marked complete merely because its request settled',async()=>{
 for(const failure of [{mint,status:'evidence_unavailable',reason:'provider_unavailable'},()=>{throw Object.assign(Error('provider unavailable'),{code:'PROVIDER_UNAVAILABLE'});}]){
  const a=adapter({'/api/token-investigation':failure});const final=await runStagedTokenScan({mint,read:a.read});
  assert.equal(final.investigationProgress.stage,'bounded_stopped');assert.equal(final.investigationProgress.state,'interrupted');assert.equal(final.investigationProgress.provisional,false);
 }
});
test('a failed current evidence provider is retained as interruption after historical work settles',async()=>{
 const a=adapter({'/api/token-concentration':()=>{throw Object.assign(Error('RPC unavailable'),{code:'PROVIDER_UNAVAILABLE'});}});
 const final=await runStagedTokenScan({mint,read:a.read});
 assert.equal(final.investigationProgress.state,'interrupted');
 assert.ok(final.investigationProgress.failures.some(f=>f.stage==='holder_classification'&&f.reason==='PROVIDER_UNAVAILABLE'));
});

test('bounded history overlaps slow initial sources and report persistence after mint verification',async()=>{
 const mintGate=deferred(),holderGate=deferred(),saveGate=deferred(),historyStarted=deferred(),initial=deferred();
 const a=adapter({'/api/token-current':()=>mintGate.promise,'/api/token-concentration':()=>holderGate.promise,'/api/token-investigation':()=>{historyStarted.resolve();return {mint,status:'investigation_completed'};}});
 const run=runStagedTokenScan({mint,read:a.read,initialBudgetMs:10,onInitial:()=>{initial.resolve();return saveGate.promise;}});
 await new Promise(r=>setImmediate(r));assert.equal(a.calls.some(p=>p.startsWith('/api/token-investigation')),false,'mint identity must be verified first');
 mintGate.resolve(result);await historyStarted.promise;await initial.promise;
 assert.equal(a.calls.filter(p=>p.startsWith('/api/token-investigation')).length,1);
 saveGate.resolve();holderGate.resolve(concentration);await run;
});
test('cross-tab render timing excludes reopened reports, interrupted runs and invalid clock ranges',()=>{
 const base={submittedAtUnixMs:1000000,renderedAtUnixMs:1004500,initialReportRenderedMs:800,stage:'bounded_complete',eligibleFirstRender:true};
 const live=reportRenderTiming(base);assert.equal(live.totalEndToEndMs,4500);assert.equal(live.initialReportRenderedMs,800);assert.equal(live.scope,'live_scan_report_render');
 assert.equal(reportRenderTiming({...base,eligibleFirstRender:false}).totalEndToEndMs,undefined);
 assert.equal(reportRenderTiming({...base,stage:'bounded_stopped'}).totalEndToEndMs,undefined);
 for(const bad of [{submittedAtUnixMs:null},{renderedAtUnixMs:999999},{renderedAtUnixMs:1120001}])assert.equal(reportRenderTiming({...base,...bad}),null);
 assert.doesNotMatch(JSON.stringify(live),/mint|http|signature/);
});
test('report persistence failure drains early history rejection and prevents late updates',{timeout:2000},async()=>{
 const history=deferred(),started=deferred(),a=adapter({'/api/token-investigation':()=>{started.resolve();return history.promise;}}),updates=[];
 const failure=Error('report storage unavailable');
 await assert.rejects(runStagedTokenScan({mint,read:a.read,onUpdate:s=>updates.push(s),onInitial:async()=>{await started.promise;throw failure;}}),e=>e===failure);
 const count=updates.length;history.reject(Object.assign(Error('late abort'),{name:'AbortError'}));await new Promise(r=>setImmediate(r));
 assert.equal(updates.length,count);
});

test('request timing preserves exact process-first signal without claiming platform startup measurement',()=>{
 for(const [header,expected] of [['true',true],['false',false],['invalid',null],[null,null]]){
  const timing=scanRequestTiming({path:'/api/token-investigation',startedAt:0,headersAt:2,finishedAt:3,response:new Response('{}',{headers:header===null?{}:{'X-Glitch-Process-First-Request':header}})});
  assert.equal(timing.firstRequestInServerProcess,expected);assert.match(timing.serverProcessSignalScope,/excludes platform initialization/);
 }
});

test('committed embedded dashboard avoids final HTTP round trip while preserving projection',async()=>{
 const evidence={version:'1.1',mint,creator:{creator:'creator'},investigation:{mint,status:'investigation_completed'}},a=adapter({'/api/token-investigation':{mint,status:'investigation_completed',creator:{creator:'creator'},dashboardEvidence:evidence}});
 const out=await runStagedTokenScan({mint,read:a.read});assert.deepEqual(out.workerEvidence,evidence);assert.equal(a.calls.filter(p=>p.startsWith('/api/scoring-evidence')).length,1);assert.ok(a.calls.some(p=>p.includes('run=1&dashboard=1')));
});
test('mismatched embedded investigation falls back to final durable projection',async()=>{
 const a=adapter({'/api/token-investigation':{mint,status:'investigation_completed',dashboardEvidence:{version:'1.1',mint,investigation:{mint:'other',status:'investigation_completed'}}}});await runStagedTokenScan({mint,read:a.read});assert.ok(a.calls.some(p=>p.includes('phase=bounded_final')));
});

test('terminal investigation with incompatible receipts and a lagging holder snapshot stays partial',async()=>{
 const {scanPresentationState}=await import('../lib/scanPresentationState.mjs');
 const investigation={mint,status:'investigation_completed',creator:{status:'attribution_conflict',reason:'conflicting_full_receipt_variants'},execution:{stopReason:'conflicting_full_receipt_variants',failures:[{phase:'mint_holder_snapshot',failureCode:-32016}]}};
 const a=adapter({'/api/token-investigation':investigation});
 const final=await runStagedTokenScan({mint,read:a.read});
 assert.equal(final.investigationProgress.stage,'bounded_stopped');
 assert.equal(final.investigationProgress.decisionReady,false);
 const saved=scanPresentationState({progress:{stage:'bounded_complete'},investigation});
 assert.equal(saved.state,'interrupted');
 assert.match(saved.status,/Transaction records differ/);
 assert.match(saved.status,/snapshot slot/);
 assert.doesNotMatch(saved.status,/Scan complete/);
 assert.equal(scanPresentationState({progress:{stage:'deep_in_progress'},investigation}).active,true);
});
