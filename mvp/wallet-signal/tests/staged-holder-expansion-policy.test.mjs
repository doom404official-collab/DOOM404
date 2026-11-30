import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,PublicKey} from '@solana/web3.js';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {runStagedTokenScan} from '../lib/stagedTokenScan.mjs';

const mint='So11111111111111111111111111111111111111112',program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',key=i=>Keypair.fromSeed(Buffer.alloc(32,i)).publicKey.toBase58();
function concentration({count=20,excludeIndex=null}={}){
 const owners=new Map(),accounts=Array.from({length:count},(_,i)=>{
  const owner=key(i+1);owners.set(owner,null);
  return {pubkey:key(i+40),account:{executable:false,owner:new PublicKey(program),data:{parsed:{type:'account',info:{mint,owner,state:'initialized',tokenAmount:{amount:'10',decimals:9}}}}}};
 });
 const classification=classifyHolderAllocations({mint,supplyRaw:'1000',accounts,ownerAccounts:owners});
 // Scheduling fixture assumes an independently established exclusion. Actual
 // protocol-account identity proof is exercised by shared-account evidence tests.
 if(excludeIndex!==null){const a=classification.allocations[excludeIndex];a.eligible=false;a.infrastructureVerified=true;a.classification='liquidity_pool_vault';classification.accounting.infrastructureRaw='10';classification.accounting.eligibleWalletRaw=String((count-1)*10);classification.verifiedInfrastructureAccounts=1;}
 const groups=new Map();for(const a of classification.allocations.filter(a=>a.eligible))groups.set(a.wallet,(groups.get(a.wallet)||0n)+BigInt(a.amountRaw));
 classification.wallets=[...groups].map(([wallet,amount])=>({wallet,amountRaw:amount.toString()}));
 const wallets=[...classification.wallets].sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20),total=wallets.reduce((n,a)=>n+BigInt(a.amountRaw),0n);
 return {mint,sampledWalletObservation:{version:2,observedAt:new Date().toISOString(),supplyRaw:'1000',atomicSubset:true,rankingComplete:false,allocationClassification:classification,contextSlots:{mint:1000,sampledAccounts:1000,classifications:1001},returnedAccounts:count,wallets,eligibleWallets:wallets.length,observedSharePct:Number(total*1000000n/1000n)/10000,largestSharePct:1}};
}
async function scan(initial,expanded){
 const calls=[];
 const result=await runStagedTokenScan({mint,read:async path=>{
  calls.push(path);const url=new URL(path,'https://fixture.invalid');
  switch(url.pathname){
   case '/api/token-current':return {mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,supplyRaw:'1000'};
   case '/api/token-concentration':if(url.searchParams.get('extend')==='1'){assert.ok(expanded,'unexpected redundant holder expansion');return expanded;}return initial;
   case '/api/token-liquidity':return {mint,pools:[]};
   case '/api/current-creator':return {version:2,mint,status:'creator_role_not_established'};
   case '/api/token-investigation':return {mint,status:'investigation_completed',dashboardEvidence:{version:'1.1',mint,investigation:{mint,status:'investigation_completed'}}};
   default:return {mint};
  }
 }});
 return {calls,result};
}
test('normal full scan reuses auditable twenty-wallet sample without extend=1 or changing bounded ranking',async()=>{
 const initial=concentration(),{calls,result}=await scan(initial);
 assert.equal(calls.filter(p=>new URL(p,'https://fixture.invalid').pathname==='/api/token-concentration').length,1);
 assert.equal(calls.some(p=>new URL(p,'https://fixture.invalid').searchParams.get('extend')==='1'),false);
 assert.equal(result.investigationProgress.stage,'bounded_complete');
 const final=result.concentration.sampledWalletObservation;
 assert.equal(final.eligibleWallets,20);assert.equal(final.supplyRaw,'1000');assert.equal(final.observedSharePct,20);assert.equal(final.rankingComplete,false);
 assert.deepEqual(new Set(final.wallets.map(w=>w.wallet)),new Set(initial.sampledWalletObservation.wallets.map(w=>w.wallet)));
 assert.equal(final.allocationClassification.accounting.beneficialOwnersVerified,false);
});
test('nineteen wallets after infrastructure exclusion still expand and use the replacement without counting the vault',async()=>{
 const initial=concentration({count:20,excludeIndex:19}),expanded=concentration({count:21,excludeIndex:19}),{calls,result}=await scan(initial,expanded);
 assert.equal(calls.filter(p=>new URL(p,'https://fixture.invalid').searchParams.get('extend')==='1').length,1);
 assert.equal(result.investigationProgress.stage,'bounded_complete');
 const final=result.concentration.sampledWalletObservation;
 assert.equal(final.eligibleWallets,20);assert.equal(final.supplyRaw,'1000');assert.equal(final.observedSharePct,20);assert.equal(final.rankingComplete,false);
 assert.equal(final.allocationClassification.accounting.infrastructureRaw,'10');assert.equal(final.allocationClassification.accounting.eligibleWalletRaw,'200');assert.equal(final.allocationClassification.accounting.unobservedSupplyRaw,'790');
 assert.ok(final.wallets.some(w=>w.wallet===key(21)),'newly recovered eligible authority enters the bounded sample');
 assert.equal(final.wallets.some(w=>w.wallet===key(20)),false,'verified infrastructure remains excluded');
 assert.equal(new Set(final.allocationClassification.allocations.map(a=>a.tokenAccount)).size,21);
});
