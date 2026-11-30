import {verifiedTargetTokenAccountRentRefund} from './tokenAccountClosureLamports.mjs';
import {verifiedSeededSystemBirth} from './seededSystemAccountBirth.mjs';
import {PublicKey} from '@solana/web3.js';
const SYSTEM='11111111111111111111111111111111',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',WSOL='So11111111111111111111111111111111111111112',CURVE='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
/** Reconcile a typed native-sale payout against the actor's complete lamport
 * equation. System flows, fee payer charges and explicitly closed native token
 * accounts are accounted separately. Unknown residuals never become proceeds. */
export function verifyDirectNativeSale({tx,flat,keys,creator,event,identity,cashbackRecipient,targetMint,tokenProgram,custody}={}){
 try{
  const index=keys.indexOf(creator),before=tx.meta.preBalances[index],after=tx.meta.postBalances[index];if(!Number.isSafeInteger(before)||!Number.isSafeInteger(after)||!Number.isSafeInteger(tx.meta.fee)||before<0||after<0||tx.meta.fee<0)return null;
  const lamports=i=>{if(!Number.isSafeInteger(i.lamports)||i.lamports<0)throw Error();return BigInt(i.lamports);};
  const systemNet=account=>flat.reduce((n,{ix})=>{if(ix.programId!==SYSTEM)return n;const i=ix.parsed?.info,t=ix.parsed?.type;if(t==='transfer')return n+(i.destination===account?lamports(i):0n)-(i.source===account?lamports(i):0n);if(t==='createAccount'||verifiedSeededSystemBirth(ix))return n+(i.newAccount===account?lamports(i):0n)-(i.source===account?lamports(i):0n);return n;},0n);
  const cashbackRaw=event.cashbackRaw??'0';if(typeof cashbackRaw!=='string'||!(/^(0|[1-9][0-9]*)$/).test(cashbackRaw))return null;
  let cashbackCredit=0n;
  if(cashbackRaw!=='0'){
   // The caller must bind this role in the actual supported trade layout. A
   // typed amount alone cannot reduce proceeds or establish an economic owner.
   const expected=PublicKey.findProgramAddressSync([Buffer.from('user_volume_accumulator'),new PublicKey(creator).toBuffer()],new PublicKey(CURVE))[0].toBase58(),k=keys.indexOf(cashbackRecipient);
   if(cashbackRecipient!==expected||cashbackRecipient===creator||k<0||keys.lastIndexOf(cashbackRecipient)!==k||!Number.isSafeInteger(tx.meta.preBalances[k])||!Number.isSafeInteger(tx.meta.postBalances[k])||tx.meta.preBalances[k]<0||tx.meta.postBalances[k]<0)return null;
   cashbackCredit=BigInt(cashbackRaw);if(BigInt(tx.meta.postBalances[k])-BigInt(tx.meta.preBalances[k])-systemNet(cashbackRecipient)!==cashbackCredit)return null;
  }
  const paid=BigInt(event.solAmountRaw)-BigInt(event.protocolFeeRaw)-BigInt(event.creatorFeeRaw)-cashbackCredit;if(paid<=0n)return null;
  let closeRefund=0n,targetRentRefund=0n;const closed=new Set(),targetRentProofs=[];
  for(const entry of flat){const {ix}=entry;if(![TOKEN,'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(ix.programId)||ix.parsed?.type!=='closeAccount'||ix.parsed.info.destination!==creator)continue;const i=ix.parsed.info,a=i.account,id=identity(a),k=keys.indexOf(a);if(id?.mint!==WSOL||ix.programId!==TOKEN){const proof=verifiedTargetTokenAccountRentRefund({tx,flat,keys,entry,targetMint,tokenProgram,actor:creator,identity,custody});if(!proof||closed.has(a))return null;closed.add(a);const rent=BigInt(proof.lamportsRaw);closeRefund+=rent;targetRentRefund+=rent;targetRentProofs.push(proof);continue;}if(closed.has(a)||k<0||i.owner!==creator||id?.owner!==creator||id.mint!==WSOL||id.programId!==TOKEN||tx.meta.postBalances[k]!==0||!Number.isSafeInteger(tx.meta.preBalances[k]))return null;closed.add(a);
   let tokenNet=0n;for(const {ix:t}of flat){if(t.programId!==TOKEN||!['transfer','transferChecked'].includes(t.parsed?.type))continue;const p=t.parsed.info;if(p.source!==a&&p.destination!==a)continue;const source=identity(p.source),dest=identity(p.destination),raw=p.tokenAmount?.amount??p.amount;if(source?.mint!==WSOL||dest?.mint!==WSOL||source.programId!==TOKEN||dest.programId!==TOKEN||!(/^(0|[1-9][0-9]*)$/).test(raw||''))return null;tokenNet+=(p.destination===a?1n:-1n)*BigInt(raw);}
   const refund=BigInt(tx.meta.preBalances[k])+systemNet(a)+tokenNet;if(refund<0n)return null;closeRefund+=refund;
  }
  const explicit=systemNet(creator),fee=keys[0]===creator?BigInt(tx.meta.fee):0n;
  if(BigInt(after)-BigInt(before)!==explicit+closeRefund-fee+paid)return null;
  return {paidRaw:paid.toString(),explicitSystemNetRaw:explicit.toString(),nativeAccountRefundsRaw:(closeRefund-targetRentRefund).toString(),...(targetRentProofs.length?{tokenAccountRentRefundsRaw:targetRentRefund.toString(),tokenAccountRentRefundEvidence:targetRentProofs}:{}),feePayerChargeRaw:fee.toString(),...(cashbackCredit>0n?{cashbackCreditRaw:cashbackCredit.toString(),cashbackRecipient}: {})};
 }catch{return null;}
}
