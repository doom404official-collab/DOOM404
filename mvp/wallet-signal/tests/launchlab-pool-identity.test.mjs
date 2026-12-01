import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {identifyCurrentPool} from '../lib/currentPoolIdentity.mjs';
import {verifyAtomicPoolVaultIdentity} from '../lib/poolVaultIdentity.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {validPoolAccountFact} from '../lib/poolAccountFactValidation.mjs';

const PROGRAM='LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const pk=n=>new PublicKey(Buffer.alloc(32,n));
const encoded=(data,owner)=>({data:[data.toString('base64'),'base64'],owner:String(owner),executable:false,space:data.length});
// Synthetic decoder fixtures independently encode the pinned official PoolState
// IDL offsets and PDA seeds, never SDK layout.encode. Not mainnet qualification.
function fixture({tokenFlags=0}={}){
 const base=pk(1),quote=pk(2),program=new PublicKey(PROGRAM),[authority,bump]=PublicKey.findProgramAddressSync([Buffer.from('vault_auth_seed')],program),pool=PublicKey.findProgramAddressSync([Buffer.from('pool'),base.toBuffer(),quote.toBuffer()],program)[0];
 const vaults=[base,quote].map(m=>PublicKey.findProgramAddressSync([Buffer.from('pool_vault'),pool.toBuffer(),m.toBuffer()],program)[0]);
 const data=Buffer.alloc(429);createHash('sha256').update('account:PoolState').digest().copy(data,0,0,8);
 data[16]=bump;data[17]=0;data[18]=6;data[19]=9;data[20]=1;data.writeBigUInt64LE(1000000n,21);
 pk(3).toBuffer().copy(data,141);pk(4).toBuffer().copy(data,173);base.toBuffer().copy(data,205);quote.toBuffer().copy(data,237);vaults[0].toBuffer().copy(data,269);vaults[1].toBuffer().copy(data,301);pk(5).toBuffer().copy(data,333);data[365]=tokenFlags;
 const programs=[tokenFlags&1?TOKEN22:TOKEN,tokenFlags&2?TOKEN22:TOKEN],values=[encoded(data,PROGRAM)];
 for(const [i,m]of[base,quote].entries()){
  const b=Buffer.alloc(165);m.toBuffer().copy(b);authority.toBuffer().copy(b,32);b.writeBigUInt64LE(i===0?600000n:100n,64);b[108]=1;values.push(encoded(b,programs[i]));
 }
 for(const [i]of[base,quote].entries()){
  const b=Buffer.alloc(82);b.writeBigUInt64LE(i===0?1000000n:1000000000n,36);b[44]=i===0?6:9;b[45]=1;values.push(encoded(b,programs[i]));
 }
 return {mint:base.toBase58(),pool:pool.toBase58(),authority:authority.toBase58(),raw:{schemaVersion:1,network:'solana-mainnet',commitment:'finalized',provider:'alchemy',observedAt:'2026-11-30T12:00:00.000Z',addresses:[pool,...vaults,base,quote].map(String),response:{context:{slot:1000},value:values}}};
}
const edit=(raw,index,fn)=>{const a=raw.response.value[index],b=Buffer.from(a.data[0],'base64');fn(b);a.data[0]=b.toString('base64');a.space=b.length;};
for(const tokenFlags of [0,1,2,3])test('LaunchLab atomic token-program flags '+tokenFlags+' vault identity is shared with Holder without quote or withdrawal claims',()=>{
 const {mint,pool,authority,raw}=fixture({tokenFlags}),proof=verifyAtomicPoolVaultIdentity(raw,mint),now=Date.parse(raw.observedAt);
 assert.equal(proof?.protocol,'raydium_launchlab');assert.equal(proof.accountEvidence.length,2);assert.equal(proof.executableDepthVerified,false);assert.equal(proof.withdrawalRightsVerified,false);
 const fact=proof.accountEvidence.find(r=>r.mint===mint);assert.equal(fact.authority,authority);assert.equal(fact.pool,pool);assert.equal(validPoolAccountFact(fact,{mint,now}),true);
 const registry=sharedAccountEvidence({mint,currentLiquidity:{mint,observedAt:raw.observedAt,poolIdentityObservations:[proof]},now});
 const sample={observedAt:raw.observedAt,supplyRaw:'1000000',contextSlots:{sampledAccounts:1000},allocationClassification:{mint,supplyRaw:'1000000',allocations:[{tokenAccount:raw.addresses[1],wallet:authority,tokenProgram:tokenFlags&1?TOKEN22:TOKEN,amountRaw:'600000',classification:'protocol_authority_allocation',eligible:false,infrastructureVerified:false}],accounting:{}}};
 const out=reconcileHolderAccountFacts(sample,registry,{now});assert.equal(out.allocationClassification.allocations[0].classification,'liquidity_pool_vault');assert.equal(out.allocationClassification.accounting.infrastructureRaw,'600000');assert.equal(out.supplyRaw,'1000000');assert.equal(out.crossAttributeEvidence.denominatorChanged,false);
});
for(const [name,mutate]of[
 ['program-only impostor',r=>r.response.value[0].owner=TOKEN],
 ['wrong pool',r=>r.addresses[0]=pk(6).toBase58()],
 ['wrong discriminator',r=>edit(r,0,b=>b[0]^=1)],
 ['wrong authority bump',r=>edit(r,0,b=>b[16]^=1)],
 ['unsupported pool status',r=>edit(r,0,b=>b[17]=3)],
 ['unsupported program flags',r=>edit(r,0,b=>b[365]=4)],
 ['wrong vault PDA in pool',r=>edit(r,0,b=>pk(6).toBuffer().copy(b,269))],
 ['wrong vault address',r=>r.addresses[1]=pk(6).toBase58()],
 ['wrong vault mint',r=>edit(r,1,b=>pk(6).toBuffer().copy(b,0))],
 ['wrong vault authority',r=>edit(r,1,b=>pk(6).toBuffer().copy(b,32))],
 ['wrong vault token program',r=>r.response.value[1].owner=TOKEN22],
 ['wrong mint token program',r=>r.response.value[3].owner=TOKEN22],
 ['wrong mint account address',r=>r.addresses[3]=pk(6).toBase58()],
 ['uninitialized mint',r=>edit(r,3,b=>b[45]=0)],
 ['wrong mint decimals',r=>edit(r,3,b=>b[44]=7)],
 ['closed vault',r=>r.response.value[1]=null],
 ['recreated vault under wrong owner',r=>r.response.value[1].owner=PROGRAM],
 ['frozen vault',r=>edit(r,1,b=>b[108]=2)],
 ['missing atomic mint accounts',r=>{r.addresses=r.addresses.slice(0,3);r.response.value=r.response.value.slice(0,3);}],
 ['wrong network',r=>r.network='devnet'],
 ['unfinalized observation',r=>r.commitment='confirmed']
])test('LaunchLab identity abstains on '+name,()=>{const {mint,raw}=fixture();mutate(raw);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);});
test('LaunchLab program recognition alone never verifies an arbitrary pool account',()=>{
 const {mint,pool,raw}=fixture(),account={...raw.response.value[0],owner:new PublicKey(PROGRAM),data:Buffer.alloc(429)};
 const p=identifyCurrentPool(account,mint,pool);assert.equal(p.protocol,'raydium_launchlab');assert.equal(p.status,'known_program_layout_unverified');assert.equal(p.mintBindingVerified,false);
});
