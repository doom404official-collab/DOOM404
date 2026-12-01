import test from 'node:test';
import assert from 'node:assert/strict';
import {identifyCurrentPool} from '../lib/currentPoolIdentity.mjs';
import {verifyAtomicPoolVaultIdentity} from '../lib/poolVaultIdentity.mjs';
import {validPoolAccountFact} from '../lib/poolAccountFactValidation.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from '../lib/sharedAccountEvidence.mjs';
import {dbcFixture,editDbc,accountInfo,pk,TOKEN,TOKEN22,DBC} from './helpers/dbc-current-pool-fixture.mjs';

for(const options of [{baseType:0,quoteType:0},{baseType:0,quoteType:1},{baseType:1,quoteType:0},{baseType:1,quoteType:1},{baseType:1,quoteType:0,transferHook:true},{baseType:1,quoteType:1,transferHook:true}])test('DBC atomic pool/config/vault/mint identity supports '+JSON.stringify(options)+' without quote or control claims',()=>{
 const {mint,quoteMint,pool,authority,raw}=dbcFixture(options),proof=verifyAtomicPoolVaultIdentity(raw,mint),now=Date.parse(raw.observedAt);
 assert.equal(proof?.protocol,'meteora_dbc');
 assert.equal(proof.pool,pool);
 assert.equal(proof.accountEvidence.length,2);
 assert.equal(proof.executableDepthVerified,false);
 assert.equal(proof.withdrawalRightsVerified,false);
 for(const fact of proof.accountEvidence){assert.equal(validPoolAccountFact(fact,{mint:fact.mint,now}),true);assert.equal(fact.authority,authority);assert.equal(fact.beneficialOwnershipVerified,false);assert.equal(fact.withdrawalConditions,null);}
 assert.equal(verifyAtomicPoolVaultIdentity(raw,quoteMint)?.protocol,'meteora_dbc');
 const registry=sharedAccountEvidence({mint,currentLiquidity:{mint,observedAt:raw.observedAt,poolIdentityObservations:[proof]},now});
 const sample={observedAt:raw.observedAt,supplyRaw:'1000000',contextSlots:{sampledAccounts:1000},allocationClassification:{mint,supplyRaw:'1000000',allocations:[{tokenAccount:raw.addresses[1],wallet:authority,tokenProgram:options.baseType?TOKEN22:TOKEN,amountRaw:'600000',classification:'program_controlled_account',eligible:false,infrastructureVerified:false}],accounting:{}}};
 const reconciled=reconcileHolderAccountFacts(sample,registry,{now});
 assert.equal(reconciled.allocationClassification.allocations[0].classification,'liquidity_pool_vault');
 assert.equal(reconciled.allocationClassification.accounting.infrastructureRaw,'600000');
 assert.equal(reconciled.supplyRaw,'1000000');
 assert.equal(reconciled.crossAttributeEvidence.denominatorChanged,false);
});

test('a DBC pool header or global authority alone remains an unverified discovery hint',()=>{
 const {mint,pool,raw}=dbcFixture(),header=identifyCurrentPool(accountInfo(raw.response.value[0]),mint,pool);
 assert.equal(header.protocol,'meteora_dbc');
 assert.equal(header.poolHeaderLayoutVerified,true);
 assert.equal(header.status,'known_program_layout_unverified');
 assert.equal(header.mintBindingVerified,false);
 assert.equal(identifyCurrentPool({...accountInfo(raw.response.value[0]),data:Buffer.alloc(424)},mint,pool).poolHeaderLayoutVerified,undefined);
});

for(const [name,mutate]of[
 ['program-only impostor',r=>r.response.value[0].owner=TOKEN],
 ['wrong pool address',r=>r.addresses[0]=pk(6).toBase58()],
 ['wrong pool discriminator',r=>editDbc(r,0,b=>b[0]^=1)],
 ['wrong pool config field',r=>editDbc(r,0,b=>pk(6).toBuffer().copy(b,72))],
 ['unsupported pool token type',r=>editDbc(r,0,b=>b[304]=2)],
 ['wrong pool vault PDA',r=>editDbc(r,0,b=>pk(6).toBuffer().copy(b,168))],
 ['wrong vault address',r=>r.addresses[1]=pk(6).toBase58()],
 ['wrong vault mint',r=>editDbc(r,1,b=>pk(6).toBuffer().copy(b,0))],
 ['wrong vault authority',r=>editDbc(r,1,b=>pk(6).toBuffer().copy(b,32))],
 ['wrong vault program',r=>r.response.value[1].owner=TOKEN22],
 ['wrong mint program',r=>r.response.value[3].owner=TOKEN22],
 ['wrong mint address',r=>r.addresses[3]=pk(6).toBase58()],
 ['uninitialized base mint',r=>editDbc(r,3,b=>b[45]=0)],
 ['uninitialized quote mint',r=>editDbc(r,4,b=>b[45]=0)],
 ['wrong mint decimals',r=>editDbc(r,3,b=>b[44]=7)],
 ['base vault balance above same-bank mint supply',r=>editDbc(r,3,b=>b.writeBigUInt64LE(1n,36))],
 ['quote vault balance above same-bank mint supply',r=>editDbc(r,4,b=>b.writeBigUInt64LE(1n,36))],
 ['closed vault',r=>r.response.value[1]=null],
 ['recreated vault under another program',r=>r.response.value[1].owner=DBC],
 ['frozen vault',r=>editDbc(r,1,b=>b[108]=2)],
 ['wrong config program',r=>r.response.value[5].owner=TOKEN],
 ['wrong config discriminator',r=>editDbc(r,5,b=>b[0]^=1)],
 ['wrong config address',r=>r.addresses[5]=pk(6).toBase58()],
 ['config token type conflicts with pool',r=>editDbc(r,5,b=>b[237]=1)],
 ['unsupported config token type',r=>editDbc(r,5,b=>b[237]=2)],
 ['unsupported quote token flag',r=>editDbc(r,5,b=>b[238]=2)],
 ['quote mint changed after discovery',r=>editDbc(r,5,b=>pk(6).toBuffer().copy(b,8))],
 ['missing atomic config',r=>{r.addresses.pop();r.response.value.pop();}],
 ['duplicate atomic address',r=>r.addresses[5]=r.addresses[0]],
 ['negative observation slot',r=>r.response.context.slot=-1],
 ['wrong network',r=>r.network='devnet'],
 ['unfinalized observation',r=>r.commitment='confirmed'],
])test('DBC identity abstains on '+name,()=>{const {mint,raw}=dbcFixture();mutate(raw);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);});

