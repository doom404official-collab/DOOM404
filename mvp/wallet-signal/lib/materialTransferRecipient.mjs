import {mergeMaterialRecipientEvents} from './materialRecipientArchiveRestore.mjs';
import {PublicKey} from '@solana/web3.js';
import {classifyHolderAllocations} from './holderAllocationClassification.mjs';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Recover a recipient relationship from an already-verified material transfer.
 * It never asserts a sale, beneficial ownership or creator control. */
export function materialTransferRecipient({mint,creator,event,transaction:tx,supplyRaw}={}){
 try{
  if(event?.type!=='EXTERNAL_TRANSFER_OUT'||event.mint!==mint||event.creator!==creator||event.independentlyVerified!==true||event.instructionVerified!==true||!uint(event.amountRaw)||!uint(supplyRaw)||BigInt(supplyRaw)===0n||BigInt(event.amountRaw)*100n<BigInt(supplyRaw)*5n||tx?.meta?.err!==null||tx.transaction?.signatures?.[0]!==event.signature||!Number.isSafeInteger(tx.slot))return null;
  const keys=tx.transaction.message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey),ix=event.innerInstructionIndex==null?tx.transaction.message.instructions[event.instructionIndex]:tx.meta.innerInstructions.find(g=>g.index===event.instructionIndex)?.instructions[event.innerInstructionIndex],i=ix?.parsed?.info;
  if(!TOKENS.has(ix?.programId)||!['transfer','transferChecked'].includes(ix.parsed?.type)||String(i.tokenAmount?.amount??i.amount)!==event.amountRaw||i.mint!==undefined&&i.mint!==mint)return null;
  const rows=(name,account)=>tx.meta[name].filter(b=>keys[b.accountIndex]===account),source=rows('preTokenBalances',i.source),sourceAfter=rows('postTokenBalances',i.source),destination=rows('postTokenBalances',i.destination);
  if(source.length!==1||sourceAfter.length!==1||destination.length!==1||source[0].owner!==creator||sourceAfter[0].owner!==creator||destination[0].owner===creator||[...source,...sourceAfter,...destination].some(b=>b.mint!==mint||b.programId!==ix.programId||!uint(b.uiTokenAmount?.amount))||BigInt(source[0].uiTokenAmount.amount)-BigInt(sourceAfter[0].uiTokenAmount.amount)!==BigInt(event.amountRaw))return null;
  return {mint,creator,signature:event.signature,slot:tx.slot,instructionIndex:event.instructionIndex,innerInstructionIndex:event.innerInstructionIndex??null,sourceTokenAccount:i.source,destinationTokenAccount:i.destination,recipientAuthorityAtTransfer:destination[0].owner,amountRaw:event.amountRaw,decimals:source[0].uiTokenAmount.decimals,tokenProgram:ix.programId,classification:'verified_external_transfer',saleEstablished:false,recipientCreatorControlEstablished:false};
 }catch{return null;}
}
export async function investigateMaterialRecipient({target,read,now=Date.now,minContextSlot=0,largestSampleTokenAccount=null}={}){
 const out={...target,status:'current_recipient_unresolved',currentObservation:null,historyComplete:false,subsequentMovementsComplete:false,recipientCreatorControlEstablished:false};
 try{
  const r=await read('getMultipleAccounts',[[target.mint,target.destinationTokenAccount,target.recipientAuthorityAtTransfer],{encoding:'jsonParsed',commitment:'finalized',minContextSlot}]);
  if(!Number.isSafeInteger(r?.context?.slot)||r.context.slot<minContextSlot||r.value?.length!==3)return out;
  const [mint,token,authority]=r.value,m=mint?.data?.parsed?.info,t=token?.data?.parsed?.info;
  if(mint?.executable!==false||mint.owner!==target.tokenProgram||!TOKENS.has(mint.owner)||mint.data.parsed.type!=='mint'||m?.isInitialized!==true||!uint(m.supply)||BigInt(m.supply)===0n||token?.executable!==false||token.owner!==mint.owner||!TOKENS.has(token.owner)||token.data.parsed.type!=='account'||t?.mint!==target.mint||!uint(t.tokenAmount?.amount)||BigInt(t.tokenAmount.amount)>BigInt(m.supply))return out;
  const classification=classifyHolderAllocations({mint:target.mint,supplyRaw:m.supply,accounts:[{pubkey:target.destinationTokenAccount,account:token}],ownerAccounts:new Map([[target.recipientAuthorityAtTransfer,authority]]),mintInfo:m});
  return {...out,status:'current_recipient_observed',currentObservation:{observedAt:new Date(now()).toISOString(),slot:r.context.slot,tokenAccount:target.destinationTokenAccount,authority:t.owner,authorityUnchanged:t.owner===target.recipientAuthorityAtTransfer,amountRaw:t.tokenAmount.amount,supplyRaw:m.supply,supplyPct:Number(BigInt(t.tokenAmount.amount)*100000000n/BigInt(m.supply))/1000000,classification:classification.allocations[0],sameAccountAsSampledLargest:largestSampleTokenAccount===null?null:target.destinationTokenAccount===largestSampleTokenAccount,overlapScope:'Account address comparison only; linked or beneficial ownership is not established.'},limitations:['Current recipient account is refreshed independently from the historical transfer.','No creator ownership or sale inferred; subsequent account histories remain bounded and incomplete.']};
 }catch{return out;}
}

