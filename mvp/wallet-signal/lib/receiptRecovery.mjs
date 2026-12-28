import {gzipSync,gunzipSync} from 'node:zlib';
import {compareReceipts} from './receiptSemantics.mjs';
import {postgresJsonbTextBytes,INVESTIGATION_OBSERVATION_BYTES} from './restoredArchiveProjection.mjs';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {decodeBase58Bytes} from './pumpFunCreation.mjs';
import {creatorTransactionMentionsMint} from './creatorTokenHistoryV1.mjs';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {inspectGenericMintOrigin} from './genericMintOriginFacts.mjs';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const conflict='conflicting_full_receipt_variants';
const valid=(value,size)=>typeof value==='string'&&value.length<=size*1.4&&/^[1-9A-HJ-NP-Za-km-z]+$/.test(value)&&decodeBase58Bytes(value).length===size;

// A disputed signature is a retrieval target, never a verified creator or
// provider pagination token. Old rows need no synthetic data or backfill.
export function recoveryQueue(o){
 const rows=o?.receiptConflictDiagnostics;
 if(o?.investigationRevision!==32||o.status!=='investigation_completed'||o.historyComplete!==false||
    o.creator?.reason!==conflict||o.creator.creator||o.execution?.stopReason!==conflict||
    !valid(o.mint,32)||!Array.isArray(rows)||!rows.length||rows.length>64)return null;
 const signatures=new Set();
 for(const r of rows){
  const h=r?.receiptHashes;
  if(!valid(r?.signature,64)||signatures.has(r.signature)||r.reason!==conflict||
     !Array.isArray(h)||h.length<2||h.length>8||new Set(h).size!==h.length||
     !h.every(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)))return null;
  signatures.add(r.signature);
 }
 const binding=hash([o.mint,rows.map(r=>[r.signature,[...r.receiptHashes].sort()])]);
 const saved=o.receiptRecovery;
 if(saved&&(saved.version!==1||saved.binding!==binding||!Array.isArray(saved.results)||saved.results.length!==rows.length))return null;
 const results=saved?.results??rows.map(()=>null);
 const pending=rows.map((_,i)=>i).filter(i=>!results[i]?.done);
 return {binding,results,pending};
}
export function receiptCursor(o){
 const q=recoveryQueue(o);
 return q?.pending.length?JSON.stringify(['receipt',q.binding,q.pending]):null;
}
// Private offline replay. Do not trust a packet without both original digests.
export function replayReceiptPair(result){
 const packet=result?.packet;
 if(packet?.status!=='gzip_json_v1'||!isDeepStrictEqual(packet.order,['alchemy','helius'])||
    typeof packet.data!=='string'||packet.data.length>INVESTIGATION_OBSERVATION_BYTES)return null;
 try{
  const pair=JSON.parse(gunzipSync(Buffer.from(packet.data,'base64'),{maxOutputLength:524288}).toString());
  if(!Array.isArray(pair)||pair.length!==2||!pair.every((tx,i)=>tx&&hash(tx)===result[packet.order[i]]?.digest))return null;
  return compareReceipts(...pair);
 }catch{return null;}
}

export function differences(a,b){
 const fields=[];
 for(const k of ['transaction','slot','blockTime','version'])if(!isDeepStrictEqual(a[k],b[k]))fields.push(k);
 for(const k of ['err','fee','preBalances','postBalances','preTokenBalances','postTokenBalances','innerInstructions','logMessages','loadedAddresses','computeUnitsConsumed','rewards','status','costUnits','returnData']){
  if(!isDeepStrictEqual(a.meta?.[k],b.meta?.[k]))fields.push(k);
 }
 if(!isDeepStrictEqual(a.meta,b.meta)&&!fields.some(x=>!['transaction','slot','blockTime','version'].includes(x)))fields.push('other_metadata');
 const extra=({transaction,slot,blockTime,version,meta,...rest})=>rest;
 if(!isDeepStrictEqual(extra(a),extra(b)))fields.push('additional_fields');
 return fields;
}
export function inspectRecoveredReceipt(tx,row,mint,now){
 if(!tx)return {status:'missing'};
 const digest=hash(tx);
 if(tx.transaction?.signatures?.[0]!==row.signature)return {status:'signature_mismatch',digest};
 if(tx.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<0||tx.blockTime>now/1000||
    !['legacy',0,1].includes(tx.version)||!creatorTransactionMentionsMint(tx,mint))return {status:'unverified_context',digest};
 const init=inspectGenericMintOrigin({mint,transaction:tx}).facts.some(f=>f.type==='MINT_INITIALIZATION');
 return {status:'observed',digest,slot:tx.slot,initialization:init,protocolRole:!!verifyBoundedCreatorOrigin(tx,mint)};
}

