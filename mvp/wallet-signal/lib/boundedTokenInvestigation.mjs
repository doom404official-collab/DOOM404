import {receiptCursor,recoverDisputedReceipts} from './receiptRecovery.mjs';
import {isDeepStrictEqual} from 'node:util';
import {setTimeout as waitForSlot} from 'node:timers/promises';
import {originDispatch} from './inventoryDispatch.mjs';
import {createFullReceiptRegistry} from './fullReceiptVariants.mjs';
import {inspectLegacyDbcTrade} from './dbcLegacyTradeBoundary.mjs';
import {verifiedCreatorOpeningBoundary,discoverCreatorHistoricalAccounts} from './creatorRecoveryPlan.mjs';
import {produceCreatorOriginRoleFact} from './creatorOriginRoleProducer.server.mjs';
import {boundRestoredArchiveObservation,postgresJsonbTextBytes,INVESTIGATION_OBSERVATION_BYTES,creatorArchiveSemanticKey,issuanceArchiveSemanticKey} from './restoredArchiveProjection.mjs';
import {supersedeReverifiedCreatorArchive,planCreatorArchiveRevalidation,retainCreatorObservationEvents,canonicalizeCurrentCreatorTradeProofs} from './creatorArchiveRestore.mjs';
import {createMaterialTargetFacts,mergeMaterialArchiveEvents,combineMaterialTargetFacts} from './materialTargetArchive.mjs';
import {inspectDirectDbcTrade} from './dbcTradeBoundary.mjs';
import {refreshJupiterLockAllocations} from './jupiterLockAllocationControls.mjs';
import {verifyJupiterLockCreatorMovements,projectJupiterLockHistoricalAllocations,JUPITER_LOCK_PROGRAM} from './jupiterLockCreatorMovement.mjs';
import {inspectTokenIssuanceFacts,retainTokenIssuanceFacts} from './tokenIssuanceFacts.mjs';
import {identifyMintCreation,genericMintOriginEvidence,inspectGenericMintOrigin,genericMintReceiptForCache,isGenericMintLogRestoration} from './genericMintOriginFacts.mjs';
import {verifyCreatorSignedBurn} from './creatorSignedBurnBoundary.mjs';
import {inspectLaunchLabTrade} from './launchLabTradeBoundary.mjs';
import {verifyStreamflowFundingBoundary} from './streamflowFundingBoundary.mjs';
import {discoverStreamflowAllocation} from './streamflowAllocationDiscovery.mjs';
import {recoverCreatorOriginCandidates,completeSharedMintIndex} from './autonomousOriginFallback.mjs';
import {retainCreatorEventProvenance} from './creatorEventProvenance.mjs';
import {materialTransferRecipient,investigateMaterialRecipient,investigateMaterialRecipientHistory,retainedMaterialRecipients,retainedMaterialRecipientHistory} from './materialTransferRecipient.mjs';
import {inspectRoutedTokenTrades} from './routedTokenTrade.mjs';
import {selectMaterialSelfAuthority,recoverMaterialAccountGenesis,verifyStreamflowCreatorEscrowTransfer} from './streamflowCreatorMovement.mjs';
import {verifyStreamflowAllocationControls,normalizeStreamflowEscrowAccount,verifyStreamflowUpgradeControl,STREAMFLOW_PROGRAM,STREAMFLOW_PROGRAM_DATA} from './streamflowAllocationControls.mjs';
import {creatorOriginPage} from './sharedCreatorOriginV1.mjs';
import {traceSpan,traceEvent} from './scannerTrace.mjs';
import {reconcileCreatorHistoryWindow,deduplicateCreatorEvents} from './creatorHistoryAccountingV1.mjs';
import {collectCreatorTokenHistory,prepareCreatorHistoryCheckpoint,reusableCreatorTransactions,cacheCreatorTransactions,CREATOR_HISTORY_DECODER_EPOCH} from './creatorTokenHistoryV1.mjs';
import {verifyPumpHolderRewardReceipt} from './pumpHolderRewardReceipt.mjs';
import {verifyCreatorDirectMovement} from './creatorDirectMovement.mjs';
import {reconcileCreatorReceipt} from './creatorReceiptReconciliation.mjs';
import {extractIndependentPumpFunBuySettlement} from './pumpFunIndependentBuySettlement.mjs';
import {promotePumpFunCreatorBuy} from './pumpFunCreatorBuyPromotion.mjs';
import {extractPumpFunSettlementEvidence} from './pumpFunSettlementEvidenceExtractor.mjs';
import {verifyPumpFunCreatorSettlement} from './pumpFunCreatorSettlement.mjs';
import {groupPumpFunSellInnerInstructions} from './pumpFunSellInnerInstructionGroups.mjs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {verifyBoundedCreatorOrigin,diagnoseBoundedCreatorOrigin,creatorOriginLimitation} from './boundedCreatorOriginV2.mjs';
import {reconcileCreatorLaunchTransaction} from './creatorLaunchTransactionReconciliation.mjs';
import {reconcileCreatorNonSaleOutflow} from './creatorOutflowReconciliation.mjs';
import {verifySignedBurnInstructionV2} from './creatorSignedBurnProofV2.mjs';
import {extractHolderNetworkTransfers} from './holderNetworkTransfers.mjs';
import {summarizeCreatorAcquisitionLedger} from './creatorAcquisitionLedger.mjs';
const TOKEN=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const key=x=>typeof x==='string'?x:x?.pubkey?.toBase58?.()||x?.pubkey;
/** The history ledger may contain newer receipts than the current-wallet read.
 * Keep those economic facts, but never compare them with an earlier closing
 * observation. A missing or conflicting event slot leaves this equation open. */
function creatorClosingWindow({mint,creator,events,origin,currentWallet,transactions}){
 const closingSlot=Number.isSafeInteger(currentWallet?.slot)&&currentWallet.slot>=0?currentWallet.slot:null;
 let excludedAfterClosingCount=0,unknownEventSlotCount=0,conflictingEventSlotCount=0,acceptedWithinClosingCount=0;
 const scopedEvents=events.filter(event=>{
  const accepted=summarizeCreatorAcquisitionLedger({mint,creator,events:[event]}).acceptedCount===1;
  if(!accepted)return true;
  const tx=transactions.get(event.signature),receiptSlot=tx?.transaction?.signatures?.[0]===event.signature&&tx.meta?.err===null&&Number.isSafeInteger(tx.slot)&&tx.slot>=0?tx.slot:null;
  const retainedSlot=Number.isSafeInteger(event.slot)&&event.slot>=0?event.slot:null;
  if(receiptSlot!==null&&retainedSlot!==null&&receiptSlot!==retainedSlot){conflictingEventSlotCount++;return true;}
  const slot=receiptSlot??retainedSlot;
  if(slot===null){unknownEventSlotCount++;return true;}
  if(closingSlot!==null&&slot>closingSlot){excludedAfterClosingCount++;return false;}
  acceptedWithinClosingCount++;return true;
 });
 const slotBoundaryVerified=closingSlot!==null&&unknownEventSlotCount===0&&conflictingEventSlotCount===0;
 const opening=verifiedCreatorOpeningBoundary({mint,origin,events:scopedEvents});
 const accounting=reconcileCreatorHistoryWindow({mint,creator,events:scopedEvents,openingBalanceRaw:opening?.rawBalance,openingVerified:!!opening,closingBalanceRaw:currentWallet?.rawBalance,closingVerified:!!currentWallet&&slotBoundaryVerified});
 if(opening)accounting.openingBoundary=opening;
 accounting.eventWindow={scope:'Verified economic events at or before the current-wallet observation slot; later receipts remain in the separate historical ledger.',closingObservationSlot:closingSlot,slotBoundaryVerified,acceptedWithinClosingCount,excludedAfterClosingCount,unknownEventSlotCount,conflictingEventSlotCount,unassessedReason:closingSlot===null?'closing_observation_slot_unavailable':conflictingEventSlotCount?'conflicting_event_slot':unknownEventSlotCount?'event_slot_unavailable':null,historyComplete:false};
 return {accounting,ledger:summarizeCreatorAcquisitionLedger({mint,creator,events:scopedEvents,historyComplete:false,attributionComplete:false}),slotBoundaryVerified};
}
/** A single finite investigation, not a lifetime scanner. Caller supplies admitted RPC.
 * 1 origin read + 2 snapshot reads + 1 classifications + 3 holder histories +
 * 1 current creator inventory + 1 token-specific indexed page + 8 transaction
 * reads = at most 17 logical requests, within the existing 18-request limit. */
