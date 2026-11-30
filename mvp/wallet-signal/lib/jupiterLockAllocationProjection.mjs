import {PublicKey} from '@solana/web3.js';
import {JUPITER_LOCK_PROGRAM} from './jupiterLockCreatorMovement.mjs';
const ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Bind the existing backend's projected current controls to an independently
 * sampled holder account. This projection neither decodes new protocols nor
 * converts a schedule/cancellation mode into beneficial ownership or locking. */
export function projectJupiterLockAllocationControl({proof,row,mint,supplyRaw,sampledSlot,sampledObservedAt,now=Date.now()}={}){
 try{
  const c=proof?.currentObservation,p=proof?.creationProofs?.[0],fresh=at=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now&&now-Date.parse(at)<60000;
  if(!c||proof.creationProofs.length!==1||proof.mint!==mint||!proof.currentStateVerified||!proof.remainingBalanceVerified||c.mint!==mint||c.escrow!==proof.escrow||c.tokenAccount!==proof.tokenAccount||c.creator!==proof.creator||c.escrowCreator!==proof.creator||!raw(c.amountRaw)||!raw(supplyRaw)||c.supplyRaw!==supplyRaw||row.wallet!==c.escrow||row.tokenAccount!==c.tokenAccount||row.tokenProgram!==c.tokenProgram||row.authorityProgram!==JUPITER_LOCK_PROGRAM||row.amountRaw!==c.amountRaw||row.transferState!=='initialized'||row.delegate!==null||row.closeAuthority!==null||row.delegatedAmountRaw!=null&&row.delegatedAmountRaw!=='0'||row.protocol&&row.protocol!=='JupiterLock'||row.classification==='liquidity_pool_vault')return null;
  if(!Number.isSafeInteger(sampledSlot)||sampledSlot<p.slot||!Number.isSafeInteger(c.slot)||c.slot<0||Math.abs(c.slot-sampledSlot)>150||!fresh(c.observedAt)||!fresh(sampledObservedAt))return null;
  const pk=x=>new PublicKey(x).toBuffer(),escrow=PublicKey.findProgramAddressSync([Buffer.from('escrow'),pk(c.base)],new PublicKey(JUPITER_LOCK_PROGRAM))[0].toBase58();
  const tokenAccount=PublicKey.findProgramAddressSync([pk(escrow),pk(c.tokenProgram),pk(mint)],new PublicKey(ATA))[0].toBase58();
  if(escrow!==c.escrow||tokenAccount!==c.tokenAccount||!p.schedule||['vestingStartTime','cliffTime','frequency','cliffUnlockAmount','amountPerPeriod','numberOfPeriod','updateRecipientMode','cancelMode'].some(k=>c[k]!==p.schedule[k])||BigInt(c.frequency)===0n||BigInt(c.cliffUnlockAmount)+BigInt(c.amountPerPeriod)*BigInt(c.numberOfPeriod)!==BigInt(p.amountRaw)||!raw(c.totalClaimedRaw)||BigInt(c.totalClaimedRaw)>BigInt(p.amountRaw))return null;
  return {classification:'jupiter_lock_escrow',protocol:'JupiterLock',mint,escrow,tokenAccount,authority:escrow,grossRaw:c.amountRaw,recipient:c.recipient,escrowCreator:c.escrowCreator,cancelMode:c.cancelMode,updateRecipientMode:c.updateRecipientMode,cancelledAt:c.cancelledAt,cliffTime:c.cliffTime,vestingStartTime:c.vestingStartTime,frequency:c.frequency,cliffUnlockAmount:c.cliffUnlockAmount,amountPerPeriod:c.amountPerPeriod,numberOfPeriod:c.numberOfPeriod,totalClaimedRaw:c.totalClaimedRaw,evidenceSlot:c.slot,holderSnapshotSlot:sampledSlot,observedAt:c.observedAt,holderObservedAt:sampledObservedAt,supportingSignature:p.signature,basis:'verified_jupiter_lock_current_escrow_pda_ata_mint_authority_balance_and_bounded_snapshot',withdrawalConditionsVerified:true,withdrawalAvailabilityVerified:false,beneficialOwnershipVerified:false,permanentLockVerified:false,creatorDirectHoldings:false,programUpgradeAuthorityVerified:!!proof.upgradeControl,upgradeControl:proof.upgradeControl||null};
 }catch{return null;}
}
