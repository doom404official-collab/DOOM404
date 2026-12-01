import {createHash} from 'node:crypto';
/** Exact private receipt serialization only. Semantic agreement, log enrichment
 * and provider metadata differences cannot resolve conflicting immutable bytes. */
export function createFullReceiptRegistry(){
 const variants=new Map(),conflicts=new Set();
 return {
  register(tx){try{const sig=tx?.transaction?.signatures?.[0];if(typeof sig!=='string'||!sig.length||sig.length>128)return false;const hash=createHash('sha256').update(JSON.stringify(tx)).digest('hex');if(!variants.has(sig))variants.set(sig,new Map());const rows=variants.get(sig);rows.set(hash,tx);if(rows.size>1)conflicts.add(sig);return !conflicts.has(sig);}catch{return false;}},
  seedHash(signature,hash){if(typeof signature==='string'&&/^[a-f0-9]{64}$/.test(hash||'')){if(!variants.has(signature))variants.set(signature,new Map());variants.get(signature).set(hash,null);if(variants.get(signature).size>1)conflicts.add(signature);}},
  isFull(tx){try{const sig=tx?.transaction?.signatures?.[0],hash=createHash('sha256').update(JSON.stringify(tx)).digest('hex');return !!variants.get(sig)?.get(hash);}catch{return false;}},
  hashFor(signature){const rows=variants.get(signature);return rows?.size===1?[...rows.keys()][0]:null;},
  fullFor(signature){return [...(variants.get(signature)?.values()||[])].find(Boolean)||null;},
  quarantine(signature){if(typeof signature==='string'&&signature.length>0&&signature.length<=128)conflicts.add(signature);},
  has(signature){return conflicts.has(signature);},
  get conflicted(){return conflicts.size>0;},
  diagnostics(){return [...conflicts].map(signature=>({signature,receiptHashes:[...(variants.get(signature)?.keys()||[])],reason:'conflicting_full_receipt_variants'}));},
  disputedReceipts(){return [...conflicts].flatMap(sig=>[...(variants.get(sig)?.values()||[])].filter(Boolean));}
 };
}
