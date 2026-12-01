import {PublicKey} from '@solana/web3.js';
import {sharedAccountEvidence} from './sharedAccountEvidence.mjs';

const key=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const programs=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const roles=Object.freeze({
 pump_amm:{program:'pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA',bases:['pinned_pump_pool_pda_mint_and_vault_binding']},
 raydium_clmm:{program:'CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK',bases:['pinned_clmm_standard_pool_pda_mint_and_vault_binding','pinned_clmm_indexed_v2_pool_pda_mint_and_vault_binding']},
 orca_whirlpool:{program:'whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',bases:['pinned_whirlpool_pda_mint_and_vault_binding']}
});
/** Holder's confirmed account/authority observations are discovery candidates,
 * never finalized atomic registry proofs. Only the existing current-liquidity
 * verifier may establish current balances, mints and exact vault identities. */
export function holderPoolCandidates({mint,concentration,excludePools=[],now=Date.now()}={}){
 try{
  const sample=concentration?.sampledWalletObservation,original=sample?.rawHolderSample||sample,c=original?.allocationClassification,slots=original?.contextSlots,at=Date.parse(original?.observedAt);
  if(!key(mint)||concentration?.mint!==mint||sample?.version!==2||original?.version!==2||original.atomicSubset!==true||c?.mint!==mint||!raw(original.supplyRaw)||BigInt(original.supplyRaw)===0n||c.supplyRaw!==original.supplyRaw||!Number.isFinite(now)||!Number.isFinite(at)||at>now||now-at>=60000||!Number.isSafeInteger(slots?.mint)||slots.mint<0||slots.mint!==slots.sampledAccounts||!Number.isSafeInteger(slots.classifications)||slots.classifications<slots.sampledAccounts||slots.classifications-slots.sampledAccounts>150||!Array.isArray(c.allocations)||c.allocations.length>80||!Array.isArray(excludePools)||excludePools.some(p=>!key(p)))return [];
  if(sample.crossAttributeEvidence?.contradictions?.length||sample.crossAttributeEvidence?.conflicts?.length||sample.crossAttributeEvidence?.denominatorChanged===true)return [];
  const retained=sharedAccountEvidence({mint,accountFacts:concentration.accountEvidence||[],now});
  if(retained.conflicts.length)return [];
  const known=new Set([...excludePools,...retained.accounts.map(a=>a.pool)]),seenAccounts=new Set(),candidates=new Map(),conflicts=new Set();
  for(const a of c.allocations){
   if(!key(a?.tokenAccount)||seenAccounts.has(a.tokenAccount))return [];
   seenAccounts.add(a.tokenAccount);
   const p=a.controlEvidence,role=typeof a.protocol==='string'&&Object.hasOwn(roles,a.protocol)?roles[a.protocol]:null;
   if(!role||a.classification!=='liquidity_pool_vault'||a.eligible!==false||a.infrastructureVerified!==true||a.authorityProgram!==role.program||!programs.has(a.tokenProgram)||!raw(a.amountRaw)||BigInt(a.amountRaw)>BigInt(original.supplyRaw)||!key(a.wallet)||p?.version!==1||p.classification!=='liquidity_pool_vault'||p.infrastructureVerified!==true||p.ownerControl!=='protocol_pool_pda'||p.protocol!==a.protocol||p.mint!==mint||p.tokenAccount!==a.tokenAccount||p.authority!==a.wallet||p.pool!==undefined&&p.pool!==p.authority||p.classificationBasis!==a.classificationBasis||!role.bases.includes(p.classificationBasis))continue;
   if(PublicKey.isOnCurve(new PublicKey(p.authority).toBytes()))continue;
   const prior=candidates.get(p.authority);
   if(prior&&(prior.tokenAccount!==p.tokenAccount||prior.protocol!==p.protocol)){conflicts.add(p.authority);continue;}
   candidates.set(p.authority,{mint,pool:p.authority,protocol:p.protocol,tokenAccount:p.tokenAccount,observedAt:original.observedAt,accountSlot:slots.sampledAccounts,classificationSlot:slots.classifications,source:'verified_holder_pool_role_candidate',currentIdentityVerified:false,currentBalanceVerified:false,withdrawalRightsVerified:false});
  }
  return [...candidates.values()].filter(p=>!conflicts.has(p.pool)&&!known.has(p.pool)).slice(0,2);
 }catch{return [];}
}
