import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {inspectTokenVault} from './liquidityVaultEvidence.mjs';
/** Called only after the protocol projector has verified its entire atomic
 * pool/mint/vault binding. This exports identity facts, never LP rights. */
export function verifiedPoolAccountFacts(raw,{protocol,decoderVersion,pool,vaultIndices=[1,2]}={}){
 const slot=raw.response.context.slot,observedAt=raw.observedAt;
 if(raw.commitment!=='finalized'||!Number.isSafeInteger(slot)||!Number.isFinite(Date.parse(observedAt))||raw.addresses[0]!==pool)throw Error('INVALID_POOL_FACT_CONTEXT');
 const evidenceHash=createHash('sha256').update(JSON.stringify({slot,addresses:raw.addresses,accounts:raw.response.value})).digest('hex');
 return vaultIndices.map(i=>{const a=raw.response.value[i],data=Buffer.from(a.data[0],'base64'),mint=new PublicKey(data.subarray(0,32)).toBase58(),v=inspectTokenVault({...a,data,owner:new PublicKey(a.owner)},mint);
  if(!v.verified)throw Error('INVALID_POOL_FACT_VAULT');
  return {version:1,network:'solana-mainnet',mint,tokenAccount:raw.addresses[i],authority:v.authority,owningProgram:a.owner,protocol,economicRole:'liquidity_pool_vault',pool,rawBalance:v.rawAmount,slot,observedAt,evidenceSource:raw.provider||'configured_rpc',evidenceHash,accountDataHash:createHash('sha256').update(data).digest('hex'),decoderVersion,verificationStatus:'verified_atomic_pool_vault_binding',commitment:'finalized',withdrawalConditions:null,releaseConditions:null,beneficialOwnershipVerified:false,controlLimitations:['Vault identity does not establish LP custody, redemption rights, permanent locks or beneficial ownership.'],freshness:{observedAt,maxAgeMs:60000}};
 });
}
