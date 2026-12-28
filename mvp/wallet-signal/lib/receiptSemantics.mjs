import {createHash} from 'node:crypto';
import {isDeepStrictEqual as equal} from 'node:util';
import {decodeBase58Bytes} from './pumpFunCreation.mjs';

const digest=value=>value===undefined?null:createHash('sha256').update(JSON.stringify(value)).digest('hex');
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const uint=x=>Number.isSafeInteger(x)&&x>=0;
const key=(s,n=32)=>typeof s==='string'&&s.length<=n*1.4&&/^[1-9A-HJ-NP-Za-km-z]+$/.test(s)&&decodeBase58Bytes(s).length===n;
const sorted=x=>Array.isArray(x)?x.map(sorted):object(x)?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,sorted(x[k])])):x;

// For nonnegative finite doubles the encoded bits are monotonic. A provider
// may convert the u64 and divide before serializing the display approximation.
// Accept an adjacent display value only with a verified exact decimal string.
// Raw amounts, decimals, and every other field are compared independently.
function roundedDisplay(value,exact){
 if(!Number.isFinite(value)||value<=0||exact<=0)return false;
 const bytes=new DataView(new ArrayBuffer(8));
 bytes.setFloat64(0,value);
 const bits=bytes.getBigUint64(0);
 bytes.setFloat64(0,exact);
 const distance=bits-bytes.getBigUint64(0);
 return distance>=-2n&&distance<=2n;
}

