// Offline qualification only. No network, environment credentials, or runtime imports
// other than the existing strict reference normalizer. Never a scoring input.
import {createHash} from 'node:crypto';
import {normalizeReferenceOperations} from '../../lib/engineeringReferenceDownload.mjs';
import {PublicKey} from '@solana/web3.js';
const hash=x=>createHash('sha256').update(x).digest('hex');
const require=(ok,code)=>{if(!ok)throw new Error(code);};
const plain=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,k)=>plain(x)&&Object.keys(x).every(v=>k.includes(v));
const canonical=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
export const LIMITS=Object.freeze({pageSize:32,pages:2,bytes:65536,billingCU:40,throughputCU:40});
export function prepareFrame(raw,expectedHash){
 require(typeof raw==='string'&&hash(raw)===expectedHash,'FROZEN_HASH_MISMATCH');
 const input=JSON.parse(raw);
 const op=normalizeReferenceOperations([input])[0];
 require(op.method==='getProgramAccounts'&&op.provider==='alchemy'&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(op.params[0]),'FRAME_NOT_ALLOWED');
 return {frameHash:expectedHash,operation:op};
}
export function replayPages(frame,records){
 require(Array.isArray(records)&&records.length<=LIMITS.pages,'PAGE_BUDGET');
 const seen=new Set(),cursors=new Set(),pages=[];let cursor=null,terminal=false;
 const [program,options]=frame.operation.params;
 for(const [i,r] of records.entries()){
  require(!terminal,'AFTER_TERMINAL');
  const params=[program,{...options,limit:LIMITS.pageSize,...(cursor===null?{}:{paginationKey:cursor})}];
  require(r.request?.jsonrpc==='2.0'&&r.request.id===i+1&&r.request.method==='getProgramAccountsV2'&&JSON.stringify(r.request.params)===JSON.stringify(params),'REQUEST_BINDING');
  require(typeof r.raw==='string'&&Buffer.byteLength(r.raw)<=LIMITS.bytes&&hash(r.raw)===r.sha256,'RAW_INTEGRITY');
  const body=JSON.parse(r.raw);
  require(body.jsonrpc==='2.0'&&body.id===i+1&&!Object.hasOwn(body,'error'),'RPC_ENVELOPE');
  const result=body.result,v=result?.value;
  require(keys(result,['context','value'])&&keys(result.context,['slot','apiVersion'])&&Number.isSafeInteger(result.context.slot)&&result.context.slot>=0&&keys(v,['accounts','paginationKey'])&&Array.isArray(v.accounts)&&v.accounts.length<=LIMITS.pageSize&&Object.hasOwn(v,'paginationKey'),'PAGE_SHAPE');
  for(const row of v.accounts){
   const a=row?.account;
   require(keys(row,['pubkey','account'])&&canonical(row.pubkey)&&!seen.has(row.pubkey)&&keys(a,['owner','executable','space','data','lamports','rentEpoch'])&&a.owner===program&&a.executable===false&&a.space===options.filters[0].dataSize&&Array.isArray(a.data)&&a.data.length===2&&a.data[0]===''&&a.data[1]==='base64','ACCOUNT_BINDING');
   seen.add(row.pubkey);
  }
  cursor=v.paginationKey;
  require(cursor===null||typeof cursor==='string'&&cursor.length>0&&cursor.length<=2048&&!cursors.has(cursor),'CURSOR_INVALID');
  if(cursor!==null)cursors.add(cursor);
  terminal=cursor===null;
  pages.push({request:r.request,raw:r.raw,sha256:r.sha256,slot:result.context.slot});
 }
 return {frameHash:frame.frameHash,pages,uniqueAccounts:seen.size,paginationExhausted:terminal,discoveryStatus:'INCOMPLETE_UNQUALIFIED',snapshotVerified:false,selectionQualified:false,networkRequests:0,plannedBillingCU:records.length*20,plannedThroughputCU:records.length*20};
}
