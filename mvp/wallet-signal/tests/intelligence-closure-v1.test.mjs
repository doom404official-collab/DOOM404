import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {PublicKey,Keypair} from '@solana/web3.js';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {verifyCreatorDirectMovement} from '../lib/creatorDirectMovement.mjs';
import {summarizeCreatorAcquisitionLedger} from '../lib/creatorAcquisitionLedger.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {PUMP_PROGRAM_ID} from '../lib/pumpFunCreation.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',T22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SYSTEM='11111111111111111111111111111111';
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',wallet=Keypair.generate().publicKey.toBase58(),unknown=PublicKey.findProgramAddressSync([Buffer.from('unknown')],new PublicKey(PUMP_PROGRAM_ID))[0].toBase58();
const account=(pubkey,owner,amount,state='initialized')=>({pubkey,account:{owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner,state,tokenAmount:{amount}}}}}});
test('unknown PDA allocation remains visible and never becomes harmless infrastructure',()=>{const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[account('a',unknown,'490')],ownerAccounts:new Map([[unknown,{owner:PUMP_PROGRAM_ID,executable:false}]])});assert.equal(r.allocations[0].classification,'program_controlled_account');assert.equal(r.allocations[0].infrastructureVerified,false);assert.equal(r.unclassifiedSharePct,49);assert.equal(r.wallets.length,0);});
test('wallet aggregation preserves unknown custody and release scope',()=>{const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[account('a',wallet,'100'),account('b',wallet,'200')],ownerAccounts:new Map([[wallet,null]])});assert.deepEqual(r.wallets,[{wallet,amountRaw:'300'}]);assert.equal(r.allocations[0].beneficialOwnershipVerified,false);assert.equal(r.allocations[0].classification,'ordinary_wallet_account');});
test('frozen allocation remains visible outside freely transferable sample',()=>{const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[account('a',wallet,'490','frozen')],ownerAccounts:new Map([[wallet,null]])});assert.equal(r.restrictedSharePct,49);assert.equal(r.wallets.length,0);assert.equal(r.allocations[0].releaseConditionsVerified,false);});
test('missing owner lookup is uncertainty, never zero allocation',()=>{const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[account('a',wallet,'490')]});assert.equal(r.unclassifiedSharePct,49);assert.equal(r.allocations[0].classification,'unclassified_allocation');});
test('only mint-bound bonding curve derivation establishes supported infrastructure role',()=>{const curve=PublicKey.findProgramAddressSync([Buffer.from('bonding-curve'),new PublicKey(mint).toBuffer()],new PublicKey(PUMP_PROGRAM_ID))[0].toBase58();const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[account('a',curve,'100')]});assert.equal(r.allocations[0].classification,'bonding_curve_account');assert.equal(r.allocations[0].withdrawalConditionsVerified,false);});
test('duplicate account cannot double count concentration',()=>{const a=account('a',wallet,'200');const r=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[a,a],ownerAccounts:new Map([[wallet,null]])});assert.equal(r.wallets[0].amountRaw,'200');assert.equal(r.unresolvedRecords,1);});
const movement=(program=TOKEN)=>{const row=(accountIndex,owner,amount)=>({accountIndex,owner,mint,programId:program,uiTokenAmount:{amount,decimals:9}});return {version:0,slot:1,blockTime:1,transaction:{signatures:['sig'],message:{accountKeys:[{pubkey:'src'},{pubkey:'dst'},{pubkey:'sender',signer:true}],instructions:[{programId:program,parsed:{type:'transferChecked',info:{source:'src',destination:'dst',mint,authority:'sender',tokenAmount:{amount:'7',decimals:9}}}}]}},meta:{err:null,innerInstructions:[],preTokenBalances:[row(0,'sender','20'),row(1,wallet,'3')],postTokenBalances:[row(0,'sender','13'),row(1,wallet,'10')]}};};
for(const program of [TOKEN,T22])test('exact direct receipt supports '+program,()=>{const e=verifyCreatorDirectMovement({mint,creator:wallet,signature:'sig',transaction:movement(program)});assert.equal(e.type,'EXTERNAL_RECEIPT');assert.equal(e.purchaseVerified,false);});
for(const [label,change] of [['fee shortfall',tx=>tx.meta.postTokenBalances[1].uiTokenAmount.amount='9'],['swap CPI',tx=>tx.transaction.message.instructions.push({programId:PUMP_PROGRAM_ID})],['missing signer',tx=>tx.transaction.message.accountKeys[2].signer=false],['wrong owner',tx=>tx.meta.postTokenBalances[1].owner='other']])test('direct movement rejects '+label,()=>{const tx=movement();change(tx);assert.equal(verifyCreatorDirectMovement({mint,creator:wallet,signature:'sig',transaction:tx}),null);});
test('direct mint receipt is neither a purchase nor a launch allocation; duplicate instruction is counted once',()=>{const tx=movement(),destination=Keypair.generate().publicKey.toBase58(),authority=Keypair.generate().publicKey.toBase58();tx.transaction.message.accountKeys[1].pubkey=destination;tx.transaction.message.accountKeys[2].pubkey=authority;tx.transaction.message.instructions[0].parsed={type:'mintTo',info:{account:destination,mint,mintAuthority:authority,amount:'7'}};tx.meta.preTokenBalances.shift();tx.meta.postTokenBalances.shift();const e=verifyCreatorDirectMovement({mint,creator:wallet,signature:'sig',transaction:tx});assert.equal(e.type,'DIRECT_MINT_RECEIPT');const r=summarizeCreatorAcquisitionLedger({mint,creator:wallet,events:[e,e]});assert.equal(r.directMintReceivedRaw,'7');assert.equal(r.totalAcquiredRaw,'7');assert.equal(r.purchasedRaw,'0');assert.equal(r.launchRaw,'0');assert.equal(r.acceptedCount,1);assert.equal(r.historyComplete,false);});
const launch=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
// Synthetic receipt transformation only: preserve every original outer index,
// remap the creation subtree's stack heights and runtime invocation frames.
// This is not an independent capture or a deployed-wrapper behaviour claim.
function nestedPumpCreationReceipt(){
 const tx=structuredClone(launch),message=tx.transaction.message;
 const parent=message.instructions.findIndex(i=>i.programId===PUMP_PROGRAM_ID),creation=message.instructions[parent];
 const group=tx.meta.innerInstructions.find(g=>g.index===parent),wrapper='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
 assert.ok(parent>=0&&group);
 message.instructions[parent]={programId:wrapper,accounts:creation.accounts,data:'1',stackHeight:1};
 creation.stackHeight=2;
 group.instructions=[creation,...group.instructions.map(ix=>({...ix,stackHeight:ix.stackHeight+1}))];
 if(!message.accountKeys.some(k=>k.pubkey===wrapper)){
  message.accountKeys.push({pubkey:wrapper,signer:false,writable:false,source:'transaction'});
  tx.meta.preBalances.push(1);tx.meta.postBalances.push(1);
 }
 const logs=tx.meta.logMessages,start=logs.indexOf(`Program ${PUMP_PROGRAM_ID} invoke [1]`);
 assert.ok(start>=0);let end=start,depth=0;
 for(;end<logs.length;end++){
  if(/^Program \S+ invoke \[[1-5]\]$/.test(logs[end]))depth++;
  else if(/^Program \S+ success$/.test(logs[end]))depth--;
  if(depth===0)break;
 }
 assert.ok(end<logs.length&&depth===0);
 const nested=logs.slice(start,end+1).map(line=>line.replace(/ invoke \[([1-5])\]$/,(_,n)=>` invoke [${Number(n)+1}]`));
 tx.meta.logMessages=[...logs.slice(0,start),`Program ${wrapper} invoke [1]`,...nested,`Program ${wrapper} success`,...logs.slice(end+1)];
 return tx;
}
test('supported nested Pump creation is inspected with transaction-local birth and signer checks',()=>{
 const original=verifyBoundedCreatorOrigin(launch,mint),proof=verifyBoundedCreatorOrigin(nestedPumpCreationReceipt(),mint);
 assert.ok(proof);assert.equal(proof.creator,original.creator);assert.equal(proof.creationUser,original.creationUser);assert.equal(proof.creationSignature,original.creationSignature);assert.equal(proof.role,'protocol_assigned_creator');
});
test('malformed synthetic nested Pump coordinates remain rejected',()=>{const tx=structuredClone(launch),ix=tx.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID);tx.transaction.message.instructions=tx.transaction.message.instructions.filter(i=>i!==ix);tx.transaction.message.instructions.push({programId:'wrapper',accounts:[]});tx.meta.innerInstructions.push({index:tx.transaction.message.instructions.length-1,instructions:[ix]});assert.equal(verifyBoundedCreatorOrigin(tx,mint),null);});
test('conflicting supported creator proofs clear attribution and cannot leave first proof accepted',async()=>{const altered=structuredClone(launch),old=verifyBoundedCreatorOrigin(launch,mint).creator;const ix=altered.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID);const {decodeBase58Bytes,encodeBase58Bytes}=await import('../lib/pumpFunCreation.mjs');const bytes=Buffer.from(decodeBase58Bytes(ix.data));const oldBytes=new PublicKey(old).toBuffer(),offset=bytes.indexOf(oldBytes);assert.ok(offset>=0);new PublicKey(wallet).toBuffer().copy(bytes,offset);ix.data=encodeBase58Bytes(bytes);assert.ok(verifyBoundedCreatorOrigin(altered,mint));const r=await investigateToken({mint,rpc:async method=>method==='getTransactionsForAddress'?{data:[launch,altered]}:{value:[]}});assert.equal(r.creator.status,'attribution_conflict');assert.equal(r.creator.creator,undefined);assert.equal(r.creatorInvestigation.terminalReason,'conflicting_evidence');assert.ok(r.execution.requests<=18);});
test('positive holdings with no recovered acquisitions target the current token account within 18 reads',async()=>{
 const tx=structuredClone(launch),creator=verifyBoundedCreatorOrigin(tx,mint).creator;
 tx.meta.postTokenBalances=tx.meta.postTokenBalances.filter(b=>b.owner!==creator);
 const tokenAccount=Keypair.generate().publicKey.toBase58(),calls=[];
 const a=account(tokenAccount,creator,'100').account;
 const r=await investigateToken({mint,rpc:async(method,params)=>{calls.push([method,params]);
  if(method==='getTransactionsForAddress')return {data:params[0]===mint?[tx]:[],paginationKey:params[0]===mint?null:'remaining'};
  if(method==='getTokenLargestAccounts')return {context:{slot:1},value:[{address:tokenAccount}]};
  if(method==='getMultipleAccounts')return params[0][0]===mint?{context:{slot:1},value:[{owner:TOKEN,executable:false,data:{parsed:{type:'mint',info:{isInitialized:true,supply:'1000000',decimals:6}}}},a]}:{context:{slot:1},value:[null]};
  if(method==='getSignaturesForAddress')return [];
  if(method==='getTokenAccountsByOwner')return {context:{slot:1},value:[{pubkey:tokenAccount,account:a}]};
  throw Error('unexpected');
 }});
 assert.equal(r.adaptiveCreator.targetAddress,tokenAccount);assert.equal(r.adaptiveCreator.paginationRemaining,true);assert.equal(r.adaptiveCreator.currentWallet.rawBalance,'100');assert.equal(r.creator.behaviourV2.historyComplete,false);assert.ok(calls.length<=18);assert.equal(r.adaptiveCreator.additionalRequests,3);assert.equal(r.adaptiveCreator.continuationStatus,'targeted_history_unavailable');
});
test('canonical score and chart select the same valid quote metric',async()=>{
 const {canonicalQuote}=await import('../lib/riskCalibrationV1.mjs');const {practicalAssessmentV2}=await import('../lib/practicalScoringV2.mjs');const {replay}=await import('./fixtures/ui-assessment-replay.mjs');const r=replay();for(const q of r.currentLiquidity.referenceQuotes){q.impactIncludingFeesPct=NaN;q.quoteRecoveryShortfallPct=6;}
 const a=practicalAssessmentV2(r);assert.equal(canonicalQuote(a.scores.liquidity_quality_safety.metrics.quotes[1]).value,6);assert.equal(a.scores.liquidity_quality_safety.components[0].riskPoints,50);
});
test('live allocation subset replays do not publish creator or liquidity conclusions',()=>{const data=JSON.parse(fs.readFileSync(new URL('../docs/intelligence-closure-live-matrix.json',import.meta.url)));assert.equal(data.rows.length,15);assert.equal(new Set(data.rows.map(r=>r.mint)).size,15);for(const r of data.rows){assert.equal(r.overallRiskScore,null);assert.equal(r.attributeScores.creator_intelligence.coveragePct,0);assert.equal(r.attributeScores.liquidity_quality_safety.coveragePct,0);}const ansem=data.rows.find(r=>r.name==='ANSEM');assert.ok(ansem.criticalAndHighFindings.some(f=>f.id==='largest_holder_concentration'&&f.severity==='critical'));const trump=data.rows.find(r=>r.name==='TRUMP');assert.ok(trump.criticalAndHighFindings.some(f=>f.id.startsWith('unclassified_allocation_')&&f.unresolved===true));});
test('extreme unresolved allocation is prominent but never styled as a verified critical finding',async()=>{const {traderFindings}=await import('../lib/traderRiskExplanations.mjs');const {findingPresentation}=await import('../lib/riskCalibrationV1.mjs');const {practicalAssessmentV2}=await import('../lib/practicalScoringV2.mjs');const data=JSON.parse(fs.readFileSync(new URL('../docs/intelligence-closure-live-matrix.json',import.meta.url))),trump=data.rows.find(r=>r.name==='TRUMP'),findings=traderFindings(practicalAssessmentV2(trump.input),'overall');assert.equal(findings[0].unresolved,true);assert.equal(findings[0].materialAllocation,true);assert.equal(findingPresentation(findings[0]).color,'#808080');assert.notEqual(findingPresentation(findings[0]).severity,'critical');});
