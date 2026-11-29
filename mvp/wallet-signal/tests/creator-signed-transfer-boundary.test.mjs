import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,Transaction,TransactionInstruction,PublicKey,SystemProgram,SYSVAR_RENT_PUBKEY,MessageV0,VersionedTransaction} from '@solana/web3.js';
import {encodeBase58Bytes,decodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {verifyCreatorSignedTransfer} from '../lib/creatorSignedTransferBoundary.mjs';
import {verifyCreatorDirectMovement} from '../lib/creatorDirectMovement.mjs';
const ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',SYSTEM='11111111111111111111111111111111',T22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
// Synthetic signed transactions. No private receipt or blockchain fixture.
function input({program=T22,withRent=true,duplicateAuthority=true,version='legacy',existing=false,plain=false,sourceSetup=false,annotationEnabled=true,destinationIdempotent=false,nativePayments=[]}={}){
 const sender=Keypair.generate(),recipient=Keypair.generate().publicKey,mint=Keypair.generate().publicKey,randomSource=Keypair.generate().publicKey,annotation=Keypair.generate().publicKey;
 const source=sourceSetup?PublicKey.findProgramAddressSync([sender.publicKey.toBuffer(),new PublicKey(program).toBuffer(),mint.toBuffer()],new PublicKey(ATA))[0]:randomSource;
 const destination=PublicKey.findProgramAddressSync([recipient.toBuffer(),new PublicKey(program).toBuffer(),mint.toBuffer()],new PublicKey(ATA))[0],creator=sender.publicKey.toBase58(),amount='400',decimals=6,rent=1513840,fee=5000;
 const paymentRecipients=nativePayments.map(()=>Keypair.generate().publicKey);
 const tx=new Transaction({feePayer:sender.publicKey,recentBlockhash:Keypair.generate().publicKey.toBase58()});
 if(annotationEnabled)tx.add(new TransactionInstruction({programId:annotation,keys:[{pubkey:recipient,isSigner:false,isWritable:false}],data:Buffer.from([9,2,4])}));
 const ataKeys=(account,owner)=>[sender.publicKey,account,owner,mint,new PublicKey(SYSTEM),new PublicKey(program),...(withRent?[SYSVAR_RENT_PUBKEY]:[])].map((pubkey,n)=>({pubkey,isSigner:n===0,isWritable:n<2}));
 if(sourceSetup)tx.add(new TransactionInstruction({programId:new PublicKey(ATA),keys:ataKeys(source,sender.publicKey),data:Buffer.from([1])}));
 if(!existing||destinationIdempotent)tx.add(new TransactionInstruction({programId:new PublicKey(ATA),keys:[sender.publicKey,destination,recipient,mint,new PublicKey(SYSTEM),new PublicKey(program),...(withRent?[SYSVAR_RENT_PUBKEY]:[])].map((pubkey,n)=>({pubkey,isSigner:n===0,isWritable:n<2})),data:destinationIdempotent?Buffer.from([1]):Buffer.alloc(0)}));
 const data=Buffer.alloc(plain?9:10);data[0]=plain?3:12;data.writeBigUInt64LE(400n,1);if(!plain)data[9]=6;
 tx.add(new TransactionInstruction({programId:new PublicKey(program),keys:[source,...(plain?[]:[mint]),destination,sender.publicKey,...(duplicateAuthority?[sender.publicKey]:[])].map((pubkey,n)=>({pubkey,isSigner:n>=3,isWritable:n===0||n===2})),data}));for(const [n,lamports]of nativePayments.entries())tx.add(SystemProgram.transfer({fromPubkey:sender.publicKey,toPubkey:paymentRecipients[n],lamports}));tx.sign(sender);
 const compiled=tx.compileMessage(),v0=version===0?new VersionedTransaction(new MessageV0({header:compiled.header,staticAccountKeys:compiled.accountKeys,recentBlockhash:compiled.recentBlockhash,compiledInstructions:compiled.instructions.map(i=>({programIdIndex:i.programIdIndex,accountKeyIndexes:i.accounts,data:i.data?decodeBase58Bytes(i.data):Buffer.alloc(0)})),addressTableLookups:[]})):null;
 if(v0)v0.sign([sender]);const signature=encodeBase58Bytes(v0?v0.signatures[0]:tx.signature),keys=compiled.accountKeys.map((k,n)=>({pubkey:k.toBase58(),signer:compiled.isAccountSigner(n),writable:compiled.isAccountWritable(n),source:'transaction'})),idx=k=>keys.findIndex(x=>x.pubkey===k.toBase58());
 const row=(account,owner,raw)=>({accountIndex:idx(account),mint:mint.toBase58(),owner:owner.toBase58(),programId:program,uiTokenAmount:{amount:raw,decimals}});
 const creation={programId:ATA,parsed:{type:destinationIdempotent?'createIdempotent':'create',info:{source:creator,account:destination.toBase58(),wallet:recipient.toBase58(),mint:mint.toBase58(),systemProgram:SYSTEM,tokenProgram:program}}};
 const transfer={programId:program,parsed:{type:plain?'transfer':'transferChecked',info:{source:source.toBase58(),destination:destination.toBase58(),...(plain?{amount}:{mint:mint.toBase58(),tokenAmount:{amount,decimals}}),...(duplicateAuthority?{multisigAuthority:creator,signers:[creator]}:{authority:creator})}}};
 const sourceCreation={programId:ATA,parsed:{type:'createIdempotent',info:{...creation.parsed.info,account:source.toBase58(),wallet:creator}}};
 const preBalances=keys.map(()=>1);preBalances[0]=10000000;preBalances[idx(source)]=rent;preBalances[idx(destination)]=existing?rent:0;const postBalances=[...preBalances];postBalances[0]-=fee+(existing?0:rent);postBalances[idx(destination)]+=existing?0:rent;for(const [n,lamports]of nativePayments.entries()){postBalances[0]-=lamports;postBalances[idx(paymentRecipients[n])]+=lamports;}
 return {mint:mint.toBase58(),creator,signature,transaction:{version,slot:10,blockTime:100,transaction:{signatures:[signature],message:{accountKeys:keys,recentBlockhash:compiled.recentBlockhash,instructions:[...(annotationEnabled?[{programId:annotation.toBase58(),accounts:[recipient.toBase58()],data:encodeBase58Bytes(Buffer.from([9,2,4]))}]:[]),...(sourceSetup?[sourceCreation]:[]),...(!existing||destinationIdempotent?[creation]:[]),transfer,...nativePayments.map((lamports,n)=>({programId:SYSTEM,parsed:{type:'transfer',info:{source:creator,destination:paymentRecipients[n].toBase58(),lamports}}}))]}},meta:{err:null,fee,preBalances,postBalances,preTokenBalances:[row(source,sender.publicKey,'1000'),...(existing?[row(destination,recipient,'0')]:[])],postTokenBalances:[row(source,sender.publicKey,'600'),row(destination,recipient,'400')],innerInstructions:existing?[]:[{index:(annotationEnabled?1:0)+(sourceSetup?1:0),instructions:[{programId:program,parsed:{type:'getAccountDataSize',info:{mint:mint.toBase58(),extensionTypes:['immutableOwner']}}},{programId:SYSTEM,parsed:{type:'createAccount',info:{source:creator,newAccount:destination.toBase58(),owner:program,lamports:rent,space:170}}},{programId:program,parsed:{type:'initializeImmutableOwner',info:{account:destination.toBase58()}}},{programId:program,parsed:{type:'initializeAccount3',info:{account:destination.toBase58(),owner:recipient.toBase58(),mint:mint.toBase58()}}}]}]}}};
}
for(const version of ['legacy',0])for(const withRent of [true,false])for(const duplicateAuthority of [true,false])test('signed Token2022 ATA transfer '+JSON.stringify({version,withRent,duplicateAuthority}),()=>{const i=input({version,withRent,duplicateAuthority}),e=verifyCreatorDirectMovement(i);assert.equal(e.type,'EXTERNAL_TRANSFER_OUT');assert.equal(e.amountRaw,'400');assert.equal(e.signatureVerified,true);assert.equal(e.purchaseVerified,false);const incoming=verifyCreatorSignedTransfer({...i,creator:i.transaction.meta.postTokenBalances[1].owner});assert.equal(incoming.type,'EXTERNAL_RECEIPT');});
for(const program of [T22,'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'])test('unrelated existing-account signed transfer '+program,()=>{assert.equal(verifyCreatorSignedTransfer(input({program,existing:true})).type,'EXTERNAL_TRANSFER_OUT');});
for(const [name,change] of [
 ['altered annotation',i=>i.transaction.transaction.message.instructions[0].data='12'],
 ['native economic payment',i=>{i.transaction.meta.postBalances[0]--;i.transaction.meta.postBalances[3]++;}],
 ['fee shortfall',i=>i.transaction.meta.postTokenBalances[1].uiTokenAmount.amount='399'],
 ['wrong mint',i=>i.transaction.meta.postTokenBalances[1].mint=i.creator],
 ['wrong program',i=>i.transaction.meta.postTokenBalances[1].programId=SYSTEM],
 ['wrong owner',i=>i.transaction.meta.postTokenBalances[0].owner=i.mint],
 ['duplicate balance',i=>i.transaction.meta.postTokenBalances.push(structuredClone(i.transaction.meta.postTokenBalances[1]))],
 ['extra CPI',i=>i.transaction.meta.innerInstructions.push({index:0,instructions:[{}]})],
 ['ATA funding mismatch',i=>i.transaction.meta.innerInstructions[0].instructions[1].parsed.info.lamports++],
 ['ATA initializer mismatch',i=>i.transaction.meta.innerInstructions[0].instructions[3].parsed.info.owner=i.creator],
 ['real multisig unsupported',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.signers.push(i.mint)],
 ['unsigned source owner',i=>i.transaction.transaction.message.accountKeys[0].signer=false],
 ['failed transaction',i=>i.transaction.meta.err={}],
 ['lookup tables',i=>i.transaction.transaction.message.addressTableLookups=[{}]],
 ['duplicate inner group',i=>i.transaction.meta.innerInstructions.push(structuredClone(i.transaction.meta.innerInstructions[0]))],
 ['unexpected token settlement',i=>{const b=structuredClone(i.transaction.meta.preTokenBalances[0]);b.accountIndex=3;i.transaction.meta.preTokenBalances.push(b);i.transaction.meta.postTokenBalances.push({...b,uiTokenAmount:{amount:'900',decimals:6}});}],
])test('signed transfer rejects '+name,()=>{const i=input();change(i);assert.equal(verifyCreatorSignedTransfer(i),null);});

const plainInput=options=>input({program:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',plain:true,sourceSetup:true,annotationEnabled:false,destinationIdempotent:true,withRent:false,duplicateAuthority:false,...options});
for(const version of ['legacy',0])for(const duplicateAuthority of [false,true])for(const program of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',T22])test('plain signed transfer with existing source ATA and new destination '+JSON.stringify({version,duplicateAuthority,program}),()=>{
 const i=plainInput({version,duplicateAuthority,program}),e=verifyCreatorDirectMovement(i);assert.equal(e.type,'EXTERNAL_TRANSFER_OUT');assert.equal(e.amountRaw,'400');assert.equal(e.instructionIndex,2);assert.equal(e.signatureVerified,true);assert.equal(e.decoderVersion,'signed-token-transfer-boundary-v3');assert.equal(e.purchaseVerified,false);
 const incoming=verifyCreatorSignedTransfer({...i,creator:i.transaction.meta.postTokenBalances[1].owner});assert.equal(incoming.type,'EXTERNAL_RECEIPT');
});
for(const version of ['legacy',0])test('plain transfer with existing recipient and idempotent source needs no rent '+version,()=>{const i=plainInput({version,existing:true}),e=verifyCreatorSignedTransfer(i);assert.equal(e.amountRaw,'400');assert.equal(e.signatureVerified,true);});
for(const [name,change] of [
 ['source ATA owner mismatch',i=>i.transaction.transaction.message.instructions[0].parsed.info.wallet=i.mint],
 ['source idempotent CPI',i=>i.transaction.meta.innerInstructions.push({index:0,instructions:structuredClone(i.transaction.meta.innerInstructions[0].instructions)})],
 ['non-idempotent existing source',i=>i.transaction.transaction.message.instructions[0].parsed.type='create'],
 ['missing destination initialization',i=>i.transaction.meta.innerInstructions=[]],
 ['unbound destination ATA',i=>i.transaction.transaction.message.instructions[1].parsed.info.account=i.creator],
 ['duplicate ATA request',i=>i.transaction.transaction.message.instructions[1]=structuredClone(i.transaction.transaction.message.instructions[0])],
 ['source mint mismatch',i=>i.transaction.meta.preTokenBalances[0].mint=i.creator],
 ['source decimals mismatch',i=>i.transaction.meta.postTokenBalances[0].uiTokenAmount.decimals=9],
 ['recipient delta mismatch',i=>i.transaction.meta.postTokenBalances[1].uiTokenAmount.amount='401'],
 ['source missing prior balance',i=>i.transaction.meta.preTokenBalances=[]],
 ['native payment outside fee and rent',i=>{i.transaction.meta.postBalances[0]-=5;i.transaction.meta.postBalances[i.transaction.meta.postBalances.length-1]+=5;}],
 ['plain amount tampering',i=>i.transaction.transaction.message.instructions[2].parsed.info.amount='399'],
 ['creator self transfer',i=>i.creator=i.mint],
])test('plain transfer fails closed for '+name,()=>{const i=plainInput();change(i);assert.equal(verifyCreatorSignedTransfer(i),null);});

const nativeInput=options=>input({existing:true,destinationIdempotent:true,nativePayments:[200000,200000],duplicateAuthority:true,...options});
for(const version of ['legacy',0])for(const plain of [false,true])for(const program of ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',T22])test('signed outgoing token movement retains companion native outflows '+JSON.stringify({version,plain,program}),()=>{
 const i=nativeInput({version,plain,program}),e=verifyCreatorSignedTransfer(i);assert.equal(e.type,'EXTERNAL_TRANSFER_OUT');assert.equal(e.amountRaw,'400');assert.equal(e.signatureVerified,true);assert.equal(e.purchaseVerified,false);assert.equal(e.nativeOutflowEconomicRole,'unresolved');assert.deepEqual(e.nativeOutflows.map(x=>x.amountLamportsRaw),['200000','200000']);assert.ok(e.nativeOutflows.every(x=>x.economicRole==='unresolved'&&x.source===i.creator));assert.equal(e.decoderVersion,'signed-token-transfer-boundary-v3');
 assert.equal(verifyCreatorSignedTransfer({...i,creator:i.transaction.meta.postTokenBalances[1].owner}),null,'Incoming token plus native outflow cannot be promoted by this proof');
});
test('new destination rent and explicit native outflow are accounted independently',()=>{const i=nativeInput({existing:false,nativePayments:[37,59]}),e=verifyCreatorSignedTransfer(i);assert.equal(e.signatureVerified,true);assert.deepEqual(e.nativeOutflows.map(x=>x.amountLamportsRaw),['37','59']);assert.equal(e.nativeOutflows.length,2);});
for(const [name,change] of [
 ['unexplained native credit',i=>i.transaction.meta.postBalances[0]++],
 ['native recipient mismatch',i=>i.transaction.meta.postBalances[1]++],
 ['altered signed native amount',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.lamports++],
 ['negative native amount',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.lamports=-1],
 ['unsafe native amount',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.lamports=Number.MAX_SAFE_INTEGER+1],
 ['string native amount',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.lamports='200000'],
 ['buyer or sponsor source',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.source=i.transaction.meta.postTokenBalances[1].owner],
 ['source-owner refund',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.destination=i.creator],
 ['native deposit into transferred token account',i=>i.transaction.transaction.message.instructions.at(-1).parsed.info.destination=i.transaction.transaction.message.instructions.find(x=>x.parsed?.type==='transferChecked').parsed.info.destination],
 ['unsupported System instruction',i=>i.transaction.transaction.message.instructions.at(-1).parsed.type='transferWithSeed'],
 ['unproved native CPI',i=>i.transaction.meta.innerInstructions.push({index:i.transaction.transaction.message.instructions.length-1,instructions:[{}]})],
 ['unsupported v1 wire',i=>i.transaction.version=1],
 ['other token settlement',i=>{const row=structuredClone(i.transaction.meta.preTokenBalances[0]);row.accountIndex=i.transaction.transaction.message.accountKeys.length-1;row.mint=i.creator;i.transaction.meta.preTokenBalances.push(row);i.transaction.meta.postTokenBalances.push({...row,uiTokenAmount:{amount:'1',decimals:6}});}],
])test('native companion proof rejects '+name,()=>{const i=nativeInput();change(i);assert.equal(verifyCreatorSignedTransfer(i),null);});

for(const plain of [true,false])test('existing classic transfer selects current signed contract before legacy generic '+plain,()=>{const i=input({program:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',existing:true,plain,annotationEnabled:false,duplicateAuthority:false});const out=verifyCreatorDirectMovement(i),incoming=verifyCreatorDirectMovement({...i,creator:i.transaction.meta.postTokenBalances[1].owner});for(const event of [out,incoming]){assert.equal(event.signatureVerified,true);assert.match(event.decoderVersion,/^signed-token-transfer-boundary-v[23]$/);assert.equal(event.amountRaw,'400');}});
