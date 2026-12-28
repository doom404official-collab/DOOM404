import {sharedMintControlEvidence,applicableMintControls,applicableMintControlConflict} from './sharedMintControlEvidence.mjs';
import {knownProtocolAuthority} from './protocolAuthorities.mjs';
import {projectCreatorOriginRoleFact,validCreatorOriginProof} from './creatorOriginRoleFact.mjs';
import {validPoolAccountFact} from './poolAccountFactValidation.mjs';
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const fresh=(at,now)=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now&&now-Date.parse(at)<60000;
/** Shared read-only evidence projection. Unsupported accounts remain unresolved.
 * Balances retain their own snapshots; facts never transfer risk points. */
export function sharedAccountEvidence({mint,currentLiquidity,currentCreator,result,extensions,accountFacts=[],creatorRoleObservations=[],now=Date.now()}={}){
 const records=[],conflicts=[],rejected=[];
 for(const observation of [currentLiquidity,...(currentLiquidity?.poolIdentityObservations||[])])if(mint&&observation?.mint===mint&&fresh(observation.observedAt,now)){
  const currentLiquidity=observation;
  for(const r of currentLiquidity.accountEvidence||[]){
   const valid=validPoolAccountFact(r,{mint,now})&&r.protocol===currentLiquidity.protocol&&r.pool===currentLiquidity.pool&&r.slot===currentLiquidity.slot&&r.observedAt===currentLiquidity.observedAt;
   if(valid)records.push({...r});else rejected.push({tokenAccount:r?.tokenAccount||null,reason:'unsupported_stale_or_mismatched_pool_fact'});
  }
 }
 for(const r of accountFacts)if(r?.registryProvenance?.restored===true&&/^[a-f0-9]{40}$/.test(r.registryProvenance.sourceSha||'')&&validPoolAccountFact(r,{mint,now}))records.push({...r});
 const groups=new Map();for(const r of records){const k=r.network+':'+r.mint+':'+r.tokenAccount,list=groups.get(k)||[];list.push(r);groups.set(k,list);}
 const accounts=[];for(const [identity,list]of groups){const staticKey=r=>JSON.stringify([r.authority,r.owningProgram,r.protocol,r.pool,r.economicRole]);const latest=Math.max(...list.map(r=>r.slot)),atSlot=list.filter(r=>r.slot===latest);if(list.some(r=>staticKey(r)!==staticKey(list[0]))||atSlot.some(r=>r.rawBalance!==atSlot[0].rawBalance||r.accountDataHash!==atSlot[0].accountDataHash))conflicts.push({identity,reason:'conflicting_account_facts'});else accounts.push({...atSlot[0],supportingEvidenceHashes:[...new Set(atSlot.map(r=>r.evidenceHash))]});}
 const currentProof=!!mint&&currentCreator?.mint===mint&&currentCreator.status==='verified_current_wallet'&&validCreatorOriginProof(currentCreator.attribution,{mint,creator:currentCreator.creator,now})?currentCreator.attribution:null;
 const roleFacts=[];let explicitConflict=!!mint&&currentCreator?.mint===mint&&currentCreator.status==='attribution_conflict';
 for(const observation of (Array.isArray(creatorRoleObservations)?creatorRoleObservations:[]).slice(0,2)){
  if(!mint||!observation||observation.mint!==mint)continue;
  if(observation.creator?.status==='attribution_conflict')explicitConflict=true;
  if(observation.status!=='investigation_completed')continue;
  const fact=projectCreatorOriginRoleFact(observation.creatorOriginRoleFact,{mint,now});
  if(!fact)continue;
  if(observation.creator?.status!=='evidence_available'||observation.creator.creator!==fact.creator||!validCreatorOriginProof(observation.creator.attribution,{mint,creator:fact.creator,now})||['creationSignature','creationSlot','creationTime','programId','decoderVersion','role','creationUser'].some(k=>observation.creator.attribution[k]!==fact[k])){rejected.push({reason:'mismatched_creator_origin_role_fact'});continue;}
  roleFacts.push(fact);
 }
 const roles=new Set([...(currentProof?[currentProof.creator]:[]),...roleFacts.map(r=>r.creator)]);
 // Compare immutable origin meaning across every verified producer. Provider
 // serialization hashes and supported decoder upgrades are provenance, not a
 // different creation. A dynamic wallet observation slot is never an origin slot.
 const originProofs=[...(currentProof?[currentProof]:[]),...roleFacts];
 const originIdentities=new Set(originProofs.map(r=>JSON.stringify([r.mint,r.creator,r.creationUser,r.role,r.programId,r.creationSignature,r.creationSlot,r.creationTime])));
 const creatorConflict=explicitConflict||roles.size>1||originIdentities.size>1;
 if(creatorConflict)conflicts.push({identity:mint+':creator_origin',reason:'conflicting_creator_origin_roles'});
 const selected=roleFacts[0]||currentProof;
 const attribution=!creatorConflict&&selected?{mint,authority:selected.creator,role:'verified_creator',roleScope:'origin',proof:selected,supportingReceiptHashes:[...new Set(roleFacts.map(r=>r.receiptSha256))],supportingDecoderVersions:[...new Set(originProofs.map(r=>r.decoderVersion))],initialMintAuthorityRole:knownProtocolAuthority(currentProof?.initialMintAuthority),beneficialOwnershipVerified:false,currentBalanceVerified:false,historicalBehaviourVerified:false,scoreEligible:false}:null;
 const controls=sharedMintControlEvidence({mint,result,extensions,now}),security=controls.fact;conflicts.push(...controls.conflicts);rejected.push(...controls.rejected);
 return {version:1,network:'solana-mainnet',mint,accounts,creator:attribution,security,securityControlConflict:controls.conflict||null,conflicts,rejected,riskPointsTransferred:false};
}
export function reconcileHolderAccountFacts(sample,registry,{now=Date.now()}={}){
 sample=sample?.rawHolderSample||sample;
 const original=sample?.allocationClassification;
 if(!original||original.mint!==registry?.mint||!fresh(sample.observedAt,now)||!raw(original.supplyRaw)||BigInt(original.supplyRaw)===0n||original.supplyRaw!==sample.supplyRaw)return sample;
 const contradictions=[],reused=[];
 const allocations=original.allocations.map(a=>{
  const controlConflict=applicableMintControlConflict(registry.securityControlConflict,{mint:registry.mint,slot:sample.contextSlots?.sampledAccounts,observedAt:sample.observedAt,tokenProgram:a.tokenProgram,now});if(controlConflict)a={...a,unrestrictedOwnerControlObserved:false,sharedMintControls:{mint:controlConflict.mint,slot:controlConflict.slot,observedAt:controlConflict.observedAt,verificationStatus:'conflicting_evidence',transferRestrictionStatus:'unassessed'}};
  const control=applicableMintControls(registry.security,{mint:registry.mint,slot:sample.contextSlots?.sampledAccounts,observedAt:sample.observedAt,tokenProgram:a.tokenProgram,now});if(control)a={...a,sharedMintControls:{evidenceKey:control.evidenceKey,mint:control.mint,tokenProgram:control.tokenProgram,slot:control.slot,observedAt:control.observedAt,decoderVersion:control.decoderVersion,hasObservedTransferOrSeizureRestriction:control.hasObservedTransferOrSeizureRestriction,transferRestrictionStatus:control.transferRestrictionStatus},unrestrictedOwnerControlObserved:a.unrestrictedOwnerControlObserved===true&&control.transferRestrictionStatus==='none_observed_in_supported_configuration'};
  const facts=registry.accounts.filter(r=>r.tokenAccount===a.tokenAccount);if(facts.length!==1)return registry.creator?.authority===a.wallet?{...a,verifiedCreatorRole:registry.creator,classification:a.classification==='ordinary_wallet_account'?'creator_wallet':a.classification}:{...a};const r=facts[0];
  if(r.authority!==a.wallet||r.owningProgram!==a.tokenProgram||r.rawBalance!==a.amountRaw||!Number.isSafeInteger(sample.contextSlots?.sampledAccounts)||Math.abs(r.slot-sample.contextSlots.sampledAccounts)>150){contradictions.push({tokenAccount:a.tokenAccount,reason:'identity_balance_or_observation_scope_mismatch'});return {...a};}
  reused.push({tokenAccount:a.tokenAccount,evidenceHash:r.evidenceHash,holderSlot:sample.contextSlots.sampledAccounts,poolSlot:r.slot});
  return {...a,eligible:false,classification:r.economicRole==='bonding_curve_account'?'bonding_curve_account':'liquidity_pool_vault',infrastructureVerified:true,economicRoleVerified:true,protocol:r.protocol,classificationBasis:r.economicRole==='bonding_curve_account'?'shared_verified_exact_bonding_curve_vault_fact':'shared_verified_exact_pool_vault_fact',controlEvidence:r,withdrawalConditionsVerified:false,beneficialOwnershipVerified:false};
 });
 const sum=xs=>xs.reduce((n,a)=>n+BigInt(a.amountRaw),0n),groups=new Map();
 // Reclassification/restoration must not reintroduce empty-account owners as
 // observed holders. Their identity rows and zero amounts remain auditable.
 for(const a of allocations.filter(a=>a.eligible&&BigInt(a.amountRaw)>0n))groups.set(a.wallet,(groups.get(a.wallet)||0n)+BigInt(a.amountRaw));
 const wallets=[...groups].map(([wallet,n])=>({wallet,amountRaw:n.toString()})).sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20);
 const total=wallets.reduce((n,w)=>n+BigInt(w.amountRaw),0n),supply=BigInt(sample.supplyRaw),pct=n=>Number(n*1000000n/supply)/10000;
 // Excluded supply stays in the denominator. Only verified, same-slot
 // vaults or burn addresses may explain a positive non-wallet balance.
 const slot=sample.contextSlots?.sampledAccounts;
 const completeInventory=sample.atomicSubset===true&&Number.isSafeInteger(slot)&&slot>=0&&
  sample.contextSlots.mint===slot&&sample.contextSlots.classifications===slot&&
  original.unresolvedRecords===0&&sample.returnedAccounts===allocations.length&&
  new Set(allocations.map(a=>a.tokenAccount)).size===allocations.length&&
  !contradictions.length&&!registry.conflicts?.some(c=>c.reason==='conflicting_account_facts')&&
  sum(allocations)===supply&&allocations.every(a=>{
   if(!raw(a.amountRaw)||!a.tokenAccount||!a.wallet)return false;
   if(a.amountRaw==='0')return true;
   if(a.transferState!=='initialized')return false;
   if(a.eligible)return !a.infrastructureVerified&&a.unrestrictedOwnerControlObserved===true&&
    ['ordinary_wallet_account','creator_wallet'].includes(a.classification);
   if(a.classification==='burn_account')return a.wallet==='1nc1nerator11111111111111111111111111111111';
   const proof=a.controlEvidence;
   return a.infrastructureVerified===true&&proof?.slot===slot&&proof.tokenAccount===a.tokenAccount&&
    proof.authority===a.wallet&&proof.rawBalance===a.amountRaw&&proof.owningProgram===a.tokenProgram&&
    validPoolAccountFact(proof,{mint:registry.mint,now});
  });
 const rankingComplete=wallets.length===20&&completeInventory;
 const knownDistribution=wallets.length>0||(original.unresolvedRecords===0&&sum(allocations.filter(a=>a.infrastructureVerified||a.classification==='burn_account'))===supply);
 return {...sample,rawHolderSample:sample,wallets,eligibleWallets:wallets.length,observedSharePct:knownDistribution?pct(total):null,largestSharePct:knownDistribution?pct(BigInt(wallets[0]?.amountRaw??0)):null,rankingComplete,completeInventory,allocationClassification:{...original,allocations,accounting:{...original.accounting,exhaustiveRanking:rankingComplete,infrastructureRaw:sum(allocations.filter(a=>a.infrastructureVerified)).toString(),eligibleWalletRaw:sum(allocations.filter(a=>a.eligible)).toString(),unresolvedOrRestrictedRaw:sum(allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account')).toString()},wallets:[...groups].map(([wallet,n])=>({wallet,amountRaw:n.toString()})),verifiedInfrastructureAccounts:allocations.filter(a=>a.infrastructureVerified).length,unclassifiedAccounts:allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account').length,unclassifiedSharePct:pct(sum(allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account')))},crossAttributeEvidence:{reused,contradictions,denominatorChanged:false,withdrawalRightsInferred:false}};
}
