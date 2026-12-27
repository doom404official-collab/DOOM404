import {inventoryDispatch} from './inventoryDispatch.mjs';
import {discoverHistoricalTokenAccounts,reusableHistoricalAccountAssociation} from './historicalAccountDiscovery.mjs';
import {resolveTokenBalanceAccounts} from './solanaTokenBalanceAccountResolver.mjs';
import {compactInvocationTrace} from './tokenCpiInvocationEvidence.mjs';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
const PROGRAMS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const key=k=>typeof k==='string'?k:k?.pubkey;
// SPL Transfer does not carry the mint as an instruction account. Finalized
// token-balance metadata binds those transactions to the assessed mint.
export function creatorTransactionMentionsMint(tx,mint){
 const keys=tx?.transaction?.message?.accountKeys||[];
 const resolved=resolveTokenBalanceAccounts({transaction:tx});
 return keys.some(k=>key(k)===mint)||[...resolved.pre,...resolved.post].some(b=>b.mint===mint&&address(b.accountPubkey)&&PROGRAMS.has(b.programId)&&uint(b.uiTokenAmount?.amount));
}
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
/** A deterministic ATA address is a discovery candidate, never ownership proof.
 * Its history may survive account closure. Only finalized receipt metadata can
 * establish that this mint/creator actually used it. */
export function deriveHistoricalCreatorAccountCandidate({mint,creator,transaction}={}){
 try{
  const programs=new Set(['preTokenBalances','postTokenBalances'].flatMap(n=>(transaction?.meta?.[n]||[]).filter(b=>b.mint===mint&&PROGRAMS.has(b.programId)).map(b=>b.programId)));
  for(const ix of [...(transaction?.transaction?.message?.instructions||[]),...(transaction?.meta?.innerInstructions||[]).flatMap(g=>g.instructions||[])])if(PROGRAMS.has(ix.programId)&&['initializeMint','initializeMint2'].includes(ix.parsed?.type)&&ix.parsed.info?.mint===mint)programs.add(ix.programId);
  if(programs.size!==1||!address(mint)||!address(creator))return null;
  const program=[...programs][0],ata=PublicKey.findProgramAddressSync([new PublicKey(creator).toBuffer(),new PublicKey(program).toBuffer(),new PublicKey(mint).toBuffer()],new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))[0].toBase58();
  return {address:ata,tokenProgram:program,basis:'derived_associated_account_candidate',ownershipVerified:false};
 }catch{return null;}
}

// Cursor progress certifies retrieval under a particular event decoder set.
// Replaying after a decoder upgrade preserves facts, but must revisit pages
// whose previously unsupported instructions may now be understood.
export const CREATOR_HISTORY_DECODER_EPOCH='creator-history-decoders-v30';
export function prepareCreatorHistoryCheckpoint(observation,mint,creator,now=Date.now()){
 const p=observation?.creatorHistoryCheckpoint;
 if(observation?.mint!==mint||p?.mint!==mint||p.creator!==creator)return null;
 const lastWindowAssessedAt=p.lastWindowAssessedAt??observation.observedAt;
 const refresh=p.addressWindowExhausted===true&&Number.isFinite(Date.parse(lastWindowAssessedAt))&&now-Date.parse(lastWindowAssessedAt)>=3600000;
 if(p.decoderEpoch===CREATOR_HISTORY_DECODER_EPOCH&&!refresh)return p;
 return {version:1,mint,creator,accountAssociations:p.accountAssociations||[],decoderEpoch:CREATOR_HISTORY_DECODER_EPOCH,completedTargets:[],historyComplete:false,replayReason:refresh&&p.decoderEpoch===CREATOR_HISTORY_DECODER_EPOCH?'exhausted_window_freshness_refresh':'event_decoder_epoch_changed'};
}
/** Recover token-account-specific history, including an account visible in the
 * creation transaction that has since closed. The indexed result is evidence
 * only after mint/time/transaction identity validation. Completion of this
 * Alchemy's paginationToken is persisted and resumed; legacy observations using
 * paginationKey are read for compatibility, never sent as an RPC option.
 * Completion of this address window is never completion of a wallet's lifetime history. */
