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
  if(method==='getMultipleAccounts')return {context:{slot},value:p[0].map(()=>null)};
  if(method==='getTokenLargestAccounts')return {context:{slot},value:[]};
  if(method==='getTokenAccountsByOwner')return {context:{slot},value:[{pubkey:ut,account}]};
  throw Error('Unexpected '+method);
 };
 const cold=await investigateToken({mint:targetMint,rpc,now});assert.deepEqual(cold.creator.events.filter(e=>e.protocol==='JupiterLock').map(e=>e.type).sort(),['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL']);assert.equal(cold.jupiterLockAllocations.length,1);assert.equal(cold.jupiterLockAllocations[0].historicalDepositedRaw,'200');assert.equal(cold.jupiterLockAllocations[0].observedWithdrawnRaw,'200');
 assert.ok(cold.creator.events.filter(e=>e.protocol==='JupiterLock').every(e=>e.evidenceProvenance?.transactionSignature===e.signature&&e.evidenceProvenance?.amountRaw==='200'));
 warm=true;const previous={...cold,transactionCache:[origin]};const next=await investigateToken({mint:targetMint,rpc,now,previousObservation:previous});assert.equal(next.creator.events.filter(e=>e.protocol==='JupiterLock').length,2);assert.equal(next.jupiterLockAllocations.length,1);assert.equal(next.jupiterLockAllocations[0].currentBalanceRaw,null);assert.equal(next.jupiterLockAllocations[0].historicalDepositedRaw,'200');assert.equal(next.jupiterLockAllocations[0].observedWithdrawnRaw,'200');assert.ok(next.execution.requests<=18);
});
import {verifyJupiterLockCurrentAllocation as verifyCurrent,verifyJupiterLockUpgradeHeader as verifyHeader,refreshJupiterLockAllocations as refresh} from '../lib/jupiterLockAllocationControls.mjs';
const LOADER='BPFLoaderUpgradeab1e11111111111111111111111';
function currentFixture(){
 const target=project({mint,creator,events:run(fixture()).events})[0],b=Buffer.alloc(296),t=Buffer.alloc(170),m=Buffer.alloc(166);
 createHash('sha256').update('account:VestingEscrow').digest().subarray(0,8).copy(b);pk(recipient).copy(b,8);pk(mint).copy(b,40);pk(creator).copy(b,72);pk(base).copy(b,104);b[136]=PublicKey.findProgramAddressSync([Buffer.from('escrow'),pk(base)],new PublicKey(LOCK))[1];b[137]=2;b[138]=1;b[139]=1;[1000n,60n,100n,50n,2n,0n,900n,0n].forEach((n,j)=>b.writeBigUInt64LE(n,144+j*8));
 pk(mint).copy(t,0);pk(escrow).copy(t,32);t.writeBigUInt64LE(200n,64);t[108]=1;t[165]=2;t.writeUInt16LE(7,166);m.writeBigUInt64LE(10000n,36);m[44]=6;m[45]=1;m[165]=1;
 const account=(owner,data)=>({executable:false,owner,space:data.length,data:[data.toString('base64'),'base64']}),args={target,escrowAccount:account(LOCK,b),tokenAccount:account(TOKEN,t),mintAccount:account(TOKEN,m),slot:100,observedAt:'2026-11-29T04:00:00.000Z',now:Date.parse('2026-11-29T04:00:00.000Z')};
 const programDataAddress=pda([pk(LOCK)],LOADER),p=Buffer.alloc(36),d=Buffer.alloc(64);p.writeUInt32LE(2);pk(programDataAddress).copy(p,4);d.writeUInt32LE(3);d.writeBigUInt64LE(90n,4);d[12]=1;pk(key('upgrade admin')).copy(d,13);
 return {args,b,t,m,programAccount:{...account(LOADER,p),executable:true},programDataAddress,programDataAccount:{...account(LOADER,d),space:90000},slot:100,observedAt:args.observedAt};
}
test('current full IDL state binds PDA mint and same-slot supply denominator',()=>{const f=currentFixture(),r=verifyCurrent(f.args);assert.equal(r.amountRaw,'200');assert.equal(r.supplyRaw,'10000');assert.equal(r.supplySharePct,2);assert.equal(r.recipient,recipient);assert.equal(r.currentAccountStateVerified,true);assert.equal(r.programUpgradeAuthorityVerified,false);assert.equal(r.permanentLockVerified,false);});
for(const [name,change]of Object.entries({
 'stale observation':f=>f.args.now+=60001,
 'future observation':f=>f.args.now-=1,
 'wrong state owner':f=>f.args.escrowAccount.owner=SYSTEM,
 'wrong base':f=>f.args.target.creationProofs[0].base=key('wrong'),
 'wrong source schedule':f=>f.args.target.creationProofs[0].schedule.frequency='61',
 'unknown account extensions':f=>{f.t.writeUInt16LE(12,166);f.args.tokenAccount.data[0]=f.t.toString('base64');},
 'delegate present':f=>{f.t.writeUInt32LE(1,72);f.args.tokenAccount.data[0]=f.t.toString('base64');},
 'wrong token mint':f=>{pk(key('othermint')).copy(f.t,0);f.args.tokenAccount.data[0]=f.t.toString('base64');},
 'frozen account':f=>{f.t[108]=2;f.args.tokenAccount.data[0]=f.t.toString('base64');},
 'wrong token flag':f=>{f.b[139]=0;f.args.escrowAccount.data[0]=f.b.toString('base64');},
 'claimed above allocation':f=>{f.b.writeBigUInt64LE(201n,184);f.args.escrowAccount.data[0]=f.b.toString('base64');},
 'wrong mint decimals':f=>{f.m[44]=9;f.args.mintAccount.data[0]=f.m.toString('base64');},
 'zero supply':f=>{f.m.writeBigUInt64LE(0n,36);f.args.mintAccount.data[0]=f.m.toString('base64');},
}))test('current controls fail closed: '+name,()=>{const f=currentFixture();change(f);assert.equal(verifyCurrent(f.args),null);});
test('loader header binds exact programdata pointer, parsed authority has no identity or permanent lock claim',()=>{const f=currentFixture(),r=verifyHeader(f);assert.equal(r.upgradeAuthority,key('upgrade admin'));assert.equal(r.programUpgradeAuthorityVerified,true);assert.equal(r.permanentLockVerified,false);assert.equal(r.deployedCodeAudited,false);f.programDataAddress=key('wrong');assert.equal(verifyHeader(f),null);});
test('normal refresh uses one allocation batch and one separately bound 64byte header within original budget',async()=>{const f=currentFixture(),calls=[],read=async(method,params)=>{calls.push({method,params});if(method==='getMultipleAccounts'){assert.deepEqual(params[0],[escrow,et,mint,LOCK]);return {context:{slot:100},value:[f.args.escrowAccount,f.args.tokenAccount,f.args.mintAccount,f.programAccount]};}assert.equal(method,'getAccountInfo');assert.equal(params[0],f.programDataAddress);assert.deepEqual(params[1].dataSlice,{offset:0,length:64});return {context:{slot:101},value:f.programDataAccount};};const rows=await refresh({allocations:[f.args.target],read,now:()=>f.args.now,minContextSlot:99,remainingRequests:2});assert.equal(calls.length,2);assert.equal(rows[0].currentBalanceRaw,'200');assert.equal(rows[0].currentStateVerified,true);assert.equal(rows[0].upgradeControl.slot,101);assert.equal(rows[0].currentObservation.slot,100);assert.equal(rows[0].programUpgradeAuthorityVerified,true);});
test('zero refresh budget clears stale dynamic fields while retaining historical allocation proof',async()=>{const f=currentFixture();let calls=0;const rows=await refresh({allocations:[{...f.args.target,currentBalanceRaw:'999',currentStateVerified:true,currentObservation:{amountRaw:'999'},upgradeControl:{upgradeAuthority:creator}}],read:async()=>{calls++;},remainingRequests:0});assert.equal(calls,0);assert.equal(rows[0].currentBalanceRaw,null);assert.equal(rows[0].currentObservation,undefined);assert.equal(rows[0].creationProofs.length,1);});
test('unverified current account and header preserve visible historical partial row',async()=>{const f=currentFixture();let calls=0;const rows=await refresh({allocations:[f.args.target],read:async()=>{calls++;throw Error('budget');},remainingRequests:2});assert.equal(calls,1);assert.equal(rows[0].currentStateVerified,false);assert.equal(rows[0].currentBalanceRaw,null);assert.equal(rows[0].creationProofs.length,1);});
test('known escrow refresh reserves two reads under full creator pagination and holder receipt pressure',async()=>{
 let origin=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/ansem-origin.json',import.meta.url))).response;if(origin?.content?.[0]?.text)origin=JSON.parse(origin.content[0].text);origin=origin.result||origin;
 const targetMint='9cRCn9rGT8V2imeM2BaKs13yhMEais3ruM3rPvTGpump',targetCreator=verifyBoundedCreatorOrigin(origin,targetMint).creator,newEt=pda([escrow,TOKEN,targetMint].map(k=>new PublicKey(k).toBuffer()),ATA),rebind=x=>JSON.parse(JSON.stringify(x).replaceAll(mint,targetMint).replaceAll(creator,targetCreator).replaceAll(et,newEt)),f=currentFixture(),slot=origin.slot+1000,now=()=>Date.parse('2026-11-29T04:00:00Z');
 const retained=rebind(run(fixture()).events[0]);retained.slot=origin.slot+1;retained.timestamp=origin.blockTime+1;retained.evidenceProvenance={slot:retained.slot};
 pk(targetMint).copy(f.b,40);pk(targetCreator).copy(f.b,72);pk(targetMint).copy(f.t,0);f.args.escrowAccount.data[0]=f.b.toString('base64');f.args.tokenAccount.data[0]=f.t.toString('base64');
 const mintAccount={executable:false,owner:TOKEN,data:{parsed:{type:'mint',info:{isInitialized:true,supply:'10000',decimals:6}}}},holders=[key('holder-a'),key('holder-b'),key('holder-c')],accounts=[key('holder-token-a'),key('holder-token-b'),key('holder-token-c')],account=(owner,amount)=>({executable:false,owner:TOKEN,data:{parsed:{type:'account',info:{mint:targetMint,owner,state:'initialized',tokenAmount:{amount,decimals:6}}}}}),system={executable:false,owner:SYSTEM,data:['','base64']};
 const tx=signature=>({version:0,slot,blockTime:origin.blockTime+10,transaction:{signatures:[signature],message:{accountKeys:[{pubkey:targetMint,signer:false}],instructions:[]}},meta:{err:null,preTokenBalances:[],postTokenBalances:[],innerInstructions:[]}});
 let pages=0,receipts=0,batches=0,headers=0;const rpc=async(method,p)=>{
  if(method==='getTokenLargestAccounts')return {context:{slot},value:accounts.map(address=>({address}))};
  if(method==='getMultipleAccounts'){
   if(p[1].encoding==='base64'&&p[0][0]===escrow){batches++;return {context:{slot},value:[f.args.escrowAccount,f.args.tokenAccount,f.args.mintAccount,f.programAccount]};}
   if(p[0][0]===targetMint)return {context:{slot},value:[mintAccount,...holders.map(w=>account(w,'100'))]};return {context:{slot},value:holders.map(()=>system)};
  }
  if(method==='getAccountInfo'){headers++;assert.deepEqual(p[1].dataSlice,{offset:0,length:64});return {context:{slot},value:f.programDataAccount};}
  if(method==='getSignaturesForAddress')return Array.from({length:6},(_,j)=>({signature:'holder-'+p[0]+'-'+j,err:null,blockTime:Math.floor(now()/1000)-1,slot}));
  if(method==='getTokenAccountsByOwner')return {context:{slot},value:[{pubkey:ut,account:account(targetCreator,'800')}]};
  if(method==='getTransactionsForAddress'){pages++;return {data:Array.from({length:12},(_,j)=>tx('history-'+pages+'-'+j)),paginationToken:'more-'+pages};}
  if(method==='getTransaction'){receipts++;return tx(p[0]);}throw Error(method);
 };
 const r=await investigateToken({mint:targetMint,rpc,now,previousObservation:{mint:targetMint,creator:{creator:targetCreator,events:[retained]},transactionCache:[origin]}});
 assert.equal(pages,3);assert.equal(batches,1);assert.equal(headers,1);assert.ok(receipts<=5);assert.ok(r.execution.requests<=18);assert.equal(r.jupiterLockAllocations[0].currentBalanceRaw,'200');assert.equal(r.jupiterLockAllocations[0].programUpgradeAuthorityVerified,true);assert.equal(r.jupiterLockControlInputs.length,2);assert.equal(r.creator.events.filter(e=>e.type==='ESCROW_DEPOSIT').length,1);
});
test('same strict protocol boundary supports unrelated classic SPL creation and current state',()=>{
 const classic='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',classicEt=pda([escrow,classic,mint].map(k=>pk(k)),ATA),tx=JSON.parse(JSON.stringify(fixture()).replaceAll(TOKEN,classic).replaceAll(et,classicEt));const movement=run(tx);assert.equal(movement.verified,true);assert.equal(movement.events[0].tokenProgram,classic);
 const f=currentFixture();f.args.target=project({mint,creator,events:movement.events})[0];f.b[139]=0;f.args.escrowAccount.data[0]=f.b.toString('base64');for(const [name,data]of [['tokenAccount',f.t.subarray(0,165)],['mintAccount',f.m.subarray(0,82)]])f.args[name]={owner:classic,executable:false,space:data.length,data:[data.toString('base64'),'base64']};assert.equal(verifyCurrent(f.args).amountRaw,'200');
});
