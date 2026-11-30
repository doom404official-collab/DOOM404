import test from 'node:test';import assert from 'node:assert/strict';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
const mint='EMQGeopasoZZUqiPDErvSL1QqvGr5WfZ1hbcvmAf8C3Y';
const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'};
test('algorithm upgrade expires only exact completed prior snapshot before existing lease claim',async()=>{
 const calls=[],store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}}),previous={mint,status:'complete',updated_at:'2026-11-28T10:00:00.123Z',observation:{investigationRevision:4,events:['preserve']}};
 const saved=structuredClone(previous);assert.equal(await store.expirePriorRevision(mint,previous),true);assert.equal(calls.length,1);
 const {url,init}=calls[0];assert.equal(init.method,'PATCH');const u=new URL(url);assert.equal(u.searchParams.get('mint'),'eq.'+mint);assert.equal(u.searchParams.get('status'),'eq.complete');assert.equal(u.searchParams.get('updated_at'),'eq.'+previous.updated_at);assert.deepEqual(JSON.parse(init.body),{expires_at:'1970-01-01T00:00:00.000Z'});assert.deepEqual(previous,saved);
});
test('current revisions, running workers, mismatched rows and malformed CAS dates never expire',async()=>{
 let calls=0;const store=createTokenInvestigationStore({env,fetchImpl:async()=>{calls++;throw Error('no');}});
 for(const previous of [{mint,status:'complete',updated_at:'2026-11-28',observation:{investigationRevision:32}},{mint,status:'running',updated_at:'2026-11-28',observation:{investigationRevision:4}},{mint:'wrong',status:'complete',updated_at:'2026-11-28'},{mint,status:'complete',updated_at:'invalid'}])assert.equal(await store.expirePriorRevision(mint,previous),false);assert.equal(calls,0);
});
test('failed revision invalidation fails closed rather than skipping the durable claim',async()=>{
 const store=createTokenInvestigationStore({env,fetchImpl:async()=>new Response('',{status:403})});await assert.rejects(store.expirePriorRevision(mint,{mint,status:'complete',updated_at:'2026-11-28',observation:{investigationRevision:4}}),/STORE_UNAVAILABLE/);
});
test('post-worker report read uses a distinct bounded phase without changing the admission route',async()=>{
 const {runStagedTokenScan}=await import('../lib/stagedTokenScan.mjs');const {replay}=await import('./fixtures/ui-assessment-replay.mjs');const r=replay(),seen=[];
 const out=await runStagedTokenScan({mint:r.result.mint,read:async path=>{seen.push(path);const route=path.split('?')[0];if(route==='/api/token-current')return r.result;if(route==='/api/scoring-evidence')return {...r.workerEvidence,readPhase:path.includes('phase=bounded_final')?'post_worker':'initial'};if(route==='/api/token-investigation')return {mint:r.result.mint,status:'investigation_completed'};if(route==='/api/current-creator')return r.currentCreator;if(route==='/api/creator-evidence')return r.creatorEvidence;return {mint:r.result.mint};}});
 const reads=seen.filter(x=>x.startsWith('/api/scoring-evidence?'));assert.equal(reads.length,2);assert.notEqual(reads[0],reads[1]);assert.equal(out.workerEvidence.readPhase,'post_worker');assert.equal(new URL(reads[1],'https://fixture').pathname,'/api/scoring-evidence');
});

test('RI75 revision6 partial intelligence expires for corrected history decoder without removing receipts',async()=>{
 const calls=[],store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}}),previous={mint,status:'complete',updated_at:'2026-11-28T10:00:00Z',observation:{investigationRevision:6,transactionCache:[{signature:'immutable'}]}};
 assert.equal(await store.expirePriorRevision(mint,previous),true);assert.equal(calls.length,1);assert.deepEqual(JSON.parse(calls[0].init.body),{expires_at:'1970-01-01T00:00:00.000Z'});assert.equal(previous.observation.transactionCache.length,1);
});

