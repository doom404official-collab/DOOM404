import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,Transaction,TransactionInstruction,PublicKey,SystemProgram,MessageV0,VersionedTransaction} from '@solana/web3.js';
import {verifyCreatorSignedTransfer} from '../lib/creatorSignedTransferBoundary.mjs';
import {encodeBase58Bytes,decodeBase58Bytes} from '../lib/pumpFunCreation.mjs';

const ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const PROGRAMS=['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
// Independent randomly generated mints and keys; no private/live receipt fixture.
function fixture({version=0,program=PROGRAMS[1],count=2,destinationKind='third_party',foreignSource=false,incomingSettlement=false,duplicateAuthority=true,plain=false}={}){
 const sender=Keypair.generate(),recipient=Keypair.generate(),other=Keypair.generate(),mint=Keypair.generate().publicKey,source=Keypair.generate().publicKey;
 const destination=PublicKey.findProgramAddressSync([recipient.publicKey.toBuffer(),new PublicKey(program).toBuffer(),mint.toBuffer()],new PublicKey(ATA))[0];
 const thirdParties=Array.from({length:3},()=>Keypair.generate().publicKey),creator=sender.publicKey.toBase58(),amount='400',fee=5000;
 const nativeSource=incomingSettlement?recipient.publicKey:foreignSource?other.publicKey:sender.publicKey;
 const nativeDestination=n=>incomingSettlement?sender.publicKey:destinationKind==='token_owner'?recipient.publicKey:destinationKind==='custody'?destination:destinationKind==='source_custody'?source:destinationKind==='mint'?mint:destinationKind==='self'?sender.publicKey:destinationKind==='duplicate'?thirdParties[0]:thirdParties[n];
 const tx=new Transaction({feePayer:sender.publicKey,recentBlockhash:Keypair.generate().publicKey.toBase58()});
 tx.add(new TransactionInstruction({programId:new PublicKey(ATA),keys:[sender.publicKey,destination,recipient.publicKey,mint,SystemProgram.programId,new PublicKey(program)].map((pubkey,n)=>({pubkey,isSigner:n===0,isWritable:n<2})),data:Buffer.from([1])}));
 const data=Buffer.alloc(plain?9:10);data[0]=plain?3:12;data.writeBigUInt64LE(400n,1);if(!plain)data[9]=6;
 tx.add(new TransactionInstruction({programId:new PublicKey(program),keys:[source,...(plain?[]:[mint]),destination,sender.publicKey,...(duplicateAuthority?[sender.publicKey]:[])].map((pubkey,n)=>({pubkey,isSigner:n>=(plain?2:3),isWritable:n===0||n===(plain?1:2)})),data}));
 for(let n=0;n<count;n++)tx.add(SystemProgram.transfer({fromPubkey:nativeSource,toPubkey:nativeDestination(n),lamports:200000+n}));
 tx.sign(sender,...(foreignSource?[other]:[]),...(incomingSettlement?[recipient]:[]));
 const message=tx.compileMessage(),v0=version===0?new VersionedTransaction(new MessageV0({header:message.header,staticAccountKeys:message.accountKeys,recentBlockhash:message.recentBlockhash,compiledInstructions:message.instructions.map(i=>({programIdIndex:i.programIdIndex,accountKeyIndexes:i.accounts,data:i.data?decodeBase58Bytes(i.data):Buffer.alloc(0)})),addressTableLookups:[]})):null;
 if(v0)v0.sign([sender,...(foreignSource?[other]:[]),...(incomingSettlement?[recipient]:[])]);
 const signatures=v0?v0.signatures.map(encodeBase58Bytes):tx.signatures.map(s=>encodeBase58Bytes(s.signature)),keys=message.accountKeys.map((k,n)=>({pubkey:k.toBase58(),signer:message.isAccountSigner(n),writable:message.isAccountWritable(n),source:'transaction'})),idx=k=>keys.findIndex(x=>x.pubkey===k.toBase58());
 const row=(account,owner,raw)=>({accountIndex:idx(account),mint:mint.toBase58(),owner:owner.toBase58(),programId:program,uiTokenAmount:{amount:raw,decimals:6}});
 const instructions=[{programId:ATA,parsed:{type:'createIdempotent',info:{source:creator,account:destination.toBase58(),wallet:recipient.publicKey.toBase58(),mint:mint.toBase58(),systemProgram:SystemProgram.programId.toBase58(),tokenProgram:program}}},{programId:program,parsed:{type:plain?'transfer':'transferChecked',info:{source:source.toBase58(),destination:destination.toBase58(),...(plain?{amount}:{mint:mint.toBase58(),tokenAmount:{amount,decimals:6}}),...(duplicateAuthority?{multisigAuthority:creator,signers:[creator]}:{authority:creator})}}}];
 const preBalances=keys.map(()=>10000000),postBalances=[...preBalances];postBalances[0]-=fee;
 for(let n=0;n<count;n++){const lamports=200000+n;postBalances[idx(nativeSource)]-=lamports;postBalances[idx(nativeDestination(n))]+=lamports;instructions.push({programId:SystemProgram.programId.toBase58(),parsed:{type:'transfer',info:{source:nativeSource.toBase58(),destination:nativeDestination(n).toBase58(),lamports}}});}
 return {mint:mint.toBase58(),creator,signature:signatures[0],transaction:{version,slot:10,blockTime:100,transaction:{signatures,message:{accountKeys:keys,recentBlockhash:message.recentBlockhash,instructions}},meta:{err:null,fee,preBalances,postBalances,innerInstructions:[],preTokenBalances:[row(source,sender.publicKey,'1000'),row(destination,recipient.publicKey,'100')],postTokenBalances:[row(source,sender.publicKey,'600'),row(destination,recipient.publicKey,'500')]}}};
}

for(const version of ['legacy',0])for(const program of PROGRAMS)for(const duplicateAuthority of [true,false])for(const plain of [true,false])test('unrelated signed transfer preserves authenticated ancillary outflows '+JSON.stringify({version,program,duplicateAuthority,plain}),()=>{
 const i=fixture({version,program,duplicateAuthority,plain}),event=verifyCreatorSignedTransfer(i);
 assert.equal(event?.type,'EXTERNAL_TRANSFER_OUT');assert.equal(event.amountRaw,'400');assert.equal(event.signatureVerified,true);assert.equal(event.purchaseVerified,false);assert.equal(event.decoderVersion,'signed-token-transfer-boundary-v3');
 assert.deepEqual(event.nativeOutflows.map(p=>({index:p.instructionIndex,amount:p.amountLamportsRaw,purpose:p.economicRole})),[{index:2,amount:'200000',purpose:'unresolved'},{index:3,amount:'200001',purpose:'unresolved'}]);
 assert.equal(verifyCreatorSignedTransfer({...i,creator:i.transaction.meta.postTokenBalances[1].owner}),null,'Incoming token plus companion native outflows remains outside this proof');
});
test('one authenticated third-party outflow is supported without tip-purpose assertion',()=>{assert.equal(verifyCreatorSignedTransfer(fixture({count:1}))?.nativeOutflows.length,1);});

for(const destinationKind of ['token_owner','custody','source_custody','mint','self','duplicate'])test('rejects authenticated native ambiguity '+destinationKind,()=>{assert.equal(verifyCreatorSignedTransfer(fixture({destinationKind})),null);});
test('rejects additional authority signer funding native outflow',()=>{assert.equal(verifyCreatorSignedTransfer(fixture({foreignSource:true})),null);});
test('rejects signed incoming native settlement from token counterparty',()=>{assert.equal(verifyCreatorSignedTransfer(fixture({incomingSettlement:true})),null);});
test('rejects more than two ancillary outflows',()=>{assert.equal(verifyCreatorSignedTransfer(fixture({count:3})),null);});

for(const [name,mutate] of [
 ['unexplained native delta',i=>i.transaction.meta.postBalances[0]--],
 ['changed native instruction despite reconciled native balances',i=>{const p=i.transaction.transaction.message.instructions[2].parsed.info,pubs=i.transaction.transaction.message.accountKeys; p.lamports++;i.transaction.meta.postBalances[0]--;i.transaction.meta.postBalances[pubs.findIndex(k=>k.pubkey===p.destination)]++;}],
 ['hidden native CPI',i=>i.transaction.meta.innerInstructions.push({index:2,instructions:[structuredClone(i.transaction.transaction.message.instructions[2])]})],
 ['native instruction before token movement',i=>{const a=i.transaction.transaction.message.instructions;[a[1],a[2]]=[a[2],a[1]];}],
 ['token amount tampering with exact matching deltas',i=>{i.transaction.transaction.message.instructions[1].parsed.info.tokenAmount.amount='401';i.transaction.meta.postTokenBalances[0].uiTokenAmount.amount='599';i.transaction.meta.postTokenBalances[1].uiTokenAmount.amount='501';}],
 ['unsupported multisig',i=>i.transaction.transaction.message.instructions[1].parsed.info.signers.push(i.mint)],
 ['forged authority',i=>i.transaction.transaction.message.instructions[1].parsed.info.multisigAuthority=i.mint],
 ['unsafe native integer',i=>i.transaction.transaction.message.instructions[2].parsed.info.lamports=Number.MAX_SAFE_INTEGER+1],
])test('ancillary transfer fails closed for '+name,()=>{const i=fixture();mutate(i);assert.equal(verifyCreatorSignedTransfer(i),null);});
