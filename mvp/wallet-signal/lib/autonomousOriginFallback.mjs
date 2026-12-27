import {creatorAttributionConfidence} from './creatorAttributionConfidence.mjs';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
const terminal=e=>['PROVIDER_BUDGET','REQUEST_DEADLINE','CAPACITY_RATE_LIMIT','CAPACITY_EXHAUSTED','LEASE_EXPIRED'].includes(e?.code)||e?.name==='AbortError';
const status=e=>e?.code===-32601?'indexed_method_unsupported':e?.code===-32602?'indexed_request_rejected':e?.name==='TimeoutError'||e?.name==='AbortError'?'provider_timeout':e?.code==='PROVIDER_BUDGET'?'provider_quota_exhausted':'provider_unavailable';
const candidateEpoch=value=>{const epoch=typeof value==='number'?(value>1e12?Math.floor(value/1000):Math.floor(value)):NaN;return Number.isSafeInteger(epoch)&&epoch>0&&epoch<=253402293599?epoch:null;};
const candidateWindowSeconds=7200;
const mintIndexOptions={transactionDetails:'full',sortOrder:'asc',limit:12,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1,filters:{status:'succeeded'}};
/** Deterministic retrieval hierarchy. Every operation uses the caller's charged
 * read function; at most nine origin reads, with no repeated signature fetch.
 * A newest-first standard signature window is never called earliest history. */
export async function recoverCreatorOriginCandidates({mint,read,alternateProvider=false,indexedCandidates=[],loadIndexedCandidates=null,previous=null}={}){
 const attempts=[],candidates=new Map(),checkpoint={version:1,mint,cursors:[]};
 const valid=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
 const prior=previous?.version===1&&previous.mint===mint&&Array.isArray(previous.cursors)?previous.cursors:[];
 const merge=txs=>{for(const tx of txs){const sig=tx?.transaction?.signatures?.[0];if(typeof sig==='string')candidates.set(sig,tx);}};
 const options={...mintIndexOptions},deferred=[];
 for(const provider of alternateProvider?['primary','secondary']:['primary']){
  const resume=prior.find(c=>c.address===mint&&c.provider===provider&&typeof c.paginationToken==='string'&&c.paginationToken.length>0&&c.paginationToken.length<=2048);
  try{let page;try{page=await read('getTransactionsForAddress',[mint,{...options,...(resume?{paginationToken:resume.paginationToken}:{})}],provider);}catch(e){if((e?.code||e?.message)!=='BOUNDED_RESPONSE_LIMIT')throw e;attempts.push({strategy:'smaller_origin_page_after_response_bound',provider,status:'bounded_smaller_read',limit:3});page=await read('getTransactionsForAddress',[mint,{...options,limit:3,...(resume?{paginationToken:resume.paginationToken}:{})}],provider);}if(!Array.isArray(page?.data)||page.data.length>12)throw Error('invalid_page');merge(page.data);if(typeof page.paginationToken==='string'&&page.paginationToken.length<=2048&&page.paginationToken!==resume?.paginationToken)checkpoint.cursors.push({address:mint,provider,paginationToken:page.paginationToken});attempts.push({strategy:'ascending_mint_index',provider,status:'returned',candidates:page.data.length});
   if(page.data.some(tx=>verifyBoundedCreatorOrigin(tx,mint)))return {...page,originDiscoveryCheckpoint:checkpoint,originRetrieval:{attempts,terminalReason:'protocol_origin_receipt_recovered'}};
  }catch(e){if(terminal(e))throw e;if(resume)deferred.push({address:mint,provider,paginationToken:resume.paginationToken});attempts.push({strategy:'ascending_mint_index',provider,status:status(e)});}
 }
 // A candidate is a lead only; all receipts still require protocol-role proof.
 if(typeof loadIndexedCandidates==='function'){try{const rows=await loadIndexedCandidates(mint);indexedCandidates=Array.isArray(rows)?rows:[];}catch{attempts.push({strategy:'retained_index_candidates',status:'unavailable'});}}
 const leads=indexedCandidates.slice(0,2).filter(c=>valid(c?.creator)).map(c=>{const epoch=candidateEpoch(c.createdTimestamp);const cursor=prior.find(p=>p.address===c.creator&&(p.provider==='primary'||alternateProvider&&p.provider==='secondary')&&typeof p.paginationToken==='string'&&p.paginationToken.length<=2048&&(epoch?p.timeWindowSeconds===candidateWindowSeconds&&candidateEpoch(p.createdTimestamp)===epoch:!p.timeWindowSeconds&&!candidateEpoch(p.createdTimestamp)));return {address:c.creator,provider:cursor?.provider||'primary',createdTimestamp:epoch,...(cursor?{paginationToken:cursor.paginationToken}:{}),source:'indexed_candidate'};});
 const targets=(leads.length?leads:checkpoint.cursors.map(c=>({...c,resume:true}))).slice(0,2);
 checkpoint.cursors.push(...deferred);
 for(const target of targets){
  try{
   const epoch=candidateEpoch(target.createdTimestamp);
   // Helius and Alchemy document blockTime gte/lte filters. Apply the existing
   // candidate window server-side so a busy wallet's earliest unrelated page
   // cannot starve the launch receipt; still verify the returned receipt locally.
   const page=await read('getTransactionsForAddress',[target.address,{...options,...(epoch?{filters:{...options.filters,blockTime:{gte:Math.max(0,epoch-candidateWindowSeconds),lte:epoch+candidateWindowSeconds}}}:{}),...(target.paginationToken?{paginationToken:target.paginationToken}:{})}],target.provider);
   if(!Array.isArray(page?.data)||page.data.length>12)throw Error('invalid_page');
   const txs=page.data.filter(tx=>!epoch||Number.isSafeInteger(tx?.blockTime)&&Math.abs(tx.blockTime-epoch)<=candidateWindowSeconds);
   merge(txs);attempts.push({strategy:target.resume?'resumed_origin_index':'indexed_candidate_origin',provider:target.provider,status:'returned',candidates:txs.length,candidateVerified:false});
   checkpoint.cursors=checkpoint.cursors.filter(c=>!(c.address===target.address&&c.provider===target.provider));
   if(typeof page.paginationToken==='string'&&page.paginationToken!==target.paginationToken&&page.paginationToken.length<=2048)checkpoint.cursors.push({address:target.address,provider:target.provider,paginationToken:page.paginationToken,createdTimestamp:epoch,...(epoch?{timeWindowSeconds:candidateWindowSeconds}:{})});
   const proofs=[...candidates.values()].filter(tx=>verifyBoundedCreatorOrigin(tx,mint));
   if(proofs.length)return {data:[...proofs,...candidates.values()].filter((tx,i,a)=>a.findIndex(x=>x.transaction.signatures[0]===tx.transaction.signatures[0])===i).slice(0,12),originDiscoveryCheckpoint:checkpoint,originRetrieval:{attempts,terminalReason:'protocol_origin_receipt_recovered',historyComplete:false,attributionConfidence:creatorAttributionConfidence({verifiedRole:verifyBoundedCreatorOrigin(proofs[0],mint),candidates:indexedCandidates})}};
  }catch(e){if(terminal(e))throw e;
   if(!target.resume&&target.paginationToken){
    const {address,provider,paginationToken,createdTimestamp}=target;
    checkpoint.cursors.push({address,provider,paginationToken,createdTimestamp,...(createdTimestamp?{timeWindowSeconds:candidateWindowSeconds}:{})});
   }
   attempts.push({strategy:'targeted_origin_index',provider:target.provider,status:status(e)});}
 }
 try{
  const rows=await read('getSignaturesForAddress',[mint,{limit:12,commitment:'finalized'}],'primary');
  if(!Array.isArray(rows)||rows.length>12)throw Error('invalid_signature_page');
  const selected=rows.filter(r=>r.err===null&&typeof r.signature==='string'&&Number.isSafeInteger(r.slot)&&!candidates.has(r.signature)).sort((a,b)=>a.slot-b.slot).slice(0,2);
  attempts.push({strategy:'bounded_standard_mint_signature_window',provider:'primary',status:'returned',signatures:rows.length,transactionFetches:selected.length,lifetimeWindowComplete:false});
  for(const r of selected){try{const tx=await read('getTransaction',[r.signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}],'primary');if(tx?.transaction?.signatures?.[0]===r.signature&&tx.meta?.err===null){const prior=[...candidates.values()];candidates.clear();merge([tx,...prior]);}}catch(e){if(terminal(e))throw e;attempts.push({strategy:'standard_candidate_transaction',status:status(e)});}}
 }catch(e){if(terminal(e))throw e;attempts.push({strategy:'bounded_standard_mint_signature_window',status:status(e)});}
 const data=[...candidates.values()].slice(0,12);
 return {data,paginationToken:null,originDiscoveryCheckpoint:checkpoint,originRetrieval:{attempts,attributionConfidence:creatorAttributionConfidence({verifiedRole:data.map(tx=>verifyBoundedCreatorOrigin(tx,mint)).find(Boolean),candidates:indexedCandidates,evidenceUnavailable:data.length===0}),terminalReason:data.some(tx=>verifyBoundedCreatorOrigin(tx,mint))?'protocol_origin_receipt_recovered':data.length?'supported_origin_not_established_in_bounded_candidates':'origin_retrieval_unavailable',historyComplete:false}};
}

