import test from 'node:test';
import assert from 'node:assert/strict';
import {holderPoolCandidates} from '../lib/holderPoolCandidates.mjs';
import {holderPoolFixture,addSyntheticHolderPool} from './helpers/holder-pool-candidate-fixture.mjs';

test('retained exact PumpSwap holder role supplies only a pool discovery candidate',()=>{
 const f=holderPoolFixture(),before=structuredClone(f),rows=holderPoolCandidates(f);
 assert.equal(rows.length,1);assert.equal(rows[0].mint,f.mint);assert.equal(rows[0].pool,f.pool.wallet);assert.equal(rows[0].tokenAccount,f.pool.tokenAccount);assert.equal(rows[0].protocol,'pump_amm');assert.equal(rows[0].currentIdentityVerified,false);assert.equal(rows[0].currentBalanceVerified,false);assert.equal(rows[0].withdrawalRightsVerified,false);assert.equal(Object.hasOwn(rows[0],'rawBalance'),false);assert.deepEqual(f,before);
});
for(const [name,mutate]of[
 ['wrong analysis mint',f=>f.mint='So11111111111111111111111111111111111111112'],
 ['wrong concentration mint',f=>f.concentration.mint='So11111111111111111111111111111111111111112'],
 ['wrong proof mint',f=>f.pool.controlEvidence.mint='So11111111111111111111111111111111111111112'],
 ['wrong token account binding',f=>f.pool.controlEvidence.tokenAccount='So11111111111111111111111111111111111111112'],
 ['wrong pool authority',f=>f.pool.controlEvidence.authority='So11111111111111111111111111111111111111112'],
 ['conflicting explicit pool',f=>f.pool.controlEvidence.pool='So11111111111111111111111111111111111111112'],
 ['unrecognized protocol',f=>f.pool.protocol=f.pool.controlEvidence.protocol='unsupported'],
 ['prototype protocol',f=>f.pool.protocol=f.pool.controlEvidence.protocol='constructor'],
 ['unrecognized proof basis',f=>f.pool.classificationBasis=f.pool.controlEvidence.classificationBasis='program_owner_only'],
 ['wrong authority program',f=>f.pool.authorityProgram='So11111111111111111111111111111111111111112'],
 ['unverified infrastructure',f=>f.pool.infrastructureVerified=false],
 ['wrong role',f=>f.pool.classification='program_controlled_account'],
 ['eligible wallet impostor',f=>f.pool.eligible=true],
 ['stale',f=>f.now+=60000],['future',f=>f.now--],
 ['non-atomic sample',f=>f.concentration.sampledWalletObservation.atomicSubset=false],
 ['different mint snapshot slot',f=>f.concentration.sampledWalletObservation.contextSlots.mint++],
 ['distant control observation',f=>f.concentration.sampledWalletObservation.contextSlots.classifications+=151],
 ['duplicate conflicting allocation',f=>f.concentration.sampledWalletObservation.allocationClassification.allocations.push({...f.pool,amountRaw:'1'})],
 ['cross-attribute contradiction',f=>f.concentration.sampledWalletObservation.crossAttributeEvidence={contradictions:[{tokenAccount:f.pool.tokenAccount}],denominatorChanged:false}],
 ['cross-attribute conflict',f=>f.concentration.sampledWalletObservation.crossAttributeEvidence={conflicts:[{tokenAccount:f.pool.tokenAccount}]}]
])test('Holder pool candidate rejects '+name,()=>{const f=holderPoolFixture();mutate(f);assert.deepEqual(holderPoolCandidates(f),[]);});
test('previously attempted pools are not requested twice',()=>{const f=holderPoolFixture();assert.deepEqual(holderPoolCandidates({...f,excludePools:[f.pool.wallet]}),[]);});
test('discovery remains bounded to two distinct pools even with more supported Holder roles',()=>{
 const f=holderPoolFixture();addSyntheticHolderPool(f,11);addSyntheticHolderPool(f,12);const rows=holderPoolCandidates(f);assert.equal(rows.length,2);assert.equal(new Set(rows.map(r=>r.pool)).size,2);
});
test('applicable restored atomic identity avoids another identity provider lookup',()=>{
 const f=holderPoolFixture();f.concentration.accountEvidence=[{version:1,network:'solana-mainnet',mint:f.mint,tokenAccount:f.pool.tokenAccount,authority:f.pool.wallet,owningProgram:f.pool.tokenProgram,protocol:'pump_amm',economicRole:'liquidity_pool_vault',pool:f.pool.wallet,rawBalance:f.pool.amountRaw,slot:f.concentration.sampledWalletObservation.contextSlots.sampledAccounts,observedAt:f.concentration.sampledWalletObservation.observedAt,evidenceSource:'alchemy',evidenceHash:'a'.repeat(64),accountDataHash:'b'.repeat(64),decoderVersion:'@pump-fun/pump-swap-sdk@2.1.0',verificationStatus:'verified_atomic_pool_vault_binding',commitment:'finalized',withdrawalConditions:null,releaseConditions:null,beneficialOwnershipVerified:false,controlLimitations:[],registryProvenance:{restored:true,sourceSha:'a'.repeat(40)}}];
 assert.deepEqual(holderPoolCandidates(f),[]);
});
