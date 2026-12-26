import {receiptInstructionsWithSuccessfulCpi} from './tokenCpiInvocationEvidence.mjs';
import {PublicKey} from '@solana/web3.js';
// Base facts survive unsupported extension layouts; no absence claim is made.
export function mintBaseObservation(account){
 try{
  const b=account.data;if(!Buffer.isBuffer(b)||b.length<82||b.length===355||b[45]!==1)return null;
  if(b.length>82&&(b.length<166||b[165]!==1||b.subarray(82,165).some(x=>x!==0)))return null;
  // SPL Pack writes only the four-byte COption tag on revocation.
  // Residual body bytes are not an active key. Reject every tag except 0 and 1.
  const optional=o=>{const n=b.readUInt32LE(o);if(n>1)throw Error();const v=b.subarray(o+4,o+36);return n?new PublicKey(v).toBase58():null;};
  return {isInitialized:true,mintAuthority:optional(0),freezeAuthority:optional(46),supply:b.readBigUInt64LE(36).toString(),decimals:b[44],extensions:null};
 }catch{return null;}
}


// A missing account alone can never prove closure. Require pre-existing
// instruction-level token program evidence of the mint and a subsequent null observation.
export function observeMintClosure({mint,prior,transaction:tx,observation}={}){
 try{
  const token='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
  if(observation.mint!==mint||observation.commitment!=='finalized'||observation.value!==null||
     !Number.isSafeInteger(observation.slot)||!Number.isSafeInteger(tx.slot)||observation.slot<=tx.slot||
     !Number.isSafeInteger(prior.slot)||prior.slot>=tx.slot||prior.meta.err!==null||tx.meta.err!==null||
     !prior.meta.postTokenBalances.some(b=>b.programId===token&&b.mint===mint))return null;
  const ids=tx.transaction.message.accountKeys.map(k=>k.pubkey),i=ids.indexOf(mint);
  if(i<0||ids.lastIndexOf(mint)!==i||!(tx.meta.preBalances[i]>0)||tx.meta.postBalances[i]!==0||
     !tx.transaction.signatures[0]||!tx.transaction.message.accountKeys[i].writable)return null;
  const all=receiptInstructionsWithSuccessfulCpi(tx);
  const closes=all.filter(x=>x.programId===token&&x.parsed?.type==='closeAccount'&&x.parsed.info?.account===mint);
  const f=closes[0]?.parsed.info;
  if(closes.length!==1||!ids.includes(f.owner)||!ids.includes(f.destination)||f.destination===mint||
   all.some(x=>x.parsed?.info?.newAccount===mint||x.parsed?.info?.mint===mint&&['initializeMint','initializeMint2'].includes(x.parsed.type)))return null;
  return {mint,program:token,closeSlot:tx.slot,signature:tx.transaction.signatures[0],observedSlot:observation.slot,
    authority:f.owner,currentRisk:null,historicalConfiguration:null};
 }catch{return null}
}
