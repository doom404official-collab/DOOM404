import {createFullReceiptRegistry} from './fullReceiptVariants.mjs';
import {createHash} from 'node:crypto';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {projectCreatorOriginRoleFact} from './creatorOriginRoleFact.mjs';
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
const hash=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
/** Server-only revalidation before private raw receipts are removed. A claimed
 * verification flag, indexed lead or a retained fact without its exact receipt
 * cannot produce this role. No current-wallet/history evidence is inferred. */
export function produceCreatorOriginRoleFact(observation,{mint=observation?.mint,now=Date.now()}={}){
 try{
  const claimed=observation?.creator?.attribution,cache=observation?.transactionCache;
  if(observation?.version!==1||observation.mint!==mint||observation.status!=='investigation_completed'||observation.creator?.status!=='evidence_available'||claimed?.verified!==true||claimed.version!==2||claimed.verification!=='transaction_local_protocol_creator'||claimed.mint!==mint||claimed.creator!==observation.creator.creator||observation.historicalEvidenceProvenance?.source!=='admitted_finalized_rpc'||observation.historicalEvidenceProvenance.decoderVersion!=='creator-token-history-v2-balance-mint-binding'||observation.historicalEvidenceProvenance.immutableReceiptsRevalidated!==true||!Array.isArray(cache)||!cache.length||cache.length>4||Buffer.byteLength(JSON.stringify(cache))>96000)return null;
  const variants=createFullReceiptRegistry();for(const tx of cache)variants.register(tx);if(variants.conflicted)return null;
  const matches=[];
  for(const tx of cache){
   if(Buffer.byteLength(JSON.stringify(tx))>24000)continue;
   const proof=verifyBoundedCreatorOrigin(tx,mint);if(proof)matches.push({proof,receiptSha256:hash(tx)});
  }
  if(!matches.length||new Set(matches.map(r=>JSON.stringify([r.proof.creator,r.proof.creationSignature,r.proof.creationSlot,r.proof.programId,r.proof.decoderVersion,r.receiptSha256]))).size!==1)return null;
  const {proof,receiptSha256}=matches[0];
  if(proof.creator!==observation.creator.creator||Object.keys(proof).some(k=>JSON.stringify(stable(proof[k]))!==JSON.stringify(stable(claimed[k]))))return null;
  return projectCreatorOriginRoleFact({schema:'verified-creator-origin-role-v1',version:1,network:'solana-mainnet',mint,creator:proof.creator,creationUser:proof.creationUser,roleScope:'origin',role:proof.role,programId:proof.programId,creationSignature:proof.creationSignature,creationSlot:proof.creationSlot,creationTime:proof.creationTime,decoderVersion:proof.decoderVersion,verificationMethod:proof.verification,verificationStatus:'verified_receipt_protocol_role_and_mint_birth',receiptSha256,source:'retained_finalized_worker_receipt',commitment:'finalized',observedAt:observation.observedAt,currentBalanceVerified:false,historicalBehaviourVerified:false,beneficialOwnershipVerified:false,scoreEligible:false,historyComplete:false},{mint,now});
 }catch{return null;}
}
