import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,PublicKey} from '@solana/web3.js';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';

const mint='So11111111111111111111111111111111111111112',program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',at='2026-11-30T12:00:00.000Z',now=Date.parse(at),key=i=>Keypair.fromSeed(Buffer.alloc(32,i)).publicKey.toBase58();
const authority=PublicKey.findProgramAddressSync([Buffer.from('vault_and_lp_mint_auth_seed')],new PublicKey('CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C'))[0].toBase58();
const account=(i,owner,amount)=>({pubkey:key(i),account:{executable:false,owner:new PublicKey(program),data:{parsed:{type:'account',info:{mint,owner,state:'initialized',tokenAmount:{amount,decimals:9}}}}}});
function classify(accounts,supplyRaw='100'){
 return classifyHolderAllocations({mint,supplyRaw,accounts,ownerAccounts:new Map(accounts.map(a=>[a.account.data.parsed.info.owner,null]))});
}
function sample(classification){
 const wallets=classification.wallets,amount=wallets.reduce((n,w)=>n+BigInt(w.amountRaw),0n),largest=wallets.reduce((n,w)=>BigInt(w.amountRaw)>n?BigInt(w.amountRaw):n,0n),supply=BigInt(classification.supplyRaw);
 return {version:2,observedAt:at,supplyRaw:classification.supplyRaw,atomicSubset:true,rankingComplete:false,contextSlots:{mint:1000,sampledAccounts:1000,classifications:1000},returnedAccounts:classification.allocations.length,allocationClassification:classification,wallets,eligibleWallets:wallets.length,observedSharePct:Number(amount*1000000n/supply)/10000,largestSharePct:Number(largest*1000000n/supply)/10000};
}
// Verified pool identity is a premise of these aggregation tests; protocol/PDA
// proof itself is independently tested in pool-vault-identity.test.mjs.
function poolFact(tokenAccount){return {version:1,network:'solana-mainnet',mint,tokenAccount,authority,owningProgram:program,protocol:'raydium_cpmm',economicRole:'liquidity_pool_vault',pool:key(70),rawBalance:'100',slot:1000,observedAt:at,evidenceSource:'alchemy',evidenceHash:'a'.repeat(64),accountDataHash:'b'.repeat(64),decoderVersion:'@raydium-io/raydium-sdk-v2@0.2.87-alpha',verificationStatus:'verified_atomic_pool_vault_binding',commitment:'finalized',withdrawalConditions:null,releaseConditions:null,beneficialOwnershipVerified:false,controlLimitations:['Identity does not establish withdrawal rights.']};}
test('zero ordinary token-account identities remain auditable but do not become observed holders',()=>{
 const empty=account(40,key(1),'0'),positive=account(41,key(2),'10'),c=classify([empty,positive]);
 assert.equal(c.allocations.length,2);assert.equal(c.allocations.find(a=>a.tokenAccount===empty.pubkey).eligible,true);assert.equal(c.allocations.find(a=>a.tokenAccount===empty.pubkey).amountRaw,'0');
 assert.deepEqual(c.wallets,[{wallet:key(2),amountRaw:'10'}]);assert.equal(c.accounting.uniqueObservedAccountRaw,'10');assert.equal(c.accounting.unobservedSupplyRaw,'90');assert.equal(c.accounting.mintSupplyRaw,'100');
});
test('multiple positive and zero token accounts of one authority aggregate exactly once',()=>{
 const owner=key(1),c=classify([account(40,owner,'0'),account(41,owner,'3'),account(42,owner,'4'),account(43,key(2),'0')]);
 assert.equal(c.allocations.length,4);assert.deepEqual(c.wallets,[{wallet:owner,amountRaw:'7'}]);assert.equal(c.accounting.eligibleWalletRaw,'7');
 const out=reconcileHolderAccountFacts(sample(c),{mint,accounts:[]},{now});
 assert.equal(out.eligibleWallets,1);assert.deepEqual(out.wallets,[{wallet:owner,amountRaw:'7'}]);assert.equal(out.observedSharePct,7);assert.equal(out.largestSharePct,7);assert.equal(out.allocationClassification.allocations.length,4);
});
test('all supply in a verified vault plus empty ordinary accounts yields zero observed holders and zero distribution coverage',()=>{
 const vault=account(40,authority,'100'),c=classify([vault,account(41,key(1),'0'),account(42,key(2),'0')]),input=sample(c),fact=poolFact(vault.pubkey);
 const currentLiquidity={mint,protocol:fact.protocol,pool:fact.pool,slot:fact.slot,observedAt:at,accountEvidence:[fact]},registry=sharedAccountEvidence({mint,currentLiquidity,now}),out=reconcileHolderAccountFacts(input,registry,{now});
 assert.equal(registry.accounts.length,1);assert.equal(out.eligibleWallets,0);assert.deepEqual(out.wallets,[]);assert.equal(out.observedSharePct,0);assert.equal(out.largestSharePct,0);assert.equal(out.allocationClassification.allocations.length,3);
 assert.deepEqual(out.allocationClassification.accounting,{mintSupplyRaw:'100',uniqueObservedAccountRaw:'100',unobservedSupplyRaw:'0',infrastructureRaw:'100',burnRaw:'0',eligibleWalletRaw:'0',unresolvedOrRestrictedRaw:'0',denominatorPolicy:'full_raw_mint_supply_unchanged',exhaustiveRanking:false,beneficialOwnersVerified:false});
 const holder=practicalAssessmentV2({result:{mint,tokenProgram:'spl-token',authorityDetailsStatus:'available',mintAuthority:null,freezeAuthority:null,observedAt:at},concentration:{mint,sampledWalletObservation:out},currentLiquidity,now}).scores.holder_intelligence;
 assert.equal(holder.metrics.eligibleObservedWallets,0);assert.equal(holder.coveragePct,0);assert.equal(holder.components.find(p=>p.id==='eligible_distribution_risk').observedWeight,0);assert.equal(holder.components.find(p=>p.id==='eligible_distribution_risk').complete,false);
});
test('restored shared facts cannot resurrect zero-balance owners or erase their account records',()=>{
 const vault=account(40,authority,'100'),c=classify([vault,account(41,key(1),'0'),account(42,key(2),'0')]),input=sample(c),fact=poolFact(vault.pubkey),restored={...fact,registryProvenance:{restored:true,sourceSha:'a'.repeat(40)}};
 // Simulate a saved pre-correction projection. Reconstruction must derive groups
 // again from retained account amounts rather than trust its empty wallet rows.
 input.wallets=[{wallet:key(1),amountRaw:'0'},{wallet:key(2),amountRaw:'0'}];input.eligibleWallets=2;
 const registry=sharedAccountEvidence({mint,accountFacts:[restored],now}),out=reconcileHolderAccountFacts(input,registry,{now}),again=reconcileHolderAccountFacts(out,registry,{now});
 assert.equal(out.eligibleWallets,0);assert.deepEqual(out.wallets,[]);assert.deepEqual(again.wallets,[]);assert.equal(out.allocationClassification.allocations.length,3);assert.equal(again.allocationClassification.accounting.infrastructureRaw,'100');assert.equal(again.supplyRaw,'100');
 assert.equal(c.allocations.filter(a=>a.eligible&&a.amountRaw==='0').length,2,'identity eligibility remains distinct from positive holdings');
});
test('same-slot pool exclusion preserves exact top twenty only under exhaustive supply accounting',()=>{
 const vault=account(40,authority,'100'),ordinary=Array.from({length:20},(_,i)=>account(50+i,key(1+i),String(20-i)));
 const input=sample(classify([vault,...ordinary,account(79,key(1),'10')],'320'));
 const fact=poolFact(vault.pubkey);
 const projection=(s,f)=>reconcileHolderAccountFacts(s,{mint,accounts:[f]},{now});
 const out=projection(input,fact);
 assert.equal(out.rankingComplete,true);
 assert.equal(out.wallets[0].amountRaw,'30');assert.equal(out.wallets.length,20);
 assert.equal(out.observedSharePct,68.75);assert.equal(out.largestSharePct,9.375);
 assert.equal(out.allocationClassification.accounting.infrastructureRaw,'100');
 assert.equal(projection(input,{...fact,slot:999}).rankingComplete,false);
 assert.equal(projection(input,{...fact,rawBalance:'99'}).rankingComplete,false);
 assert.equal(projection(sample(classify([vault,...ordinary],'311')),fact).rankingComplete,false);
 assert.equal(projection(sample(classify([vault,...ordinary.slice(1)],'290')),fact).rankingComplete,false);
});