export async function collectCreatorTokenHistory({mint,creator,origin,read,previous=null,knownTransactions=[],now=Date.now,maxPages=1,alternateProvider=false,preferAlternate=null,allowMore=null}={}){
 if(!Number.isInteger(maxPages)||maxPages<1||maxPages>3)throw Error('INVALID_HISTORY_PAGE_LIMIT');
 const result={currentWallet:null,transactions:[],status:'evidence_unavailable',additionalRequests:0,targetAddress:null,checkpoint:null,retrievalPages:[],diagnostics:{candidatesReturned:0,transactionsRetained:0,duplicates:0,rejectedIdentity:0,rejectedTime:0,rejectedMint:0},limitations:[]};
 const keys=origin?.tx?.transaction?.message?.accountKeys||[];
 const launchAccounts=(origin?.tx?.meta?.postTokenBalances||[]).filter(b=>b.mint===mint&&b.owner===creator).map(b=>key(keys[b.accountIndex])).filter(address);

 const pageOptions=cursor=>({transactionDetails:'full',sortOrder:'asc',limit:12,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1,filters:{status:'succeeded'},...(cursor!==undefined?{paginationToken:cursor}:{})});
 // A fresh, fixed launch target stays first regardless of inventory success.
 // Start only after dispatching inventory. Observe failure immediately and
 // choose once at the dispatch boundary. Never rebind a continuation.
 let pending,alternateFirst=false;
 let accounts=[],inventoryResponse=null;
 try{
  result.additionalRequests++;const startInventory=()=>read('getTokenAccountsByOwner',[creator,{mint},{encoding:'jsonParsed',commitment:'finalized'}]);
  const overlap=previous==null&&launchAccounts.length>0&&Array.isArray(knownTransactions);
  let notify;
  const sent=overlap?new Promise(resolve=>{notify=resolve}):null;
  const inventory=overlap?inventoryDispatch.run(notify,startInventory):startInventory();
  // No dispatch notification on a denied operation or uninstrumented transport.
  // Use the sequential path then, including the original rejection semantics.
  if(overlap&&await Promise.race([sent,Promise.resolve(inventory).then(()=>false,()=>false)])){
   alternateFirst=alternateProvider===true&&preferAlternate?.()===true;
   pending=(async()=>read('getTransactionsForAddress',[launchAccounts[0],pageOptions()],alternateFirst?'secondary':'primary'))()
    .then(value=>({value}),error=>({error}));
  }
  const response=await inventory;
  if(!Number.isSafeInteger(response?.context?.slot)||response.context.slot<0||!Array.isArray(response.value)||response.value.length>1000)throw Error();
  let balance=0n;const seen=new Set();
  for(const row of response.value){const a=row?.account,i=a?.data?.parsed?.info;
   if(!address(row?.pubkey)||seen.has(row.pubkey)||a?.executable!==false||!PROGRAMS.has(a.owner)||a.data.parsed.type!=='account'||i?.mint!==mint||i.owner!==creator||!uint(i.tokenAmount?.amount))throw Error();
   balance+=BigInt(i.tokenAmount.amount);seen.add(row.pubkey);accounts.push({address:row.pubkey,amountRaw:i.tokenAmount.amount});
  }
  if(balance>18446744073709551615n)throw Error();
  inventoryResponse=response;
  result.currentWallet={rawBalance:balance.toString(),slot:response.context.slot,observedAt:new Date(now()).toISOString(),accountCount:accounts.length};
 }catch{accounts=[];inventoryResponse=null;result.limitations.push('Current token account inventory unavailable; historical creation-account evidence may still be inspected.');}
 const bound=previous?.version===1&&previous.mint===mint&&previous.creator===creator;
 // Private durable checkpoints preserve historical associations even when the
 // bounded raw-transaction cache rotates. These are past ownership observations,
 // never claims of present ownership or complete archival discovery.
 const retainedAssociations=bound&&Array.isArray(previous.accountAssociations)?previous.accountAssociations.slice(0,256).filter(a=>reusableHistoricalAccountAssociation(a,mint,creator)):[];
 const associations=new Map(retainedAssociations.map(a=>[a.address,a]));
 for(const tx of knownTransactions)for(const association of discoverHistoricalTokenAccounts({transaction:tx,mint,creator}))associations.set(association.address,association);
 if(result.currentWallet)for(const a of accounts)associations.set(a.address,{address:a.address,mint,owner:creator,slot:result.currentWallet.slot,signature:'',source:'finalized_owner_inventory',decoderVersion:'creator-token-account-association-v1'});
 const historicalAccounts=[...associations.keys()];
 const targets=[...new Set([...launchAccounts,...historicalAccounts,...accounts.sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:1).map(a=>a.address)])];
 if(!targets.length){const candidate=deriveHistoricalCreatorAccountCandidate({mint,creator,transaction:origin?.tx});if(candidate){targets.push(candidate.address);result.accountDiscoveryFallback=candidate;result.limitations.push('Derived historical associated account is a retrieval candidate; its existence and creator use require matching finalized transaction evidence.');}}
 const previousToken=previous?.paginationToken??previous?.paginationKey;
 const completedTargets=bound&&Array.isArray(previous.completedTargets)?previous.completedTargets.filter(address).filter(a=>targets.includes(a)).slice(0,1000):[];
 if(bound&&previous.addressWindowExhausted===true&&targets.includes(previous.targetAddress)&&!completedTargets.includes(previous.targetAddress))completedTargets.push(previous.targetAddress);
 const compatible=bound&&!completedTargets.includes(previous.targetAddress)&&targets.includes(previous.targetAddress)&&typeof previousToken==='string'&&previousToken.trim().length>0&&previousToken.length<=2048;
 // A creation token account is preferred even after closure. A resumable page
 // stays bound to the verified target rather than to unrelated wallet history.
 const target=compatible?previous.targetAddress:targets.find(a=>!completedTargets.includes(a));
 result.tokenAccountsDiscovered=targets.length;result.tokenAccountsAssessed=completedTargets.length;
 if(!target&&targets.length){result.status='known_token_account_windows_assessed';result.checkpoint={version:1,mint,creator,decoderEpoch:CREATOR_HISTORY_DECODER_EPOCH,lastWindowAssessedAt:previous?.lastWindowAssessedAt??null,accountAssociations:[...associations.values()].slice(0,256),targetAddress:previous?.targetAddress||targets[0],paginationToken:null,addressWindowExhausted:true,completedTargets,historyComplete:false};result.limitations.push('Known token-account windows were assessed; unknown closed accounts and archival completeness remain unverified.');return result;}
 if(!target){result.status='token_account_discovery_unavailable';result.limitations.push('No current or creation token account could be verified. Closed accounts outside the creation transaction remain undiscovered.');return result;}
 result.targetAddress=target;
 const options=pageOptions(compatible?previousToken:undefined);
 let received=false;
 try{
  result.additionalRequests++;let historyProvider=alternateFirst||compatible&&previous.historyProvider==='secondary'?'secondary':'primary',page;
  try{
   if(pending){
    const settled=await pending;
    if(Object.hasOwn(settled,'error'))throw settled.error;
    page=settled.value;
    if(alternateFirst)result.limitations.push('Primary mint index returned HTTP 503. The secondary index served the first creation-account page without a provider-specific cursor.');
   }else page=await read('getTransactionsForAddress',[target,options],historyProvider);}
  catch(error){
   // Provider cursors are opaque and cannot be forwarded to another index.
   // A failed primary request can restart the same verified address through
   // the configured secondary, within the caller's unchanged durable budget.
   // The original primary has not seen this account. Only an explicit
   // service-unavailable response permits this opposite-order failover.
   // No ambiguous retry, repeated address/provider pair or third attempt.
   if(alternateFirst&&error?.indexedServiceUnavailable===true){
    result.additionalRequests++;historyProvider='primary';
    page=await read('getTransactionsForAddress',[target,options],historyProvider);
    result.limitations.push('Secondary history returned HTTP 503. Primary served the first creation-account page.');
   }else{
   if(!alternateProvider||historyProvider==='secondary'||['BOUNDED_REQUEST_LIMIT','PROVIDER_BUDGET','REQUEST_DEADLINE'].includes(error?.code||error?.message))throw error;
   result.additionalRequests++;historyProvider='secondary';delete options.paginationToken;
   page=await read('getTransactionsForAddress',[target,options],historyProvider);
   result.limitations.push('Primary indexed history unavailable; secondary index restarted this address without transferring a provider-specific cursor.');
   }
  }
  received=true;
  if(page&&Object.hasOwn(page,'paginationToken')&&Object.hasOwn(page,'paginationKey')&&
    page.paginationToken!==page.paginationKey)throw Error('AMBIGUOUS_PAGINATION');
  const token=page?.paginationToken??page?.paginationKey??null;
  // Retain a compact, private retrieval manifest independently of the rotating
  // raw receipt cache. Absence from that cache never proves nondiscovery.
  const receiptIds=(page?.data||[]).map(tx=>tx?.transaction?.signatures?.[0]).filter(x=>typeof x==='string');
  result.retrievalPages.push({targetAddress:target,requestCursorHash:options.paginationToken?createHash('sha256').update(options.paginationToken).digest('hex'):null,returnedCursorHash:typeof token==='string'?createHash('sha256').update(token).digest('hex'):null,receiptSignatureHashes:receiptIds.map(x=>createHash('sha256').update(x).digest('hex')),provider:historyProvider,retrievedCount:receiptIds.length,assessedAt:new Date(now()).toISOString(),historyComplete:false});
  if(!Array.isArray(page?.data)||page.data.length>12||token!=null&&(typeof token!=='string'||!token.trim()||token.length>2048))throw Error();
  result.diagnostics.candidatesReturned=page.data.length;const seen=new Set();
  for(const tx of page.data){const signature=tx?.transaction?.signatures?.[0];
   if(typeof signature!=='string'||!signature||tx.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)){result.diagnostics.rejectedIdentity++;continue;}
   if(seen.has(signature)){result.diagnostics.duplicates++;continue;}seen.add(signature);
   if(tx.blockTime<origin.proof.creationTime||tx.blockTime>Math.floor(now()/1000)){result.diagnostics.rejectedTime++;continue;}
   if(!creatorTransactionMentionsMint(tx,mint)){result.diagnostics.rejectedMint++;continue;}
   result.transactions.push(tx);
  }
  result.diagnostics.transactionsRetained=result.transactions.length;
  // A malformed receipt must not advance a durable cursor past unverified history.
  if(result.diagnostics.rejectedIdentity)throw Error('UNVERIFIED_HISTORY_RECEIPT');
  const sameIndex=historyProvider===(previous?.historyProvider||'primary');
  const next=token||null,hasCursor=Object.hasOwn(page,'paginationToken')||Object.hasOwn(page,'paginationKey'),hash=x=>createHash('sha256').update(x).digest('hex'),cursorHistory=compatible&&sameIndex&&Array.isArray(previous.cursorHistory)?previous.cursorHistory.filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)).slice(-16):[];
  if(next&&(compatible&&historyProvider===(previous.historyProvider||'primary')&&next===previousToken||historyProvider===(previous?.historyProvider||'primary')&&cursorHistory.includes(hash(next))))throw Error('PAGINATION_STALLED');
  result.status='bounded_token_history_assessed';result.candidateCount=page.data.length;result.paginationRemaining=!!next;
  for(const tx of result.transactions)for(const association of discoverHistoricalTokenAccounts({transaction:tx,mint,creator}))associations.set(association.address,association);
  result.checkpoint={version:1,mint,creator,decoderEpoch:CREATOR_HISTORY_DECODER_EPOCH,lastWindowAssessedAt:new Date(now()).toISOString(),accountAssociations:[...associations.values()].slice(0,256),decoderVersion:'creator-token-history-v2-balance-mint-binding',completedTargets:[...new Set([...completedTargets,...(hasCursor&&!next?[target]:[])])],targetAddress:target,historyProvider,paginationToken:next,addressWindowExhausted:hasCursor&&!next,cursorStatus:hasCursor?(next?'more_history_available':'explicit_address_window_end'):'pagination_metadata_missing',cursorHistory:[...cursorHistory,...(compatible&&sameIndex?[hash(previousToken)]:[])].slice(-16),pagesAssessed:(compatible&&sameIndex&&Number.isSafeInteger(previous.pagesAssessed)?previous.pagesAssessed:0)+1,historyComplete:false};
  if(maxPages>1&&(next||hasCursor&&!next&&targets.some(a=>!result.checkpoint.completedTargets.includes(a)))&&(!allowMore||await allowMore())){
   // Inventory has just been verified. Reuse that observation only within this
   // call; recursive continuation still consumes a charged indexed RPC read.
   const continuation=await collectCreatorTokenHistory({mint,creator,origin,previous:result.checkpoint,knownTransactions:[...knownTransactions,...result.transactions],now,maxPages:maxPages-1,alternateProvider,read:async(method,params,provider)=>method==='getTokenAccountsByOwner'&&inventoryResponse?inventoryResponse:read(method,params,provider)});
   // The inventory adapter above avoids transport but is not a provider call.
   result.additionalRequests+=continuation.additionalRequests-(result.currentWallet?1:0);
   const previousIds=new Set(result.transactions.map(t=>t.transaction.signatures[0]));
   let repeats=0;
   for(const t of continuation.transactions){
    const signature=t.transaction.signatures[0];
    if(previousIds.has(signature)){repeats++;continue;}
    previousIds.add(signature);result.transactions.push(t);
   }
   result.retrievalPages.push(...continuation.retrievalPages);
   if(continuation.checkpoint)result.checkpoint=continuation.checkpoint;
   result.paginationRemaining=continuation.paginationRemaining??!!result.checkpoint.paginationToken;
   result.continuationStatus=continuation.status;
   result.limitations.push(...continuation.limitations);
   for(const k of Object.keys(result.diagnostics))result.diagnostics[k]+=continuation.diagnostics[k]||0;
   result.diagnostics.duplicates+=repeats;
   result.diagnostics.transactionsRetained=result.transactions.length;
  }
  result.limitations.push('Only the verified target token account has been paged. Other current/closed token accounts and unrelated acquisition mechanisms may remain unobserved.');
 }catch{
  // No page arrived. Keep the last verified provider position so the next
  // admitted pass can resume under the existing stall and cycle limits.
  if(!received&&compatible&&previous.decoderEpoch===CREATOR_HISTORY_DECODER_EPOCH&&previous.historyComplete===false&&
     ['primary','secondary'].includes(previous.historyProvider??'primary')){
   result.checkpoint={...previous,paginationToken:previousToken};
   result.paginationRemaining=true;
  }
  result.status='targeted_history_unavailable';result.limitations.push('Token-specific indexed history unavailable, malformed, or stalled; no historical inactivity conclusion.');}
 return result;
}
/** Reuse only bounded successful finalized transaction-shaped receipts. No
 * endpoint/credential material is stored. Identity and mint binding are rechecked. */
