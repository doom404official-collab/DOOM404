import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {verifiedCreatorOpeningBoundary} from '../lib/creatorRecoveryPlan.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {PUMP_PROGRAM_ID} from '../lib/pumpFunCreation.mjs';
const tx=JSON.parse(fs.readFileSync(new URL('./fixtures/pump-holder-reward-short.json',import.meta.url)));
const mint=tx.transaction.message.instructions.find(ix=>ix.programId===PUMP_PROGRAM_ID).accounts[0];
const proof=verifyBoundedCreatorOrigin(tx,mint);

test('verified Token-2022 mint birth supplies a zero generation opening without certifying event history',()=>{
 assert.ok(proof);
 const opening=verifiedCreatorOpeningBoundary({mint,origin:{tx,proof}});
 assert.equal(opening.rawBalance,'0');
 assert.equal(opening.signature,proof.creationSignature);
 assert.equal(opening.tokenProgram,'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb');
 assert.equal(opening.basis,'verified_token2022_mint_birth_zero_preissuance_supply');
 assert.equal(opening.historyComplete,false);
 assert.equal(opening.continuousHistoryVerified,false);
});

test('Token-2022 opening rejects reused mint, mismatched proof and pre-generation recovered events',()=>{
 const reused=structuredClone(tx);
 const mi=reused.transaction.message.accountKeys.findIndex(k=>k.pubkey===mint);
 reused.meta.preBalances[mi]=1;
 assert.equal(verifiedCreatorOpeningBoundary({mint,origin:{tx:reused,proof}}),null);
 assert.equal(verifiedCreatorOpeningBoundary({mint,origin:{tx,proof:{...proof,creator:mint}}}),null);
 assert.equal(verifiedCreatorOpeningBoundary({mint,origin:{tx,proof},events:[{timestamp:proof.creationTime-1}]}),null);
});

test('Token-2022 zero opening rejects any nonzero preissuance token balance or missing mint initialization',()=>{
 const nonzero=structuredClone(tx);
 nonzero.meta.preTokenBalances.push({mint,uiTokenAmount:{amount:'1'}});
 assert.equal(verifiedCreatorOpeningBoundary({mint,origin:{tx:nonzero,proof}}),null);
 const missing=structuredClone(tx);
 for(const group of missing.meta.innerInstructions)group.instructions=group.instructions.filter(ix=>ix.parsed?.type!=='initializeMint2'||ix.parsed.info?.mint!==mint);
 assert.equal(verifiedCreatorOpeningBoundary({mint,origin:{tx:missing,proof}}),null);
});
