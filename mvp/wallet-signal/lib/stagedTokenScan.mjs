import {sharedAccountEvidence,reconcileHolderAccountFacts} from './sharedAccountEvidence.mjs';
import {scanPresentationState} from './scanPresentationState.mjs';
import {assessmentDisplay} from './evidenceHudPresentation.mjs';
import {createScanReadScheduler} from './scanReadScheduler.mjs';
import {needsHolderCandidateExpansion} from './holderExpansionPolicy.mjs';
import {pumpCurveCandidate} from './pumpCurveCandidate.mjs';
import {holderPoolCandidates} from './holderPoolCandidates.mjs';
import {practicalAssessmentV2} from './practicalScoringV2.mjs';
import {traderFindings,findingCounts} from './traderRiskExplanations.mjs';
const abortError=()=>Object.assign(Error('Inspection cancelled'),{name:'AbortError'});
/** One admitted, mint-scoped pipeline. This does not change provider budgets or
 * score incomplete evidence. Initial/current evidence is never behind history. */
export async function runStagedTokenScan({mint,read,signal:parentSignal,onUpdate=()=>{},onInitial=async()=>{},now=()=>performance.now(),wait,initialBudgetMs=9000,completionBudgetMs=60000}={}){
 if(typeof read!=='function'||typeof mint!=='string'||!mint)throw Error('INVALID_STAGED_SCAN');
 const budgetController=new AbortController(),signal=parentSignal?AbortSignal.any([parentSignal,budgetController.signal]):budgetController.signal;
 let deadlineTimer;const deadline=new Promise((_,reject)=>{deadlineTimer=setTimeout(()=>{budgetController.abort();reject(Object.assign(abortError(),{code:'SCAN_COMPLETION_DEADLINE'}));},completionBudgetMs);});
 // Every transport, including non-cooperative injected adapters, has a finite race.
 const scheduleRead=createScanReadScheduler({read:async(path,options)=>{const value=await read(path,options);if(path.startsWith('/api/token-current?')&&value?.mint===mint)launchDeep();return value;},signal,joinDeadlineMs:Date.now()+completionBudgetMs});
 const boundedRead=path=>Promise.race([scheduleRead(path),deadline]);
 const started=now(),stages={},stageReasons={},snapshot={result:null,extensions:null,concentration:null,creatorEvidence:null,liquidity:null,currentLiquidity:null,currentCreator:null,workerEvidence:null,historicalHolders:null,verifiedHolderEnvelope:null,holderEvidenceState:'unknown'},timing={acknowledgementMs:null,stages:[]};
 const timers=new Set();
 const pause=wait||((ms)=>new Promise((resolve,reject)=>{const abort=()=>{clearTimeout(t);timers.delete(t);signal?.removeEventListener('abort',abort);reject(abortError());};const t=setTimeout(()=>{timers.delete(t);signal?.removeEventListener('abort',abort);resolve();},ms);timers.add(t);if(signal?.aborted)abort();else signal?.addEventListener('abort',abort,{once:true});}));
 const check=()=>{if(signal?.aborted)throw abortError();};
 let published=false,initialResolve,closed=false,revision=0,mintFailure=null;
 const initialReady=new Promise(resolve=>{initialResolve=resolve;});
 // Consumers render these statuses separately from evidence coverage/risk.
 const evaluate=()=>{let assessment=null;try{if(snapshot.result)assessment=practicalAssessmentV2({...snapshot,reportedLiquidity:snapshot.liquidity});}catch{}return assessment;};
 const progress=assessment=>{
  const interrupted=closed&&(Object.values(stages).includes('unavailable')||snapshot.investigationState?.status==='assessment_in_progress'||snapshot.investigationState?.status==='evidence_unavailable');
  const p={stage:interrupted?'bounded_stopped':closed?'bounded_complete':published?'deep_in_progress':'initial_in_progress',pending:Object.keys(stages).filter(k=>stages[k]==='running'),unavailable:Object.keys(stages).filter(k=>stages[k]==='unavailable'),completed:Object.keys(stages).filter(k=>stages[k]==='completed'),failures:Object.entries(stageReasons).map(([stage,detail])=>({stage,...detail})),historyComplete:false};
  const presentation=scanPresentationState({investigation:snapshot.investigationState,progress:p,assessed:assessment?assessmentDisplay(assessment,'overall').assessed:false,complete:assessment?.complete===true,hasEvidence:(assessment?.coveragePct||0)>0});
  return {...p,...(closed&&presentation.state==="interrupted"?{stage:"bounded_stopped"}:{}),state:presentation.state,provisional:presentation.provisional};
 };
 const readiness=assessment=>{
  if(!assessment)return {initial:false,decision:false};
  let critical=false,depth=false,holders=false;
  try{critical=findingCounts(traderFindings(assessment,'overall')).critical>0;holders=assessment.scores.holder_intelligence.coveragePct>0&&Number.isFinite(assessment.scores.holder_intelligence.metrics.top20Pct);depth=assessment.scores.liquidity_quality_safety.components.some(c=>c.id==='exit_cost_and_depth'&&c.complete===true)&&assessment.scores.token_security.coveragePct===100;}catch{}
  return {initial:critical||holders,decision:critical||holders&&depth};
 };
 const harmonize=()=>{const registry=sharedAccountEvidence({mint,currentLiquidity:snapshot.currentLiquidity,currentCreator:snapshot.currentCreator,result:snapshot.result,extensions:snapshot.extensions,accountFacts:snapshot.concentration?.accountEvidence||[],creatorRoleObservations:[snapshot.investigationState,snapshot.workerEvidence?.version==='1.1'&&snapshot.workerEvidence.mint===mint?snapshot.workerEvidence.investigation:null]});snapshot.sharedEvidenceRegistry=registry;if(snapshot.concentration?.sampledWalletObservation)snapshot.concentration={...snapshot.concentration,sampledWalletObservation:reconcileHolderAccountFacts(snapshot.concentration.sampledWalletObservation,registry)};};
 const publish=()=>{
  if(signal?.aborted||closed)return;
  harmonize();const assessment=evaluate(),ready=readiness(assessment);
  if(ready.decision&&timing.decisionReadyMs==null)timing.decisionReadyMs=Math.round(now()-started);
  onUpdate({...snapshot,evidenceRevision:++revision,inspectionTiming:{...timing,stages:[...timing.stages]},investigationProgress:{...progress(assessment),decisionReady:ready.decision}});
  if(ready.initial)initialResolve();
 };
 async function task(name,operation,apply){
  check();const start=now();stages[name]='running';publish();
  try{const value=await operation();check();apply?.(value);
   if(['reference_sales','recovered_pool_identity','recovered_holder_pool_identity'].includes(name)&&value?.status==='provider_temporarily_unavailable'){
    // applyLiquidity has retained any independent LP control evidence.
    stages[name]='unavailable';stageReasons[name]={reason:'liquidity_provider_unavailable',status:null};
    return value;
   }
   if(name==='bounded_history'){
    const pages=value?.originRetrieval?.attempts?.filter(a=>a.strategy==='ascending_mint_index')||[];
    const recovered=value?.mintCreation?.signature&&value.mintCreation.mechanism!=='unknown';
    const failedHistory=value?.execution?.failures?.some(f=>f.producer==='creator_history'&&['targeted_history_unavailable','token_account_discovery_unavailable'].includes(f.reason));
    const archiveFailure=value?.genericOriginArchiveStatus?.status==='archive_read_unavailable';
    if(failedHistory||archiveFailure||!recovered&&pages.length&&!pages.some(a=>a.status==='returned')&&pages.some(a=>a.status!=='indexed_method_unsupported')){
     stages[name]='unavailable';stageReasons[name]={reason:failedHistory?'creator_history_unavailable':archiveFailure?'archive_read_unavailable':'indexed_history_unavailable',status:null};
     return value;
    }
   }
   stages[name]='completed';return value;}
  catch(e){if(name==='mint_security')mintFailure=e;stages[name]='unavailable';stageReasons[name]={reason:/^[A-Za-z0-9_ -]{1,100}$/.test(e.code||'')?e.code:e.name==='AbortError'?'bounded_deadline_or_cancelled':'source_unavailable',status:Number.isSafeInteger(e.status)?e.status:null};if(e.name==='AbortError')throw e;return null;}
  finally{timing.stages.push({name,startedMs:Math.round(start-started),durationMs:Math.round(now()-start),status:stages[name]});publish();}
 }
 const get=(path)=>boundedRead(path+(path.includes('?')?'&':'?')+'mint='+encodeURIComponent(mint));
 // At most three admitted source reads run concurrently. Token-2022 resolution
 // waits for mint; pool calculation waits only for market discovery.
 let deep=null;
 const launchDeep=()=>{if(deep)return deep;deep=task('bounded_history',async()=>{
   let investigation=await get('/api/token-investigation?run=1&dashboard=1');
   // A second client can join an already admitted worker. Short initial reads
   // avoid adding five seconds to a nearly completed report; later polling is
   // bounded at the existing interval and never starts another worker.
   let polls=0;
   while(investigation?.status==='assessment_in_progress'&&now()-started<completionBudgetMs-5000){await pause(polls++<4?1000:5000);check();investigation=await get('/api/token-investigation');}
   return investigation;
  },value=>{snapshot.investigationState=value;});
  void deep.catch(()=>{});return deep;};
 const mintTask=task('mint_security',()=>get('/api/token-current'),value=>{snapshot.result=value;snapshot.extensions=value.currentExtensions||null;timing.firstEvidenceMs=Math.round(now()-started);if(value)launchDeep();});
 const holderTask=task('holder_classification',()=>get('/api/token-concentration'),value=>{snapshot.concentration=value;});
 const creatorTask=task('cached_creator_attribution',()=>get('/api/creator-evidence'),value=>{snapshot.creatorEvidence=value;});
 const dashboardTask=task('retained_evidence',()=>get('/api/scoring-evidence'),value=>{snapshot.workerEvidence=value;});
 const currentCreatorTask=task('current_creator',async()=>{await mintTask;check();return snapshot.result?.mint===mint?get('/api/current-creator'):null;},value=>{snapshot.currentCreator=value?.mint===mint?value:null;timing.creatorMs=Math.round(now()-started);});
 const marketTask=task('market_pool_discovery',async()=>{await mintTask;check();return snapshot.result?.mint===mint?get('/api/token-liquidity'):null;},value=>{snapshot.liquidity=value;});
 const applyLiquidity=value=>{
  const controls=Array.isArray(value?.controlObservations)?value.controlObservations.filter(o=>o?.mint===mint&&o.controlOnly===true).slice(0,2):[];
  snapshot.currentLiquidity=value?.observation?{...value.observation,poolIdentityObservations:value.poolIdentityObservations||[]}:value?.poolIdentityObservations?.length?{version:1,mint,observedAt:value.poolIdentityObservations[0].observedAt,poolIdentityObservations:value.poolIdentityObservations,scope:'Verified pool/vault identities only; executable depth and withdrawal controls remain unassessed.'}:null;
  if(controls.length){
   snapshot.currentLiquidity={...(snapshot.currentLiquidity||{version:1,mint,observedAt:controls[0].observedAt}),controlObservations:controls};
  }
  if(!value?.observation){const reason=[value?.reason,value?.status].find(x=>typeof x==='string'&&/^[A-Za-z0-9_ -]{1,100}$/.test(x));stageReasons.reference_sales={reason:reason||'no_supported_pool_calculation',status:null};}timing.liquidityMs=Math.round(now()-started);};
 const originPool=proof=>{const c=proof?.creationPoolCandidate;return proof?.verified===true&&proof.mint===mint&&c?.mint===mint&&c.network==='solana-mainnet'&&['raydium_launchlab','meteora_dbc'].includes(c.protocol)&&c.source==='verified_transaction_local_creation_roles'&&c.creationSignature===proof.creationSignature&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.pool||'')?c.pool:null;};
 let originPoolRequested=false;
 const requestedPools=new Set();
 const availablePools=pools=>[...new Set(pools.filter(Boolean))].filter(p=>!requestedPools.has(p)).slice(0,Math.max(0,2-requestedPools.size));
 const requestPoolEvidence=pools=>{for(const pool of pools)requestedPools.add(pool);return boundedRead('/api/current-liquidity?mint='+encodeURIComponent(mint)+'&pool='+encodeURIComponent(pools[0])+'&alternates='+encodeURIComponent(pools.slice(1).join(',')));};
 const liquidityTask=task('reference_sales',async()=>{
  const market=await marketTask;check();const pools=availablePools((market?.pools||[]).map(p=>p?.pairAddress).filter(p=>typeof p==='string'));
  // Fill a spare slot from already available leads without delaying the first quote.
  if(pools.length===1){
   const creator=snapshot.currentCreator;
   if(creator?.mint===mint&&creator.status==='verified_current_wallet'){
    const pool=originPool(creator.attribution);
    if(pool)pools.push(pool);
   }
   if(snapshot.concentration)pools.push(...holderPoolCandidates({mint,concentration:snapshot.concentration,excludePools:pools}).map(p=>p.pool));
  }
  if(!pools.length){
   // A verified creation role can supply a pool address to investigate when
   // market metadata has no listing. The endpoint must independently verify
   // its current pool, vaults and mints; genesis balances are never reused.
   await currentCreatorTask;check();
   const creator=snapshot.currentCreator,pool=creator?.mint===mint&&creator.status==='verified_current_wallet'?originPool(creator.attribution):null;
   if(pool){pools.push(pool);originPoolRequested=true;}
  }
  if(!pools.length){
   // Reuse exact Holder pool-role discovery only when market and creator origin
   // have no candidate. Confirmed/separate-slot Holder facts are not promoted;
   // the endpoint must independently establish its finalized atomic binding.
   await holderTask;check();pools.push(...holderPoolCandidates({mint,concentration:snapshot.concentration,excludePools:[...requestedPools]}).map(p=>p.pool));
  }
  if(!pools.length){
   // No market/origin/verified Holder candidate: the protocol's mint-bound PDA
   // is only a bounded discovery hint. The server must prove all current accounts.
   const candidate=pumpCurveCandidate({mint,excludePools:[...requestedPools],accountFacts:snapshot.concentration?.accountEvidence||[]});
   if(candidate)pools.push(candidate.pool);
  }
  const selected=availablePools(pools);if(!selected.length)return null;
  return requestPoolEvidence(selected);
 },applyLiquidity);
 const extensionTask=task('extension_epoch_resolution',async()=>{
  const result=await mintTask;if(!result)return null;
  const fee=result.currentExtensions?.transferFee;
  if(result.tokenProgram!=='spl-token-2022'||result.currentExtensions&&!(fee?.status==='observed'&&(!fee.configAuthorityReported||fee.configAuthority===null&&!fee.effectiveFee)))return null;
  return get('/api/token-extensions');
 },value=>{if(value)snapshot.extensions=value;});
 const initialTasks=[mintTask,holderTask,creatorTask,dashboardTask,currentCreatorTask,marketTask,liquidityTask,extensionTask];
 const allInitial=Promise.allSettled(initialTasks).then(()=>{timing.initialSourcesMs=Math.round(now()-started);});
 // Drain failures immediately; initial publication still requires verified mint.
 void allInitial.catch(()=>{});
 try{
  await mintTask;check();if(!snapshot.result)throw mintFailure||Error('CURRENT_MINT_UNAVAILABLE');
  // Once mint identity is verified, start the independent bounded history.
  // It uses the same three-slot scheduler and durable admission as every source;
  // initial publication and report storage never wait for this task.
  launchDeep();
  await Promise.race([initialReady,allInitial,pause(Math.max(0,initialBudgetMs-(now()-started)))]);check();
  const initialAssessment=evaluate();published=true;timing.initialReportMs=Math.round(now()-started);
  await Promise.race([onInitial({...snapshot,evidenceRevision:++revision,inspectionTiming:{...timing,stages:[...timing.stages]},investigationProgress:{...progress(initialAssessment),decisionReady:readiness(initialAssessment).decision}}),deadline]);
  publish();
  // Retained holder views are read-only and independent of the deep worker.
  const holderViews=Promise.allSettled([
   task('retained_holder_relationships',()=>get('/api/holder-scan-status'),value=>{snapshot.historicalHolders=value?.scan?.mint===mint?value.scan:null;}),
   task('retained_holder_assessment',()=>get('/api/holder-assessment'),value=>{snapshot.verifiedHolderEnvelope=value?.assessment?value:null;snapshot.holderEvidenceState=value?.assessment?'ready':'unknown';}),
   task('extended_holder_sample',()=>needsHolderCandidateExpansion({mint,sample:snapshot.concentration?.sampledWalletObservation})?get('/api/token-concentration?extend=1'):Promise.resolve(null),value=>{if(value?.sampledWalletObservation)snapshot.concentration=value;})
  ]);
  await Promise.allSettled([allInitial,deep,holderViews]);check();
  // Exactly one final read-back after worker completion; no new worker on reload.
  if(snapshot.investigationState?.status==='investigation_completed')await Promise.allSettled([
   snapshot.currentCreator?.status==='verified_current_wallet'&&snapshot.currentCreator.creator===(snapshot.investigationState.creator?.creator||snapshot.investigationState.creator?.attribution?.creator)?Promise.resolve():task('final_creator_evidence',()=>get('/api/current-creator'),value=>{if(value?.version===2)snapshot.currentCreator=value;}),
   task('final_retained_evidence',()=>snapshot.investigationState?.dashboardEvidence?.mint===mint&&snapshot.investigationState.dashboardEvidence?.version==='1.1'&&snapshot.investigationState.dashboardEvidence?.investigation?.mint===mint&&snapshot.investigationState.dashboardEvidence?.investigation?.status==='investigation_completed'?Promise.resolve(snapshot.investigationState.dashboardEvidence):get('/api/scoring-evidence?phase=bounded_final'),value=>{snapshot.workerEvidence=value;})
  ]);
  // Older retained origin projections can lack a pool candidate. Consume a
  // newly verified candidate from this worker before finishing the same scan.
  if(!snapshot.currentLiquidity&&!originPoolRequested&&!(snapshot.liquidity?.pools||[]).length&&snapshot.investigationState?.status==='investigation_completed'){
   const pool=originPool(snapshot.investigationState.creator?.attribution);
   const selected=availablePools([pool]);if(selected.length){originPoolRequested=true;await task('recovered_pool_identity',()=>requestPoolEvidence(selected),applyLiquidity);}
  }
  // A bounded replacement Holder read can reveal another supported pool role.
  // Keep the same two-pool total and never repeat a previously attempted pool.
  if(!snapshot.currentLiquidity&&!(snapshot.liquidity?.pools||[]).length&&!originPool(snapshot.currentCreator?.attribution)&&!originPool(snapshot.investigationState?.creator?.attribution)){
   const selected=availablePools(holderPoolCandidates({mint,concentration:snapshot.concentration,excludePools:[...requestedPools]}).map(p=>p.pool));
   if(selected.length)await task('recovered_holder_pool_identity',()=>requestPoolEvidence(selected),applyLiquidity);
  }
  check();harmonize();timing.boundedReportMs=Math.round(now()-started);closed=true;
  const finalAssessment=evaluate(),finalProgress=progress(finalAssessment);
  const final={...snapshot,evidenceRevision:++revision,inspectionTiming:{...timing,stages:[...timing.stages]},investigationProgress:{...finalProgress,...(snapshot.investigationState?.status==='assessment_in_progress'?{stage:'bounded_stopped',reason:'worker_lease_still_running'}:{}),decisionReady:finalProgress.stage==='bounded_complete'&&readiness(finalAssessment).decision}};
  onUpdate(final);return final;
 }catch(e){throw e;}
 finally{closed=true;clearTimeout(deadlineTimer);for(const timer of timers)clearTimeout(timer);budgetController.abort();}
}
