import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {decodeBase58Bytes,encodeBase58Bytes,PUMP_PROGRAM_ID} from './pumpFunCreation.mjs';
const hash=s=>createHash('sha256').update(s).digest().subarray(0,8);
const pda=(seeds,program=PUMP_PROGRAM_ID)=>PublicKey.findProgramAddressSync(seeds.map(x=>typeof x==='string'?Buffer.from(x):x),new PublicKey(program))[0].toBase58();
/** Creation-event proof for holder-reward launches. The launch creator wallet
 * argument and assigned fee-recipient PDA are explicitly separate roles.
 * Called only after transaction-local mint birth/initialization validation. */
export function verifyPumpHolderRewardOrigin(tx,mint){
 try{
  const keys=tx.transaction.message.accountKeys,rows=[];
  for(const [oi,ix] of tx.transaction.message.instructions.entries()){
   // create_v2 fixes the first 16 accounts; its public schema permits variable
   // remaining quote-control and quote-curve chain accounts. They establish no
   // creator role here: retain all fixed-account and authenticated-event checks.
   if(ix.programId!==PUMP_PROGRAM_ID||!Array.isArray(ix.accounts)||ix.accounts.length<16||ix.accounts.length>256)continue;
   const a=ix.accounts,b=decodeBase58Bytes(ix.data);if(!b.subarray(0,8).equals(hash('global:create_v2'))||a[0]!==mint||a[6]!=='11111111111111111111111111111111'||a[7]!=='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'||a[8]!=='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'||a[15]!==PUMP_PROGRAM_ID||!keys.some(k=>k.pubkey===a[5]&&k.signer===true))continue;
   const mintBytes=new PublicKey(mint).toBuffer();if(a[1]!==pda(['mint-authority'])||a[2]!==pda(['bonding-curve',mintBytes])||a[4]!==pda(['global'])||a[14]!==pda(['__event_authority']))continue;
   const group=(tx.meta.innerInstructions||[]).find(g=>g.index===oi)?.instructions||[];
   const events=group.filter(e=>e.programId===PUMP_PROGRAM_ID&&e.stackHeight===2).map(e=>decodeBase58Bytes(e.data||'')).filter(e=>e.subarray(0,8).equals(Buffer.from('e445a52e51cb9a1d','hex'))&&e.subarray(8,16).equals(hash('event:CreateEvent')));
   if(events.length!==1)continue;const e=events[0];let bo=8,eo=16;
   for(const max of [32,13,200]){if(bo+4>b.length||eo+4>e.length)throw Error();const n=b.readUInt32LE(bo),en=e.readUInt32LE(eo);bo+=4;eo+=4;if(n>max||en!==n||bo+n>b.length||eo+n>e.length||!b.subarray(bo,bo+n).equals(e.subarray(eo,eo+n)))throw Error();new TextDecoder('utf-8',{fatal:true}).decode(b.subarray(bo,bo+n));bo+=n;eo+=n;}
   if(bo+32>b.length||e.length!==eo+128+124)continue;
   const suppliedCreator=encodeBase58Bytes(b.subarray(bo,bo+32));bo+=32;const tail=b.subarray(bo);
   // Successful historical short form and current fee-bearing form. The event
   // independently authenticates the role; no fee-policy claim is derived.
   if(![3,11].includes(tail.length)||tail[0]!==0||tail[1]!==0||tail.at(-1)!==1)continue;
   const em=encodeBase58Bytes(e.subarray(eo,eo+32)),curve=encodeBase58Bytes(e.subarray(eo+32,eo+64)),user=encodeBase58Bytes(e.subarray(eo+64,eo+96)),creator=encodeBase58Bytes(e.subarray(eo+96,eo+128));eo+=128;
   // RPC blockTime is an estimate, not an equality invariant for the event Clock.
   const eventTime=e.readBigInt64LE(eo);if(eventTime<=0n||eventTime>BigInt(Number.MAX_SAFE_INTEGER))continue;
   const assigned=pda(['holder-rewards',mintBytes]);if(em!==mint||curve!==a[2]||user!==a[5]||creator!==assigned||encodeBase58Bytes(e.subarray(eo+40,eo+72))!==a[7]||e[eo+72]!==0||e[eo+73]!==0||e[eo+122]!==1)continue;
   rows.push({version:2,mint,creator:suppliedCreator,protocolFeeRecipient:creator,creationUser:user,suppliedCreator,role:'protocol_launch_creator_argument_holder_reward',verified:true,verification:'transaction_local_protocol_creator',creationSlot:tx.slot,creationTime:tx.blockTime,programClockTimestamp:Number(eventTime),creationSignature:tx.transaction.signatures[0],decoderVersion:'pump-create-event-holder-reward-v2',programId:PUMP_PROGRAM_ID,independentlyReviewed:false,attributionMethod:'authenticated_creation_event_and_transaction_local_mint_birth',evidenceConfidence:'verified_transaction_local_protocol_role',observedAt:new Date(tx.blockTime*1000).toISOString(),scope:'Launch creator wallet argument authenticated by the creation instruction. Creator-fee recipient is a separate protocol holder-reward PDA; neither role establishes beneficial ownership.'});
  }
  return rows.length===1?rows[0]:null;
 }catch{return null;}
}