test('public observation strips nested recipient cursors and private retrieval manifests without mutating retained evidence',async()=>{
 const {publicTokenObservation}=await import('../lib/tokenInvestigationStore.mjs');
 const input={mint,status:'investigation_completed',transactionCache:[{raw:'private'}],creatorHistoryCheckpoint:{paginationToken:'creator-private'},creatorHistoryRetrievalPages:[{receiptSignatureHashes:['private-retrieval-hash']}],adaptiveCreator:{checkpoint:{paginationToken:'duplicate-private'},paginationRemaining:true},materialTransferInvestigations:[{signature:'historical-transfer',recipientHistory:{version:1,mint,status:'bounded_recipient_history_assessed',checkpoint:{paginationToken:'recipient-private'},diagnostics:[{reason:'private-diagnostic'}],events:[{amountRaw:'7',classification:'verified_recipient_account_transfer'}],historyComplete:false}}]};
 const retained=structuredClone(input),out=publicTokenObservation(input);
 assert.equal(out.transactionCache,undefined);assert.equal(out.creatorHistoryCheckpoint,undefined);assert.equal(out.creatorHistoryRetrievalPages,undefined);assert.equal(out.adaptiveCreator.checkpoint,undefined);
 assert.equal(out.materialTransferInvestigations[0].recipientHistory.checkpoint,undefined);assert.equal(out.materialTransferInvestigations[0].recipientHistory.diagnostics,undefined);
 assert.equal(out.materialTransferInvestigations[0].recipientHistory.events[0].amountRaw,'7');assert.equal(out.adaptiveCreator.paginationRemaining,true);assert.deepEqual(input,retained);
 assert.ok(!JSON.stringify(out).includes('recipient-private'));assert.ok(!JSON.stringify(out).includes('private-retrieval-hash'));
});
test('current material balances and controls refresh after60s while immutable facts and exact CAS survive',async()=>{
 const calls=[],at=Date.parse('2026-11-29T03:00:00Z'),store=createTokenInvestigationStore({env,now:()=>at,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}});
 const previous={mint,status:'complete',updated_at:'2026-11-29T02:58:00Z',observation:{investigationRevision:32,observedAt:'2026-11-29T02:59:00Z',creator:{events:[{signature:'immutable'}]},materialTransferInvestigations:[{currentObservation:{observedAt:'2026-11-29T02:59:00Z'}}]}};
 const saved=structuredClone(previous);assert.equal(await store.expirePriorRevision(mint,previous),true);assert.equal(calls.length,1);assert.deepEqual(previous,saved);assert.equal(new URL(calls[0].url).searchParams.get('updated_at'),'eq.'+previous.updated_at);
 const fresh=structuredClone(previous);fresh.observation.materialTransferInvestigations[0].currentObservation.observedAt='2026-11-29T02:59:01Z';assert.equal(await store.expirePriorRevision(mint,fresh),false);
 const upgraded=structuredClone(previous);upgraded.observation.investigationRevision=33;assert.equal(await store.expirePriorRevision(mint,upgraded),false);
});
test('Jupiter current controls refresh at60s through exact CAS without mutating historical facts',async()=>{
 const writes=[],at=Date.parse('2026-11-29T05:00:00Z');
 const store=createTokenInvestigationStore({env,now:()=>at,fetchImpl:async(url,init)=>{writes.push({url,init});return new Response(null,{status:204});}});
 const previous={mint,status:'complete',updated_at:'2026-11-29T04:59:20Z',observation:{investigationRevision:32,observedAt:'2026-11-29T04:59:30Z',jupiterLockAllocations:[{historicalDepositedRaw:'60000000000000',currentObservation:{observedAt:'2026-11-29T04:59:00Z'}}]}};
 const saved=structuredClone(previous);assert.equal(await store.expirePriorRevision(mint,previous),true);assert.equal(writes.length,1);assert.deepEqual(previous,saved);assert.equal(new URL(writes[0].url).searchParams.get('updated_at'),'eq.'+previous.updated_at);
 const fresh=structuredClone(previous);fresh.observation.jupiterLockAllocations[0].currentObservation.observedAt='2026-11-29T04:59:00.001Z';assert.equal(await store.expirePriorRevision(mint,fresh),false);assert.equal(writes.length,1);
});
test('revision24 expires prior revision17,18,19,20,21,22 and23 candidates while retaining every immutable field',async()=>{
 const calls=[],store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}});
 for(const oldRevision of [17,18,19,20,21,22,23]){const previous={mint,status:'complete',updated_at:'2026-11-29T05:00:00Z',observation:{investigationRevision:oldRevision,creator:{events:[{signature:'immutable'}]},jupiterLockAllocations:[{historicalDepositedRaw:'7'}]}};
 const saved=structuredClone(previous);assert.equal(await store.expirePriorRevision(mint,previous),true);assert.equal(calls.length,oldRevision-16);assert.deepEqual(previous,saved);assert.deepEqual(JSON.parse(calls.at(-1).init.body),{expires_at:'1970-01-01T00:00:00.000Z'});}
});

