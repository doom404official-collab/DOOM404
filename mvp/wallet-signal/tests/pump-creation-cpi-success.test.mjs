import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {verifyBoundedCreatorOrigin,diagnoseBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {verifyLaunchpadCreation} from '../lib/launchpadCreationVerifier.mjs';
import {pumpFunDecoders,PUMP_PROGRAM_ID} from '../lib/pumpFunCreation.mjs';
import {produceCreatorOriginRoleFact} from '../lib/creatorOriginRoleProducer.server.mjs';
import {publicTokenObservation} from '../lib/tokenInvestigationStore.mjs';
import {cacheCreatorTransactions} from '../lib/creatorTokenHistoryV1.mjs';
const original=JSON.parse(readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',SYSTEM='11111111111111111111111111111111';
// Synthetic wrapper identity/receipt variants test parser boundaries only; no
// deployed wrapper behaviour or mainnet incident is claimed.
const WRAPPER='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
function nested(){
 const tx=structuredClone(original),outer=tx.transaction.message.instructions[2];
 const children=tx.meta.innerInstructions.find(group=>group.index===2).instructions;
 outer.stackHeight=2;for(const child of children)child.stackHeight++;
 tx.transaction.message.instructions=[{programId:WRAPPER,accounts:[],data:'1',stackHeight:1}];
 tx.meta.innerInstructions=[{index:0,instructions:[outer,...children]}];
 const start=tx.meta.logMessages.indexOf(`Program ${PUMP_PROGRAM_ID} invoke [1]`);
 let end=start,depth=0;for(;end<tx.meta.logMessages.length;end++){
  const line=tx.meta.logMessages[end];if(/^Program \S+ invoke \[[1-5]\]$/.test(line))depth++;
  else if(/^Program \S+ success$/.test(line))depth--;
  if(depth===0)break;
 }
 tx.meta.logMessages=[`Program ${WRAPPER} invoke [1]`,...tx.meta.logMessages.slice(start,end+1).map(line=>line.replace(/ invoke \[([1-5])\]$/,(_,depth)=>` invoke [${Number(depth)+1}]`)),`Program ${WRAPPER} success`];
 return tx;
}
function caughtFailure(){
 const tx=structuredClone(original),pump=tx.transaction.message.instructions[2];pump.stackHeight=2;
 const children=tx.meta.innerInstructions.find(group=>group.index===2).instructions;
 const birth=children.find(ix=>ix.programId===SYSTEM&&ix.parsed?.type==='createAccount'&&ix.parsed.info?.newAccount===mint);
 const init=children.find(ix=>ix.parsed?.type==='initializeMint2'&&ix.parsed.info?.mint===mint);
 birth.stackHeight=1;init.stackHeight=1;
 tx.transaction.message.instructions=[{programId:WRAPPER,accounts:[],data:'1',stackHeight:1},birth,init];
 tx.meta.innerInstructions=[{index:0,instructions:[pump]}];
 tx.meta.logMessages=[`Program ${WRAPPER} invoke [1]`,`Program ${PUMP_PROGRAM_ID} invoke [2]`,`Program ${PUMP_PROGRAM_ID} failed: custom program error: 0x1`,`Program ${WRAPPER} success`,`Program ${SYSTEM} invoke [1]`,`Program ${SYSTEM} success`,`Program ${init.programId} invoke [1]`,`Program ${init.programId} success`];
 return tx;
}
const general=tx=>verifyLaunchpadCreation({mint,signature:tx.transaction.signatures[0],transaction:tx,decoders:pumpFunDecoders});
test('complete successful nested Pump trace preserves the decoded protocol role',()=>{
 const tx=nested();assert.ok(verifyBoundedCreatorOrigin(tx,mint));assert.equal(general(tx).status,'VERIFIED');
});
test('caught failed inner Pump creation cannot borrow independent later mint birth',()=>{
 const tx=caughtFailure();assert.equal(tx.meta.err,null);assert.equal(verifyBoundedCreatorOrigin(tx,mint),null);
 assert.equal(general(tx).status,'UNRESOLVED');assert.equal(diagnoseBoundedCreatorOrigin(tx,mint).status,'unresolved');
});
for(const [name,mutate]of[
 ['missing logs',tx=>delete tx.meta.logMessages],
 ['spoofed program log text',tx=>tx.meta.logMessages=tx.meta.logMessages.map(line=>'Program log: '+line)],
 ['truncated trace',tx=>tx.meta.logMessages.push('Log truncated')],
 ['missing outer completion',tx=>tx.meta.logMessages.pop()],
 ['wrong stack height',tx=>tx.meta.innerInstructions[0].instructions[0].stackHeight=3],
 ['duplicate inner groups',tx=>tx.meta.innerInstructions.push(structuredClone(tx.meta.innerInstructions[0]))],
])test('inner Pump attribution rejects '+name,()=>{
 const tx=nested();mutate(tx);assert.equal(verifyBoundedCreatorOrigin(tx,mint),null);assert.equal(general(tx).status,'UNRESOLVED');
});
test('outer Pump success remains supported when historical logs were stripped',()=>{
 const tx=structuredClone(original);tx.meta.logMessages=[];
 assert.ok(verifyBoundedCreatorOrigin(tx,mint));assert.equal(general(tx).status,'VERIFIED');
});
test('nested origin cache preserves necessary invocation proof within existing receipt bounds',()=>{
 const tx=nested(),proof=verifyBoundedCreatorOrigin(tx,mint),signature=tx.transaction.signatures[0];
 const cache=cacheCreatorTransactions(new Map([[signature,tx]]),mint,signature);
 assert.equal(cache.length,1);assert.ok(Buffer.byteLength(JSON.stringify(cache[0]))<=24000);
 assert.ok(cache[0].meta.logMessages.length);assert.ok(cache[0].meta.logMessages.every(line=>/^Program \S+ (invoke|success)/.test(line)));
 assert.deepEqual(verifyBoundedCreatorOrigin(JSON.parse(JSON.stringify(cache[0])),mint),proof);
});
test('failed inner creation cannot become a retained or public shared creator fact',()=>{
 const now=Date.now(),claimed=verifyBoundedCreatorOrigin(original,mint),tx=caughtFailure();
 const observation={version:1,mint,status:'investigation_completed',observedAt:new Date(now).toISOString(),historicalEvidenceProvenance:{source:'admitted_finalized_rpc',decoderVersion:'creator-token-history-v2-balance-mint-binding',immutableReceiptsRevalidated:true},creator:{status:'evidence_available',creator:claimed.creator,attribution:claimed},transactionCache:[tx]};
 assert.equal(produceCreatorOriginRoleFact(observation,{mint,now}),null);
 assert.equal(publicTokenObservation(observation,now).creatorOriginRoleFact,undefined);
});