// Only derived UI values can be dropped, and only after validation. Never
// coerce a raw balance through a float or infer a missing balance from its UI.
function normalizeAmount(ui,path,unknown){
 if(!object(ui)||!uint(ui.decimals)||ui.decimals>255||typeof ui.amount!=='string'||
    !/^[0-9]{1,20}$/.test(ui.amount)||BigInt(ui.amount)>18446744073709551615n){
  unknown.add(path);return;
 }
 ui.amount=BigInt(ui.amount).toString();
 const digits=ui.amount.padStart(ui.decimals+1,'0'),point=digits.length-ui.decimals;
 const exact=digits.slice(0,point)+'.'+digits.slice(point);
 const hasDisplay=Object.hasOwn(ui,'uiAmountString');
 if(hasDisplay){
  const text=ui.uiAmountString;
  if(typeof text==='string'&&/^\d{1,256}(\.\d{1,256})?$/.test(text)&&
    text.replace(/^0+(?=\d)/,'').replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')===exact.replace(/0+$/,'').replace(/\.$/,''))delete ui.uiAmountString;
  else unknown.add(path+'.uiAmountString');
 }
 if(ui.uiAmount===null||ui.uiAmount===Number(exact)||
    (hasDisplay&&!Object.hasOwn(ui,'uiAmountString')&&roundedDisplay(ui.uiAmount,Number(exact))))delete ui.uiAmount;
 else if('uiAmount' in ui)unknown.add(path+'.uiAmount');
}

export function canonicalReceipt(receipt){
 const value=structuredClone(receipt),unknown=new Set();
 const tx=value?.transaction,msg=tx?.message,m=value?.meta;
 if(!Array.isArray(tx?.signatures)||!tx.signatures.length||!tx.signatures.every(s=>key(s,64)))unknown.add('transaction.signatures');
 if(object(value)&&Object.hasOwn(value,'transactionIndex')&&!uint(value.transactionIndex))unknown.add('transactionIndex');
 if(!uint(value?.slot))unknown.add('slot');
 if(!['legacy',0,1].includes(value?.version))unknown.add('version');
 if(!Array.isArray(msg?.instructions))unknown.add('transaction.message.instructions');
 const keys=Array.isArray(msg?.accountKeys)?msg.accountKeys:[];
 const addresses=keys.map(k=>k?.pubkey??k);
 // jsonParsed already expands lookup keys. Compiled messages append writable
 // then readonly addresses. Neither account nor instruction order is sortable.
 const loaded=m?.loadedAddresses;
 if(loaded!==undefined){
  if(!Array.isArray(loaded?.writable)||!Array.isArray(loaded?.readonly))unknown.add('meta.loadedAddresses');
  else if(keys.some(k=>object(k))){
   for(const field of ['writable','readonly']){
    const expanded=keys.filter(k=>k?.source==='lookupTable'&&k.writable===(field==='writable')).map(k=>k.pubkey);
    if(!equal(expanded,loaded[field]))unknown.add('meta.loadedAddresses.'+field);
   }
  }else addresses.push(...loaded.writable,...loaded.readonly);
 }else if(msg?.addressTableLookups?.length&&!keys.some(k=>k?.source==='lookupTable'))unknown.add('meta.loadedAddresses');
 if(!keys.length||addresses.length>256||addresses.some(k=>!key(k))||new Set(addresses).size!==addresses.length)unknown.add('transaction.message.accountKeys');
 if(!object(m)||!Object.hasOwn(m,'err')||!(m.err===null||object(m.err)||typeof m.err==='string'))unknown.add('meta.err');
 if(m?.status!==undefined&&!equal(m.status,m.err===null?{Ok:null}:{Err:m.err}))unknown.add('meta.status');
 if(!uint(m?.fee))unknown.add('meta.fee');
 for(const f of ['preBalances','postBalances']){
  if(!Array.isArray(m?.[f])||m[f].length!==addresses.length||!m[f].every(uint))unknown.add('meta.'+f);
 }
 if(!Array.isArray(m?.innerInstructions)||m.innerInstructions.some(group=>!uint(group?.index)||!Array.isArray(group.instructions)))unknown.add('meta.innerInstructions');
 for(const field of ['preTokenBalances','postTokenBalances']){
  const rows=m?.[field],seen=new Set(),path='meta.'+field;
  if(!Array.isArray(rows)||rows.length>256){unknown.add(path);continue;}
  for(const row of rows){
   const i=row?.accountIndex;
   if(!uint(i)||i>=addresses.length||seen.has(i)){unknown.add(path+'.accountIndex');continue;}
   seen.add(i);
   for(const f of ['mint','owner','programId'])if(!key(row[f]))unknown.add(path+'.'+i+'.'+f);
   normalizeAmount(row.uiTokenAmount,path+'.'+i+'.uiTokenAmount',unknown);
  }
  if(seen.size===rows.length)rows.sort((a,b)=>a.accountIndex-b.accountIndex);
 }
 return {value:sorted(value),unknown:[...unknown].sort()};
}

export function compareReceipts(a,b){
 const left=canonicalReceipt(a),right=canonicalReceipt(b);
 const unknown=new Set([...left.unknown,...right.unknown]),conflicts=new Set(),representation=new Set();
 const identity=key(a?.transaction?.signatures?.[0],64)&&key(b?.transaction?.signatures?.[0],64)&&
  a.transaction.signatures[0]!==b.transaction.signatures[0];
 const facts=/^(slot|version|transaction\.(signatures|message)|meta\.(err|fee|preBalances|postBalances|innerInstructions|loadedAddresses|preTokenBalances|postTokenBalances))(\.|$)/;
 function visit(x,y,path){
  if(unknown.size+conflicts.size>=128){unknown.add('comparison_limit');return;}
  if(equal(x,y))return;
  if(x==null||y==null){
   if(path==='meta.err'&&x!==undefined&&y!==undefined)conflicts.add(path);
   else unknown.add(path);
   return;
  }
  if(object(x)&&object(y)){
   for(const k of [...new Set([...Object.keys(x),...Object.keys(y)])].sort()){
    // Unrecognized enrichment is retained, never silently allowlisted.
    if(!Object.hasOwn(x,k)||!Object.hasOwn(y,k))unknown.add(path?path+'.'+k:k);
    else visit(x[k],y[k],path?path+'.'+k:k);
   }
   return;
  }
  if(Array.isArray(x)&&Array.isArray(y)){
   if(/^meta\.(pre|post)TokenBalances$/.test(path)){
    if(unknown.has(path)||unknown.has(path+'.accountIndex'))return;
    const a=new Map(x.map(r=>[r.accountIndex,r])),b=new Map(y.map(r=>[r.accountIndex,r]));
    for(const i of new Set([...a.keys(),...b.keys()]))visit(a.get(i),b.get(i),path+'.'+i);
   }else if(x.length!==y.length)unknown.add(path+'.length');
   else x.forEach((v,i)=>visit(v,y[i],path+'.'+i));
   return;
  }
  if(path==='transactionIndex'&&uint(x)&&uint(y)){conflicts.add(path);return;}
  if(path==='version'&&!unknown.has(path)){conflicts.add(path);return;}
  if(!facts.test(path)||typeof x==='number'&&(!Number.isSafeInteger(x)||!Number.isSafeInteger(y))||typeof x!==typeof y||[...unknown].some(k=>path===k||path.startsWith(k+'.'))||
    (/TokenBalances/.test(path)&&!/^meta\.\w+TokenBalances\.\d+\.(mint|owner|programId|uiTokenAmount\.(amount|decimals))$/.test(path)))unknown.add(path);
  else conflicts.add(path);
 }
 visit(left.value,right.value,'');
 for(const name of ['preTokenBalances','postTokenBalances']){
  if(!equal(a?.meta?.[name],b?.meta?.[name])&&equal(left.value?.meta?.[name],right.value?.meta?.[name])&&
     ![...unknown].some(p=>p.startsWith('meta.'+name)))representation.add('meta.'+name);
 }
 if(!conflicts.size&&!unknown.size&&!equal(left.value,right.value))unknown.add('unclassified_difference');
 const fields=items=>[...items].sort().slice(0,16).map(p=>p.slice(0,128));
 return {version:1,outcome:identity?'identity_mismatch':conflicts.size?'contradiction':unknown.size?'insufficient_evidence':
   digest(a)===digest(b)?'identical':'representation_only',
  canonicalHashes:[digest(left.value),digest(right.value)],contradictions:identity?[]:fields(conflicts),
  unresolved:fields(unknown),normalized:fields(representation),truncated:unknown.size>16||conflicts.size>16};
}

// A legacy field mask does not tell us which balance values differed.
export function assessStoredPair(row){
 const r=row.recovery;
 const both=[r.alchemy,r.helius].every(x=>x?.status==='observed'&&uint(x.slot));
 const slotConflict=both&&r.alchemy.slot!==r.helius.slot;
 const matches=[r.alchemy,r.helius].map(x=>x?.digest?row.hashes.indexOf(x.digest):-1);
 return {ordinal:row.ordinal,signature:row.signature,hashes:row.hashes,fields:r.comparison,
  originalMatches:matches,sameSlot:both&&!slotConflict,
  outcome:slotConflict?'contradiction':r.semantic?.outcome??'insufficient_evidence',
  reason:slotConflict?'slot':r.semantic?null:'receipt_bodies_unavailable',
  creator:null};
}
