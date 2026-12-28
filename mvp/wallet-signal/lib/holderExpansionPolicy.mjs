import {PublicKey} from '@solana/web3.js';

const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const key=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const programs=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const pct=(n,supply)=>Number(n*1000000n/supply)/10000;
/** Skip the redundant expansion only when the current bounded sample already
 * establishes twenty eligible authority groups. This is scheduling only: it
 * grants no exhaustive ranking, wallet independence, coverage or risk points. */
export function needsHolderCandidateExpansion({mint,sample,now=Date.now()}={}){
 try{
  const at=Date.parse(sample?.observedAt),classification=sample?.allocationClassification,accounting=classification?.accounting,slots=sample?.contextSlots;
  if(!key(mint)||!Number.isFinite(now)||!Number.isFinite(at)||at>now||now-at>=60000||sample?.version!==2||sample.atomicSubset!==true||typeof sample.rankingComplete!=='boolean'||sample.mint!==undefined&&sample.mint!==mint||classification?.mint!==mint||!raw(sample.supplyRaw)||BigInt(sample.supplyRaw)===0n||classification.supplyRaw!==sample.supplyRaw||accounting?.mintSupplyRaw!==sample.supplyRaw||accounting.exhaustiveRanking!==sample.rankingComplete||accounting.beneficialOwnersVerified!==false||classification.unresolvedRecords!==0)return true;
  if(!Number.isSafeInteger(slots?.mint)||slots.mint<0||slots.mint!==slots.sampledAccounts||!Number.isSafeInteger(slots.classifications)||slots.classifications<slots.sampledAccounts||slots.classifications-slots.sampledAccounts>150)return true;
  const cross=sample.crossAttributeEvidence;
  if(cross&&(!Array.isArray(cross.contradictions)||cross.contradictions.length||cross.conflicts?.length||cross.denominatorChanged!==false))return true;
  const allocations=classification.allocations;
  if(!Array.isArray(allocations)||allocations.length<20||allocations.length>80||!Number.isSafeInteger(sample.returnedAccounts)||sample.returnedAccounts<allocations.length||sample.returnedAccounts>80)return true;
  const accounts=new Set(),groups=new Map(),supply=BigInt(sample.supplyRaw);let observed=0n,infrastructure=0n,burned=0n,eligible=0n,restricted=0n;
  for(const a of allocations){
   if(!key(a?.tokenAccount)||accounts.has(a.tokenAccount)||!key(a.wallet)||!programs.has(a.tokenProgram)||!raw(a.amountRaw)||BigInt(a.amountRaw)>supply||typeof a.eligible!=='boolean'||typeof a.infrastructureVerified!=='boolean')return true;
   accounts.add(a.tokenAccount);const amount=BigInt(a.amountRaw);observed+=amount;
   if(a.eligible){
    if(amount===0n||a.infrastructureVerified||!['ordinary_wallet_account','creator_wallet'].includes(a.classification))return true;
    eligible+=amount;groups.set(a.wallet,(groups.get(a.wallet)||0n)+amount);
   }else if(a.infrastructureVerified)infrastructure+=amount;
   else if(a.classification==='burn_account')burned+=amount;
   else restricted+=amount;
  }
  if(sample.rankingComplete&&(eligible+infrastructure+burned!==supply||slots.classifications!==slots.sampledAccounts))return true;
  if(observed>supply||eligible+infrastructure+burned+restricted!==observed)return true;
  for(const [field,value]of Object.entries({uniqueObservedAccountRaw:observed,unobservedSupplyRaw:supply-observed,infrastructureRaw:infrastructure,burnRaw:burned,eligibleWalletRaw:eligible,unresolvedOrRestrictedRaw:restricted}))if(accounting[field]!==value.toString())return true;
  if(accounting.denominatorPolicy!=='full_raw_mint_supply_unchanged'||groups.size<20||sample.eligibleWallets!==20||!Array.isArray(sample.wallets)||sample.wallets.length!==20)return true;
  const expected=[...groups].map(([wallet,amount])=>({wallet,amountRaw:amount.toString()})).sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20);
  const selected=new Map();
  for(const a of sample.wallets){if(!key(a?.wallet)||!raw(a.amountRaw)||selected.has(a.wallet))return true;selected.set(a.wallet,a.amountRaw);}
  if(expected.some(a=>selected.get(a.wallet)!==a.amountRaw))return true;
  const selectedTotal=expected.reduce((n,a)=>n+BigInt(a.amountRaw),0n),largest=BigInt(expected[0].amountRaw);
  return sample.observedSharePct!==pct(selectedTotal,supply)||sample.largestSharePct!==pct(largest,supply);
 }catch{return true;}
}
