/** Distinguish token accounts from their controlling token-account owner.
 * An owner address alone does not establish beneficial ownership or whether
 * the account belongs to an exchange, liquidity pool, or custody service.
 */
export function summarizeResolvedTokenAccounts(accounts, parsedAccounts, alignedSupply=null){
 const rows=accounts.map((account,i)=>{
  const parsed=parsedAccounts[i]?.value?.data?.parsed;
  const info=parsed?.type==="account"?parsed.info:null;
  const owner=typeof info?.owner==="string"?info.owner:null;
  return {...account,ownerWallet:owner,ownerResolved:Boolean(owner),
   accountCategory:"UNCLASSIFIED",classificationEvidence:owner?"SPL_TOKEN_ACCOUNT_OWNER":"NONE"};
 });
 const groups=new Map(),rawTotals=new Map();
 for(const row of rows){
  if(!row.ownerWallet)continue;
  const g=groups.get(row.ownerWallet)||{ownerWallet:row.ownerWallet,tokenAccountCount:0,sharePct:0};
  g.tokenAccountCount++;
  if(typeof alignedSupply==='bigint'&&alignedSupply>0n&&typeof row.amount==='string'&&/^(0|[1-9][0-9]{0,19})$/.test(row.amount))
   rawTotals.set(row.ownerWallet,(rawTotals.get(row.ownerWallet)??0n)+BigInt(row.amount));
  g.sharePct=g.sharePct!==null&&typeof row.sharePct==="number"&&Number.isFinite(row.sharePct)&&row.sharePct>=0&&row.sharePct<=100?g.sharePct+row.sharePct:null;
  groups.set(row.ownerWallet,g);
 }
 // Round only once after summing the raw units across all accounts.
 for(const [owner,amount] of rawTotals){
  const group=groups.get(owner);
  if(group.sharePct!==null)group.sharePct=amount>alignedSupply?null:Number(amount*1000000n/alignedSupply)/10000;
 }
 return {accounts:rows,observedOwnerGroups:[...groups.values()].sort((a,b)=>b.sharePct-a.sharePct),
  resolvedAccountCount:rows.filter(x=>x.ownerResolved).length,
  ownerCoverageComplete:false,beneficialOwnersVerified:false,
  warning:"Only sampled token accounts are grouped by SPL owner. Pool, custody and beneficial ownership remain unclassified."};
}
