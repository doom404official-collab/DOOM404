import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {createHash} from 'node:crypto';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** A verified SPL or Token-2022 mint birth establishes zero preissuance supply.
 * This never certifies continuous retrieval or economic classification. */
export function verifiedCreatorOpeningBoundary({mint,origin,events=[]}={}){
 const tx=origin?.tx,proof=origin?.proof;
 const verified=verifyBoundedCreatorOrigin(tx,mint);
 if(!verified||verified.creator!==proof?.creator||proof?.verified!==true||proof.mint!==mint||tx?.transaction?.signatures?.[0]!==proof.creationSignature||events.some(e=>e.timestamp<proof.creationTime))return null;
 const all=[...(tx.transaction.message.instructions||[]),...(tx.meta.innerInstructions||[]).flatMap(g=>g.instructions||[])];
 const births=all.filter(ix=>ix.programId==='11111111111111111111111111111111'&&ix.parsed?.type==='createAccount'&&ix.parsed.info?.newAccount===mint&&TOKENS.has(ix.parsed.info.owner));
 if(births.length!==1||(tx.meta.preTokenBalances||[]).some(b=>b.mint===mint&&(!uint(b.uiTokenAmount?.amount)||b.uiTokenAmount.amount!=='0')))return null;
 const tokenProgram=births[0].parsed.info.owner;
 return {rawBalance:'0',verified:true,slot:proof.creationSlot,signature:proof.creationSignature,tokenProgram,basis:tokenProgram==='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'?'verified_classic_mint_birth_zero_preissuance_supply':'verified_token2022_mint_birth_zero_preissuance_supply',historyComplete:false,continuousHistoryVerified:false,scope:'Mint generation only; no lifetime account-control or complete-history assertion.'};
}
/** One charged account-discovery page per bounded pass. Recovered account
 * associations drive the existing token-account pagination on the next pass.
 * No event, sale, role or history-complete flag is manufactured here. */
export async function discoverCreatorHistoricalAccounts({mint,creator,origin,accounting,recoveryReason=null,checkpoint,read,now=Date.now()}={}){
 const prior=checkpoint?.walletDiscovery,base={version:1,mint,creator,historyComplete:false,economicEventsInferred:false};
 const reasonAllowed=['no_recovered_events','missing_opening_or_acquisition_evidence'].includes(recoveryReason);
 if(!reasonAllowed&&(accounting?.unexplainedDifferenceRaw==null||accounting.unexplainedDifferenceRaw==='0'))return {...base,status:'no_observed_balance_discrepancy'};
 const bound=prior?.mint===mint&&prior.creator===creator&&prior.version===1&&!(prior.exhausted===true&&(!Number.isFinite(Date.parse(prior.assessedAt))||now-Date.parse(prior.assessedAt)>=3600000));
 if(bound&&prior.exhausted===true)return {...prior,status:'known_wallet_window_exhausted_archival_completeness_unverified'};
 const cursor=bound&&typeof prior.paginationToken==='string'&&prior.paginationToken.length<=2048?prior.paginationToken:null;
 const options={transactionDetails:'full',sortOrder:'asc',limit:12,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:1,filters:{status:'succeeded'},...(cursor?{paginationToken:cursor}:{})};
 const page=await read('getTransactionsForAddress',[creator,options]);
 if(!Array.isArray(page?.data)||page.data.length>12||Buffer.byteLength(JSON.stringify(page))>2000000)throw Error('INVALID_ACCOUNT_DISCOVERY_PAGE');
 const next=page.paginationToken;if(next!==null&&next!==undefined&&(typeof next!=='string'||!next.length||next.length>2048||next===cursor))throw Error('ACCOUNT_DISCOVERY_CURSOR_STALLED');
 const oldHashes=bound&&Array.isArray(prior.cursorHashes)?prior.cursorHashes.filter(x=>/^[a-f0-9]{64}$/.test(x)).slice(-16):[];
 const hash=s=>createHash('sha256').update(s).digest('hex');if(next&&oldHashes.includes(hash(next)))throw Error('ACCOUNT_DISCOVERY_CURSOR_REPLAY');
 const associations=new Map(),transactions=new Map();
 for(const tx of page.data){
  const keys=tx?.transaction?.message?.accountKeys,signature=tx?.transaction?.signatures?.[0];
  if(tx?.meta?.err!==null||!Array.isArray(keys)||!Number.isSafeInteger(tx.slot)||tx.slot<origin.proof.creationSlot||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<origin.proof.creationTime||tx.blockTime>Math.floor(now/1000)||typeof signature!=='string')continue;
  for(const name of ['preTokenBalances','postTokenBalances'])for(const b of tx.meta[name]||[]){
   const key=keys[b.accountIndex],address=typeof key==='string'?key:key?.pubkey;
   if(b.mint===mint&&b.owner===creator&&TOKENS.has(b.programId)&&uint(b.uiTokenAmount?.amount)&&typeof address==='string'){
    associations.set(address,{address,mint,owner:creator,slot:tx.slot,signature,source:'finalized_token_balance',decoderVersion:'creator-token-account-association-v1'});
    transactions.set(signature,tx);
   }
  }
 }
 return {...base,recoveryReason:recoveryReason||'observed_balance_difference',observedDifferenceRaw:accounting?.unexplainedDifferenceRaw??null,status:'bounded_wallet_account_discovery',paginationToken:next||null,cursorHashes:[...oldHashes,...(next?[hash(next)]:[])].slice(-16),exhausted:Object.hasOwn(page,'paginationToken')&&next===null,assessedAt:new Date(now).toISOString(),associations:[...associations.values()].slice(0,32),transactions:[...transactions.values()],retrievedReceipts:page.data.length,scope:'Historical account associations and matching finalized receipts only; economic classification and current ownership require separate verification.'};
}
