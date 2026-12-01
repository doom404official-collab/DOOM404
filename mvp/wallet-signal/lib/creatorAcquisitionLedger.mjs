/** Evidence-gated creator acquisition ledger. Values are raw token units.
 * Each independently verified movement must have a unique instruction identity.
 * Transfers between attributed wallets are internal and never acquisitions/sales.
 */
const validInstructionIdentity=e=>e&&typeof e.signature==='string'&&e.signature.trim().length>0&&
 Number.isSafeInteger(e.instructionIndex)&&e.instructionIndex>=0&&
 (e.innerInstructionIndex==null||(Number.isSafeInteger(e.innerInstructionIndex)&&e.innerInstructionIndex>=0));
const validAmount=amount=>['string','number','bigint'].includes(typeof amount)&&
 (typeof amount!=='number'||Number.isSafeInteger(amount))&&
 /^[0-9]+$/.test(String(amount))&&BigInt(amount)>0n;
const TYPES=new Set(['DIRECT_MINT_RECEIPT','LAUNCH_DISTRIBUTION','PURCHASE','EXTERNAL_RECEIPT','EXTERNAL_TRANSFER_OUT','VERIFIED_SALE','VERIFIED_BURN','INTERNAL_TRANSFER','ESCROW_DEPOSIT','ESCROW_WITHDRAWAL']);
export function summarizeCreatorAcquisitionLedger({mint,creator,events=[],historyComplete=false,attributionComplete=false}={}){
 if(typeof mint!=='string'||typeof creator!=='string'||!Array.isArray(events))throw Error('INVALID_CREATOR_LEDGER');
 const accepted=new Map(),blocked=new Set(),rejections=new Map();
 const reject=item=>rejections.set(JSON.stringify(item),item);
 const rejectionDetail=e=>{
  if(!validInstructionIdentity(e))return 'INVALID_INSTRUCTION_IDENTITY';
  if(!TYPES.has(e.type))return 'UNSUPPORTED_EVENT_TYPE';
  if(e.mint!==mint||e.creator!==creator)return 'ATTRIBUTION_MISMATCH';
  if(e.independentlyVerified!==true)return 'INDEPENDENT_VERIFICATION_MISSING';
  if(e.instructionVerified!==true)return 'INSTRUCTION_VERIFICATION_MISSING';
  if(!Number.isSafeInteger(e.timestamp)||e.timestamp<=0)return 'INVALID_TIMESTAMP';
  if(!validAmount(e.amountRaw))return 'INVALID_AMOUNT';
  if((e.type==='PURCHASE'||e.type==='VERIFIED_SALE')&&e.settlementVerified!==true)return 'SETTLEMENT_VERIFICATION_MISSING';
  if(e.type==='DIRECT_MINT_RECEIPT'&&e.mintInstructionVerified!==true)return 'MINT_INSTRUCTION_VERIFICATION_MISSING';
  if(e.type==='LAUNCH_DISTRIBUTION'&&e.launchInstructionVerified!==true)return 'LAUNCH_INSTRUCTION_VERIFICATION_MISSING';
  if(e.type==='VERIFIED_BURN'&&e.burnInstructionVerified!==true)return 'BURN_INSTRUCTION_VERIFICATION_MISSING';
  if(['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)&&e.escrowInstructionVerified!==true)return 'ESCROW_INSTRUCTION_VERIFICATION_MISSING';
  if(e.type==='INTERNAL_TRANSFER'&&e.bothWalletsAttributed!==true)return 'INTERNAL_ATTRIBUTION_MISSING';
  return 'INSUFFICIENT_EVIDENCE';
 };
 for(const e of events){
  const id=validInstructionIdentity(e)?
   e.signature+':'+e.instructionIndex+':'+String(e.innerInstructionIndex??'outer'):null;
  if(!id||!e||!TYPES.has(e.type)||e.mint!==mint||e.creator!==creator||
   e.independentlyVerified!==true||e.instructionVerified!==true||
   !Number.isSafeInteger(e.timestamp)||e.timestamp<=0||
   !validAmount(e.amountRaw)||
   (e.type==='VERIFIED_SALE'&&e.settlementVerified!==true)||
   (e.type==='PURCHASE'&&e.settlementVerified!==true)||
   (e.type==='DIRECT_MINT_RECEIPT'&&e.mintInstructionVerified!==true)||
   (e.type==='LAUNCH_DISTRIBUTION'&&e.launchInstructionVerified!==true)||
   (e.type==='VERIFIED_BURN'&&e.burnInstructionVerified!==true)||
   (['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)&&e.escrowInstructionVerified!==true)||
   (e.type==='INTERNAL_TRANSFER'&&e.bothWalletsAttributed!==true)){
    reject({id:id||null,reason:'INSUFFICIENT_EVIDENCE',detail:rejectionDetail(e)});
    if(id)blocked.add(id);continue;
  }
  // Compare economic/proof semantics, not property insertion order, raw formatting,
  // or unrelated diagnostic metadata. Historical input objects remain untouched.
  const canonical={signature:e.signature,instructionIndex:e.instructionIndex,innerInstructionIndex:e.innerInstructionIndex??null,
   mint:e.mint,creator:e.creator,type:e.type,timestamp:e.timestamp,amountRaw:BigInt(e.amountRaw).toString(),...(['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)?{escrow:e.escrow,escrowInstructionVerified:true}:{}),...(e.type==='EXTERNAL_TRANSFER_OUT'&&['vesting_escrow_deposit','protocol_fee'].includes(e.transferMechanism)?{outflowCategory:e.transferMechanism}:{}),...(e.type==='EXTERNAL_RECEIPT'&&e.acquisitionMechanism==='protocol_holder_reward_distribution'?{receiptCategory:'protocol_holder_reward_distribution'}:{})};
  if(accepted.has(id)){
   if(JSON.stringify(accepted.get(id))!==JSON.stringify(canonical)){
    reject({id,reason:'CONFLICTING_DUPLICATE'});blocked.add(id);
   }
   continue;
  }
  accepted.set(id,canonical);
 }
 for(const id of blocked)accepted.delete(id);
 const rejected=[...rejections.values()].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 const sum=type=>[...accepted.values()].filter(e=>e.type===type).reduce((a,e)=>a+BigInt(e.amountRaw),0n);
 const launch=sum('LAUNCH_DISTRIBUTION'),purchases=sum('PURCHASE'),receipts=sum('EXTERNAL_RECEIPT'),directMints=sum('DIRECT_MINT_RECEIPT'),
  transfersOut=sum('EXTERNAL_TRANSFER_OUT'),sales=sum('VERIFIED_SALE'),burned=sum('VERIFIED_BURN');
 const rewards=[...accepted.values()].filter(e=>e.type==='EXTERNAL_RECEIPT'&&e.receiptCategory==='protocol_holder_reward_distribution').reduce((n,e)=>n+BigInt(e.amountRaw),0n);
 const categorySum=category=>[...accepted.values()].filter(e=>e.type==='EXTERNAL_TRANSFER_OUT'&&e.outflowCategory===category).reduce((n,e)=>n+BigInt(e.amountRaw),0n);
 const escrow=categorySum('vesting_escrow_deposit')+sum('ESCROW_DEPOSIT'),escrowWithdrawn=sum('ESCROW_WITHDRAWAL'),fees=categorySum('protocol_fee');
 const acquired=launch+purchases+receipts+directMints;
 const reconciled=acquired+escrowWithdrawn-transfersOut-sum('ESCROW_DEPOSIT')-sales-burned;
 const eligible=historyComplete===true&&attributionComplete===true&&rejected.length===0&&reconciled>=0n&&acquired>0n;
 return {status:eligible?'EVIDENCE_READY':'INCOMPLETE',acceptedCount:accepted.size,rejected,
  ...(directMints>0n?{directMintReceivedRaw:directMints.toString()}:{}),...(rewards>0n?{rewardReceivedRaw:rewards.toString(),ordinaryIncomingRaw:(receipts-rewards).toString()}:{}),launchRaw:launch.toString(),purchasedRaw:purchases.toString(),externalReceivedRaw:receipts.toString(),
  ...((escrow>0n||escrowWithdrawn>0n||fees>0n)?{escrowDepositedRaw:escrow.toString(),protocolEscrowDepositedRaw:sum('ESCROW_DEPOSIT').toString(),escrowWithdrawnRaw:escrowWithdrawn.toString(),protocolFeesPaidRaw:fees.toString(),ordinaryOutgoingRaw:(transfersOut-categorySum('vesting_escrow_deposit')-fees).toString()}:{}),externalTransferredOutRaw:transfersOut.toString(),verifiedSoldRaw:sales.toString(),burnedRaw:burned.toString(),
  totalAcquiredRaw:acquired.toString(),reconciledRemainingRaw:reconciled.toString(),
  historyComplete:historyComplete===true,attributionComplete:attributionComplete===true,
  scoreEligible:eligible,zeroLaunchAllocationVerified:false,
  sellThroughPct:eligible?Number(sales*1000000n/acquired)/10000:null};
}
