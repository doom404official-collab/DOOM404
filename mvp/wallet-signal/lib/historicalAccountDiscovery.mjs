import {PublicKey} from '@solana/web3.js';
import {resolveTokenBalanceAccounts} from './solanaTokenBalanceAccountResolver.mjs';
import {discoverInitializedClosedTokenAccounts} from './initializedClosedTokenAccountDiscovery.mjs';
export {CREATOR_ACCOUNT_ASSOCIATION_EPOCH} from './initializedClosedTokenAccountDiscovery.mjs';
const programs=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
export function reusableHistoricalAccountAssociation(a,mint,creator){
 if(!address(a?.address)||a.mint!==mint||a.owner!==creator||!Number.isSafeInteger(a.slot)||a.slot<0||typeof a.signature!=='string'||a.signature.length>128)return false;
 if(a.decoderVersion==='creator-token-account-association-v1')return ['finalized_token_balance','finalized_owner_inventory'].includes(a.source);
 const point=p=>p&&Number.isInteger(p.instructionIndex)&&p.instructionIndex>=0&&p.instructionIndex<1024&&(p.innerInstructionIndex===null||Number.isInteger(p.innerInstructionIndex)&&p.innerInstructionIndex>=0&&p.innerInstructionIndex<2048)?p.instructionIndex*2049+(p.innerInstructionIndex===null?0:p.innerInstructionIndex+1):null;
 const birth=point(a.birthPoint),init=point(a.initializePoint),close=point(a.closePoint);
 return a.decoderVersion==='creator-token-account-association-v2'&&a.source==='finalized_initialized_closed_token_account'&&a.signature.length>0&&programs.has(a.tokenProgram)&&birth!==null&&init!==null&&close!==null&&birth<init&&init<close;
}
/** Finalized receipt metadata discovers historical accounts, including closed
 * accounts and v0 lookup-table accounts. This proves past association only.
 * It neither proves current ownership nor classifies an economic event. */
export function discoverHistoricalTokenAccounts({transaction,mint,creator}={}){
 const signature=transaction?.transaction?.signatures?.[0];
 if(!address(mint)||!address(creator)||transaction?.meta?.err!==null||!Number.isSafeInteger(transaction.slot)||transaction.slot<0||typeof signature!=='string'||!signature||signature.length>128)return [];
 const {pre,post}=resolveTokenBalanceAccounts({transaction});
 const grouped=new Map();
 for(const b of [...pre,...post]){
  if(!address(b.accountPubkey))continue;
  const rows=grouped.get(b.accountPubkey)||[];rows.push(b);grouped.set(b.accountPubkey,rows);
 }
 const associations=[...grouped].flatMap(([account,rows])=>{
  if(!rows.some(b=>b.mint===mint&&b.owner===creator))return [];
  // Conflicting or missing identity is not silently overwritten by a later row.
  if(rows.some(b=>b.mint!==mint||b.owner!==creator||!programs.has(b.programId)||!uint(b.uiTokenAmount?.amount))||new Set(rows.map(b=>b.programId)).size!==1)return [];
  for(const side of [pre,post])if(side.filter(b=>b.accountPubkey===account).length>1)return [];
  return [{address:account,mint,owner:creator,slot:transaction.slot,signature,source:'finalized_token_balance',decoderVersion:'creator-token-account-association-v1'}];
 });
 const known=new Set(associations.map(a=>a.address));
 return [...associations,...discoverInitializedClosedTokenAccounts({transaction,mint,creator}).filter(a=>!known.has(a.address))];
}
