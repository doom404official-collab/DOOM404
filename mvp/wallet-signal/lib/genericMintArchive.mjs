import {postgresJsonbTextBytes} from './restoredArchiveProjection.mjs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {inspectGenericMintOrigin,GENERIC_MINT_ORIGIN_DECODER} from './genericMintOriginFacts.mjs';
export const MINT_ORIGIN_RECEIPT_BYTES=262144,MINT_ORIGIN_PACKET_BYTES=1048576,MINT_ORIGIN_RECORDS=12;
const hash=x=>createHash('sha256').update(x).digest('hex');
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const signature=x=>{try{return typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x)&&bs58.decode(x).length===64&&bs58.encode(bs58.decode(x))===x;}catch{return false;}};
const receiptBound=(tx,mint)=>tx?.meta?.err===null&&['legacy',0,1].includes(tx.version)&&Number.isSafeInteger(tx.slot)&&tx.slot>=0&&Number.isSafeInteger(tx.blockTime)&&tx.blockTime>0&&[...(tx.transaction?.message?.accountKeys||[]),...(tx.transaction?.message?.staticAccountKeys||[]),...(tx.meta.loadedAddresses?.writable||[]),...(tx.meta.loadedAddresses?.readonly||[])].some(k=>(typeof k==='string'?k:k?.pubkey)===mint);
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const meaning=facts=>JSON.stringify(canonical(facts.map(({receiptSha256,invocationTraceSha256,...row})=>row)));
export function buildGenericMintArchive({mint,receipts=[],sourceSha,provider='retained_finalized_rpc',receiptSources={},observedAt=new Date().toISOString()}={}){
 if(!address(mint)||!/^[a-f0-9]{40}$/.test(sourceSha||'')||!Array.isArray(receipts)||receipts.length>12||!['alchemy','helius','configured_rpc','retained_finalized_rpc'].includes(provider)||!Number.isFinite(Date.parse(observedAt)))throw Error('INVALID_MINT_ARCHIVE_CONTEXT');
 const packets=[],diagnostics=[],seen=new Set();
 for(const tx of receipts){
  const utf8=JSON.stringify(tx),digest=hash(utf8),sig=tx?.transaction?.signatures?.[0];if(seen.has(digest))continue;seen.add(digest);
  if(!signature(sig)||!receiptBound(tx,mint)){diagnostics.push({reason:'invalid_receipt_signature'});continue;}
  const proof=inspectGenericMintOrigin({mint,transaction:tx}),facts=[...proof.facts,...proof.cpiIssuanceFacts];
  const n=Buffer.byteLength(utf8);if(n>MINT_ORIGIN_RECEIPT_BYTES){diagnostics.push({signature:sig,receiptHash:digest,reason:'full_receipt_archive_byte_bound'});continue;}
  if(facts.length>256){diagnostics.push({signature:sig,reason:'archive_fact_count_bound'});continue;}
  const factPackets=facts.map(f=>{const factUtf8=JSON.stringify(f);return {fact_utf8:factUtf8,fact_hash:hash(factUtf8)};});
  const provenance=receiptSources[sig]||{},actualProvider=['alchemy','helius','configured_rpc','retained_finalized_rpc'].includes(provenance.provider)?provenance.provider:provider,actualMethod=['getTransaction','getTransactionsForAddress'].includes(provenance.method)?provenance.method:'retained_verified_receipt';
  const packet={network:'solana-mainnet',namespace:'runtime',candidate_sha:'',mint,signature:sig,slot:tx.slot,block_timestamp:tx.blockTime,receipt_hash:digest,semantic_hash:hash(meaning(facts)),serialization_version:'rpc-object-json-v1',receipt_utf8:utf8,source_provider:actualProvider,source_method:actualMethod,commitment:'finalized',observed_at:observedAt,source_sha:sourceSha,facts:factPackets};
  if(postgresJsonbTextBytes([...packets,packet])>MINT_ORIGIN_PACKET_BYTES){diagnostics.push({signature:sig,receiptHash:digest,reason:'archive_packet_byte_bound'});continue;}
  packets.push(packet);
 }
 return {packets,diagnostics,complete:diagnostics.length===0};
}
/** Re-derive from complete private bytes; saved booleans never substitute for a receipt. */
export function reverifyGenericMintArchive({mint,rows=[],now=Date.now()}={}){
 if(!address(mint)||!Array.isArray(rows)||rows.length>12)throw Error('MINT_ARCHIVE_RECORD_BOUND');
 const facts=[],cpiIssuanceFacts=[],diagnostics=[],conflicts=new Set(),variants=new Map();let total=0;
 for(const row of rows){
  try{
   total+=Buffer.byteLength(JSON.stringify(row));if(total>2097152)throw Error('archive_response_byte_bound');
   if(!['alchemy','helius','configured_rpc','retained_finalized_rpc'].includes(row.source_provider)||!['getTransaction','getTransactionsForAddress','retained_verified_receipt'].includes(row.source_method)||!Number.isFinite(Date.parse(row.observed_at))||Date.parse(row.observed_at)>now+5000||row.network!=='solana-mainnet'||row.namespace!=='runtime'||row.candidate_sha!==''||row.mint!==mint||!signature(row.signature)||!/^[a-f0-9]{40}$/.test(row.source_sha||'')||row.serialization_version!=='rpc-object-json-v1'||row.commitment!=='finalized'||typeof row.receipt_utf8!=='string'||Buffer.byteLength(row.receipt_utf8)>MINT_ORIGIN_RECEIPT_BYTES||hash(row.receipt_utf8)!==row.receipt_hash)throw Error('invalid_archive_receipt');
   const tx=JSON.parse(row.receipt_utf8);if(tx.transaction?.signatures?.[0]!==row.signature||String(tx.slot)!==String(row.slot)||String(tx.blockTime)!==String(row.block_timestamp)||tx.blockTime>Math.floor(now/1000)||!receiptBound(tx,mint))throw Error('archive_receipt_identity_mismatch');
   const proof=inspectGenericMintOrigin({mint,transaction:tx}),all=[...proof.facts,...proof.cpiIssuanceFacts];if(hash(meaning(all))!==row.semantic_hash||row.semantic_conflict===true)throw Error('conflicting_or_unsupported_archive_semantics');
   if(!Array.isArray(row.facts)||row.facts.length!==all.length)throw Error('archive_fact_count_mismatch');
   const actual=new Set(all.map(f=>JSON.stringify(canonical(f))));for(const f of row.facts){if(typeof f.fact_utf8!=='string'||hash(f.fact_utf8)!==f.fact_hash||!actual.delete(JSON.stringify(canonical(JSON.parse(f.fact_utf8)))))throw Error('archive_fact_revalidation_failed');}
   if(actual.size)throw Error('archive_fact_revalidation_failed');
   const prior=variants.get(row.signature);if(prior&&prior!==row.receipt_hash)throw Error('full_receipt_variants_unassessed_pending_compatibility');variants.set(row.signature,row.receipt_hash);
   for(const [list,incoming]of [[facts,proof.facts],[cpiIssuanceFacts,proof.cpiIssuanceFacts]])for(const f of incoming)if(!list.some(e=>e.signature===f.signature&&e.instructionIndex===f.instructionIndex&&e.innerInstructionIndex===f.innerInstructionIndex&&e.type===f.type))list.push(f);
  }catch(e){if(signature(row?.signature))conflicts.add(row.signature);diagnostics.push({signature:row?.signature||null,reason:e.message});}
 }
 return {schemaVersion:1,mint,decoderVersion:GENERIC_MINT_ORIGIN_DECODER,facts:facts.filter(f=>!conflicts.has(f.signature)),cpiIssuanceFacts:cpiIssuanceFacts.filter(f=>!conflicts.has(f.signature)),diagnostics,quarantinedSignatures:[...conflicts],historyComplete:false,creatorIdentityInferred:false,durability:'Reverified immutable private full receipts; bounded archive view, never complete history.'};
}
export function privateMintArchiveReceipts({mint,rows=[],now=Date.now()}={}){
 if(!address(mint)||!Array.isArray(rows)||rows.length>12)return [];
 const receipts=[],quarantined=new Set(reverifyGenericMintArchive({mint,rows,now}).quarantinedSignatures);let bytes=0;
 for(const row of rows){try{
  if(typeof row.receipt_utf8!=='string'||quarantined.has(row.signature))continue;bytes+=Buffer.byteLength(JSON.stringify(row));if(bytes>2097152)break;
  const tx=JSON.parse(row.receipt_utf8);
  if(row.mint===mint&&row.network==='solana-mainnet'&&row.namespace==='runtime'&&row.candidate_sha===''&&row.commitment==='finalized'&&row.serialization_version==='rpc-object-json-v1'&&/^[a-f0-9]{40}$/.test(row.source_sha||'')&&signature(row.signature)&&['alchemy','helius','configured_rpc','retained_finalized_rpc'].includes(row.source_provider)&&['getTransaction','getTransactionsForAddress','retained_verified_receipt'].includes(row.source_method)&&Number.isFinite(Date.parse(row.observed_at))&&Date.parse(row.observed_at)<=now+5000&&Buffer.byteLength(row.receipt_utf8)<=MINT_ORIGIN_RECEIPT_BYTES&&hash(row.receipt_utf8)===row.receipt_hash&&receiptBound(tx,mint)&&tx.transaction.signatures[0]===row.signature&&String(tx.slot)===String(row.slot)&&String(tx.blockTime)===String(row.block_timestamp)&&tx.blockTime<=Math.floor(now/1000))receipts.push({transaction:tx,receiptHash:row.receipt_hash,sourceSha:row.source_sha,sourceProvider:row.source_provider,sourceMethod:row.source_method,semanticConflict:row.semantic_conflict===true});
 }catch{}}return receipts;
}

