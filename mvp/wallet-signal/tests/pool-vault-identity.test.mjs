import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{verifyAtomicPoolVaultIdentity}from'../lib/poolVaultIdentity.mjs';import{projectRaydiumCpmmV2}from'../lib/raydiumCpmmAssessmentV2.mjs';import{sharedAccountEvidence}from'../lib/sharedAccountEvidence.mjs';
const fixture=()=>({...JSON.parse(fs.readFileSync(new URL('./fixtures/raydium-cpmm-live-calibration.json',import.meta.url))),network:'solana-mainnet'});
test('CPMM vault identity survives missing quote/control configuration without claiming executable depth',()=>{const raw=fixture(),mint=raw.addresses[4];raw.response.value[6]=null;assert.equal(projectRaydiumCpmmV2(raw,mint),null);const p=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(p.protocol,'raydium_cpmm');assert.equal(p.executableDepthVerified,false);assert.equal(p.withdrawalRightsVerified,false);const r=sharedAccountEvidence({mint,currentLiquidity:{mint,version:1,observedAt:raw.observedAt,poolIdentityObservations:[p]},now:Date.parse(raw.observedAt)});assert.equal(r.accounts.length,1);assert.equal(r.accounts[0].economicRole,'liquidity_pool_vault');});
for(const [name,change]of [['wrong network',r=>r.network='devnet'],['wrong pool',r=>r.addresses[0]='11111111111111111111111111111111'],['wrong vault address',r=>r.addresses[2]='11111111111111111111111111111111'],['wrong vault authority',r=>{const b=Buffer.from(r.response.value[2].data[0],'base64');b.fill(0,32,64);r.response.value[2].data[0]=b.toString('base64');}],['different context shape',r=>r.response.value.pop()]])test('pool identity rejects '+name,()=>{const r=fixture();change(r);assert.equal(verifyAtomicPoolVaultIdentity(r,r.addresses[4]),null);});

// Synthetic protocol-layout fixtures are positive decoder checks, not independent mainnet qualification.
import {createHash} from 'node:crypto';
import {PublicKey,Keypair} from '@solana/web3.js';
import {PoolInfoLayout,CLMM_PROGRAM_ID,getPdaPoolId,getPdaPoolVaultId} from '@raydium-io/raydium-sdk-v2';
const fresh=()=>Keypair.generate().publicKey;
const tokenProgram='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const encoded=(data,owner)=>({data:[data.toString('base64'),'base64'],owner:String(owner),executable:false,space:data.length});
function syntheticIdentity(protocol){
 const [a,b]=(protocol==='meteora_dlmm'?[new PublicKey('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'),new PublicKey('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')]:[fresh(),fresh()]).sort((a,b)=>Buffer.compare(a.toBuffer(),b.toBuffer())),config=fresh();let pool,vaults,data,program;
 if(protocol==='raydium_clmm'){
  program=CLMM_PROGRAM_ID;data=Buffer.alloc(PoolInfoLayout.span);createHash('sha256').update('account:PoolState').digest().copy(data,0,0,8);
  const p=getPdaPoolId(program,config,a,b);pool=p.publicKey;data[8]=p.nonce;config.toBuffer().copy(data,9);a.toBuffer().copy(data,73);b.toBuffer().copy(data,105);
  vaults=[a,b].map(m=>getPdaPoolVaultId(program,pool,m).publicKey);vaults[0].toBuffer().copy(data,137);vaults[1].toBuffer().copy(data,169);
 }else if(protocol==='meteora_dlmm'){
  program=new PublicKey('LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo');
  data=Buffer.alloc(904);Buffer.from([33,11,49,98,181,101,177,13]).copy(data);
  const preset=new PublicKey('A6WKQxKSm6o64HGWqTLYJ5peSJFnM9GxKFXsTUy7TzqR');
  const pair=PublicKey.findProgramAddressSync([preset.toBuffer(),a.toBuffer(),b.toBuffer()],program);
  pool=pair[0];assert.equal(String(pool),'31p1hptjhFo6ZD8oBqkfutNXQKGGPyi7YcEAfsyKW777');
  data[72]=pair[1];data[75]=3;
  vaults=[a,b].map(m=>PublicKey.findProgramAddressSync([pool.toBuffer(),m.toBuffer()],program)[0]);
  [a,b,...vaults].forEach((v,i)=>v.toBuffer().copy(data,88+32*i));
 }else{
  program=new PublicKey('whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc');data=Buffer.alloc(653);const seed=Buffer.from([64,0]);
  createHash('sha256').update('account:Whirlpool').digest().copy(data,0,0,8);config.toBuffer().copy(data,8);seed.copy(data,43);a.toBuffer().copy(data,101);b.toBuffer().copy(data,181);
  pool=PublicKey.findProgramAddressSync([Buffer.from('whirlpool'),config.toBuffer(),a.toBuffer(),b.toBuffer(),seed],program)[0];vaults=[fresh(),fresh()];vaults[0].toBuffer().copy(data,133);vaults[1].toBuffer().copy(data,213);
 }
 const values=[encoded(data,program),...[a,b].map((mint,i)=>{const d=Buffer.alloc(165);mint.toBuffer().copy(d);pool.toBuffer().copy(d,32);d.writeBigUInt64LE(BigInt(i+100),64);d[108]=1;return encoded(d,tokenProgram);})];
 return {mint:a.toBase58(),raw:{schemaVersion:1,network:'solana-mainnet',commitment:'finalized',observedAt:new Date().toISOString(),provider:'alchemy',addresses:[pool,...vaults].map(String),response:{context:{slot:100},value:values}}};
}
for(const protocol of ['raydium_clmm','orca_whirlpool','meteora_dlmm']){
 test(protocol+' synthetic same-bank vault proof is shared without quote or withdrawal credit',()=>{const {mint,raw}=syntheticIdentity(protocol),p=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(p?.protocol,protocol);assert.equal(p.accountEvidence.length,2);const r=sharedAccountEvidence({mint,currentLiquidity:{mint,observedAt:raw.observedAt,poolIdentityObservations:[p]},now:Date.parse(raw.observedAt)});assert.equal(r.accounts.length,1);assert.equal(r.accounts[0].tokenAccount,raw.addresses[1]);assert.equal(p.withdrawalRightsVerified,false);assert.equal(p.executableDepthVerified,false);});
 for(const [name,mutate]of [['other vault',r=>r.addresses[1]=fresh().toBase58()],['other authority',r=>{const d=Buffer.from(r.response.value[1].data[0],'base64');fresh().toBuffer().copy(d,32);r.response.value[1].data[0]=d.toString('base64');}],['closed vault',r=>r.response.value[1]=null]])test(protocol+' rejects '+name,()=>{const {mint,raw}=syntheticIdentity(protocol);mutate(raw);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);});
}
