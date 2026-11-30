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
  const response=await fetchImpl(url,{...options,headers:{...headers,...options.headers},cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(2000)].filter(Boolean))});
  if(!response.ok)throw Error('ACCOUNT_REGISTRY_UNCONFIRMED');return response;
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
   const since=new Date(now()-60000).toISOString();
   const r=await request(root+'?network=eq.solana-mainnet&mint=eq.'+encodeURIComponent(mint)+'&observed_at=gte.'+encodeURIComponent(since)+'&select=network,mint,token_account,observation_slot,observed_at,evidence_hash,source_sha,evidence&order=observation_slot.desc,observed_at.desc&limit=65',{},signal);
   const reader=r.body.getReader(),chunks=[];let size=0;
   try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>262144){await reader.cancel();throw Error('ACCOUNT_REGISTRY_RESPONSE_BOUND');}chunks.push(x.value);}}finally{reader.releaseLock();}
   const rows=JSON.parse(Buffer.concat(chunks).toString());if(!Array.isArray(rows)||rows.length>64)throw Error('ACCOUNT_REGISTRY_RECORD_BOUND');
   return rows.filter(row=>row.network==='solana-mainnet'&&row.mint===mint&&row.token_account===row.evidence?.tokenAccount&&String(row.observation_slot)===String(row.evidence?.slot)&&Date.parse(row.observed_at)===Date.parse(row.evidence?.observedAt)&&row.evidence_hash===row.evidence?.evidenceHash&&/^[a-f0-9]{40}$/.test(row.source_sha||'')&&validPoolAccountFact(row.evidence,{mint,now:now()})).map(row=>({...row.evidence,registryProvenance:{sourceSha:row.source_sha,restored:true}}));
  }
 };
}