export async function investigateToken({mint,rpc,scheduled=false,foreground=false,now=Date.now,maxTransactions=8,previousObservation=null,providerName='admitted_rpc',alternateProviderName=null,loadCreatorEvents=null,loadIndexedCandidates=null,loadIssuanceFacts=null,loadMintOriginReceipts=null,loadMaterialTargets=null,loadMaterialRecipientEvents=null,onMintOriginReceipts=null,signal=null}={}){
 new PublicKey(mint);if(typeof rpc!=='function'||!Number.isInteger(maxTransactions)||maxTransactions<1||maxTransactions>8)throw Error('INVALID_INVESTIGATION');
 if(scheduled&&previousObservation?.mint===mint&&receiptCursor(previousObservation)){
  return recoverDisputedReceipts(previousObservation,{rpc,now,signal,maxTransactions,providerName,alternateProviderName});
 }
 let creatorRead=null,materialRead=null,holderRead=null,firstHistory=null,releasePages=null;
 try{
 const fullReceipts=createFullReceiptRegistry();

 const partialCache=new WeakSet(),partialReplaced=new Set();
 if(previousObservation?.mint===mint&&Array.isArray(previousObservation.transactionCache))for(const tx of previousObservation.transactionCache.slice(0,4)){if(tx&&typeof tx==='object')partialCache.add(tx);const sig=tx?.transaction?.signatures?.[0],provenance=previousObservation.transactionCacheProvenance?.[sig];if(provenance?.cacheHash===createHash('sha256').update(JSON.stringify(tx)).digest('hex')){fullReceipts.seedHash(sig,provenance.originalReceiptHash);}}
 const registerReceipt=tx=>partialCache.has(tx)?!fullReceipts.has(tx?.transaction?.signatures?.[0]):fullReceipts.register(tx);

 let requests=0;const attempted=[],failures=[],receiptSources=new Map(),inventoryResponses=new Map();
 // Only coalesce live JSON objects that differ in member order. Preserve
 // the original receipt and its source. Archive and cache hashes stay exact.
 const liveReceipts=new Map(),receiptDifferences=new Set();
 const reconcile=tx=>{
  const sig=tx?.transaction?.signatures?.[0];
  if(typeof sig!=='string'||!sig||sig.length>128)return tx;
  const first=liveReceipts.get(sig);
  if(!first)liveReceipts.set(sig,tx);
  else if(isDeepStrictEqual(first,tx))return first;
  else{
   // Preserve only fixed categories. Never store raw provider data or let a
   // metadata-only discrepancy relax the full receipt quarantine.
   const {transaction:a,meta:ma,slot:sa,blockTime:ta,version:va,...outerA}=first;
   const {transaction:b,meta:mb,slot:sb,blockTime:tb,version:vb,...outerB}=tx;
   if(!isDeepStrictEqual(a,b))receiptDifferences.add('transaction');
   if(!isDeepStrictEqual(ma,mb))receiptDifferences.add('execution_metadata');
   if(sa!==sb||ta!==tb||va!==vb)receiptDifferences.add('chain_context');
   if(!isDeepStrictEqual(outerA,outerB))receiptDifferences.add('additional_fields');
  }
  return tx;
 };
 const read=async(method,params,provider='primary')=>{signal?.throwIfAborted();if(requests>=18)throw Error('BOUNDED_REQUEST_LIMIT');requests++;attempted.push(method);const raw=await rpc(method,params,{provider});signal?.throwIfAborted();
 const result=method==='getTransaction'?reconcile(raw):method==='getTransactionsForAddress'&&Array.isArray(raw?.data)?{...raw,data:raw.data.map(reconcile)}:raw;
 if(method==='getTokenAccountsByOwner'&&params?.[1]?.mint===mint)inventoryResponses.set(params[0],result);for(const tx of method==='getTransactionsForAddress'?(result?.data||[]):method==='getTransaction'?[result]:[]){const sig=tx?.transaction?.signatures?.[0];fullReceipts.register(tx);if(previousObservation?.transactionCache?.some?.(cached=>cached.transaction?.signatures?.[0]===sig))partialReplaced.add(sig);if(typeof sig==='string'&&tx.meta?.err===null&&Number.isSafeInteger(tx.slot)&&!receiptSources.has(sig))receiptSources.set(sig,{provider:provider==='secondary'?alternateProviderName:providerName,method});}if(method==='getTransaction'&&fullReceipts.has(result?.transaction?.signatures?.[0]))return null;if(method==='getTransactionsForAddress'&&Array.isArray(result?.data))return {...result,data:result.data.filter(tx=>!fullReceipts.has(tx?.transaction?.signatures?.[0]))};return result;};
 const observation={version:1,investigationRevision:32,mint,status:'investigation_completed',observedAt:new Date(now()).toISOString(),scope:'One bounded recent window plus verified creation; histories remain incomplete',historyComplete:false,historicalEvidenceProvenance:{decoderVersion:'creator-token-history-v2-balance-mint-binding',source:'admitted_finalized_rpc',immutableReceiptsRevalidated:true}};
 // Independent archive reads start early; rejection is captured immediately and
 // consumed in the original deterministic merge order. No extra RPC work.
 const preload=operation=>Promise.resolve().then(operation).then(value=>({value}),error=>({error}));
 const consume=async pending=>{const result=await pending;if(result.error)throw result.error;return result.value;};
 const issuanceRead=typeof loadIssuanceFacts==='function'?preload(()=>loadIssuanceFacts(mint)):null;
 const indexedRead=typeof loadIndexedCandidates==='function'?preload(()=>loadIndexedCandidates(mint)):null;

 let holders=[],supply=null,snapshotSlot=null,mintDecimals=null,materialCandidate=null,holderHistories=0,largestSampleTokenAccount=null;
 const materialProofs=[],allocationDiscoveries=[],preciseOutflows=new Map();let holderPhase='largest_accounts';
 // This mandatory snapshot is independent of origin and archive results.
 // Each next read still requires the preceding validated response. Do not
 // start the three-wallet fanout until both chains have settled.
 // A quarantined scan retained no reusable history. On an admitted foreground
 // retry overlap independent reads just as on first inspection.
 const freshWindow=previousObservation==null||(previousObservation.mint===mint&&
  previousObservation.execution?.stopReason==='conflicting_full_receipt_variants'&&
  !previousObservation.creator?.creator&&!previousObservation.creatorHistoryCheckpoint&&
  !previousObservation.transactionCache?.length);
 const sampleHolders=async()=>{
  const largest=await read('getTokenLargestAccounts',[mint,{commitment:'finalized'}]);
  const addresses=(largest?.value||[]).slice(0,20).map(x=>x.address);largestSampleTokenAccount=addresses[0]||null;
  if(!addresses.length)throw Error('NO_HOLDER_ACCOUNTS');
  holderPhase='mint_holder_snapshot';
  const minContextSlot=largest.context?.slot;
  if(!Number.isSafeInteger(minContextSlot)||minContextSlot<0)throw Error('INVALID_MINT_SNAPSHOT');
  const snapshot=()=>read('getMultipleAccounts',[[mint,...addresses],{encoding:'jsonParsed',commitment:'finalized',minContextSlot}]);
  let sample;
  try{sample=await snapshot()}catch(error){
   // A finalized replica can lag behind the largest-accounts response.
   // Only an explicit slot rejection permits one more separately charged read.
   if(error?.code!==-32016||!foreground||!freshWindow||requests>=18)throw error;
   await waitForSlot(400,undefined,{signal:signal??undefined});
   sample=await snapshot();
  }
  if(!Number.isSafeInteger(sample?.context?.slot)||sample.context.slot<minContextSlot)throw Error('INVALID_MINT_SNAPSHOT');
  const m=sample?.value?.[0],mi=m?.data?.parsed?.info;
  if(m?.executable!==false||!TOKEN.has(m.owner)||m.data.parsed.type!=='mint'||mi?.isInitialized!==true||!uint(mi.supply)||BigInt(mi.supply)===0n||!Number.isSafeInteger(sample.context?.slot))throw Error('INVALID_MINT_SNAPSHOT');
  supply=mi.supply;mintDecimals=Number.isInteger(mi.decimals)&&mi.decimals>=0&&mi.decimals<=255?mi.decimals:null;snapshotSlot=sample.context.slot;const grouped=new Map();
  for(const a of sample.value.slice(1)){const i=a?.data?.parsed?.info;if(a?.executable!==false||!TOKEN.has(a.owner)||a.data.parsed.type!=='account'||i?.mint!==mint||!uint(i.tokenAmount?.amount)||!PublicKey.isOnCurve(new PublicKey(i.owner).toBytes())||i.owner==='1nc1nerator11111111111111111111111111111111')continue;grouped.set(i.owner,(grouped.get(i.owner)||0n)+BigInt(i.tokenAmount.amount));}
  materialCandidate=selectMaterialSelfAuthority({mint,supplyRaw:supply,accounts:sample.value.slice(1).map((account,i)=>({pubkey:addresses[i],account}))});
  const owners=[...grouped.keys()];
  holderPhase='owner_classification';
  if(owners.length){const classes=await read('getMultipleAccounts',[owners,{encoding:'base64',commitment:'finalized',minContextSlot:snapshotSlot}]);if(!Number.isSafeInteger(classes.context?.slot)||classes.context.slot<snapshotSlot||classes.value?.length!==owners.length)throw Error('CLASSIFICATION_UNAVAILABLE');owners.forEach((w,i)=>{const a=classes.value[i];if(a!==null&&(a?.owner!=='11111111111111111111111111111111'||a.executable!==false))grouped.delete(w);});}
  holders=[...grouped].map(([wallet,amount])=>({wallet,amountRaw:amount.toString()})).sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:0);
  if(holders.reduce((n,h)=>n+BigInt(h.amountRaw),0n)>BigInt(supply))throw Error('INVALID_SAMPLE_SUM');
 };
 const discover=fn=>{
  if(!foreground||!freshWindow||requests!==0)return fn();
  // First mint-index transport has already entered the native fetch after
  // debit. At most 9 origin requests (4 index + 2 leads + 3 signature path)
  // plus 3 snapshot calls. Shared 18-call and durable budget checks remain.
  let active=true;
  return originDispatch.run(()=>{
   if(active&&!holderRead&&requests===1&&!signal?.aborted)holderRead=preload(sampleHolders);
  },fn).finally(()=>{active=false;});
 };
 // This hint belongs to the actual caller, never the cached/coalesced page.
 // Only the same method and provider pair on an interactive fresh mint qualify.
 let unavailableAt=null;
 const originRead=async(method,params,provider)=>{
  try{return await read(method,params,provider);}
  catch(error){
   if(foreground&&previousObservation==null&&providerName==='alchemy'&&alternateProviderName==='helius'&&
      method==='getTransactionsForAddress'&&provider==='primary'&&params[0]===mint&&
      !params[1]?.paginationToken&&error?.indexedServiceUnavailable===true)unavailableAt=performance.now();
   throw error;
  }
 };
 const archivedOriginReceipts=[];
 if(typeof loadMintOriginReceipts==='function')try{
  const loaded=await loadMintOriginReceipts();signal?.throwIfAborted();const rows=Array.isArray(loaded)?loaded:loaded?.receipts;for(const sig of (loaded?.quarantinedSignatures||[]).slice(0,12))fullReceipts.quarantine(sig);if(!Array.isArray(rows)||rows.length>12||Buffer.byteLength(JSON.stringify(rows))>2097152)throw Error('INVALID_ORIGIN_ARCHIVE');
  for(const row of rows){const tx=row?.transaction,utf8=JSON.stringify(tx);if(row.semanticConflict===true||Buffer.byteLength(utf8)>262144||createHash('sha256').update(utf8).digest('hex')!==row.receiptHash||tx.meta?.err!==null||!Number.isSafeInteger(tx.blockTime)||tx.blockTime>Math.floor(now()/1000))continue;const generic=inspectGenericMintOrigin({mint,transaction:tx});if(!verifyBoundedCreatorOrigin(tx,mint)&&!generic.facts.length&&!generic.cpiIssuanceFacts.length)continue;fullReceipts.register(tx);if(previousObservation?.transactionCache?.some?.(cached=>cached.transaction?.signatures?.[0]===tx.transaction.signatures[0]))partialReplaced.add(tx.transaction.signatures[0]);archivedOriginReceipts.push(tx);receiptSources.set(tx.transaction.signatures[0],{provider:row.sourceProvider,method:row.sourceMethod});}
 }catch{signal?.throwIfAborted();failures.push({producer:'origin_receipt_archive',reason:'archive_restore_unavailable_or_invalid'});}
 archivedOriginReceipts.splice(0,archivedOriginReceipts.length,...archivedOriginReceipts.filter(tx=>!fullReceipts.has(tx.transaction.signatures[0])));
 let origin=null,originFailure=null,originCandidateCount=0;const originDiagnostics=[];let originTransactions=[];
 try{let retainedOrigin=previousObservation?.mint===mint&&Array.isArray(previousObservation.transactionCache)?previousObservation.transactionCache.find(tx=>!fullReceipts.has(tx.transaction?.signatures?.[0])&&verifyBoundedCreatorOrigin(tx,mint)?.creator===previousObservation.creator?.creator):null;

 const archivedVerified=archivedOriginReceipts.filter(tx=>verifyBoundedCreatorOrigin(tx,mint));
 if(archivedVerified.length)retainedOrigin=archivedVerified[0];
 if(retainedOrigin&&previousObservation?.version===1&&((((previousObservation.investigationRevision||0)<32||previousObservation.originReceiptRefresh?.pending===true)&&!retainedOrigin.meta?.logMessages?.length)||typeof onMintOriginReceipts==='function'&&partialCache.has(retainedOrigin)&&!fullReceipts.fullFor(retainedOrigin.transaction?.signatures?.[0]))){
  observation.originReceiptRefresh={pending:true,status:'legacy_logs_unavailable',historyComplete:false};
  const signature=retainedOrigin.transaction?.signatures?.[0];
  if(typeof signature==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature)){
   try{const fresh=await read('getTransaction',[signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);
    if(fresh&&!fullReceipts.has(signature)){retainedOrigin=fresh;observation.originReceiptRefresh={pending:false,status:'verified_immutable_receipt_logs_restored',historyComplete:false};}
   }catch{signal?.throwIfAborted();}
  }
 }
 let joined=true;
 const priorOrigin=previousObservation?.originDiscoveryCheckpoint;
 const originPage=priorOrigin?.mint===mint&&priorOrigin.cursors?.length?(_,fetchPage)=>fetchPage():creatorOriginPage;
 let r=retainedOrigin?(traceEvent('creator_origin_durable_cache_hit'),{data:archivedVerified.length?archivedVerified:[retainedOrigin]}):await traceSpan('creator_origin',()=>discover(()=>originPage(mint,()=>{joined=false;return recoverCreatorOriginCandidates({mint,read:originRead,alternateProvider:!!alternateProviderName,loadIndexedCandidates:indexedRead?()=>consume(indexedRead):null,previous:previousObservation?.originDiscoveryCheckpoint});})));
 if(joined&&!retainedOrigin&&foreground&&previousObservation==null&&alternateProviderName){
  r=await completeSharedMintIndex(r,mint,originRead);
 }
 if(!Array.isArray(r?.data)||r.data.length>12)throw Error('INVALID_ORIGIN_PAGE');observation.originDiscoveryCheckpoint=r.originDiscoveryCheckpoint||null;observation.originRetrieval=r.originRetrieval||{terminalReason:'retained_protocol_origin_receipt'};if(r.originRetrieval?.terminalReason==='origin_retrieval_unavailable'&&!r.originRetrieval.attempts.some(a=>a.status==='returned')){originFailure=r.originRetrieval.attempts.some(a=>a.status==='indexed_method_unsupported')?'indexed_method_unsupported':'provider_temporarily_unavailable';failures.push({producer:'creator_origin',reason:originFailure});}const txs=[...r.data];for(const tx of archivedOriginReceipts)if(txs.length<12&&!txs.some(t=>t.transaction?.signatures?.[0]===tx.transaction?.signatures?.[0]))txs.push(tx);for(const tx of txs)registerReceipt(tx);originTransactions=txs;originCandidateCount=txs.length;for(const tx of txs){if(fullReceipts.has(tx?.transaction?.signatures?.[0]))continue;originDiagnostics.push(diagnoseBoundedCreatorOrigin(tx,mint));const proof=verifyBoundedCreatorOrigin(tx,mint);if(proof){if(origin&&origin.proof.creator!==proof.creator)throw Error('CONFLICTING_CREATOR_EVIDENCE');origin={proof,tx};}}}
 catch(e){origin=null;originFailure=e.message==='CONFLICTING_CREATOR_EVIDENCE'?'conflicting_evidence':e.message==='INVALID_ORIGIN_PAGE'?'invalid_provider_response':e.code===-32601?'indexed_method_unsupported':'provider_temporarily_unavailable';failures.push({producer:'creator_origin',reason:originFailure});}
 // A transaction-local creator role is now verified. These existing read-only
 // archive queries do not depend on issuance restoration; start them during
 // that wait, but keep validation/merge order below unchanged. Abort before
 // dispatch prevents queued reads; already-started callbacks share the admitted
 // route's abort signal and timeout. Every exit drains their captured outcomes.
 const creator=origin?.proof.creator;
 creatorRead=creator&&typeof loadCreatorEvents==='function'?preload(()=>{signal?.throwIfAborted();return loadCreatorEvents(mint,creator);}):null;
 materialRead=creator&&typeof loadMaterialTargets==='function'?preload(()=>{signal?.throwIfAborted();return loadMaterialTargets(mint,creator);}):null;
 const issuanceGroups=[],issuanceDiagnostics=[];
 for(const tx of originTransactions){const signature=tx?.transaction?.signatures?.[0];
  if(!Number.isSafeInteger(tx?.blockTime)||tx.blockTime>Math.floor(now()/1000))continue;
  const source=receiptSources.get(signature),decoded=inspectTokenIssuanceFacts({mint,signature,transaction:tx,sourceProvider:source?.provider||'retained_finalized_rpc',sourceMethod:source?.method||'retained_verified_receipt',observedAt:observation.observedAt});
  issuanceGroups.push(decoded.facts);issuanceDiagnostics.push(...decoded.diagnostics.map(d=>({signature,...d})));
 }
 const protectedIssuanceSignatures=new Set(issuanceGroups.flat().map(e=>e.signature)),archivedIssuanceFactKeys=new Set();
 let previousIssuance=previousObservation?.mint===mint?previousObservation.tokenIssuanceEvidence:null;
 if(typeof loadIssuanceFacts==='function'){
  try{const archived=await consume(issuanceRead);if(!Array.isArray(archived?.groups)||!Array.isArray(archived.quarantinedSignatures))throw Error('INVALID_TOKEN_FACT_ARCHIVE');const blocked=new Set(archived.quarantinedSignatures);if(previousIssuance)previousIssuance={...previousIssuance,facts:(previousIssuance.facts||[]).filter(e=>!blocked.has(e.signature))};for(let i=issuanceGroups.length-1;i>=0;i--)if(issuanceGroups[i].some(e=>blocked.has(e.signature)))issuanceGroups.splice(i,1);issuanceGroups.push(...archived.groups);for(const group of archived.groups)for(const fact of group)archivedIssuanceFactKeys.add(issuanceArchiveSemanticKey(fact));issuanceDiagnostics.push(...archived.quarantinedSignatures.map(signature=>({signature,reason:'archived_issuance_transaction_quarantined'})));observation.issuanceArchiveRestoration={status:blocked.size?'runtime_archive_partially_restored':'runtime_archive_restored',restoredTransactionGroups:archived.groups.length,quarantinedTransactions:blocked.size,historyComplete:false};}
  catch{signal?.throwIfAborted();failures.push({producer:'issuance_archive',reason:'archive_restore_unavailable_or_invalid'});observation.issuanceArchiveRestoration={status:'archive_restore_unavailable_or_invalid',historyComplete:false};}
 }
 const issuance=retainTokenIssuanceFacts({mint,previous:previousIssuance,recovered:issuanceGroups});
 observation.tokenIssuanceEvidence=issuance.evidence;observation.tokenIssuanceDiagnostics=[...issuanceDiagnostics,...issuance.diagnostics].slice(0,256);
 const archivedCreatorEventKeys=new Set();let validatedCreatorArchiveEvents=[];
 let events=creator&&previousObservation?.mint===mint&&previousObservation?.creator?.creator===creator?retainCreatorObservationEvents(previousObservation.creator.events||[]).filter(e=>!partialReplaced.has(e.signature)):[];partialReplaced.clear();const transactions=new Map(),signatures=new Map(),creatorSignatures=new Set();const retainTransaction=transactions.set.bind(transactions);transactions.set=(signature,tx)=>{if(registerReceipt(tx))retainTransaction(signature,partialCache.has(tx)?fullReceipts.fullFor(signature)||tx:tx);else transactions.delete(signature);return transactions;};
 // After the fixed holder branch drains, an empty sample has no wallet
 // fanout or material genesis requests. The first creator page is mandatory
 // irrespective of archive revalidation. Gate page 2+ on the original plan.
 if(origin)transactions.set(origin.proof.creationSignature,origin.tx);
 const historyArgs={mint,creator,origin,read,now,alternateProvider:!!alternateProviderName};
 const attempts=observation.originRetrieval?.attempts;
 const secondaryProved=unavailableAt!==null&&attempts?.length===2&&attempts[0].provider==='primary'&&
  attempts[1].provider==='secondary'&&attempts[1].status==='returned'&&
  observation.originRetrieval.terminalReason==='protocol_origin_receipt_recovered';
 if(creator&&foreground&&previousObservation==null&&holderRead){
  const settled=await holderRead;
  if((!settled.error||settled.error.message==='NO_HOLDER_ACCOUNTS')&&!holders.length&&!materialCandidate&&!signal?.aborted){
   const pagesAllowed=new Promise(resolve=>{releasePages=resolve;});
   firstHistory=preload(()=>traceSpan('creator_history',()=>collectCreatorTokenHistory({
    ...historyArgs,knownTransactions:[...transactions.values()],maxPages:3,allowMore:()=>pagesAllowed,
    // At most one existing transport timeout after the explicit failure.
    preferAlternate:()=>secondaryProved&&performance.now()-unavailableAt<3500
   })));
  }
 }
 if(creator&&typeof loadCreatorEvents==='function'){
  try{const archived=await consume(creatorRead);if(!Array.isArray(archived)||archived.length>512||archived.some(e=>e?.mint!==mint||e?.creator!==creator))throw Error('CREATOR_ARCHIVE_INTEGRITY_FAILURE');validatedCreatorArchiveEvents=archived;events.push(...archived);for(const event of archived)archivedCreatorEventKeys.add(creatorArchiveSemanticKey(event));const quarantined=archived.filter(e=>e.archiveQuarantined===true).length;observation.creatorArchiveRestoration={status:quarantined?'runtime_archive_partially_restored':'runtime_archive_restored',restoredEventCount:archived.length-quarantined,quarantinedEventCount:quarantined,historyComplete:false};}
  catch{signal?.throwIfAborted();failures.push({producer:'creator_archive',reason:'archive_restore_unavailable_or_invalid'});observation.creatorArchiveRestoration={status:'archive_restore_unavailable_or_invalid',historyComplete:false};}
 }
 let archivedMaterial={facts:[],conflictingInstructionIds:[]};
 if(creator&&typeof loadMaterialTargets==='function'){
  try{archivedMaterial=await consume(materialRead);if(!Array.isArray(archivedMaterial?.facts)||!Array.isArray(archivedMaterial.conflictingInstructionIds))throw Error('INVALID_MATERIAL_ARCHIVE');events=mergeMaterialArchiveEvents(events,archivedMaterial.facts);for(const fact of archivedMaterial.facts)archivedCreatorEventKeys.add(creatorArchiveSemanticKey(fact.sourceEvent));events=events.map(e=>archivedMaterial.conflictingInstructionIds.includes(e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer'))?{...e,independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:'conflicting_material_target'}:e);observation.materialTargetArchiveRestoration={status:archivedMaterial.conflictingInstructionIds.length?'runtime_archive_partially_restored':'runtime_archive_restored',restoredTargetCount:archivedMaterial.facts.length,conflictingInstructionCount:archivedMaterial.conflictingInstructionIds.length,historyComplete:false};}
  catch{signal?.throwIfAborted();failures.push({producer:'material_target_archive',reason:'archive_restore_unavailable_or_invalid'});observation.materialTargetArchiveRestoration={status:'archive_restore_unavailable_or_invalid',historyComplete:false};}
 }
 if(creator&&previousObservation?.mint===mint&&previousObservation?.creator?.creator===creator){
  try{archivedMaterial=combineMaterialTargetFacts({archived:archivedMaterial,previousFacts:previousObservation.materialTransferTargetFacts||[],mint,creator,now:now()});events=mergeMaterialArchiveEvents(events,archivedMaterial.facts,{retainedFacts:archivedMaterial.retainedFacts});for(const fact of archivedMaterial.facts)archivedCreatorEventKeys.add(creatorArchiveSemanticKey(fact.sourceEvent));events=events.map(event=>archivedMaterial.conflictingInstructionIds.includes(event.signature+':'+event.instructionIndex+':'+String(event.innerInstructionIndex??'outer'))?{...event,independentlyVerified:false,archiveQuarantined:true,archiveQuarantineReason:'conflicting_material_target'}:event);}
  catch{failures.push({producer:'retained_material_targets',reason:'retained_material_target_integrity_failure'});}
 }
 const retainedCreatorEventCount=events.length;
 const archivePlan=planCreatorArchiveRevalidation({mint,creator,validatedArchiveEvents:validatedCreatorArchiveEvents,previousObservation,previous:previousObservation?.creatorArchiveRevalidationCheckpoint,preferredSignatures:[...archivedMaterial.facts,...(previousObservation?.materialTransferInvestigations||[])].filter(target=>target.mint===mint&&target.creator===creator).map(target=>target.signature)});
 releasePages?.(archivePlan.pendingSignatures.length===0);
 const archiveTargets=new Set(archivePlan.selectedSignatures),archiveAttempts=[];
 if(origin){const launch=reconcileCreatorLaunchTransaction({mint,creator,signature:origin.proof.creationSignature,transaction:origin.tx});if(launch.event)events.push(launch.event);}
 try{
  if(holderRead)await consume(holderRead);else await sampleHolders();
  const historyHolders=holders.slice(0,materialCandidate?2:3);holderHistories=historyHolders.length;
  // These already-selected wallet windows are independent. Await every charged
  // read before deterministic merging, including failures; no transport escapes
  // the bounded pass. Failure may consume the other planned window reads.
  holderPhase='recent_holder_history';
  const historyRows=await Promise.allSettled(historyHolders.map(h=>traceSpan('holder_recent_history',()=>read('getSignaturesForAddress',[h.wallet,{limit:6,commitment:'finalized'}]))));
  for(const row of historyRows){
   if(row.status==='rejected')throw row.reason;
   if(row.value!=null&&!Array.isArray(row.value))throw Error('INVALID_HOLDER_HISTORY');
   for(const r of row.value||[])if(r.err===null&&Number.isSafeInteger(r.blockTime)&&r.blockTime>=Math.floor(now()/1000)-7*86400)signatures.set(r.signature,(signatures.get(r.signature)||0)+1);
  }
 }catch(error){holders=[];
  const knownCodes=new Set(['NO_HOLDER_ACCOUNTS','INVALID_MINT_SNAPSHOT','CLASSIFICATION_UNAVAILABLE','INVALID_SAMPLE_SUM','INVALID_HOLDER_HISTORY','PROVIDER_BUDGET','CAPACITY_RATE_LIMIT','CAPACITY_EXHAUSTED','REQUEST_DEADLINE','LEASE_EXPIRED','BOUNDED_REQUEST_LIMIT','BOUNDED_RESPONSE_LIMIT','PROVIDER_TEMPORARILY_UNAVAILABLE']);
  const value=error?.code??error?.message,failureCode=typeof value==='number'&&[-32016,-32005,-32601,-32602].includes(value)?value:knownCodes.has(value)?value:error?.name==='AbortError'?'REQUEST_CANCELLED':'UNCLASSIFIED_RETRIEVAL_OR_VALIDATION_FAILURE';
  failures.push({producer:'holder_relationships',reason:'eligible_snapshot_or_recent_history_unavailable',phase:holderPhase,failureCode});
 }
 observation.materialAccountInvestigation={status:'no_material_candidate',requests:0};
 if(materialCandidate){const material=await traceSpan('material_allocation_genesis',()=>recoverMaterialAccountGenesis({candidate:materialCandidate,mint,read,now}));observation.materialAccountInvestigation={...material,transactions:undefined,tokenAccount:materialCandidate.pubkey,scope:'One material unclassified self-authority token account; replaces third holder history, not a backfill.'};for(const tx of material.transactions)transactions.set(tx.transaction.signatures[0],tx);}
 observation.adaptiveCreator={status:'not_triggered',additionalRequests:0};
 if(creator){
  for(const tx of reusableCreatorTransactions(previousObservation,mint,creator)){transactions.set(tx.transaction.signatures[0],tx);traceEvent('creator_transaction_cache_hit');}
  const history=firstHistory?await consume(firstHistory):await traceSpan('creator_history',()=>collectCreatorTokenHistory({...historyArgs,previous:prepareCreatorHistoryCheckpoint(previousObservation,mint,creator,now()),knownTransactions:[...transactions.values()],maxPages:archivePlan.pendingSignatures.length?1:3}));
  observation.creatorHistoryRetrievalPages=history.retrievalPages;
  observation.adaptiveCreator={...history,transactions:undefined,retrievalPages:undefined};observation.creatorHistoryCheckpoint=history.checkpoint;if(history.checkpoint&&previousObservation?.creatorHistoryCheckpoint?.mint===mint&&previousObservation.creatorHistoryCheckpoint.creator===creator&&previousObservation.creatorHistoryCheckpoint.walletDiscovery)observation.creatorHistoryCheckpoint={...history.checkpoint,walletDiscovery:previousObservation.creatorHistoryCheckpoint.walletDiscovery};
  for(const tx of history.transactions){const sig=tx.transaction.signatures[0];transactions.set(sig,tx);creatorSignatures.add(sig);}
  if(history.status==='targeted_history_unavailable'||history.status==='token_account_discovery_unavailable')failures.push({producer:'creator_history',reason:history.status});
 }
 // Reserve creator candidates before overlapping holder activity. No shared transfer may starve the creator history.
 const retainedRecipientTargets=creator?[...retainedMaterialRecipients({mint,creator,events,previousObservation,supplyRaw:supply,validatedHistoricalTargets:archivedMaterial.facts}),...retainedMaterialRecipients({mint,creator,events,supplyRaw:supply,previousObservation:{mint,creator:{creator},materialTransferInvestigations:archivedMaterial.facts},validatedHistoricalTargets:archivedMaterial.facts})].filter(t=>!archivedMaterial.conflictingInstructionIds.includes(t.signature+':'+t.instructionIndex+':'+String(t.innerInstructionIndex??'outer'))):[];
 const knownJupiterLockAllocations=creator?projectJupiterLockHistoricalAllocations({mint,creator,events:[...events,...[...transactions.values()].flatMap(transaction=>verifyJupiterLockCreatorMovements({mint,creator,transaction}).events)]}):[];
 const lockReadReserve=knownJupiterLockAllocations.length?2:0;
 const recipientReadReserve=(retainedRecipientTargets.length&&!materialCandidate?2:1)+lockReadReserve;
 for(const signature of archivePlan.selectedSignatures){signatures.set(signature,1000000);creatorSignatures.add(signature);}
 const priority=[...signatures].sort((a,b)=>Number(creatorSignatures.has(b[0]))-Number(creatorSignatures.has(a[0]))||b[1]-a[1]);
 // Extra token-specific pages replace holder receipt reads; the existing total
 // request ceiling and provider guard remain unchanged.
 const extraHistoryReads=Math.max(0,(observation.adaptiveCreator.additionalRequests||0)-2);
 const selected=priority.slice(0,Math.min(Math.max(0,maxTransactions-extraHistoryReads),Math.max(0,18-requests-recipientReadReserve)));
 for(const [signature] of selected){if(archiveTargets.has(signature))archiveAttempts.push(signature);if(transactions.has(signature)&&(!archiveTargets.has(signature)||receiptSources.has(signature)))continue;if(requests>=18){observation.earlyStop='bounded_request_budget_exhausted';break;}try{const tx=await read('getTransaction',[signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);if(tx?.transaction?.signatures?.[0]===signature&&tx.meta?.err===null){transactions.set(signature,tx);
   const network=extractHolderNetworkTransfers({transaction:tx,signature});
   const eligible=new Map(holders.map(h=>[h.wallet,BigInt(h.amountRaw)]));
   const decisive=network.valid&&network.transfers.some(t=>eligible.has(t.from)&&eligible.has(t.to)&&t.from!==t.to&&(t.assetType==='SOL'?t.innerInstructionIndex===null&&BigInt(t.amountRaw)>=50000000n:t.mint===mint&&BigInt(t.amountRaw)*10000n>=BigInt(supply))&&(eligible.get(t.from)+eligible.get(t.to))*100n>=BigInt(supply)*20n);
   if(decisive){observation.materialRelationshipObserved=true;if(!selected.some(([s])=>creatorSignatures.has(s)&&!transactions.has(s))){observation.earlyStop='material_connected_exposure_observed';break;}}
  }else failures.push({producer:'transaction',reason:'transaction_unavailable_or_failed'});}catch{failures.push({producer:'transaction',reason:'provider_temporarily_unavailable'});break;}}
 // Token-specific indexed pages contain complete transactions; no separate
 // per-signature fetch is charged for the same immutable transaction.
 observation.routedTradeDiagnostics=[];observation.jupiterLockDiagnostics=[];
 const memberSet=new Set(holders.map(h=>h.wallet)),members=new Set(),relationships=[],fundingObservations=[];
 const interpretTransaction=async(signature,tx)=>{if(fullReceipts.has(signature))return;if(partialReplaced.has(signature)){events=events.filter(e=>e.signature!==signature);partialReplaced.delete(signature);if(signature===origin?.proof.creationSignature){const refreshedLaunch=reconcileCreatorLaunchTransaction({mint,creator,signature,transaction:tx});if(refreshedLaunch.event)events.push(refreshedLaunch.event);}}
  signal?.throwIfAborted();
  if(materialCandidate){const discovered=discoverStreamflowAllocation({mint,tokenAccount:materialCandidate.pubkey,transaction:tx});if(discovered)allocationDiscoveries.push(discovered);}
  // An escrow sender is not automatically the original token creator.
  const fundingSigner=tx.transaction?.message?.instructions?.[1]?.accounts?.[0];
  const escrow=typeof fundingSigner==='string'?verifyStreamflowCreatorEscrowTransfer({mint,creator:fundingSigner,transaction:tx}):null;
  if(escrow?.verified)materialProofs.push({...escrow,fundingSigner,signature,slot:tx.slot});
  if(creator){await traceSpan('creator_transaction_decoding',async()=>{
   const routed=inspectRoutedTokenTrades({mint,creator,signature,transaction:tx}),launchTrade=inspectLaunchLabTrade({mint,creator,signature,transaction:tx}),dbcTrade=inspectDirectDbcTrade({mint,creator,signature,transaction:tx}),legacyDbcTrade=dbcTrade.event||!tx.transaction.message.instructions.some(ix=>ix.programId==='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN')?{event:null,status:'legacy_decoder_not_applicable',reason:null}:inspectLegacyDbcTrade({mint,creator,signature,transaction:tx});const verifiedTrades=[...(routed.events||[]).map(event=>({event})),launchTrade,dbcTrade,legacyDbcTrade].filter(p=>p.event);const tradeIds=verifiedTrades.map(p=>p.event.instructionIndex+':'+p.event.innerInstructionIndex),unambiguousTrades=new Set(tradeIds).size===tradeIds.length;if(unambiguousTrades)events.push(...verifiedTrades.map(p=>p.event));observation.routedTradeDiagnostics.push({signature,slot:tx.slot,status:verifiedTrades.length&&unambiguousTrades?'verified_target_trades':!unambiguousTrades?'ambiguous_multiple_trade_proofs':routed.status,reason:verifiedTrades.length&&unambiguousTrades?null:routed.reason,protocolChecks:[{decoder:'pump-trade-cpi-boundary-v10',status:routed.status,reason:routed.reason},{decoder:'launchlab-economic-boundary-v1',status:launchTrade.status,reason:launchTrade.reason},{decoder:'meteora-dbc-direct-exact-in-quote-fee-v2',status:dbcTrade.status,reason:dbcTrade.reason},...(legacyDbcTrade.status==='legacy_decoder_not_applicable'?[]:[{decoder:'meteora-dbc-legacy-two-event-exact-in-v1',status:legacyDbcTrade.status,reason:legacyDbcTrade.reason}])]});
   const lock=verifyJupiterLockCreatorMovements({mint,creator,transaction:tx});if(lock.verified)events.push(...lock.events);if(tx.transaction?.message?.instructions?.some(ix=>ix.programId===JUPITER_LOCK_PROGRAM))observation.jupiterLockDiagnostics.push({signature,slot:tx.slot,status:lock.verified?'verified_escrow_movement':'unsupported_or_unverified_escrow_movement',reason:lock.reason||null});
   const receipt=verifyCreatorDirectMovement({mint,creator,signature,transaction:tx})||reconcileCreatorReceipt({mint,creator,signature,transaction:tx})||verifyPumpHolderRewardReceipt({mint,creator,signature,transaction:tx});if(receipt)events.push(receipt);
   const independentSettlement=extractIndependentPumpFunBuySettlement({mint,creator,signature,transaction:tx});
   if(independentSettlement){const buy=promotePumpFunCreatorBuy({mint,creator,signature,transaction:tx,independentSettlement});if(buy.status==='VERIFIED')events.push(buy.event);}
   const settlement=extractPumpFunSettlementEvidence({mint,creator,signature,transaction:tx});
   if(settlement){const verified=verifyPumpFunCreatorSettlement({candidate:{status:'CORROBORATED_CANDIDATE',saleVerified:false,signature,creator,mint,soldRaw:settlement.soldRaw},settlement});
    const groups=groupPumpFunSellInnerInstructions({transaction:tx});
    if(verified.status==='VERIFIED'&&groups.length===1){const g=groups[0];const indices=g.innerInstructions.map((ix,i)=>({ix,i})).filter(({ix})=>['transfer','transferChecked'].includes(ix.parsed?.type)&&String(ix.parsed.info?.tokenAmount?.amount??ix.parsed.info?.amount)===settlement.soldRaw);
     if(indices.length===1)events.push({signature,instructionIndex:g.outerInstructionIndex,innerInstructionIndex:indices[0].i,mint,creator,type:'VERIFIED_SALE',timestamp:tx.blockTime,amountRaw:settlement.soldRaw,independentlyVerified:true,instructionVerified:true,settlementVerified:true});
    }
   }
   const streamFunding=verifyStreamflowFundingBoundary({mint,sender:creator,transaction:tx});
   if(streamFunding){for(const event of streamFunding.events){events.push(event);preciseOutflows.set(event.signature+':'+event.instructionIndex+':'+event.innerInstructionIndex,event);}}
   else if(escrow?.verified&&fundingSigner===creator)events.push(escrow.event);
   const signedBurn=verifyCreatorSignedBurn({mint,creator,signature,transaction:tx});if(signedBurn)events.push(signedBurn);
   const outflow=reconcileCreatorNonSaleOutflow({mint,creator,signature,transaction:tx});if(outflow.event&&(outflow.event.type!=='VERIFIED_BURN'||verifySignedBurnInstructionV2(tx)))events.push(outflow.event);});}
  const network=extractHolderNetworkTransfers({transaction:tx,signature});
  if(network.valid)for(const t of network.transfers){if(memberSet.has(t.to)&&!memberSet.has(t.from)&&t.assetType==='SOL'&&t.innerInstructionIndex===null&&BigInt(t.amountRaw)>=50000000n&&PublicKey.isOnCurve(new PublicKey(t.from).toBytes()))fundingObservations.push({...t,sourceClassification:'unresolved',commonOwnershipEstablished:false});if(!memberSet.has(t.from)||!memberSet.has(t.to)||t.from===t.to)continue;const material=t.assetType==='SOL'?t.innerInstructionIndex===null&&BigInt(t.amountRaw)>=50000000n:t.mint===mint&&supply&&BigInt(t.amountRaw)*10000n>=BigInt(supply);if(!material)continue;members.add(t.from);members.add(t.to);relationships.push({...t,relation:'observed_material_transfer',commonOwnershipEstablished:false});}
 };
 for(const [signature,tx] of transactions)await interpretTransaction(signature,tx);
 // Recovery is integrated below before final event provenance and scoring.
 if(creator){
  const provisionalEvents=deduplicateCreatorEvents(events),provisionalLedger=summarizeCreatorAcquisitionLedger({mint,creator,events:provisionalEvents,historyComplete:false,attributionComplete:false});
  const provisional=creatorClosingWindow({mint,creator,events:provisionalEvents,origin,currentWallet:observation.adaptiveCreator.currentWallet,transactions}),provisionalAccounting=provisional.accounting;
  const negativeScopedFlow=provisional.slotBoundaryVerified&&BigInt(provisional.ledger.reconciledRemainingRaw)<0n;
  const recoveryAccounting=provisionalAccounting.unexplainedDifferenceRaw!==null?provisionalAccounting:negativeScopedFlow?{unexplainedDifferenceRaw:provisional.ledger.reconciledRemainingRaw,scope:'negative_recovered_flow_subtotal_within_closing_slot_opening_balance_unverified'}:null;
  const recoveryReason=provisionalLedger.acceptedCount===0?'no_recovered_events':negativeScopedFlow?'missing_opening_or_acquisition_evidence':null;
  if(recoveryReason||recoveryAccounting?.unexplainedDifferenceRaw&&recoveryAccounting.unexplainedDifferenceRaw!=='0'){
   observation.adaptiveCreator.paginationRemaining=true;
   observation.creatorRecoveryPlan={status:'bounded_recovery_deferred_request_budget',deferredReason:requests>=18-recipientReadReserve?'remaining_requests_reserved_for_controls':'receipt_budget_exhausted',historyComplete:false,economicEventsInferred:false,samePass:{recoveredReceipts:0,additionalRequests:0}};
   if(requests<18-recipientReadReserve&&[...transactions.keys()].filter(signature=>signature!==origin.proof.creationSignature).length<maxTransactions)try{
    const beforeRequests=requests,checkpoint=observation.creatorHistoryCheckpoint||{version:1,mint,creator,decoderEpoch:CREATOR_HISTORY_DECODER_EPOCH,completedTargets:[],historyComplete:false};
    const recoveryRead=(method,params,provider)=>{signal?.throwIfAborted();if(requests>=18-recipientReadReserve)throw Error('BOUNDED_REQUEST_LIMIT');return read(method,params,provider);};
    const recovered=await discoverCreatorHistoricalAccounts({mint,creator,origin,accounting:recoveryAccounting,recoveryReason,checkpoint,read:recoveryRead,now:now()});
    const {transactions:discoveryReceipts=[],...discoveryCheckpoint}=recovered;
    const associations=new Map((checkpoint.accountAssociations||[]).map(a=>[a.address,a]));
    for(const a of recovered.associations||[])associations.set(a.address,a);
    let remainingReceiptSlots=Math.max(0,maxTransactions-[...transactions.keys()].filter(signature=>signature!==origin.proof.creationSignature).length),recoveredReceipts=0;
    const decodeRecovered=async receipts=>{
     let omitted=0;
     for(const tx of receipts){
      signal?.throwIfAborted();
      const signature=tx?.transaction?.signatures?.[0];
      if(transactions.has(signature))continue;
      if(!remainingReceiptSlots){omitted++;continue;}
      transactions.set(signature,tx);creatorSignatures.add(signature);remainingReceiptSlots--;recoveredReceipts++;
      await interpretTransaction(signature,tx);
     }
     return omitted;
    };
    const omittedDiscovery=await decodeRecovered(discoveryReceipts);
    // Never advance a wallet page beyond receipts left uninterpreted by this
    // pass. Associations survive so an authorized continuation can resume.
    const priorDiscovery=checkpoint.walletDiscovery?.mint===mint&&checkpoint.walletDiscovery.creator===creator&&checkpoint.walletDiscovery.associationEpoch===discoveryCheckpoint.associationEpoch?checkpoint.walletDiscovery:null;
    const walletDiscovery=omittedDiscovery?{...discoveryCheckpoint,paginationToken:priorDiscovery?.paginationToken||null,cursorHashes:priorDiscovery?.cursorHashes||[],exhausted:false,receiptBudgetRemaining:false}:discoveryCheckpoint;
    observation.creatorHistoryCheckpoint={...checkpoint,accountAssociations:[...associations.values()].slice(0,256),walletDiscovery};
    const pendingAccounts=(recovered.associations||[]).some(a=>!(checkpoint.completedTargets||[]).includes(a.address));
    let omittedHistory=0,historyStatus='deferred_to_authorized_continuation';
    if(requests<18-recipientReadReserve&&remainingReceiptSlots>0&&pendingAccounts&&inventoryResponses.has(creator)){
     const beforeHistory=observation.creatorHistoryCheckpoint;
     const history=await collectCreatorTokenHistory({mint,creator,origin,previous:beforeHistory,knownTransactions:[...transactions.values()],now,maxPages:1,alternateProvider:!!alternateProviderName,read:(method,params,provider)=>method==='getTokenAccountsByOwner'?Promise.resolve(inventoryResponses.get(creator)):recoveryRead(method,params,provider)});
     omittedHistory=await decodeRecovered(history.transactions);
     // A partial interpretation must replay the indexed page, rather than
     // silently certifying its returned cursor as processed.
     if(history.checkpoint&&!omittedHistory)observation.creatorHistoryCheckpoint={...history.checkpoint,walletDiscovery};
     historyStatus=omittedHistory?'receipt_budget_exhausted_page_not_advanced':history.status;
     observation.creatorHistoryRetrievalPages.push(...history.retrievalPages);
     observation.adaptiveCreator.tokenAccountsDiscovered=Math.max(observation.adaptiveCreator.tokenAccountsDiscovered||0,history.tokenAccountsDiscovered||0);
     observation.adaptiveCreator.paginationRemaining=!!(omittedDiscovery||omittedHistory||history.paginationRemaining||!recovered.exhausted||(observation.creatorHistoryCheckpoint.accountAssociations||[]).some(a=>!(observation.creatorHistoryCheckpoint.completedTargets||[]).includes(a.address)));
    }
    observation.creatorRecoveryPlan={...discoveryCheckpoint,paginationToken:undefined,cursorHashes:undefined,associations:undefined,samePass:{recoveredReceipts,additionalRequests:requests-beforeRequests,omittedReceipts:omittedDiscovery+omittedHistory,historyStatus,historyComplete:false}};
    observation.adaptiveCreator.recoveryRequests=requests-beforeRequests;
   }catch(e){signal?.throwIfAborted();observation.creatorRecoveryPlan={status:'bounded_account_discovery_unavailable',historyComplete:false,economicEventsInferred:false};failures.push({producer:'discrepancy_account_discovery',reason:'bounded_recovery_unavailable'});}
  }
 }
 observation.verifiedEscrowFundingWindows=materialProofs.filter(p=>p.fundingSigner===creator).map(p=>({mint,creator,signature:p.signature,slot:p.slot,instructionIndex:p.event.instructionIndex,innerInstructionIndex:p.event.innerInstructionIndex,openingRaw:p.sourceRawBefore,outflowRaw:p.event.amountRaw,closingRaw:p.sourceRawAfter,classification:'verified_external_transfer',historyComplete:false}));
 observation.materialAllocationEvidence={version:1,mint,observedAt:observation.observedAt,snapshotSlot:null,allocations:[],limitations:[]};
 // At most one fresh control read. All other discovery and decoding remains in
 // the original seventeen-request plan; the existing eighteenth slot is optional.
 const proof=materialProofs.find(p=>p.escrow===materialCandidate?.pubkey)||allocationDiscoveries.find(p=>p.escrow===materialCandidate?.pubkey);
 if(proof?.decoderVersion==='streamflow-create-metadata-binding-v1')observation.materialAccountInvestigation={...observation.materialAccountInvestigation,protocol:'streamflow',metadataDiscovery:proof};
 if(proof&&requests<18){try{
  const fresh=await read('getMultipleAccounts',[[proof.metadata,proof.escrow,STREAMFLOW_PROGRAM,STREAMFLOW_PROGRAM_DATA],{encoding:'base64',dataSlice:{offset:0,length:1104},commitment:'finalized',...(snapshotSlot!==null?{minContextSlot:snapshotSlot}:{})}]);
  if(!Number.isSafeInteger(fresh?.context?.slot)||fresh.context.slot<(snapshotSlot??0)||!Array.isArray(fresh.value)||fresh.value.length!==4)throw Error('INVALID_CONTROL_SNAPSHOT');
  const observedAt=new Date(now()).toISOString(),controlEvidence=verifyStreamflowAllocationControls({metadataAddress:proof.metadata,metadataAccount:fresh.value[0],tokenAccountAddress:proof.escrow,tokenAccount:normalizeStreamflowEscrowAccount(fresh.value[1]),mint,observedAt,evidenceSlot:fresh.context.slot,supportingSignature:proof.signature});
  if(controlEvidence&&proof.sender&&controlEvidence.sender!==proof.sender)throw Error('METADATA_SENDER_BINDING_MISMATCH');
  const upgradeControl=verifyStreamflowUpgradeControl({programAccount:fresh.value[2],programDataAddress:STREAMFLOW_PROGRAM_DATA,programDataAccount:fresh.value[3],dataSlice:{offset:0,length:1104}});
  if(controlEvidence&&upgradeControl){controlEvidence.upgradeControl=upgradeControl;controlEvidence.programUpgradeAuthorityVerified=true;controlEvidence.limitations=controlEvidence.limitations.filter(s=>!s.startsWith('Deployed program upgrade authority'));controlEvidence.limitations.push(upgradeControl.programUpgradeable?'Observed program upgrade authority can change code; current local restrictions are not a permanent guarantee.':'No loader upgrade authority observed; internal administrative paths remain unassessed.');}
  observation.materialAllocationEvidence.snapshotSlot=fresh.context.slot;
  observation.materialAllocationEvidence.observedAt=observedAt;
  observation.materialAllocationEvidence.allocations.push({tokenAccount:proof.escrow,metadataAddress:proof.metadata,proofSignature:proof.signature,proofSlot:proof.slot,controlEvidence,observedAt,snapshotSlot:fresh.context.slot});
  if(!controlEvidence)observation.materialAllocationEvidence.limitations.push('Fresh allocation controls could not be verified against the supported metadata layout.');
 }catch{observation.materialAllocationEvidence.limitations.push('Fresh allocation metadata or escrow account retrieval unavailable; funding transfer remains verified, current release controls unresolved.');}}
 else if(proof)observation.materialAllocationEvidence.limitations.push('Existing investigation budget exhausted before current allocation control refresh.');
 observation.materialTransferInvestigations=[];
 if(creator&&!proof){
  const candidates=[...events.map(event=>materialTransferRecipient({mint,creator,event,transaction:transactions.get(event.signature),supplyRaw:supply})).filter(Boolean),...retainedRecipientTargets],byIdentity=new Map(),conflicts=new Set(archivedMaterial.conflictingInstructionIds);
  const fields=['mint','creator','signature','slot','instructionIndex','innerInstructionIndex','sourceTokenAccount','destinationTokenAccount','recipientAuthorityAtTransfer','amountRaw','decimals','tokenProgram'];
  for(const target of candidates){const id=target.signature+':'+target.instructionIndex+':'+String(target.innerInstructionIndex??'outer'),old=byIdentity.get(id);if(old&&fields.some(k=>(old[k]??null)!==(target[k]??null))){conflicts.add(id);byIdentity.delete(id);}else if(!conflicts.has(id))byIdentity.set(id,target);}
  observation.materialTransferDiagnostics=[...conflicts].map(instructionIdentifier=>({instructionIdentifier,reason:'conflicting_material_recipient_proof'}));
  const recipients=[...byIdentity.values()].sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:0);
  if(recipients.length){const target=recipients[0],investigation=requests<18?await investigateMaterialRecipient({target,read,now,minContextSlot:Math.max(snapshotSlot??0,target.slot),largestSampleTokenAccount}):{...target,status:'current_recipient_unresolved',historyLimitation:'Existing investigation budget exhausted before recipient refresh.',historyComplete:false};
   const priorHistory=retainedMaterialRecipientHistory({target,previousObservation});
   let recipientArchive={events:[],conflictingInstructionIds:[]};
   if(typeof loadMaterialRecipientEvents==='function'){
    try{recipientArchive=await loadMaterialRecipientEvents(mint,target);if(!Array.isArray(recipientArchive.events)||!Array.isArray(recipientArchive.conflictingInstructionIds)||recipientArchive.events.length>96||recipientArchive.validatedEvents&&(!Array.isArray(recipientArchive.validatedEvents)||recipientArchive.validatedEvents.length>512))throw Error('INVALID_MATERIAL_RECIPIENT_ARCHIVE');investigation.recipientArchiveRestoration={status:recipientArchive.conflictingInstructionIds.length?'runtime_archive_partially_restored':'runtime_archive_restored',restoredEventCount:recipientArchive.totalVerifiedEventCount??recipientArchive.events.length,quarantinedInstructionCount:recipientArchive.conflictingInstructionIds.length,historyComplete:false};}
    catch{signal?.throwIfAborted();recipientArchive={events:[],conflictingInstructionIds:[]};failures.push({producer:'material_recipient_archive',reason:'archive_restore_unavailable_or_invalid'});investigation.recipientArchiveRestoration={status:'archive_restore_unavailable_or_invalid',historyComplete:false};}
   }
   investigation.recipientHistory=await investigateMaterialRecipientHistory({target,read,now,sourceProvider:providerName,previous:priorHistory,archivedEvents:recipientArchive.validatedEvents||recipientArchive.events,conflictingInstructionIds:recipientArchive.conflictingInstructionIds});
   if(requests>=18&&investigation.recipientHistory.status==='recipient_history_unavailable')investigation.historyLimitation='Existing investigation budget exhausted before downstream recipient history.';
   investigation.allocationOverlapEvidence={sampledLargestTokenAccount:largestSampleTokenAccount,snapshotSlot,recipientIsSameTokenAccount:largestSampleTokenAccount===null?null:target.destinationTokenAccount===largestSampleTokenAccount,transfersToSampledLargest:(investigation.recipientHistory?.events||[]).filter(e=>e.direction==='outgoing'&&e.destinationTokenAccount===largestSampleTokenAccount).map(e=>({signature:e.signature,instructionIndex:e.instructionIndex,innerInstructionIndex:e.innerInstructionIndex,slot:e.slot,timestamp:e.timestamp,amountRaw:e.amountRaw})),historicalBalanceOverlapEstablished:false,commonOwnershipEstablished:false,exposuresAdded:false,scope:'Exact account-address flow comparison only; historical and current observations retain separate timestamps.'};
   observation.materialTransferInvestigations.push(investigation);
   if(investigation.status!=='current_recipient_observed'||investigation.historyLimitation||investigation.recipientHistory?.status!=='bounded_recipient_history_assessed'||investigation.recipientHistory?.checkpoint?.addressWindowExhausted!==true)observation.adaptiveCreator.paginationRemaining=true;}
 }
 const holderSetHash=createHash('sha256').update(JSON.stringify(holders.map(h=>[h.wallet,h.amountRaw]).sort())).digest('hex');
 observation.holderRelationships=holders.length?{version:2,mint,sampleWallets:holders,holderSetHash,snapshotSlot,supplyRaw:supply,observedAt:observation.observedAt,eligibleWallets:holders.length,connectedExposurePct:Number(holders.filter(h=>members.has(h.wallet)).reduce((n,h)=>n+BigInt(h.amountRaw),0n)*1000000n/BigInt(supply))/10000,relationshipCount:relationships.length,relationships,fundingObservations,historyComplete:false,commonOwnershipEstablished:false,coverageScope:'Recent seven days; up to three eligible wallet histories (two when replaced by a material account genesis read) and eight prioritized transactions, plus token-specific creator history. No wallet-independence claim.'}:null;
 const retainedEvents=events.slice(0,retainedCreatorEventCount);
 const emittedEvents=events.slice(retainedCreatorEventCount).map(e=>{const precise=preciseOutflows.get(e.signature+':'+e.instructionIndex+':'+e.innerInstructionIndex);return precise&&e.type==='EXTERNAL_TRANSFER_OUT'&&!e.transferMechanism&&e.mint===precise.mint&&e.creator===precise.creator&&e.amountRaw===precise.amountRaw?{...e,...precise}:e;});
 const currentPassEvents=retainCreatorEventProvenance(emittedEvents,{mint,creator,transactions,sources:receiptSources,observedAt:observation.observedAt,attributionBasis:origin?.proof.attributionMethod||null});
 const supersessionDiagnostics=[];
 events=deduplicateCreatorEvents(canonicalizeCurrentCreatorTradeProofs(supersedeReverifiedCreatorArchive([...retainedEvents,...currentPassEvents],transactions,receiptSources,{currentPassEvents,validatedArchiveEvents:validatedCreatorArchiveEvents,supersessionDiagnostics})));
 const remainingArchiveSignatures=new Set(events.filter(event=>event.archiveQuarantined===true&&event.archiveQuarantineReason==='obsolete_producer').map(event=>event.signature));
 observation.creatorArchiveRevalidation={status:remainingArchiveSignatures.size?'bounded_revalidation_pending':'no_obsolete_archive_proofs_pending',pendingTransactions:remainingArchiveSignatures.size,attemptedTransactions:archiveAttempts.length,selectedTransactions:archiveTargets.size,recoveredTransactions:archivePlan.pendingSignatures.filter(signature=>!remainingArchiveSignatures.has(signature)).length,historyComplete:false};
 observation.creatorArchiveRevalidationCheckpoint={version:1,mint,creator,lastAttemptedSignature:archiveAttempts.at(-1)||archivePlan.lastAttemptedSignature};
 if(remainingArchiveSignatures.size)observation.adaptiveCreator.paginationRemaining=true;
 const freshTargetFacts=createMaterialTargetFacts({mint,creator,events,transactions,supplyRaw:supply,now:now()}),targetFactMap=new Map();
 for(const fact of [...archivedMaterial.facts,...freshTargetFacts]){const id=fact.signature+':'+fact.instructionIndex+':'+String(fact.innerInstructionIndex??'outer');if(!targetFactMap.has(id)&&!archivedMaterial.conflictingInstructionIds.includes(id))targetFactMap.set(id,fact);}
 const targetFacts=[...targetFactMap.values()];
 observation.materialTransferTargetFacts=targetFacts.slice(0,16);
 if(targetFacts.length>16){observation.materialTargetArchiveRetention={status:'bounded_target_retention',omittedFactVariants:targetFacts.length-16,historyComplete:false};observation.adaptiveCreator.paginationRemaining=true;}
 observation.jupiterLockAllocations=creator?projectJupiterLockHistoricalAllocations({mint,creator,events}):[];
 observation.jupiterLockControlInputs=[];
 if(observation.jupiterLockAllocations.length)observation.jupiterLockAllocations=await refreshJupiterLockAllocations({allocations:observation.jupiterLockAllocations,read,now,minContextSlot:snapshotSlot??0,remainingRequests:Math.max(0,18-requests),sourceProvider:providerName,onEvidence:e=>observation.jupiterLockControlInputs.push(e)});
 const ledger=creator?summarizeCreatorAcquisitionLedger({mint,creator,events,historyComplete:false,attributionComplete:false}):null;
 observation.creator=creator?{creator,attribution:origin.proof,status:'evidence_available',behaviourV2:{version:2,mint,creator,currentWallet:observation.adaptiveCreator.currentWallet,ledger:{protocolEscrowDepositedRaw:ledger.protocolEscrowDepositedRaw,acceptedCount:ledger.acceptedCount,purchasedRaw:ledger.purchasedRaw,verifiedSoldRaw:ledger.verifiedSoldRaw,burnedRaw:ledger.burnedRaw,externalTransferredOutRaw:ledger.externalTransferredOutRaw},signatures:[...transactions.keys()],processedHistoricalSignatures:transactions.size,tokenHistoryDiagnostics:observation.adaptiveCreator.diagnostics,tokenAccountsDiscovered:observation.adaptiveCreator.tokenAccountsDiscovered??0,tokenSpecificTransactionsRecovered:creatorSignatures.size,verifiedEventsRecovered:ledger.acceptedCount,investigationStopReason:observation.earlyStop||(observation.adaptiveCreator.paginationRemaining?'token_account_page_budget_exhausted':observation.creatorHistoryCheckpoint?.addressWindowExhausted?'target_token_account_window_exhausted_other_accounts_unassessed':'bounded_transaction_cap_or_candidate_window'),historyStatus:ledger.acceptedCount?'incomplete_history_with_recovered_events':'no_matching_events_in_incomplete_history',directMintReceivedRaw:ledger.directMintReceivedRaw,launchRaw:ledger.launchRaw,externalReceivedRaw:ledger.externalReceivedRaw,rewardReceivedRaw:ledger.rewardReceivedRaw,ordinaryIncomingRaw:ledger.ordinaryIncomingRaw,escrowDepositedRaw:ledger.escrowDepositedRaw,protocolEscrowDepositedRaw:ledger.protocolEscrowDepositedRaw,escrowWithdrawnRaw:ledger.escrowWithdrawnRaw,protocolFeesPaidRaw:ledger.protocolFeesPaidRaw,ordinaryOutgoingRaw:ledger.ordinaryOutgoingRaw,totalAcquiredRaw:ledger.totalAcquiredRaw,historyComplete:false,lifetimeSellingPct:null,limitations:['Creation plus a bounded token-account-specific page and recent material holder window; acquisitions and disposals remain incomplete.','Unsupported swap instructions never become verified sales; burns and external transfers remain distinct.']},events}: {status:originFailure==='conflicting_evidence'?'attribution_conflict':originFailure?'provider_temporarily_unavailable':'attribution_inconclusive',reason:originFailure||creatorOriginLimitation(originDiagnostics)};
 observation.creatorAccounting=creator?creatorClosingWindow({mint,creator,events,origin,currentWallet:observation.adaptiveCreator.currentWallet,transactions}).accounting:null;
 observation.eventReceipts=[...transactions].filter(([signature])=>events.some(e=>e.signature===signature)).map(([signature,tx])=>({signature,slot:tx.slot,timestamp:tx.blockTime,mint,mintDecimals,commitment:'finalized',source:'admitted_rpc',preTokenBalances:(tx.meta?.preTokenBalances||[]).filter(b=>b.mint===mint&&b.owner===creator),postTokenBalances:(tx.meta?.postTokenBalances||[]).filter(b=>b.mint===mint&&b.owner===creator)}));
 // Resume only locators recorded by an earlier automatic, bounded archive attempt.
 // This consumes the same existing eighteen-request ceiling; no separate RPC budget.
 if(typeof onMintOriginReceipts==='function')for(const pending of (previousObservation?.genericOriginArchiveStatus?.diagnostics||[]).filter(d=>d.reason==='archive_packet_byte_bound').slice(0,2)){
  if(requests>=18||!/^([1-9A-HJ-NP-Za-km-z]{64,88})$/.test(pending.signature||'')||originTransactions.some(tx=>tx.transaction?.signatures?.[0]===pending.signature))continue;
  try{const tx=await read('getTransaction',[pending.signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}]);if(tx?.transaction?.signatures?.[0]===pending.signature&&tx.meta?.err===null&&originTransactions.length<12)originTransactions.push(tx);}catch{signal?.throwIfAborted();}
 }
 // Private sink captures full immutable RPC objects before any cache compaction/eviction.
 if(typeof onMintOriginReceipts==='function'){const pending=new Set((previousObservation?.genericOriginArchiveStatus?.diagnostics||[]).filter(d=>d.reason==='archive_packet_byte_bound').map(d=>d.signature));const rawVariants=[...new Map([...fullReceipts.disputedReceipts(),...originTransactions.filter(tx=>fullReceipts.isFull(tx))].map(tx=>[createHash('sha256').update(JSON.stringify(tx)).digest('hex'),tx])).values()];if(originTransactions.some(tx=>!fullReceipts.isFull(tx)))observation.genericOriginArchiveStatus={status:'full_original_receipt_unavailable',diagnostics:originTransactions.filter(tx=>!fullReceipts.isFull(tx)).map(tx=>({signature:tx.transaction?.signatures?.[0],partialCacheHash:createHash('sha256').update(JSON.stringify(tx)).digest('hex'),reason:'full_original_receipt_unavailable'})),historyComplete:false};if(rawVariants.length>12)observation.genericOriginArchiveStatus={status:'bounded_receipt_variant_abstention',diagnostics:rawVariants.slice(12).map(tx=>({signature:tx.transaction?.signatures?.[0],receiptHash:createHash('sha256').update(JSON.stringify(tx)).digest('hex'),reason:'archive_packet_count_bound'})),historyComplete:false};onMintOriginReceipts(rawVariants.slice(0,12),{sources:Object.fromEntries(receiptSources)});if(previousObservation?.genericOriginArchiveStatus&&!observation.genericOriginArchiveStatus)observation.genericOriginArchiveStatus=previousObservation.genericOriginArchiveStatus;}
 observation.transactionCache=creator?cacheCreatorTransactions(transactions,mint,origin?.proof.creationSignature,new Set(events.filter(e=>e.decoderVersion==='meteora-dbc-legacy-two-event-exact-in-v1').map(e=>e.signature))):[];
 const coreCacheSignatures=new Set(observation.transactionCache.map(tx=>tx.transaction?.signatures?.[0]));
 // Generic initialization/CPI facts remain useful after protocol creator abstention.
 // Share the existing four-receipt/96KB envelope; never allocate another cache.
 observation.transactionCache=observation.transactionCache.map(cached=>{const receipt=originTransactions.find(tx=>tx.transaction?.signatures?.[0]===cached.transaction?.signatures?.[0]);if(!receipt)return cached;const candidate=genericMintReceiptForCache(receipt,mint);return Buffer.byteLength(JSON.stringify(candidate))<=24000?candidate:cached;});
 const genericReceipts=[...(previousObservation?.mint===mint&&Array.isArray(previousObservation.transactionCache)?previousObservation.transactionCache:[]),...originTransactions].filter(tx=>!fullReceipts.has(tx?.transaction?.signatures?.[0])&&(!partialCache.has(tx)||!fullReceipts.fullFor(tx?.transaction?.signatures?.[0])));
 const genericSemantic=new Map(),genericConflicts=new Set();for(const tx of genericReceipts){const r=inspectGenericMintOrigin({mint,transaction:tx}),sig=tx?.transaction?.signatures?.[0],value=JSON.stringify({facts:[r.facts,r.cpiIssuanceFacts].map(xs=>xs.map(({receiptSha256,...row})=>row)),birth:identifyMintCreation(mint,[tx])});if(genericSemantic.has(sig)&&genericSemantic.get(sig)!==value)genericConflicts.add(sig);else genericSemantic.set(sig,value);}
 observation.transactionCache=observation.transactionCache.filter(tx=>!genericConflicts.has(tx.transaction?.signatures?.[0]));
 for(const receipt of genericReceipts){if(observation.transactionCache.length>=4)break;if(!Number.isSafeInteger(receipt?.blockTime)||receipt.blockTime>Math.floor(now()/1000))continue;if(genericConflicts.has(receipt?.transaction?.signatures?.[0]))continue;const r=inspectGenericMintOrigin({mint,transaction:receipt});if(!r.facts.length&&!r.cpiIssuanceFacts.length&&!identifyMintCreation(mint,[receipt]).initialization)continue;const tx=genericMintReceiptForCache(receipt,mint),signature=tx.transaction?.signatures?.[0];if(observation.transactionCache.some(t=>t.transaction?.signatures?.[0]===signature))continue;const size=Buffer.byteLength(JSON.stringify(tx));if(size<=24000&&observation.transactionCache.reduce((n,t)=>n+Buffer.byteLength(JSON.stringify(t)),0)+size<=96000)observation.transactionCache.push(tx);}
 observation.tokenOriginEvidence=genericMintOriginEvidence(mint,observation.transactionCache);
 observation.tokenOriginRecoveryDiagnostics=[...genericConflicts].map(signature=>({signature,reason:'conflicting_receipts_quarantined'}));
 observation.transactionCacheProvenance=Object.fromEntries(observation.transactionCache.flatMap(tx=>{const sig=tx.transaction?.signatures?.[0],originalReceiptHash=fullReceipts.hashFor(sig);return originalReceiptHash?[[sig,{originalReceiptHash,cacheHash:createHash('sha256').update(JSON.stringify(tx)).digest('hex')}]]:[];}));
 const creatorOriginRoleFact=produceCreatorOriginRoleFact(observation,{mint,now:now()});if(creatorOriginRoleFact)observation.creatorOriginRoleFact=creatorOriginRoleFact;
 observation.transactionCacheStatus={policy:'rotating_origin_plus_recent_receipts',retrievedReceipts:transactions.size,retainedReceipts:observation.transactionCache.length,rawCacheComplete:transactions.size===observation.transactionCache.length,historyComplete:false,limitation:'Raw receipt cache is bounded to four receipts/96KB; cache absence does not establish retrieval failure. Decoder epochs replay indexed history.'};
 observation.creatorInvestigation={indexedCandidateLimit:12,candidateDiagnostics:originDiagnostics,candidatesReturned:originCandidateCount,unresolvedReason:originFailure||(!origin?creatorOriginLimitation(originDiagnostics):null),supportedDecoders:['Pump.fun','Raydium LaunchLab','Meteora DBC (classic16-role initialization)'],identityRolesNotEquivalent:true,historyComplete:false,terminalReason:origin?'verified_protocol_creator_role':originFailure||creatorOriginLimitation(originDiagnostics)};
 observation.execution={requests,attempted,reusedTransactions:reusableCreatorTransactions(previousObservation,mint,creator).length,transactionsChecked:transactions.size,holderWalletsInvestigated:holderHistories,boundedWindowDays:7,maxTransactions,failures,stopReason:observation.earlyStop||(failures.length?'bounded_pass_completed_with_gaps':'bounded_material_evidence_pass_completed'),automatic:true};
 // Optional generic receipts may not displace core accepted evidence or exceed
 // the pre-existing CAS envelope. Omission remains explicit and unassessed.
 while(postgresJsonbTextBytes(observation)>INVESTIGATION_OBSERVATION_BYTES&&observation.transactionCache.some(tx=>!coreCacheSignatures.has(tx.transaction?.signatures?.[0]))){const index=observation.transactionCache.findLastIndex(tx=>!coreCacheSignatures.has(tx.transaction?.signatures?.[0]));observation.transactionCache.splice(index,1);observation.tokenOriginEvidence=genericMintOriginEvidence(mint,observation.transactionCache);observation.tokenOriginRecoveryDiagnostics.push({reason:'existing_observation_byte_envelope_generic_receipt_omitted'});}
 if(fullReceipts.conflicted)return {version:1,investigationRevision:32,mint,status:'investigation_completed',observedAt:observation.observedAt,scope:'Differing full receipt representations leave creator, origin and historical economics unassessed pending compatibility verification; separate current mint/holder endpoints remain independent.',historyComplete:false,creator:{status:'attribution_conflict',reason:'conflicting_full_receipt_variants'},creatorAccounting:null,creatorInvestigation:{terminalReason:'conflicting_evidence',unresolvedReason:'conflicting_full_receipt_variants',historyComplete:false},transactionCache:[],tokenOriginEvidence:genericMintOriginEvidence(mint,[]),tokenIssuanceEvidence:{schemaVersion:1,mint,facts:[],historyComplete:false},receiptConflictDiagnostics:fullReceipts.diagnostics(),receiptDifferenceCategories:[...receiptDifferences].sort(),receiptCompatibilityLimitation:'Exact serialized receipt variants are unsupported pending compatibility verification; provider metadata/order differences do not establish a blockchain contradiction or fraud.',...(observation.genericOriginArchiveStatus?{genericOriginArchiveStatus:observation.genericOriginArchiveStatus}:{}),execution:{...observation.execution,stopReason:'conflicting_full_receipt_variants',failures:[...failures,{producer:'immutable_receipt_union',reason:'conflicting_full_receipt_variants'}]}};
 const bounded=boundRestoredArchiveObservation(observation,{protectedSignatures:new Set([...transactions.keys(),...protectedIssuanceSignatures]),archivedIssuanceFactKeys,archivedCreatorEventKeys});
 // Diagnostics cannot displace accepted evidence or exceed the existing CAS cap.
 // This checkpoint is private and removed by the public observation projection.
 if(bounded.creatorHistoryCheckpoint){
  const prior=previousObservation?.mint===mint&&previousObservation?.creator?.creator===creator?previousObservation.creatorHistoryCheckpoint?.obsoleteProofSupersessions:[];
  const diagnostics=[...(Array.isArray(prior)?prior.filter(d=>/^[a-f0-9]{64}$/.test(d?.oldProofSha256||'')&&/^[a-f0-9]{64}$/.test(d?.freshReceiptSha256||'')&&Buffer.byteLength(JSON.stringify(d))<=3072).slice(-32):[]),...supersessionDiagnostics.map(d=>({...d,decoderEpoch:bounded.creatorHistoryCheckpoint.decoderEpoch}))].slice(-32);
  const kept=[],seen=new Set();
  for(const d of diagnostics){if(seen.has(d.oldProofSha256))continue;seen.add(d.oldProofSha256);bounded.creatorHistoryCheckpoint.obsoleteProofSupersessions=[...kept,d];if(postgresJsonbTextBytes(bounded)<=INVESTIGATION_OBSERVATION_BYTES)kept.push(d);else{const {oldCompactAssertion,...hashOnly}=d;bounded.creatorHistoryCheckpoint.obsoleteProofSupersessions=[...kept,hashOnly];if(postgresJsonbTextBytes(bounded)<=INVESTIGATION_OBSERVATION_BYTES)kept.push(hashOnly);}}
  if(kept.length)bounded.creatorHistoryCheckpoint.obsoleteProofSupersessions=kept;else delete bounded.creatorHistoryCheckpoint.obsoleteProofSupersessions;
 }
 return bounded;
 }finally{
  // preload captures rejection immediately. Draining does not merge failed or
  // canceled evidence and does not leave the new early reads behind a return.
  releasePages?.(false);
  await Promise.all([creatorRead,materialRead,holderRead,firstHistory].filter(Boolean));
 }
}
