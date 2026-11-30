import {verifiedSeededSystemBirth} from './seededSystemAccountBirth.mjs';
import {PublicKey} from '@solana/web3.js';
import {PUMP_GLOBAL_PDA,PUMP_EVENT_AUTHORITY_PDA,PUMP_FEE_CONFIG_PDA,bondingCurvePda} from '@pump-fun/pump-swap-sdk';
import {readPumpTradeEvent} from './pumpTradeEvent.mjs';
const PROGRAM='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',SYSTEM='11111111111111111111111111111111',WSOL='So11111111111111111111111111111111111111112',CLASSIC='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKENS=new Set([CLASSIC,'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const safe=x=>Number.isSafeInteger(x)&&x>=0;
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Exact actor boundary including unrelated payments and account rents. */
export function verifyNativeBuyerLamports({tx,flat,keys,user}={}){
 try{let explicit=0n;for(const {ix}of flat){if(ix.programId!==SYSTEM)continue;const i=ix.parsed?.info,type=ix.parsed?.type;if(!(['transfer','createAccount'].includes(type)||verifiedSeededSystemBirth(ix))||!i||!safe(i.lamports)){if(ix.accounts?.includes(user)||i?.source===user||i?.destination===user||i?.newAccount===user)return false;continue;}const dest=type==='transfer'?i.destination:i.newAccount;if(i.source===user)explicit-=BigInt(i.lamports);if(dest===user)explicit+=BigInt(i.lamports);}
 const ui=keys.indexOf(user),pre=tx.meta.preBalances[ui],post=tx.meta.postBalances[ui];return safe(pre)&&safe(post)&&safe(tx.meta.fee)&&BigInt(post)-BigInt(pre)===explicit-(keys[0]===user?BigInt(tx.meta.fee):0n);
 }catch{return false;}
}
/** Transaction-wide native V3 fee accounting for distinct direct buyer legs.
 * Official TRADE_V3: retained protocol/creator fees stay on curve; buyback fee
 * leaves it directly. Every leg's token receipt, typed event, cost and actor
 * lamport boundary must prove before their shared recipient total is accepted.
 * This consumes finalized parsed evidence, not a wire-format signature proof. */