// Only the authenticated scheduled path calls this after acquiring the normal
// durable lease. No transport retry, inferred attribution or public raw data.
export async function recoverDisputedReceipts(previous,{rpc,now,signal,maxTransactions,providerName,alternateProviderName}){
 const queue=recoveryQueue(previous);
 if(!queue?.pending.length||providerName!=='alchemy'||alternateProviderName!=='helius')throw Error('RECEIPT_RECOVERY_UNAVAILABLE');
 const packets=[],results=queue.results.slice(),attempted=[],started=now();
 // Leave enough time for the two 3.5s transports and the durable commit.
 // The route's shorter admission deadline and abort signal still take precedence.
 for(const i of queue.pending.slice(0,Math.min(8,maxTransactions))){
  if(attempted.length&&now()-started>=22000)break;
  const row=previous.receiptConflictDiagnostics[i],pair=[];
  for(const provider of ['primary','secondary']){
   signal?.throwIfAborted();
   attempted.push('getTransaction');
   const tx=await rpc('getTransaction',[row.signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}],{provider});
   signal?.throwIfAborted();
   pair.push(tx);
  }
  const [a,b]=pair.map(tx=>inspectRecoveredReceipt(tx,row,previous.mint,now()));
  const observed=a.status==='observed'&&b.status==='observed';
  const reproduced=observed&&row.receiptHashes.length===2&&a.digest!==b.digest&&[a,b].every(x=>row.receiptHashes.includes(x.digest));
  const comparison=observed?differences(...pair):[];
  const disposition=!observed?'incomplete_pair':isDeepStrictEqual(...pair)?'current_agreement':'current_disagreement';
  const attempts=(results[i]?.attempts??0)+1;
  results[i]={attempts,done:observed||attempts>=3,alchemy:a,helius:b,reproduced,comparison,disposition,
   prior:results[i]?[...(results[i].prior||[]),{alchemy:results[i].alchemy,helius:results[i].helius,packet:results[i].packet}]:[]};
  // Retain exact RPC-object JSON, in digest order. No change to immutable
  // variant quarantine, creator roles, transport accounting or claim state.
  const current=results[i];
  let data=null;
  if(observed){
   const report=compareReceipts(...pair);
   current.semantic={...report,order:['alchemy','helius']};
  }
  const json=JSON.stringify(pair);
  current.packet={status:'observation_limit'};
  if(!observed)current.packet.status='unverified_pair';
  else if(Buffer.byteLength(json)<=524288){
   data=gzipSync(json,{level:1}).toString('base64');
  }else current.packet.status='pair_byte_limit';
  packets.push([current,data]);
 }
 const pending=results.filter(r=>!r?.done).length;
 const next={...previous,receiptRecovery:{version:1,binding:queue.binding,initialExecution:previous.receiptRecovery?.initialExecution??previous.execution,results,pending,checkedAt:new Date(now()).toISOString()},
  execution:{...previous.execution,requests:attempted.length,attempted,transactionsChecked:attempted.length/2,holderWalletsInvestigated:0,reusedTransactions:0,automatic:true}};

 // Never evict earlier evidence. Reserve space for future result summaries
 // and continuation metadata before packing private receipts into the CAS.
 const budget=INVESTIGATION_OBSERVATION_BYTES-4096-pending*3000;
 for(const [result] of packets){
  if(postgresJsonbTextBytes(next)<=budget)break;
  const r=result.semantic;
  if(r)result.semantic={order:r.order,version:r.version,outcome:r.outcome,canonicalHashes:r.canonicalHashes,truncated:true};
 }
 for(const [result,data] of packets){
  if(!data)continue;
  const packet={status:'gzip_json_v1',order:['alchemy','helius'],data};
  if(postgresJsonbTextBytes(next)+postgresJsonbTextBytes(packet)<=budget)result.packet=packet;
 }
 return next;
}
