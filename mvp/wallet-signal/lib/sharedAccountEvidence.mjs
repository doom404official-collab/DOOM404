import {validPoolAccountFact} from './poolAccountFactValidation.mjs';
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const fresh=(at,now)=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now&&now-Date.parse(at)<60000;
const protocols=new Map([['raydium_cpmm','@raydium-io/raydium-sdk-v2@0.2.87-alpha'],['pump_amm','@pump-fun/pump-swap-sdk@2.1.0']]);
/** Shared read-only evidence projection. Unsupported accounts remain unresolved.
 * Balances retain their own snapshots; facts never transfer risk points. */
export function sharedAccountEvidence({mint,currentLiquidity,currentCreator,result,accountFacts=[],now=Date.now()}={}){
 const records=[],conflicts=[],rejected=[];
 if(mint&&currentLiquidity?.mint===mint&&fresh(currentLiquidity.observedAt,now)){
  for(const r of currentLiquidity.accountEvidence||[]){
   const valid=r?.version===1&&r.network==='solana-mainnet'&&r.mint===mint&&r.protocol===currentLiquidity.protocol&&r.pool===currentLiquidity.pool&&r.decoderVersion===protocols.get(r.protocol)&&r.economicRole==='liquidity_pool_vault'&&r.verificationStatus==='verified_atomic_pool_vault_binding'&&r.commitment==='finalized'&&r.slot===currentLiquidity.slot&&r.observedAt===currentLiquidity.observedAt&&fresh(r.observedAt,now)&&raw(r.rawBalance)&&typeof r.authority==='string'&&typeof r.tokenAccount==='string'&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(r.owningProgram)&&/^[a-f0-9]{64}$/.test(r.evidenceHash||'')&&/^[a-f0-9]{64}$/.test(r.accountDataHash||'');
   if(valid)records.push({...r});else rejected.push({tokenAccount:r?.tokenAccount||null,reason:'unsupported_stale_or_mismatched_pool_fact'});
  }
 }
 for(const r of accountFacts)if(r?.registryProvenance?.restored===true&&/^[a-f0-9]{40}$/.test(r.registryProvenance.sourceSha||'')&&validPoolAccountFact(r,{mint,now}))records.push({...r});
 const groups=new Map();for(const r of records){const k=r.network+':'+r.mint+':'+r.tokenAccount,list=groups.get(k)||[];list.push(r);groups.set(k,list);}
 const accounts=[];for(const [identity,list]of groups){const staticKey=r=>JSON.stringify([r.authority,r.owningProgram,r.protocol,r.pool,r.economicRole]);const latest=Math.max(...list.map(r=>r.slot)),atSlot=list.filter(r=>r.slot===latest);if(list.some(r=>staticKey(r)!==staticKey(list[0]))||atSlot.some(r=>r.rawBalance!==atSlot[0].rawBalance||r.accountDataHash!==atSlot[0].accountDataHash))conflicts.push({identity,reason:'conflicting_account_facts'});else accounts.push({...atSlot[0],supportingEvidenceHashes:[...new Set(atSlot.map(r=>r.evidenceHash))]});}
 const attribution=mint&&currentCreator?.mint===mint&&currentCreator.status==='verified_current_wallet'&&currentCreator.attribution?.verified===true&&currentCreator.attribution.mint===mint&&currentCreator.attribution.creator===currentCreator.creator?{mint,authority:currentCreator.creator,role:'verified_creator',proof:currentCreator.attribution,beneficialOwnershipVerified:false}:null;
 const security=mint&&result?.mint===mint&&fresh(result.observedAt,now)?{mint,observedAt:result.observedAt,mintAuthority:result.mintAuthority??null,freezeAuthority:result.freezeAuthority??null,authorityDetailsStatus:result.authorityDetailsStatus,transferRestrictions:result.currentExtensions||null}:null;
 return {version:1,network:'solana-mainnet',mint,accounts,creator:attribution,security,conflicts,rejected,riskPointsTransferred:false};
}
export function reconcileHolderAccountFacts(sample,registry,{now=Date.now()}={}){
 sample=sample?.rawHolderSample||sample;
 const original=sample?.allocationClassification;
 if(!original||original.mint!==registry?.mint||!fresh(sample.observedAt,now)||!raw(original.supplyRaw)||BigInt(original.supplyRaw)===0n||original.supplyRaw!==sample.supplyRaw)return sample;
 const contradictions=[],reused=[];
 const allocations=original.allocations.map(a=>{
  const facts=registry.accounts.filter(r=>r.tokenAccount===a.tokenAccount);if(facts.length!==1)return registry.creator?.authority===a.wallet?{...a,verifiedCreatorRole:registry.creator,classification:a.classification==='ordinary_wallet_account'?'creator_wallet':a.classification}:{...a};const r=facts[0];
  if(r.authority!==a.wallet||r.owningProgram!==a.tokenProgram||r.rawBalance!==a.amountRaw||!Number.isSafeInteger(sample.contextSlots?.sampledAccounts)||Math.abs(r.slot-sample.contextSlots.sampledAccounts)>150){contradictions.push({tokenAccount:a.tokenAccount,reason:'identity_balance_or_observation_scope_mismatch'});return {...a};}
  reused.push({tokenAccount:a.tokenAccount,evidenceHash:r.evidenceHash,holderSlot:sample.contextSlots.sampledAccounts,poolSlot:r.slot});
  return {...a,eligible:false,classification:'liquidity_pool_vault',infrastructureVerified:true,economicRoleVerified:true,protocol:r.protocol,classificationBasis:'shared_verified_exact_pool_vault_fact',controlEvidence:r,withdrawalConditionsVerified:false,beneficialOwnershipVerified:false};
 });
 const sum=xs=>xs.reduce((n,a)=>n+BigInt(a.amountRaw),0n),groups=new Map();
 for(const a of allocations.filter(a=>a.eligible))groups.set(a.wallet,(groups.get(a.wallet)||0n)+BigInt(a.amountRaw));
 const wallets=[...groups].map(([wallet,n])=>({wallet,amountRaw:n.toString()})).sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20);
 const total=wallets.reduce((n,w)=>n+BigInt(w.amountRaw),0n),supply=BigInt(sample.supplyRaw),pct=n=>Number(n*1000000n/supply)/10000;
 return {...sample,rawHolderSample:sample,wallets,eligibleWallets:wallets.length,observedSharePct:pct(total),largestSharePct:pct(wallets.reduce((n,w)=>BigInt(w.amountRaw)>n?BigInt(w.amountRaw):n,0n)),rankingComplete:false,allocationClassification:{...original,allocations,accounting:{...original.accounting,infrastructureRaw:sum(allocations.filter(a=>a.infrastructureVerified)).toString(),eligibleWalletRaw:sum(allocations.filter(a=>a.eligible)).toString(),unresolvedOrRestrictedRaw:sum(allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account')).toString()},wallets:[...groups].map(([wallet,n])=>({wallet,amountRaw:n.toString()})),verifiedInfrastructureAccounts:allocations.filter(a=>a.infrastructureVerified).length,unclassifiedAccounts:allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account').length,unclassifiedSharePct:pct(sum(allocations.filter(a=>!a.eligible&&!a.infrastructureVerified&&a.classification!=='burn_account')))},crossAttributeEvidence:{reused,contradictions,denominatorChanged:false,withdrawalRightsInferred:false}};
}