export function verifyNativeMultiBuyback({tx,flat,groups,keys,legs,target,owners}={}){
 try{
  const curve=target.accounts[0],mint=target.accounts[3],sameCurve=legs.filter(p=>p.spec.program===PROGRAM&&p.accounts?.[0]===curve);
  if(sameCurve.length<2||sameCurve.some(p=>!['buyV3','buyExactQuoteInV3'].includes(p.spec.name)||p.inner!==null))return null;
  const users=new Set(),recipients=new Map();let curveBuyback=0n;
  for(const p of sameCurve){
   const a=p.accounts,user=a[1];
   if(users.has(user)||p.ix.accounts.length!==17||a.length!==17||a[0]!==bondingCurvePda(new PublicKey(mint)).toBase58()||a[2]!==PUMP_GLOBAL_PDA.toBase58()||a[3]!==mint||a[4]!==WSOL||!TOKENS.has(a[9])||a[10]!==CLASSIC||a[11]!==SYSTEM||a[12]!==PublicKey.findProgramAddressSync([Buffer.from('user_volume_accumulator'),new PublicKey(user).toBuffer()],new PublicKey(PROGRAM))[0].toBase58()||a[13]!==PUMP_FEE_CONFIG_PDA.toBase58()||a[15]!==PUMP_EVENT_AUTHORITY_PDA.toBase58()||a[16]!==PROGRAM||a[14]===curve||!tx.transaction.message.accountKeys.some(k=>k.pubkey===user&&k.signer===true))return null;
   users.add(user);
   const userBase=owners(a[5]),poolBase=owners(a[7]);if(userBase?.mint!==mint||userBase.owner!==user||userBase.programId!==a[9]||poolBase?.mint!==mint||poolBase.owner!==curve||poolBase.programId!==a[9])return null;
   const g=groups.find(g=>g.index===p.outer)?.instructions;if(!g)return null;
   const base=g.map((ix,index)=>({ix,index})).filter(t=>t.ix.programId===a[9]&&t.ix.stackHeight===2&&t.ix.parsed?.type==='transferChecked'&&t.ix.parsed.info?.mint===mint&&t.ix.parsed.info.source===a[7]&&t.ix.parsed.info.destination===a[5]);
   if(base.length!==1)return null;const info=base[0].ix.parsed.info,amount=info.tokenAmount;if(info.authority!==curve||!raw(amount?.amount)||BigInt(amount.amount)===0n||amount.decimals!==userBase.uiTokenAmount.decimals)return null;
   const event=readPumpTradeEvent({instructions:g,program:PROGRAM,eventAuthority:a[15],depth:1,mint,user,amountRaw:amount.amount,isSale:false,timestamp:tx.blockTime});
   if(!event||event.cashbackRaw!=='0'||event.feeRecipient!==SYSTEM)return null;
   const paid=g.filter(ix=>ix.programId===SYSTEM&&ix.stackHeight===2&&ix.parsed?.type==='transfer'&&ix.parsed.info?.source===user&&ix.parsed.info.destination===curve);
   if(paid.length!==1||!safe(paid[0].parsed.info.lamports))return null;
   const cost=BigInt(event.solAmountRaw)+BigInt(event.protocolFeeRaw)+BigInt(event.creatorFeeRaw),buyback=BigInt(event.buybackFeeRaw);
   if(cost!==BigInt(paid[0].parsed.info.lamports)||buyback>BigInt(event.protocolFeeRaw)||cost===0n||p.spec.name==='buyV3'&&(BigInt(amount.amount)!==p.bytes.readBigUInt64LE(8)||cost>p.bytes.readBigUInt64LE(16))||p.spec.name==='buyExactQuoteInV3'&&(BigInt(amount.amount)<p.bytes.readBigUInt64LE(16)||cost>p.bytes.readBigUInt64LE(8)))return null;
   const balance=name=>(tx.meta[name]||[]).filter(b=>b.mint===mint&&b.owner===user).reduce((n,b)=>{if(b.programId!==a[9]||!raw(b.uiTokenAmount?.amount))throw Error();return n+BigInt(b.uiTokenAmount.amount);},0n);
   if(balance('postTokenBalances')-balance('preTokenBalances')!==BigInt(amount.amount))return null;
   // All transaction-local System effects, including genesis rents and extra
   // payments, are separate from the leg's quote consideration.
   if(!verifyNativeBuyerLamports({tx,flat,keys,user}))return null;
   recipients.set(a[14],(recipients.get(a[14])||0n)+buyback);curveBuyback+=buyback;
  }
  for(const [recipient,total]of recipients){if(users.has(recipient))return null;const i=keys.indexOf(recipient),pre=tx.meta.preBalances[i],post=tx.meta.postBalances[i];if(!safe(pre)||!safe(post)||keys[0]===recipient)return null;
   let explicit=0n;for(const {ix}of flat){if(ix.programId!==SYSTEM)continue;const p=ix.parsed?.info,t=ix.parsed?.type;if(!(['transfer','createAccount'].includes(t)||verifiedSeededSystemBirth(ix))||!p||!safe(p.lamports)){if(ix.accounts?.includes(recipient)||p?.source===recipient||p?.destination===recipient||p?.newAccount===recipient)return null;continue;}const dest=t==='transfer'?p.destination:p.newAccount;if(dest===recipient)explicit+=BigInt(p.lamports);if(p.source===recipient)explicit-=BigInt(p.lamports);}
   if(BigInt(post)-BigInt(pre)-explicit!==total)return null;
  }
  return {curveBuybackRaw:curveBuyback.toString(),legsVerified:sameCurve.length,recipientCount:recipients.size,scope:'Whole-transaction shared buyback recipients across verified distinct direct native V3 buy legs.'};
 }catch{return null;}
}
