import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,PublicKey} from '@solana/web3.js';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {needsHolderCandidateExpansion} from '../lib/holderExpansionPolicy.mjs';

const mint='So11111111111111111111111111111111111111112',program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',at='2026-11-30T12:00:00.000Z',now=Date.parse(at),wallet=i=>Keypair.fromSeed(Buffer.alloc(32,i)).publicKey.toBase58();
function fixture({count=20,duplicateOwner=false,big=false}={}){
 const owners=new Map(),amount=big?'9007199254740993':'10',supply=big?'180143985094819860':'1000';
 const accounts=Array.from({length:count},(_,i)=>{const owner=wallet(duplicateOwner&&i===19?1:i+1);owners.set(owner,null);return {pubkey:wallet(i+40),account:{executable:false,owner:new PublicKey(program),data:{parsed:{type:'account',info:{mint,owner,state:'initialized',tokenAmount:{amount,decimals:9}}}}}};});
 const classification=classifyHolderAllocations({mint,supplyRaw:supply,accounts,ownerAccounts:owners}),groups=[...classification.wallets].sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20),sum=groups.reduce((n,a)=>n+BigInt(a.amountRaw),0n),total=BigInt(supply);
 const sample={version:2,observedAt:at,supplyRaw:supply,atomicSubset:true,rankingComplete:false,allocationClassification:classification,contextSlots:{mint:1000,sampledAccounts:1000,classifications:1001},returnedAccounts:count,wallets:groups,eligibleWallets:groups.length,observedSharePct:Number(sum*1000000n/total)/10000,largestSharePct:Number(BigInt(groups[0].amountRaw)*1000000n/total)/10000};
 return {mint,sample,now};
}
test('current exact bounded twenty-wallet sample does not repeat holder candidate RPC expansion',()=>{
 const i=fixture(),before=structuredClone(i);assert.equal(needsHolderCandidateExpansion(i),false);assert.deepEqual(i,before);assert.equal(i.sample.rankingComplete,false);assert.equal(i.sample.allocationClassification.accounting.denominatorPolicy,'full_raw_mint_supply_unchanged');
});
test('raw balances above JavaScript safe integer range remain exact',()=>assert.equal(needsHolderCandidateExpansion(fixture({big:true})),false));
test('nineteen eligible wallets require replacement discovery',()=>assert.equal(needsHolderCandidateExpansion(fixture({count:19})),true));
test('twenty token accounts owned by nineteen authorities do not establish twenty wallets',()=>assert.equal(needsHolderCandidateExpansion(fixture({duplicateOwner:true})),true));
for(const [name,mutate]of[
 ['stale',i=>i.now+=60000],['future',i=>i.now-=1],['wrong mint',i=>i.mint=wallet(99)],['embedded wrong mint',i=>i.sample.allocationClassification.mint=wallet(99)],['non-atomic sample',i=>i.sample.atomicSubset=false],['different supply slot',i=>i.sample.contextSlots.mint++],['missing authority scope',i=>delete i.sample.contextSlots.classifications],['too distant authority scope',i=>i.sample.contextSlots.classifications+=150],['changed supply',i=>i.sample.supplyRaw='1001'],['malformed supply',i=>i.sample.supplyRaw='1e3'],['incorrect unobserved supply',i=>i.sample.allocationClassification.accounting.unobservedSupplyRaw='801'],['unresolved records',i=>i.sample.allocationClassification.unresolvedRecords++],['duplicate token account',i=>i.sample.allocationClassification.allocations[19].tokenAccount=i.sample.allocationClassification.allocations[0].tokenAccount],['duplicate selected wallet',i=>i.sample.wallets[19].wallet=i.sample.wallets[0].wallet],['mismatched selected amount',i=>i.sample.wallets[19].amountRaw='9'],['unsupported token program',i=>i.sample.allocationClassification.allocations[19].tokenProgram=wallet(99)],['unobserved wallet count',i=>i.sample.eligibleWallets=21],['false exhaustive claim',i=>i.sample.rankingComplete=true],['beneficial independence claim',i=>i.sample.allocationClassification.accounting.beneficialOwnersVerified=true],['cross-attribute contradiction',i=>i.sample.crossAttributeEvidence={contradictions:[{reason:'wrong mint'}],denominatorChanged:false}],['cross-attribute conflict',i=>i.sample.crossAttributeEvidence={contradictions:[],conflicts:[{}],denominatorChanged:false}],['denominator contradiction',i=>i.sample.crossAttributeEvidence={contradictions:[],denominatorChanged:true}],['incorrect share',i=>i.sample.observedSharePct++],['incorrect largest share',i=>i.sample.largestSharePct++]
])test('uncertain '+name+' retains bounded replacement investigation',()=>{const i=fixture();mutate(i);assert.equal(needsHolderCandidateExpansion(i),true);});
test('an infrastructure exclusion leaving nineteen wallets requires replacements',()=>{
 const i=fixture(),a=i.sample.allocationClassification.allocations[19];a.eligible=false;a.infrastructureVerified=true;a.classification='liquidity_pool_vault';
 i.sample.allocationClassification.accounting.eligibleWalletRaw='190';i.sample.allocationClassification.accounting.infrastructureRaw='10';i.sample.wallets=i.sample.wallets.filter(w=>w.wallet!==a.wallet);i.sample.eligibleWallets=19;i.sample.observedSharePct=19;
 assert.equal(needsHolderCandidateExpansion(i),true);
});
test('zero-balance accounts cannot satisfy twenty actual holders',()=>{
 const i=fixture();for(const a of i.sample.allocationClassification.allocations)a.amountRaw='0';for(const w of i.sample.wallets)w.amountRaw='0';
 Object.assign(i.sample.allocationClassification.accounting,{uniqueObservedAccountRaw:'0',unobservedSupplyRaw:'1000',eligibleWalletRaw:'0'});i.sample.observedSharePct=0;i.sample.largestSharePct=0;
 assert.equal(needsHolderCandidateExpansion(i),true);
});
test('previous exclusions with twenty recovered eligible wallets need no repeat expansion',()=>{
 const i=fixture({count:21}),a=i.sample.allocationClassification.allocations[20];a.eligible=false;a.infrastructureVerified=true;a.classification='liquidity_pool_vault';
 Object.assign(i.sample.allocationClassification.accounting,{eligibleWalletRaw:'200',infrastructureRaw:'10'});
 i.sample.wallets=i.sample.allocationClassification.allocations.filter(a=>a.eligible).map(a=>({wallet:a.wallet,amountRaw:a.amountRaw}));i.sample.eligibleWallets=20;i.sample.observedSharePct=20;
 assert.equal(needsHolderCandidateExpansion(i),false);
});
test('no input defaults to expansion rather than skipping evidence recovery',()=>assert.equal(needsHolderCandidateExpansion(),true));