export function reusableCreatorTransactions(observation,mint,creator){
 if(observation?.mint!==mint||observation.creator?.creator!==creator||!Array.isArray(observation.transactionCache))return [];
 return observation.transactionCache.slice(0,4).filter(tx=>{try{return ['legacy',0,1].includes(tx.version)&&tx.meta?.err===null&&Number.isSafeInteger(tx.slot)&&Number.isSafeInteger(tx.blockTime)&&typeof tx.transaction?.signatures?.[0]==='string'&&creatorTransactionMentionsMint(tx,mint)&&Buffer.byteLength(JSON.stringify(tx))<=24000;}catch{return false;}});
}
export function cacheCreatorTransactions(transactions,mint,creationSignature=null,preserveInvocationSignatures=new Set()){
 // Outer creation proof survives omitted logs. Inner protocol proof requires
 // the complete invocation skeleton; reverify before reducing either form.
 // Existing 24KB/96KB caps still apply, so missing evidence stays unassessed.
 const values=[...transactions.values()].map(tx=>{
  if(preserveInvocationSignatures.has(tx.transaction?.signatures?.[0]))return {...tx,meta:{...tx.meta,logMessages:compactInvocationTrace(tx.meta?.logMessages)}};
  if(tx.transaction?.signatures?.[0]!==creationSignature)return tx;
  const proof=verifyBoundedCreatorOrigin(tx,mint);if(!proof)return tx;
  for(const logMessages of [[],compactInvocationTrace(tx.meta?.logMessages)]){
   const candidate={...tx,meta:{...tx.meta,logMessages}};
   if(JSON.stringify(verifyBoundedCreatorOrigin(candidate,mint))===JSON.stringify(proof))return candidate;
  }
  return tx;
 });if(creationSignature){const origin=values.find(tx=>tx.transaction?.signatures?.[0]===creationSignature);if(origin)values.splice(values.indexOf(origin),1),values.unshift(origin);}
 let bytes=0;const eligible=values.filter(tx=>{const n=Buffer.byteLength(JSON.stringify(tx));if(n>24000||bytes+n>96000||!creatorTransactionMentionsMint(tx,mint))return false;bytes+=n;return true;});return creationSignature&&eligible[0]?.transaction?.signatures?.[0]===creationSignature?[eligible[0],...eligible.slice(1).slice(-3)]:eligible.slice(-4);
}
