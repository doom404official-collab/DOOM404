import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {verifyJupiterLockCreatorMovements as verify,projectJupiterLockHistoricalAllocations as project,JUPITER_LOCK_PROGRAM as LOCK} from '../lib/jupiterLockCreatorMovement.mjs';
import {summarizeCreatorAcquisitionLedger as ledger} from '../lib/creatorAcquisitionLedger.mjs';
import {reconcileCreatorHistoryWindow as accounting} from '../lib/creatorHistoryAccountingV1.mjs';
const key=n=>new PublicKey(createHash('sha256').update(n).digest()).toBase58(),mint=key('unrelated mint'),creator=key('sender'),recipient=key('distinct recipient'),base=key('base'),TOKEN='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SYSTEM='11111111111111111111111111111111',ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',MEMO='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
const pda=(seeds,p=LOCK)=>PublicKey.findProgramAddressSync(seeds,new PublicKey(p))[0].toBase58(),escrow=pda([Buffer.from('escrow'),new PublicKey(base).toBuffer()]),ea=pda([Buffer.from('__event_authority')]),et=pda([escrow,TOKEN,mint].map(k=>new PublicKey(k).toBuffer()),ATA),ut=key('sender token');
const enc=b=>bs58.encode(b),pk=k=>new PublicKey(k).toBuffer(),sig=enc(Buffer.alloc(64,19));
const parsed=(programId,type,info)=>({programId,parsed:{type,info},stackHeight:2});
function fixture(deposit=true){
 const b=Buffer.alloc(deposit?63:21);Buffer.from(deposit?'b59b68b7b680232f':'e5572ea2159de772','hex').copy(b);if(deposit){[900n,1000n,60n,100n,50n,2n].forEach((n,j)=>b.writeBigUInt64LE(n,8+j*8));b[56]=2;b[57]=1;b[58]=1;}else {b.writeBigUInt64LE(200n,8);b[16]=1;}
 const event=Buffer.alloc(deposit?130:64);Buffer.from('e445a52e51cb9a1d','hex').copy(event);Buffer.from(deposit?'f8de593daad08375':'ab9001bd78c8260b','hex').copy(event,8);if(deposit){b.subarray(8,58).copy(event,16);pk(recipient).copy(event,66);pk(escrow).copy(event,98);}else{event.writeBigUInt64LE(200n,16);event.writeBigUInt64LE(1100n,24);pk(escrow).copy(event,32);}
 const accounts=deposit?[base,escrow,mint,et,creator,ut,recipient,TOKEN,SYSTEM,ea,LOCK]:[escrow,mint,et,creator,ut,MEMO,TOKEN,ea,LOCK];
 const movement=parsed(TOKEN,'transferChecked',{source:deposit?ut:et,destination:deposit?et:ut,mint,authority:deposit?creator:escrow,tokenAmount:{amount:'200',decimals:6}});
 const self={programId:LOCK,accounts:[ea],data:enc(event),stackHeight:2};
 const tx={version:1,slot:100,blockTime:1100,transaction:{signatures:[sig],message:{accountKeys:[creator,base,mint,escrow,et,ut,recipient].map(pubkey=>({pubkey,signer:[creator,base].includes(pubkey)})),instructions:deposit?[parsed(ATA,'create',{mint,source:creator,wallet:escrow,account:et,tokenProgram:TOKEN,systemProgram:SYSTEM}),{programId:LOCK,accounts,data:enc(b)}]:[{programId:LOCK,accounts,data:enc(b)}]}},meta:{err:null,innerInstructions:deposit?[{index:0,instructions:[parsed(TOKEN,'initializeAccount3',{account:et,owner:escrow,mint})]},{index:1,instructions:[parsed(SYSTEM,'createAccount',{source:creator,newAccount:escrow,owner:LOCK,space:296}),movement,self]}]:[{index:0,instructions:[movement,self]}],preTokenBalances:[{accountIndex:5,mint,owner:creator,programId:TOKEN,uiTokenAmount:{amount:deposit?'1000':'800',decimals:6}},...(!deposit?[{accountIndex:4,mint,owner:escrow,programId:TOKEN,uiTokenAmount:{amount:'200',decimals:6}}]:[])],postTokenBalances:[{accountIndex:5,mint,owner:creator,programId:TOKEN,uiTokenAmount:{amount:deposit?'800':'1000',decimals:6}},{accountIndex:4,mint,owner:escrow,programId:TOKEN,uiTokenAmount:{amount:deposit?'200':'0',decimals:6}}]}};
 return tx;
}
const run=tx=>verify({mint,creator,transaction:tx});
test('unrelated synthetic Token2022 deposit binds distinct recipient and historical rights',()=>{const r=run(fixture());assert.equal(r.verified,true);assert.equal(r.events[0].type,'ESCROW_DEPOSIT');assert.equal(r.events[0].escrowRecipientAtCreation,recipient);assert.equal(r.events[0].historicalSchedule.cancelMode,1);assert.equal(r.currentStateVerified,false);});
test('unrelated synthetic claim is withdrawal, never acquisition reward or sale',()=>{const r=run(fixture(false));assert.equal(r.verified,true);assert.equal(r.events[0].type,'ESCROW_WITHDRAWAL');});
const mutations={
 'wrong escrow PDA':t=>t.transaction.message.instructions[1].accounts[1]=key('wrong'),
 'wrong ATA':t=>t.transaction.message.instructions[1].accounts[3]=key('wrong'),
 'wrong event authority':t=>t.transaction.message.instructions[1].accounts[9]=key('wrong'),
 'unsigned base':t=>t.transaction.message.accountKeys[1].signer=false,
 'unsigned sender':t=>t.transaction.message.accountKeys[0].signer=false,
 'recipient confused with sender':t=>t.transaction.message.instructions[1].accounts[4]=recipient,
 'unsupported remaining accounts':t=>{const b=Buffer.from(bs58.decode(t.transaction.message.instructions[1].data));b.writeUInt32LE(1,59);t.transaction.message.instructions[1].data=enc(b);},
 'schedule amount mismatch':t=>{const b=Buffer.from(bs58.decode(t.transaction.message.instructions[1].data));b.writeBigUInt64LE(101n,32);t.transaction.message.instructions[1].data=enc(b);},
 'event raw mismatch':t=>{const b=Buffer.from(bs58.decode(t.meta.innerInstructions[1].instructions[2].data));b[16]^=1;t.meta.innerInstructions[1].instructions[2].data=enc(b);},
 'wrong birth owner':t=>t.meta.innerInstructions[1].instructions[0].parsed.info.owner=SYSTEM,
 'wrong birth size':t=>t.meta.innerInstructions[1].instructions[0].parsed.info.space=304,
 'missing token birth':t=>t.meta.innerInstructions[0].instructions=[],
 'wrong transfer authority':t=>t.meta.innerInstructions[1].instructions[1].parsed.info.authority=recipient,
 'wrong destination owner':t=>t.meta.postTokenBalances[1].owner=creator,
 'short destination delta':t=>t.meta.postTokenBalances[1].uiTokenAmount.amount='199',
 'extra creator token delta':t=>t.meta.postTokenBalances.push({...t.meta.postTokenBalances[0],accountIndex:6,uiTokenAmount:{amount:'1',decimals:6}}),
 'duplicate inner group':t=>t.meta.innerInstructions.push(t.meta.innerInstructions[1]),
 'extra token movement':t=>t.meta.innerInstructions[0].instructions.push(parsed(TOKEN,'burn',{mint,amount:'1'})),
 'unknown outer program':t=>t.transaction.message.instructions[0].programId=key('unknown'),
 'failed transaction':t=>t.meta.err={InstructionError:[1,'InvalidArgument']},
};
for(const [name,mutate]of Object.entries(mutations))test('fails closed: '+name,()=>{const t=fixture();mutate(t);assert.equal(run(t).verified,false);});
test('claim event time and amount independently bound',()=>{for(const offset of [16,24]){const t=fixture(false),i=t.meta.innerInstructions[0].instructions[1],b=Buffer.from(bs58.decode(i.data));b[offset]^=1;i.data=enc(b);assert.equal(run(t).verified,false);}});
test('deduplicated escrow projection never claims net historical amount is current',()=>{const a=run(fixture()).events[0],b={...run(fixture(false)).events[0],signature:enc(Buffer.alloc(64,21))};const rows=project({mint,creator,events:[a,a,b]});assert.equal(rows.length,1);assert.equal(rows[0].historicalDepositedRaw,'200');assert.equal(rows[0].observedWithdrawnRaw,'200');assert.equal(rows[0].currentBalanceRaw,null);assert.equal(rows[0].remainingBalanceVerified,false);});
test('ledger keeps escrow flows distinct; claim does not increase acquired baseline',()=>{const a=run(fixture()).events[0],b={...run(fixture(false)).events[0],signature:enc(Buffer.alloc(64,21))};const l=ledger({mint,creator,events:[a,a,b]});assert.equal(l.acceptedCount,2);assert.equal(l.escrowDepositedRaw,'200');assert.equal(l.escrowWithdrawnRaw,'200');assert.equal(l.totalAcquiredRaw,'0');assert.equal(l.externalTransferredOutRaw,'0');assert.equal(l.reconciledRemainingRaw,'0');const r=accounting({mint,creator,events:[a,a,b],openingBalanceRaw:'1000',openingVerified:true,closingBalanceRaw:'1000',closingVerified:true});assert.equal(r.unexplainedDifferenceRaw,'0');assert.equal(r.verifiedInflowsRaw,'200');assert.equal(r.verifiedOutflowsRaw,'200');});
test('unverified escrow flags cannot enter accounting',()=>{const e=run(fixture()).events[0];delete e.escrowInstructionVerified;const l=ledger({mint,creator,events:[e]});assert.equal(l.acceptedCount,0);assert.equal(l.rejected[0].detail,'ESCROW_INSTRUCTION_VERIFICATION_MISSING');});