for(const [name,mutate]of[
 ['missing transfer-hook extension',r=>{const b=Buffer.from(r.response.value[3].data[0],'base64').subarray(0,82);r.response.value[3].data[0]=b.toString('base64');r.response.value[3].space=b.length;}],
 ['hook program mismatch',r=>editDbc(r,3,b=>pk(6).toBuffer().copy(b,202))],
 ['standard config substituted',r=>{const data=Buffer.alloc(1048);Buffer.from([26,108,14,123,116,230,129,43]).copy(data);r.response.value[5].data[0]=data.toString('base64');r.response.value[5].space=data.length;}],
 ['classic token type in hook pool',r=>editDbc(r,0,b=>b[304]=0)],
])test('TransferHookPool identity abstains on '+name,()=>{const {mint,raw}=dbcFixture({baseType:1,transferHook:true});mutate(raw);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);});

const replaceVault=(raw,bytes)=>{raw.response.value[1].data[0]=bytes.toString('base64');raw.response.value[1].space=bytes.length;};
for(const baseType of [0,1])for(const offset of [72,109,129])test('DBC vault rejects invalid COption tag '+offset+' for token type '+baseType,()=>{
 const {mint,raw}=dbcFixture({baseType});editDbc(raw,1,b=>b.writeUInt32LE(2,offset));assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);
});
for(const baseType of [0,1])test('DBC vault retains valid inactive None payload bytes without asserting withdrawal rights for '+baseType,()=>{
 const {mint,raw}=dbcFixture({baseType});editDbc(raw,1,b=>{b[76]=1;b[113]=1;b[133]=1;});
 const proof=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(proof?.protocol,'meteora_dbc');assert.equal(proof.withdrawalRightsVerified,false);
});
test('classic DBC vault cannot carry trailing Token-2022 bytes',()=>{
 const {mint,raw}=dbcFixture(),bytes=Buffer.concat([Buffer.from(raw.response.value[1].data[0],'base64'),Buffer.from([2])]);replaceVault(raw,bytes);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);
});
for(const [name,tail]of[
 ['mint account type',Buffer.from([1])],
 ['truncated TLV header',Buffer.from([2,7,0])],
 ['TLV length past end',Buffer.from([2,7,0,20,0])],
 ['duplicate extension',Buffer.from([2,7,0,0,0,7,0,0,0])],
 ['nonpadding uninitialized extension',Buffer.from([2,0,0,1,0,1])],
])test('Token-2022 DBC vault rejects '+name,()=>{
 const {mint,raw}=dbcFixture({baseType:1}),bytes=Buffer.concat([Buffer.from(raw.response.value[1].data[0],'base64'),tail]);replaceVault(raw,bytes);assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);
});
test('well-framed Token-2022 account extension retains identity without extension control claims',()=>{
 const {mint,raw}=dbcFixture({baseType:1}),bytes=Buffer.concat([Buffer.from(raw.response.value[1].data[0],'base64'),Buffer.from([2,7,0,0,0])]);replaceVault(raw,bytes);
 assert.equal(verifyAtomicPoolVaultIdentity(raw,mint)?.protocol,'meteora_dbc');
});
for(const quoteType of [0,1])test('native SOL quote vault uses native semantics rather than mint supply zero for '+quoteType,()=>{
 const {mint,raw}=dbcFixture({quoteType,quoteNative:true});
 assert.equal(Buffer.from(raw.response.value[4].data[0],'base64').readBigUInt64LE(36),0n);
 const proof=verifyAtomicPoolVaultIdentity(raw,mint);assert.equal(proof?.protocol,'meteora_dbc');assert.equal(proof.accountEvidence[1].rawBalance,'100');
 assert.equal(proof.executableDepthVerified,false);assert.equal(proof.withdrawalRightsVerified,false);
 editDbc(raw,2,b=>b.writeUInt32LE(0,109));assert.equal(verifyAtomicPoolVaultIdentity(raw,mint),null);
});
