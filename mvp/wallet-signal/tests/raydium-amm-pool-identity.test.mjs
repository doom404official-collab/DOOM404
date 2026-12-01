import test from 'node:test';
import assert from 'node:assert/strict';
import {PublicKey} from '@solana/web3.js';
import {verifyRaydiumAmmPoolIdentity} from '../lib/raydiumAmmPoolIdentity.mjs';
import {identifyCurrentPool} from '../lib/currentPoolIdentity.mjs';
import {verifyAtomicPoolVaultIdentity} from '../lib/poolVaultIdentity.mjs';
import {validPoolAccountFact} from '../lib/poolAccountFactValidation.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';

const AMM='675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SOL='So11111111111111111111111111111111111111112',at='2026-11-30T12:00:00.000Z',now=Date.parse(at);
const pk=n=>new PublicKey(Buffer.alloc(32,n)),encoded=(data,owner)=>({data:[data.toString('base64'),'base64'],owner:String(owner),executable:false,space:data.length});
// Synthetic positive decoder fixtures independently lay out the documented V4
// byte offsets and PDA seeds. No SDK layout.encode or production verifier output
// constructs this input. They are not independent mainnet qualification.
function fixture({status=6,nativeQuote=false}={}){
 const base=pk(1),quote=nativeQuote?new PublicKey(SOL):pk(2),market=pk(3),program=new PublicKey(AMM),[authority,nonce]=PublicKey.findProgramAddressSync([Buffer.from('amm authority')],program),associated=name=>PublicKey.findProgramAddressSync([program.toBuffer(),market.toBuffer(),Buffer.from(name)],program)[0];
 const pool=associated('amm_associated_seed'),baseVault=associated('coin_vault_associated_seed'),quoteVault=associated('pc_vault_associated_seed'),data=Buffer.alloc(752);
 data.writeBigUInt64LE(BigInt(status),0);data.writeBigUInt64LE(BigInt(nonce),8);data.writeBigUInt64LE(6n,32);data.writeBigUInt64LE(nativeQuote?9n:8n,40);data.writeBigUInt64LE(1n,48);
 for(const [offset,k]of[[336,baseVault],[368,quoteVault],[400,base],[432,quote],[464,associated('lp_mint_associated_seed')],[496,associated('open_order_associated_seed')],[528,market],[560,pk(4)],[592,associated('target_associated_seed')],[624,associated('withdraw_associated_seed')],[656,associated('temp_lp_token_associated_seed')],[688,pk(5)]])k.toBuffer().copy(data,offset);
 const values=[encoded(data,AMM)];
 for(const [i,m]of[base,quote].entries()){
  const b=Buffer.alloc(165);m.toBuffer().copy(b,0);authority.toBuffer().copy(b,32);b.writeBigUInt64LE(i===0?9007199254740993n:762863n,64);b[108]=1;if(i===1&&nativeQuote){b.writeUInt32LE(1,109);b.writeBigUInt64LE(2039280n,113);}values.push(encoded(b,TOKEN));
 }
 for(const [i]of[base,quote].entries()){
  const b=Buffer.alloc(82);b.writeBigUInt64LE(i===0?18014398509481986n:nativeQuote?0n:11042499399292n,36);b[44]=i===0?6:nativeQuote?9:8;b[45]=1;values.push(encoded(b,TOKEN));
 }
 return {mint:base.toBase58(),authority:authority.toBase58(),pool:pool.toBase58(),raw:{schemaVersion:1,network:'solana-mainnet',commitment:'finalized',provider:'alchemy',observedAt:at,addresses:[pool,baseVault,quoteVault,base,quote].map(String),response:{context:{slot:1000},value:values}}};
}
const edit=(r,i,fn)=>{const a=r.response.value[i],b=Buffer.from(a.data[0],'base64');fn(b);a.data[0]=b.toString('base64');a.space=b.length;};
test('associated V4 identity binds exact raw vault amounts and atomic mint state without executable/LP claims',()=>{
 const {mint,pool,authority,raw}=fixture(),proof=verifyAtomicPoolVaultIdentity(raw,mint);
 assert.equal(authority,'5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1');assert.equal(proof?.protocol,'raydium_amm');assert.equal(proof.pool,pool);assert.equal(proof.executableDepthVerified,false);assert.equal(proof.withdrawalRightsVerified,false);assert.equal(proof.marketAccountVerified,false);
 assert.equal(proof.accountEvidence[0].rawBalance,'9007199254740993');assert.equal(proof.accountEvidence[1].rawBalance,'762863');assert.equal(proof.mintObservations[0].supplyRaw,'18014398509481986');assert.equal(proof.mintObservations[0].slot,proof.slot);assert.equal(proof.mintObservations[0].decimals,6);assert.equal(proof.mintObservations[1].decimals,8);
 assert.equal(validPoolAccountFact(proof.accountEvidence[0],{mint,now}),true);assert.ok(proof.accountEvidence[0].controlLimitations.some(s=>s.includes('OpenOrders')));
 const liquidity={mint,observedAt:at,poolIdentityObservations:[proof]},registry=sharedAccountEvidence({mint,currentLiquidity:liquidity,now});assert.equal(registry.accounts.length,1);
 const sample={version:2,observedAt:at,supplyRaw:'18014398509481986',atomicSubset:true,contextSlots:{mint:1000,sampledAccounts:1000},allocationClassification:{version:1,mint,supplyRaw:'18014398509481986',allocations:[{tokenAccount:raw.addresses[1],tokenProgram:TOKEN,wallet:authority,amountRaw:'9007199254740993',classification:'protocol_authority_allocation',eligible:false,infrastructureVerified:false}],accounting:{}},wallets:[],eligibleWallets:0};
 const reconciled=reconcileHolderAccountFacts(sample,registry,{now});assert.equal(reconciled.allocationClassification.allocations[0].classification,'liquidity_pool_vault');assert.equal(reconciled.allocationClassification.accounting.infrastructureRaw,'9007199254740993');assert.equal(reconciled.supplyRaw,sample.supplyRaw);
 const baseline=practicalAssessmentV2({result:{mint},now}),a=practicalAssessmentV2({result:{mint},now,currentLiquidity:liquidity});assert.deepEqual(a.scores.liquidity_quality_safety.components,baseline.scores.liquidity_quality_safety.components);assert.equal(a.scores.liquidity_quality_safety.coveragePct,0);
});
test('native SOL mint zero supply does not reject a positive wrapped SOL vault or invent an FDV denominator',()=>{
 const {mint,raw}=fixture({nativeQuote:true}),proof=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(proof?.protocol,'raydium_amm');assert.equal(proof.mintObservations[1].supplyRaw,'0');assert.match(proof.mintObservations[1].supplyScope,/not a wrapped SOL balance denominator/);assert.equal(proof.accountEvidence[1].rawBalance,'762863');
});
test('quote-mint analysis receives the exact quote vault without reversing pool roles or balances',()=>{
 const {raw}=fixture(),mint=raw.addresses[4],proof=verifyAtomicPoolVaultIdentity(raw,mint),registry=sharedAccountEvidence({mint,currentLiquidity:{mint,observedAt:at,poolIdentityObservations:[proof]},now});
 assert.equal(proof?.protocol,'raydium_amm');assert.equal(registry.accounts.length,1);assert.equal(registry.accounts[0].tokenAccount,raw.addresses[2]);assert.equal(registry.accounts[0].rawBalance,'762863');assert.equal(proof.mintObservations[0].mint,raw.addresses[3]);assert.equal(proof.mintObservations[1].mint,mint);
});
for(const status of [1,2,3,4,5,6,7])test('known initialized status '+status+' retains identity without certifying swaps',()=>{const {mint,raw}=fixture({status}),p=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(p?.protocol,'raydium_amm');assert.equal(p.executableDepthVerified,false);});
for(const [name,mutate]of[
 ['wrong pool program',r=>r.response.value[0].owner=TOKEN],
 ['uninitialized status',r=>edit(r,0,b=>b.writeBigUInt64LE(0n,0))],
 ['unsupported status',r=>edit(r,0,b=>b.writeBigUInt64LE(8n,0))],
 ['unsafe nonce width',r=>edit(r,0,b=>b.writeBigUInt64LE(256n,8))],
 ['noncanonical authority nonce',r=>edit(r,0,b=>b.writeBigUInt64LE(253n,8))],
 ['wrong associated pool',r=>r.addresses[0]=pk(7).toBase58()],
 ['wrong pool market',r=>edit(r,0,b=>pk(7).toBuffer().copy(b,528))],
 ['wrong vault in pool',r=>edit(r,0,b=>pk(7).toBuffer().copy(b,336))],
 ['wrong exact vault address',r=>r.addresses[1]=pk(7).toBase58()],
 ['wrong LP mint binding',r=>edit(r,0,b=>pk(7).toBuffer().copy(b,464))],
 ['wrong OpenOrders binding',r=>edit(r,0,b=>pk(7).toBuffer().copy(b,496))],
 ['wrong target-orders binding',r=>edit(r,0,b=>pk(7).toBuffer().copy(b,592))],
 ['wrong vault mint',r=>edit(r,1,b=>pk(7).toBuffer().copy(b,0))],
 ['wrong vault authority',r=>edit(r,1,b=>pk(7).toBuffer().copy(b,32))],
 ['wrong vault token program',r=>r.response.value[1].owner=TOKEN22],
 ['wrong mint token program',r=>r.response.value[3].owner=TOKEN22],
 ['wrong mint address',r=>r.addresses[3]=pk(7).toBase58()],
 ['uninitialized mint',r=>edit(r,3,b=>b[45]=0)],
 ['mint decimal mismatch',r=>edit(r,3,b=>b[44]=7)],
 ['frozen vault',r=>edit(r,1,b=>b[108]=2)],
 ['invalid delegate option',r=>edit(r,1,b=>b.writeUInt32LE(2,72))],
 ['invalid native option',r=>edit(r,1,b=>b.writeUInt32LE(2,109))],
 ['native option on a non-native mint',r=>edit(r,1,b=>b.writeUInt32LE(1,109))],
 ['invalid close-authority option',r=>edit(r,1,b=>b.writeUInt32LE(2,129))],
 ['closed vault',r=>r.response.value[1]=null],
 ['recreated vault under foreign program',r=>r.response.value[1].owner=AMM],
 ['missing atomic mint accounts',r=>{r.addresses=r.addresses.slice(0,3);r.response.value=r.response.value.slice(0,3);}],
 ['wrong network',r=>r.network='devnet'],
 ['unfinalized observation',r=>r.commitment='confirmed']
])test('AMM identity abstains on '+name,()=>{const {mint,raw}=fixture();mutate(raw);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);});
test('owner recognition alone and a foreign analysis mint never classify a V4 pool',()=>{
 const {mint,pool,raw}=fixture(),account={...raw.response.value[0],owner:new PublicKey(AMM),data:Buffer.alloc(752)};
 assert.equal(identifyCurrentPool(account,mint,pool).status,'known_program_layout_unverified');assert.equal(verifyRaydiumAmmPoolIdentity({account:{...account,data:Buffer.from(raw.response.value[0].data[0],'base64')},address:pool,mint:pk(7).toBase58()}),null);
});
test('stale and conflicting V4 identity observations cannot become current shared exclusions',()=>{
 const {mint,raw}=fixture(),proof=verifyAtomicPoolVaultIdentity(raw,mint),liquidity={mint,observedAt:at,poolIdentityObservations:[proof]};
 assert.deepEqual(sharedAccountEvidence({mint,currentLiquidity:liquidity,now:now+60000}).accounts,[]);
 proof.accountEvidence.push({...proof.accountEvidence[0],rawBalance:'1'});const conflicting=sharedAccountEvidence({mint,currentLiquidity:liquidity,now});assert.equal(conflicting.accounts.length,0);assert.equal(conflicting.conflicts.length,1);
});