/** One charged, ascending recipient-account window. A transfer is an account
 * movement, never proof of a sale, continuing ownership, or beneficial control.
 * Exact aggregate token-account deltas must reconcile every parsed movement. */
export function verifyRecipientAccountMovements({target,transaction:tx}={}){
 try{
  if(tx?.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<target.slot||!Number.isSafeInteger(tx.blockTime)||typeof tx.transaction?.signatures?.[0]!=='string')return {status:'rejected',reason:'invalid_transaction_identity',events:[]};
  const keys=tx.transaction.message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey),account=target.destinationTokenAccount;
  const rows=name=>(tx.meta[name]||[]).filter(b=>keys[b.accountIndex]===account);
  const pre=rows('preTokenBalances'),post=rows('postTokenBalances');
  if(pre.length!==1||post.length!==1||[...pre,...post].some(b=>b.mint!==target.mint||b.programId!==target.tokenProgram||!uint(b.uiTokenAmount?.amount))||pre[0].owner!==post[0].owner)return {status:'rejected',reason:'account_balance_or_authority_boundary_unverified',events:[]};
  const instructions=tx.transaction.message.instructions.map((ix,instructionIndex)=>({ix,instructionIndex,innerInstructionIndex:null}));
  for(const group of tx.meta.innerInstructions||[])for(const [innerInstructionIndex,ix]of group.instructions.entries())instructions.push({ix,instructionIndex:group.index,innerInstructionIndex});
  let delta=0n;const events=[];
  for(const {ix,instructionIndex,innerInstructionIndex}of instructions){
   if(!TOKENS.has(ix.programId))continue;
   const type=ix.parsed?.type,i=ix.parsed?.info;
   if(!i){if((ix.accounts||[]).includes(account))return {status:'rejected',reason:'unsupported_token_instruction',events:[]};continue;}
   if(![i.source,i.destination,i.account].includes(account))continue;
   if(!['transfer','transferChecked'].includes(type)||ix.programId!==target.tokenProgram||i.mint!==undefined&&i.mint!==target.mint)return {status:'rejected',reason:'unsupported_account_movement',events:[]};
   const amount=String(i.tokenAmount?.amount??i.amount);if(!uint(amount)||BigInt(amount)===0n||i.source===i.destination)return {status:'rejected',reason:'invalid_transfer_amount_or_accounts',events:[]};
   const peers=(name,address)=>(tx.meta[name]||[]).filter(b=>keys[b.accountIndex]===address),source=peers('preTokenBalances',i.source),destination=peers('postTokenBalances',i.destination);
   if(source.length!==1||destination.length!==1||[...source,...destination].some(b=>b.mint!==target.mint||b.programId!==target.tokenProgram||!uint(b.uiTokenAmount?.amount)))return {status:'rejected',reason:'counterparty_mint_binding_unverified',events:[]};
   const direction=i.source===account?'outgoing':'incoming';delta+=(direction==='outgoing'?-1n:1n)*BigInt(amount);
   // Same-slot transaction ordering is unavailable in this evidence shape.
   if(tx.slot===target.slot)continue;
   events.push({signature:tx.transaction.signatures[0],instructionIndex,innerInstructionIndex,slot:tx.slot,timestamp:tx.blockTime,mint:target.mint,tokenProgram:target.tokenProgram,amountRaw:amount,direction,sourceTokenAccount:i.source,destinationTokenAccount:i.destination,sourceAuthorityAtTransaction:source[0].owner,destinationAuthorityAtTransaction:destination[0].owner,classification:'verified_recipient_account_transfer',verificationStatus:'verified_instruction_and_account_balance',evidenceType:'recipient_account_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,decoderVersion:'material-recipient-account-boundary-v1'});
  }
  if(BigInt(post[0].uiTokenAmount.amount)-BigInt(pre[0].uiTokenAmount.amount)!==delta)return {status:'rejected',reason:'whole_account_delta_unreconciled',events:[]};
  return {status:'verified_account_boundary',reason:null,events};
 }catch{return {status:'rejected',reason:'malformed_transaction',events:[]};}
}
export async function investigateMaterialRecipientHistory({target,read,previous=null,now=Date.now,sourceProvider='admitted_rpc',archivedEvents=[],conflictingInstructionIds=[]}={}){
 const bound=previous?.version===1&&previous.mint===target.mint&&previous.tokenAccount===target.destinationTokenAccount&&previous.originSignature===target.signature&&previous.decoderVersion==='material-recipient-account-boundary-v1';
 const out={version:1,mint:target.mint,tokenAccount:target.destinationTokenAccount,originSignature:target.signature,decoderVersion:'material-recipient-account-boundary-v1',status:'recipient_history_unavailable',events:[],diagnostics:[],historyComplete:false,subsequentMovementsComplete:false,checkpoint:bound?previous.checkpoint:null,limitations:['One bounded recipient account window; account transfers do not establish sales or beneficial ownership.']};
 const previousEvents=bound&&Array.isArray(previous.events)?previous.events:[],blocked=[...conflictingInstructionIds,...(bound&&Array.isArray(previous.conflictingInstructionIds)?previous.conflictingInstructionIds:[])];
 try{
  const initial=mergeMaterialRecipientEvents([...archivedEvents,...previousEvents],{target,now:now(),conflictingInstructionIds:blocked});out.events=initial.events;out.conflictingInstructionIds=initial.conflictingInstructionIds;out.omittedEventCount=initial.omittedEventCount;out.totalVerifiedEventCount=initial.totalVerifiedEventCount;
  const cursor=bound&&typeof previous.checkpoint?.paginationToken==='string'?previous.checkpoint.paginationToken:null;
  const page=await read('getTransactionsForAddress',[target.destinationTokenAccount,{transactionDetails:'full',sortOrder:'asc',limit:12,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1,filters:{status:'succeeded'},...(cursor?{paginationToken:cursor}:{})}]);
  const next=page?.paginationToken??page?.paginationKey??null;
  if(!Array.isArray(page?.data)||page.data.length>12||next!==null&&(typeof next!=='string'||next.length>2048)||next&&next===cursor)throw Error('malformed_or_stalled_page');
  const seen=new Set(),freshEvents=[];
  for(const tx of page.data){const signature=tx?.transaction?.signatures?.[0];if(typeof signature!=='string'||seen.has(signature)){out.diagnostics.push({signature:typeof signature==='string'?signature:null,status:'rejected',reason:'missing_or_duplicate_signature'});continue;}seen.add(signature);
   if(tx.slot<target.slot)continue;
   if(!Number.isSafeInteger(tx.blockTime)||tx.blockTime>Math.floor(now()/1000)){out.diagnostics.push({signature,status:'rejected',reason:'invalid_transaction_time'});continue;}
   const proof=verifyRecipientAccountMovements({target,transaction:tx});out.diagnostics.push({signature,status:proof.status,reason:proof.reason});
   for(const verifiedEvent of proof.events){const event={...verifiedEvent,sourceProvider,sourceMethod:'getTransactionsForAddress'};freshEvents.push(event);}
  }
  const merged=mergeMaterialRecipientEvents([...archivedEvents,...previousEvents,...freshEvents],{target,now:now(),conflictingInstructionIds:out.conflictingInstructionIds,preferredInstructionIds:freshEvents.filter(e=>!initial.validatedEvents.some(old=>id(old)===id(e))).map(id)});out.events=merged.events;out.conflictingInstructionIds=merged.conflictingInstructionIds;out.omittedEventCount=merged.omittedEventCount;out.totalVerifiedEventCount=merged.totalVerifiedEventCount;out.status='bounded_recipient_history_assessed';
  const explicit=Object.hasOwn(page,'paginationToken')||Object.hasOwn(page,'paginationKey');
  out.checkpoint={paginationToken:next,addressWindowExhausted:explicit&&!next,paginationMetadataPresent:explicit,observedAt:new Date(now()).toISOString(),historyComplete:false};
  if(out.events.length===96)out.limitations.push('Retained movement summary is capped at96 events; not a complete account archive.');
 }catch(e){out.diagnostics.push({status:'rejected',reason:e.message==='MATERIAL_RECIPIENT_FRESH_PROOF_BOUND_EXCEEDED'?'fresh_proof_bound_exceeded':e.message==='conflicting_retained_event'?'conflicting_retained_event':'recipient_history_provider_or_page_unavailable'});}
 return out;
}

const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const id=e=>`${e?.signature}:${e?.instructionIndex}:${e?.innerInstructionIndex??'outer'}`;
/** Only service-owned, automatically verified persisted targets are eligible.
 * A rotating raw cache is not the immutable fact store. Reuse the prior target
 * proof only with an exact surviving verified event and freshly reverified
 * same-mint creator. Return historical primitives, never stale current state. */
export function retainedMaterialRecipients({mint,creator,events=[],previousObservation,supplyRaw,validatedHistoricalTargets=[]}={}){
 if(previousObservation?.mint!==mint||previousObservation.creator?.creator!==creator||!address(mint)||!address(creator)||!Array.isArray(previousObservation.materialTransferInvestigations))return [];
 const candidates=new Map(),conflicts=new Set();
 for(const t of previousObservation.materialTransferInvestigations.slice(0,16)){
  const historical=validatedHistoricalTargets.find(f=>['mint','creator','signature','slot','instructionIndex','sourceTokenAccount','destinationTokenAccount','recipientAuthorityAtTransfer','amountRaw','decimals','tokenProgram'].every(key=>f?.[key]===t?.[key])&&(f.innerInstructionIndex??null)===(t?.innerInstructionIndex??null));
  const denominator=historical?.supplyRawAtObservation??supplyRaw;
  if(!uint(denominator)||BigInt(denominator)===0n)continue;
  if(t?.mint!==mint||t.creator!==creator||t.classification!=='verified_external_transfer'||t.saleEstablished!==false||t.recipientCreatorControlEstablished!==false||!uint(t.amountRaw)||BigInt(t.amountRaw)*100n<BigInt(denominator)*5n||!Number.isSafeInteger(t.slot)||t.slot<0||!Number.isInteger(t.instructionIndex)||t.instructionIndex<0||t.innerInstructionIndex!=null&&(!Number.isInteger(t.innerInstructionIndex)||t.innerInstructionIndex<0)||typeof t.signature!=='string'||t.signature.length<1||t.signature.length>128||!TOKENS.has(t.tokenProgram)||!Number.isInteger(t.decimals)||t.decimals<0||t.decimals>255||![t.sourceTokenAccount,t.destinationTokenAccount,t.recipientAuthorityAtTransfer].every(address)||t.sourceTokenAccount===t.destinationTokenAccount||t.recipientAuthorityAtTransfer===creator)continue;
  const matched=events.filter(e=>id(e)===id(t));
  if(!matched.length||matched.some(e=>e.mint!==mint||e.creator!==creator||e.type!=='EXTERNAL_TRANSFER_OUT'||e.amountRaw!==t.amountRaw||e.independentlyVerified!==true||e.instructionVerified!==true||!Number.isSafeInteger(e.timestamp)||e.timestamp<=0||(e.slot??e.evidenceProvenance?.slot)!==t.slot||e.sourceTokenAccount!==undefined&&e.sourceTokenAccount!==t.sourceTokenAccount||e.destinationTokenAccount!==undefined&&e.destinationTokenAccount!==t.destinationTokenAccount))continue;
  const normalized={mint,creator,signature:t.signature,slot:t.slot,instructionIndex:t.instructionIndex,innerInstructionIndex:t.innerInstructionIndex??null,sourceTokenAccount:t.sourceTokenAccount,destinationTokenAccount:t.destinationTokenAccount,recipientAuthorityAtTransfer:t.recipientAuthorityAtTransfer,amountRaw:t.amountRaw,decimals:t.decimals,tokenProgram:t.tokenProgram,classification:'verified_external_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,supplyRawAtObservation:denominator,materialityBasis:historical?'verified_historical_supply_observation':'current_mint_snapshot',materialityObservedAt:historical?.observedAt??null};
  const key=id(t),old=candidates.get(key);if(old&&JSON.stringify(old)!==JSON.stringify(normalized)){candidates.delete(key);conflicts.add(key);}else if(!conflicts.has(key))candidates.set(key,normalized);
 }
 return [...candidates.values()].sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:0);
}

/** Bind immutable downstream history to every historical transfer target field.
 * This returns no previous dynamic balance/control observation. */
export function retainedMaterialRecipientHistory({target,previousObservation}={}){
 if(!target||previousObservation?.mint!==target.mint||previousObservation.creator?.creator!==target.creator||!Array.isArray(previousObservation.materialTransferInvestigations))return null;
 const fields=['mint','creator','signature','slot','instructionIndex','sourceTokenAccount','destinationTokenAccount','recipientAuthorityAtTransfer','amountRaw','decimals','tokenProgram'];
 const matches=previousObservation.materialTransferInvestigations.filter(t=>fields.every(k=>t?.[k]===target[k])&&(t.innerInstructionIndex??null)===(target.innerInstructionIndex??null));
 if(matches.length!==1)return null;
 const h=matches[0].recipientHistory;
 if(h?.version!==1||h.mint!==target.mint||h.tokenAccount!==target.destinationTokenAccount||h.originSignature!==target.signature||h.decoderVersion!=='material-recipient-account-boundary-v1')return null;
 return structuredClone(h);
}