// A fresh dashboard worker may have joined the narrower current-creator
// request. Only fill an unattempted secondary index slot. Keep primary
// attempts, standard signatures and any existing checkpoint. Do not reissue
// an errored request, expand the discovery budget or bypass worker admission.
export async function completeSharedMintIndex(page,mint,read){
 const prior=page?.originRetrieval?.attempts;
 if(!Array.isArray(prior)||!Array.isArray(page.data)||page.data.length!==0||
    !prior.some(a=>a.strategy==='ascending_mint_index'&&a.provider==='primary')||
    prior.some(a=>a.provider==='secondary')||prior.length>5)return page;
 const attempts=[...prior],provider='secondary',strategy='ascending_mint_index';
 const originDiscoveryCheckpoint=structuredClone(page.originDiscoveryCheckpoint);
 let data=[],paginationToken=null;
 try{
  const fresh=await read('getTransactionsForAddress',[mint,{...mintIndexOptions}],provider);
  if(!Array.isArray(fresh?.data)||fresh.data.length>12)throw Error('invalid_page');
  data=fresh.data;
  if(typeof fresh.paginationToken==='string'&&fresh.paginationToken.length>0&&fresh.paginationToken.length<=2048){
   paginationToken=fresh.paginationToken;
   originDiscoveryCheckpoint.cursors.push({address:mint,provider,paginationToken});
  }
  attempts.push({strategy,provider,status:'returned',candidates:data.length});
 }catch(e){
  if(terminal(e))throw e;
  attempts.push({strategy,provider,status:status(e)});
 }
 const proof=data.map(tx=>verifyBoundedCreatorOrigin(tx,mint)).find(Boolean);
 const terminalReason=proof?'protocol_origin_receipt_recovered':data.length?'supported_origin_not_established_in_bounded_candidates':page.originRetrieval.terminalReason;
 return {...page,data,paginationToken,originDiscoveryCheckpoint,originRetrieval:{...page.originRetrieval,attempts,terminalReason,
  ...(proof?{attributionConfidence:creatorAttributionConfidence({verifiedRole:proof})}:{})}};
}