test('pending obsolete archive continuation expires a current snapshot at15s without deleting private cursor or evidence',async()=>{const at=Date.parse('2026-11-29T12:00:00Z'),writes=[],store=createTokenInvestigationStore({env,now:()=>at,fetchImpl:async(url,init)=>{writes.push({url,init});return new Response(null,{status:204});}}),previous={mint,status:'complete',updated_at:new Date(at-15000).toISOString(),observation:{investigationRevision:32,observedAt:new Date(at-15000).toISOString(),creatorArchiveRevalidation:{pendingTransactions:2},creatorArchiveRevalidationCheckpoint:{version:1,mint,creator:'synthetic',lastAttemptedSignature:'4'.repeat(88)},creator:{events:[{signature:'immutable'}]}}},saved=structuredClone(previous);const warm=structuredClone(previous);warm.observation.observedAt=new Date(at-14999).toISOString();assert.equal(await store.expirePriorRevision(mint,warm),false);assert.equal(await store.expirePriorRevision(mint,previous),true);assert.deepEqual(previous,saved);assert.equal(writes.length,1);assert.deepEqual(JSON.parse(writes[0].init.body),{expires_at:'1970-01-01T00:00:00.000Z'});});

test('revision26 expires fresh revision25 origin misses with exact CAS and retains immutable history',async()=>{
 const writes=[],store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{writes.push({url,init});return new Response(null,{status:204});}});
 const previous={mint,status:'complete',updated_at:'2026-11-30T07:00:00Z',observation:{investigationRevision:25,creator:{status:'unresolved',events:[{signature:'immutable'}]},transactionCache:[{signature:'original'}],creatorHistoryCheckpoint:{decoderEpoch:'creator-token-history-v24'}}},saved=structuredClone(previous);
 assert.equal(await store.expirePriorRevision(mint,previous),true);assert.deepEqual(previous,saved);assert.equal(writes.length,1);assert.equal(new URL(writes[0].url).searchParams.get('updated_at'),'eq.'+previous.updated_at);assert.deepEqual(JSON.parse(writes[0].init.body),{expires_at:'1970-01-01T00:00:00.000Z'});
 for(const revision of [32,33]){const current=structuredClone(previous);current.observation.investigationRevision=revision;assert.equal(await store.expirePriorRevision(mint,current),false);}assert.equal(writes.length,1);
});

test('seeded decoder upgrade expires fresh revision26 snapshots without modifying receipts',async()=>{const calls=[];const store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}});const prior={mint,status:'complete',updated_at:'2026-11-30T05:30:00Z',observation:{investigationRevision:26,events:[{type:'PURCHASE',amountRaw:'7'}]}};const original=structuredClone(prior);assert.equal(await store.expirePriorRevision(mint,prior),true);assert.equal(calls.length,1);assert.deepEqual(prior,original);});

test('multi-leg decoder upgrade expires fresh revision27 snapshot while retaining receipts',async()=>{let calls=0;const store=createTokenInvestigationStore({env,fetchImpl:async()=>{calls++;return new Response(null,{status:204});}}),prior={mint,status:'complete',updated_at:'2026-11-30T10:00:00Z',observation:{investigationRevision:27,creator:{events:[{signature:'preserve'}]}}},copy=structuredClone(prior);assert.equal(await store.expirePriorRevision(mint,prior),true);assert.equal(calls,1);assert.deepEqual(prior,copy);});

test('terminal token-close decoder expires revision28 snapshots and retains every prior receipt',async()=>{const calls=[];const store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{calls.push({url,init});return new Response(null,{status:204});}}),prior={mint,status:'complete',updated_at:'2026-11-30T12:00:00Z',observation:{investigationRevision:28,creator:{events:[{signature:'original-false-negative-is-preserved'}]},transactionCache:[{receipt:'immutable'}]}},copy=structuredClone(prior);assert.equal(await store.expirePriorRevision(mint,prior),true);assert.deepEqual(prior,copy);assert.equal(calls.length,1);assert.deepEqual(JSON.parse(calls[0].init.body),{expires_at:'1970-01-01T00:00:00.000Z'});});
test('coherent decoder revision32 expires30and31 by exact CAS without deleting historical receipts',async()=>{const writes=[],store=createTokenInvestigationStore({env,fetchImpl:async(url,init)=>{writes.push({url,init});return new Response(null,{status:204});}});for(const revision of [30,31]){const prior={mint,status:'complete',updated_at:'2026-11-30T12:00:00Z',observation:{investigationRevision:revision,transactionCache:[{preserved:'immutable'}],creator:{events:[{signature:'preserved'}]}}},saved=structuredClone(prior);assert.equal(await store.expirePriorRevision(mint,prior),true);assert.deepEqual(prior,saved);}assert.equal(writes.length,2);for(const w of writes)assert.deepEqual(JSON.parse(w.init.body),{expires_at:'1970-01-01T00:00:00.000Z'});});