export function mergeGenericMintArchiveEvidence(cached,durable,cacheProvenance={}){
 if(!durable||cached?.mint!==durable.mint)return cached;
 const quarantined=new Set(durable.quarantinedSignatures||[]);
 const group=(view,sig)=>[...(view?.facts||[]),...(view?.cpiIssuanceFacts||[])].filter(f=>f.signature===sig);
 for(const sig of new Set([...(cached.facts||[]),...(cached.cpiIssuanceFacts||[])].map(f=>f.signature))){const old=group(cached,sig),fresh=group(durable,sig);if(fresh.length){
   // Cached facts are rederived from a bounded PARTIAL receipt. Its hash is
   // not a second full original; compare supported claims, not compact bytes.
   const supported=new Set(fresh.map(f=>meaning([f]))),p=cacheProvenance?.[sig];
   const originalHash=p&&/^[a-f0-9]{64}$/.test(p.originalReceiptHash||'')&&/^[a-f0-9]{64}$/.test(p.cacheHash||'')&&old.every(f=>f.receiptSha256===p.cacheHash)?p.originalReceiptHash:null;
   if(old.some(f=>!supported.has(meaning([f])))||originalHash&&fresh.some(f=>f.receiptSha256!==originalHash))quarantined.add(sig);
  }}
 const result={...cached,durability:(durable.facts.length||durable.cpiIssuanceFacts.length)?'Evidence combines reverified immutable archive facts with bounded cache facts; cache-only facts are not certified durable. History remains incomplete.':cached.durability,diagnostics:[...(cached.diagnostics||[]),...(durable.diagnostics||[])].slice(0,32)};
 for(const field of ['facts','cpiIssuanceFacts']){const rows=new Map();for(const f of [...(cached[field]||[]),...(durable[field]||[])])if(!quarantined.has(f.signature))rows.set([f.signature,f.instructionIndex,f.innerInstructionIndex,f.type].join(':'),f);result[field]=[...rows.values()];}
 if(Buffer.byteLength(JSON.stringify(result))>24000)return {...cached,facts:(cached.facts||[]).filter(f=>!quarantined.has(f.signature)),cpiIssuanceFacts:(cached.cpiIssuanceFacts||[]).filter(f=>!quarantined.has(f.signature)),diagnostics:[{reason:'durable_projection_byte_bound'}],durability:'Archive retained; bounded projection omitted. Continue with private archive cursor.'};
 return result;
}
