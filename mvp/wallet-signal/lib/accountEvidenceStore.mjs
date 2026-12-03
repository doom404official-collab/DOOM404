import {validPoolAccountFact} from './poolAccountFactValidation.mjs';
import {PublicKey} from '@solana/web3.js';
const key=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
/** Server-only append/read adapter. No retry after an uncertain write, no
 * mutations of prior rows, and no public client credential or DML surface. */
export function createAccountEvidenceStore({env=process.env,fetchImpl=fetch,now=Date.now}={}){
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(env.SUPABASE_URL||'')||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error('ACCOUNT_REGISTRY_UNAVAILABLE');
 const root=env.SUPABASE_URL.replace(/\/$/,'')+'/rest/v1/scanner_account_evidence';
 const headers={apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY,'content-type':'application/json'};
 async function request(url,options={},signal){
  // Service credentials belong only to this exact configured database origin.
  // Reject redirects before Fetch can repeat a privileged request elsewhere.
  const response=await fetchImpl(url,{...options,headers:{...headers,...options.headers},cache:'no-store',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(2000)].filter(Boolean))});
  if(!response.ok||response.redirected)throw Error('ACCOUNT_REGISTRY_UNCONFIRMED');return response;
 }
 return {
  async append(mint,records,{signal}={}){
   if(!Array.isArray(records)||records.length<1||records.length>32||!/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')||records.some(r=>!validPoolAccountFact(r,{mint:r?.mint,now:now()})))throw Error('INVALID_ACCOUNT_FACTS');
   if(!records.some(r=>r.mint===mint))throw Error('ACCOUNT_FACT_MINT_MISMATCH');
   const body=records.map(r=>({network:r.network,mint:r.mint,token_account:r.tokenAccount,observation_slot:r.slot,observed_at:r.observedAt,evidence_hash:r.evidenceHash,source_sha:env.VERCEL_GIT_COMMIT_SHA,evidence:r}));
   await request(root+'?on_conflict=network,mint,token_account,observation_slot,evidence_hash',{method:'POST',headers:{prefer:'return=minimal,resolution=ignore-duplicates'},body:JSON.stringify(body)},signal);
   return {status:'confirmed',records:body.length,scope:'Append acknowledgement only; independent restoration is a separate check.'};
  },
  async read(mint,{signal}={}){
   if(!key(mint))throw Error('INVALID_REGISTRY_MINT');
   const started=now(),since=new Date(started-60000).toISOString(),until=new Date(started).toISOString();
   const readSignal=AbortSignal.any([signal,AbortSignal.timeout(2000)].filter(Boolean));
   const base=root+'?network=eq.solana-mainnet&mint=eq.'+encodeURIComponent(mint)+'&observed_at=gte.'+encodeURIComponent(since)+'&observed_at=lte.'+encodeURIComponent(until)+'&inserted_at=lte.'+encodeURIComponent(until)+'&select=network,mint,token_account,observation_slot,observed_at,evidence_hash,source_sha,evidence&order=observation_slot.desc,token_account.asc,evidence_hash.asc&limit=65';
   // Immutable rows use a full primary-key cursor, never shifting offsets. Keep
   // every visible fact, including older conflicting identity facts; truncating
   // or choosing one row per account could incorrectly turn a conflict into proof.
   const rows=[],seen=new Set();let size=0,cursor=null;
   const rowKey=row=>JSON.stringify([String(row.observation_slot),row.token_account,row.evidence_hash]);
   for(let page=0;page<4;page++){
    readSignal.throwIfAborted();
    const after=cursor?'&or='+encodeURIComponent('(observation_slot.lt.'+cursor.observation_slot+',and(observation_slot.eq.'+cursor.observation_slot+',token_account.gt.'+cursor.token_account+'),and(observation_slot.eq.'+cursor.observation_slot+',token_account.eq.'+cursor.token_account+',evidence_hash.gt.'+cursor.evidence_hash+'))'):'';
    const r=await request(base+after,{},readSignal),reader=r.body.getReader(),chunks=[];
    try{while(true){readSignal.throwIfAborted();const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>262144){await reader.cancel();throw Error('ACCOUNT_REGISTRY_RESPONSE_BOUND');}chunks.push(x.value);}}finally{reader.releaseLock();}
    const batch=JSON.parse(Buffer.concat(chunks).toString());if(!Array.isArray(batch)||batch.length>65)throw Error('ACCOUNT_REGISTRY_RECORD_BOUND');
    if(cursor||batch.length>64){
     let previous=cursor;const pageKeys=new Set();
     // Text ordering follows the database locale, not JavaScript codepoints.
     // The server uses that same collation for ORDER BY and keyset predicates.
     for(const row of batch){if(!Number.isSafeInteger(Number(row?.observation_slot))||Number(row.observation_slot)<0||!key(row.token_account)||!/^[a-f0-9]{64}$/.test(row.evidence_hash||'')||previous&&Number(previous.observation_slot)<Number(row.observation_slot)||seen.has(rowKey(row))||pageKeys.has(rowKey(row)))throw Error('ACCOUNT_REGISTRY_PAGE_ORDER');pageKeys.add(rowKey(row));previous=row;}
    }
    rows.push(...batch.slice(0,64));
    for(const row of batch.slice(0,64))seen.add(rowKey(row));
    if(batch.length<=64)break;
    if(page===3)throw Error('ACCOUNT_REGISTRY_RECORD_BOUND');
    cursor=batch[63];
   }
   readSignal.throwIfAborted();
   return rows.filter(row=>row.network==='solana-mainnet'&&row.mint===mint&&row.token_account===row.evidence?.tokenAccount&&String(row.observation_slot)===String(row.evidence?.slot)&&Date.parse(row.observed_at)===Date.parse(row.evidence?.observedAt)&&row.evidence_hash===row.evidence?.evidenceHash&&/^[a-f0-9]{40}$/.test(row.source_sha||'')&&validPoolAccountFact(row.evidence,{mint,now:now()})).map(row=>({...row.evidence,registryProvenance:{sourceSha:row.source_sha,restored:true}}));
  }
 };
}