// Worker integration uses an existing public protocol genesis plus synthetic
// unrelated escrow receipts. It proves pipeline/retention, not live lock facts.
import fs from 'node:fs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
test('normal worker cold discovery and warm raw-cache eviction retain distinct escrow events and one allocation',async()=>{
 let origin=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/ansem-origin.json',import.meta.url))).response;if(origin?.content?.[0]?.text)origin=JSON.parse(origin.content[0].text);origin=origin.result||origin;
 const targetMint='9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump',targetCreator=verifyBoundedCreatorOrigin(origin,targetMint).creator;
 const newEt=pda([escrow,TOKEN,targetMint].map(k=>new PublicKey(k).toBuffer()),ATA),replace=t=>JSON.parse(JSON.stringify(t).replaceAll(mint,targetMint).replaceAll(creator,targetCreator).replaceAll(et,newEt));
 const deposit=replace(fixture()),claim=replace(fixture(false));deposit.slot=origin.slot+1;claim.slot=origin.slot+2;deposit.blockTime=origin.blockTime+1;claim.blockTime=origin.blockTime+2;claim.transaction.signatures[0]=enc(Buffer.alloc(64,21));
 // Claim event timestamp follows the synthetic receipt's historical timestamp.
 const e=Buffer.from(bs58.decode(claim.meta.innerInstructions[0].instructions[1].data));e.writeBigUInt64LE(BigInt(claim.blockTime),24);claim.meta.innerInstructions[0].instructions[1].data=enc(e);
 const now=()=>Date.parse('2026-11-29T04:00:00Z'),slot=origin.slot+1000;
 const account={executable:false,owner:TOKEN,data:{parsed:{type:'account',info:{mint:targetMint,owner:targetCreator,state:'initialized',tokenAmount:{amount:'1000',decimals:6}}}}};
 let warm=false;const rpc=async(method,p)=>{
  if(method==='getTransactionsForAddress')return {data:p[0]===targetMint?[origin]:warm?[]:[deposit,claim],paginationToken:null};
  if(method==='getTokenLargestAccounts')return {context:{slot},value:[]};
  if(method==='getTokenAccountsByOwner')return {context:{slot},value:[{pubkey:ut,account}]};
  throw Error('Unexpected '+method);
 };
 const cold=await investigateToken({mint:targetMint,rpc,now});assert.deepEqual(cold.creator.events.filter(e=>e.protocol==='JupiterLock').map(e=>e.type).sort(),['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL']);assert.equal(cold.jupiterLockAllocations.length,1);assert.equal(cold.jupiterLockAllocations[0].historicalDepositedRaw,'200');assert.equal(cold.jupiterLockAllocations[0].observedWithdrawnRaw,'200');
 assert.ok(cold.creator.events.filter(e=>e.protocol==='JupiterLock').every(e=>e.evidenceProvenance?.transactionSignature===e.signature&&e.evidenceProvenance?.amountRaw==='200'));
 warm=true;const previous={...cold,transactionCache:[origin]};const next=await investigateToken({mint:targetMint,rpc,now,previousObservation:previous});assert.equal(next.creator.events.filter(e=>e.protocol==='JupiterLock').length,2);assert.equal(next.jupiterLockAllocations.length,1);assert.equal(next.jupiterLockAllocations[0].currentBalanceRaw,null);assert.equal(next.jupiterLockAllocations[0].historicalDepositedRaw,'200');assert.equal(next.jupiterLockAllocations[0].observedWithdrawnRaw,'200');assert.ok(next.execution.requests<=18);
});
