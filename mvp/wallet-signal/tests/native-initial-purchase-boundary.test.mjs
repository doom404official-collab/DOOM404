import {createHash} from 'node:crypto';
import test from 'node:test';import assert from 'node:assert/strict';
import {Keypair,PublicKey} from '@solana/web3.js';
import {PUMP_GLOBAL_PDA,PUMP_EVENT_AUTHORITY_PDA,PUMP_FEE_CONFIG_PDA,bondingCurvePda} from '@pump-fun/pump-swap-sdk';
import {encodeBase58Bytes} from '../lib/pumpFunCreation.mjs';
import {inspectRoutedTokenTrade} from '../lib/routedTokenTrade.mjs';
const key=()=>Keypair.generate().publicKey.toBase58(),PROGRAM='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',TOKEN='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',CLASSIC='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',SYSTEM='11111111111111111111111111111111',WSOL='So11111111111111111111111111111111111111112';
const pk=k=>new PublicKey(k).toBuffer(),u=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;},pda=(seed,k)=>PublicKey.findProgramAddressSync([Buffer.from(seed),pk(k)],new PublicKey(PROGRAM))[0].toBase58();
function typedEvent(mint,user,feeCreator,feeRecipient){const name=Buffer.from('buy'),n=Buffer.alloc(4);n.writeUInt32LE(name.length);return encodeBase58Bytes(Buffer.concat([Buffer.from('e445a52e51cb9a1dbddb7fd34ee661ee','hex'),pk(mint),u(1000),u(500),Buffer.from([1]),pk(user),u(1000),...Array.from({length:4},()=>u(0)),pk(feeRecipient),u(100),u(100),pk(feeCreator),u(30),u(30),Buffer.from([0]),...Array.from({length:4},()=>u(0)),n,name,Buffer.from([0]),u(0),u(0),u(5000),u(50)]));}
// Generated unrelated token/actors and synthetic finalized parsed transaction.
// No production creator attribution is inferred by this trade-only fixture.
function fixture({v2=false,count=5,seeded=false,classic=false,associated=false}={}){
 const token=classic?CLASSIC:TOKEN;
 const mint=key(),users=Array.from({length:v2?1:count},key),creator=users[0],curve=bondingCurvePda(new PublicKey(mint)).toBase58(),pool=key(),bases=users.map(user=>seeded?new PublicKey(createHash('sha256').update(Buffer.concat([pk(user),Buffer.from('unrelated-seed'),pk(token)])).digest()).toBase58():associated?PublicKey.findProgramAddressSync([pk(user),pk(token),pk(mint)],new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))[0].toBase58():key()),buyback=key(),feeRecipient=key(),vault=key(),event=PUMP_EVENT_AUTHORITY_PDA.toBase58();
 const outer=[{programId:key(),accounts:[],data:'1'}],groups=[{index:0,instructions:[]}];
 const sys=(source,destination,lamports)=>({programId:SYSTEM,stackHeight:2,parsed:{type:'transfer',info:{source,destination,lamports}}});
 const birth=(account,owner,payer)=>[{programId:SYSTEM,stackHeight:2,parsed:{type:seeded&&bases.includes(account)?'createAccountWithSeed':'createAccount',info:{source:payer,newAccount:account,lamports:10,owner:token,...(seeded&&bases.includes(account)?{base:owner,seed:'unrelated-seed',space:165}:{})}}},{programId:token,stackHeight:2,parsed:{type:'initializeAccount3',info:{account,owner,mint}}}];
 groups[0].instructions.push({programId:SYSTEM,stackHeight:2,parsed:{type:'createAccount',info:{source:creator,newAccount:curve,lamports:10,owner:PROGRAM}}},...birth(pool,curve,creator),{programId:token,stackHeight:2,parsed:{type:'mintTo',info:{mint,account:pool,amount:'100000',mintAuthority:key()}}});
 for(const [j,user]of users.entries()){
  groups[0].instructions.push(...birth(bases[j],user,user));
  const a=v2?[PUMP_GLOBAL_PDA.toBase58(),mint,WSOL,token,CLASSIC,key(),feeRecipient,key(),buyback,key(),curve,pool,key(),user,bases[j],key(),vault,key(),key(),key(),pda('user_volume_accumulator',user),key(),PUMP_FEE_CONFIG_PDA.toBase58(),key(),SYSTEM,event,PROGRAM,pda('bonding-curve-v2',mint)]:[PUMP_GLOBAL_PDA.toBase58(),mint,WSOL,token,CLASSIC,curve,pool,key(),user,bases[j],key(),pda('user_volume_accumulator',user),PUMP_FEE_CONFIG_PDA.toBase58(),buyback,SYSTEM,event,PROGRAM];
  const ix=outer.length;outer.push({programId:PROGRAM,accounts:a,data:encodeBase58Bytes(Buffer.concat([Buffer.from(v2?'b817ee6167c5d33d':'07051dc4f5176550','hex'),u(500),u(2000)]))});
  groups.push({index:ix,instructions:[{programId:token,stackHeight:2,parsed:{type:'transferChecked',info:{source:pool,destination:bases[j],mint,authority:curve,tokenAmount:{amount:'500',decimals:6}}}},sys(user,curve,v2?1000:1130),...(v2?[sys(user,feeRecipient,50),sys(user,buyback,50),sys(user,vault,30)]:[]),{programId:PROGRAM,stackHeight:2,accounts:[event],data:typedEvent(mint,user,creator,v2?feeRecipient:SYSTEM)}]});
 }
 // Separate platform payment is never folded into the target quote amount.
 outer.push(sys(creator,key(),100));
 const all=[...outer,...groups.flatMap(g=>g.instructions)],keys=[...new Set([creator,...users,mint,curve,pool,...bases,buyback,feeRecipient,vault,...outer.flatMap(i=>i.accounts||[]),...all.flatMap(i=>Object.values(i.parsed?.info||{}).filter(x=>typeof x==='string'&&x.length>=32))])];
 const before=new Map(keys.map(k=>[k,100000])),after=new Map(before);for(const k of [curve,pool,...bases])before.set(k,0),after.set(k,0);
 for(const ix of all.filter(i=>i.programId===SYSTEM)){const i=ix.parsed.info,d=['createAccount','createAccountWithSeed'].includes(ix.parsed.type)?i.newAccount:i.destination;after.set(i.source,after.get(i.source)-i.lamports);after.set(d,after.get(d)+i.lamports);}
 if(!v2){after.set(curve,after.get(curve)-50*users.length);after.set(buyback,after.get(buyback)+50*users.length);}after.set(creator,after.get(creator)-5);
 const balance=(account,owner,amount)=>({accountIndex:keys.indexOf(account),mint,owner,programId:token,uiTokenAmount:{amount,decimals:6}});
 return {mint,creator,signature:'synthetic-purchase',users,curve,buyback,pool,bases,transaction:{version:1,slot:20,blockTime:1001,transaction:{signatures:['synthetic-purchase'],message:{accountKeys:keys.map(pubkey=>({pubkey,signer:users.includes(pubkey),writable:true})),instructions:outer}},meta:{err:null,fee:5,preBalances:keys.map(k=>before.get(k)),postBalances:keys.map(k=>after.get(k)),preTokenBalances:[],postTokenBalances:[balance(pool,curve,String(100000-500*users.length)),...users.map((user,j)=>balance(bases[j],user,'500'))],innerInstructions:groups}}};
}
function inspect(i){return inspectRoutedTokenTrade({mint:i.mint,creator:i.creator,signature:i.signature,transaction:i.transaction});}
test('unrelated generated V2 genesis purchase supports only canonical remaining CurveV2 PDA and separates platform payment',()=>{const i=fixture({v2:true}),r=inspect(i);assert.equal(r.event.type,'PURCHASE');assert.equal(r.event.amountRaw,'500');assert.equal(r.event.quoteAmountRaw,'1000');assert.equal(r.event.quoteDebitIncludingObservedFeesRaw,'1130');assert.equal(r.event.instructionIndex,1);});
test('unrelated generated five-buyer V3 genesis reconciles shared buyback total without mixing buyer receipts',()=>{const i=fixture(),r=inspect(i);assert.equal(r.event.type,'PURCHASE');assert.equal(r.event.amountRaw,'500');assert.equal(r.event.quoteAmountRaw,'1130');assert.equal(r.event.destinationTokenAccount,i.bases[0]);});
for(const [name,change]of[
 ['wrong remaining PDA',i=>i.transaction.transaction.message.instructions[1].accounts[27]=key()],
 ['arbitrary additional suffix',i=>i.transaction.transaction.message.instructions[1].accounts.push(key())],
 ['target actor extra lamport',i=>i.transaction.meta.postBalances[0]++],
 ['gift without buy ancestry',i=>i.transaction.transaction.message.instructions[1].programId=key()],
 ['wrong receipt raw amount',i=>i.transaction.meta.postTokenBalances[1].uiTokenAmount.amount='501'],
 ['initial issuance mistaken as purchase',i=>i.transaction.meta.innerInstructions[1].instructions[0].parsed.type='mintTo']
])test('V2 initial-purchase proof rejects '+name,()=>{const i=fixture({v2:true});change(i);assert.equal(inspect(i).event,null);});
for(const [name,change]of[
 ['shared fee recipient one-lamport difference',i=>{const k=i.transaction.transaction.message.accountKeys.findIndex(k=>k.pubkey===i.buyback);i.transaction.meta.postBalances[k]++;}],
 ['other buyer lamport difference',i=>{const k=i.transaction.transaction.message.accountKeys.findIndex(k=>k.pubkey===i.users[1]);i.transaction.meta.postBalances[k]++;}],
 ['other buyer missing signer',i=>i.transaction.transaction.message.accountKeys.find(k=>k.pubkey===i.users[1]).signer=false],
 ['other buyer token receipt difference',i=>i.transaction.meta.postTokenBalances[2].uiTokenAmount.amount='501'],
 ['other leg native cost difference',i=>i.transaction.meta.innerInstructions[2].instructions[1].parsed.info.lamports++],
 ['other leg fee event missing',i=>i.transaction.meta.innerInstructions[2].instructions.pop()],
 ['unknown other leg buyback destination',i=>i.transaction.transaction.message.instructions[2].accounts[13]=key()],
 ['curve global balance difference',i=>{const k=i.transaction.transaction.message.accountKeys.findIndex(k=>k.pubkey===i.curve);i.transaction.meta.postBalances[k]++;}],
 ['wrong pool minted amount',i=>i.transaction.meta.innerInstructions[0].instructions.find(x=>x.parsed?.type==='mintTo').parsed.info.amount='100001'],
 ['reward receipt without typed trade event',i=>i.transaction.meta.innerInstructions[1].instructions.pop()]
])test('V3 multi-buyer proof rejects '+name,()=>{const i=fixture();change(i);assert.equal(inspect(i).event,null);});

for(const v2 of [true,false]){
 test('generated seeded account genesis purchase reconciles '+(v2?'V2':'V3 multiple buyers'),()=>{const i=fixture({v2,seeded:true});assert.equal(inspect(i).event?.amountRaw,'500');});
 for(const [name,change]of [
  ['wrong seed',p=>p.seed='wrong'],['wrong base',p=>p.base=key()],['wrong program',p=>p.owner=CLASSIC],['oversized seed',p=>p.seed='x'.repeat(33)],['undersized account',p=>p.space=164],['unsafe rent',p=>p.lamports=Number.MAX_SAFE_INTEGER+1]
 ])test('seeded genesis rejects '+name+' '+v2,()=>{const i=fixture({v2,seeded:true}),p=i.transaction.meta.innerInstructions[0].instructions.find(ix=>ix.parsed?.type==='createAccountWithSeed').parsed.info;change(p);assert.equal(inspect(i).event,null);});
}

for(const classic of [true,false])for(const v2 of [true,false])for(const mode of ['seeded','standard','associated'])test('generated account birth matrix '+JSON.stringify({classic,v2,mode}),()=>{const i=fixture({classic,v2,seeded:mode==='seeded',associated:mode==='associated'});assert.ok(i.transaction.meta.postBalances.every(Number.isSafeInteger));assert.equal(inspect(i).event?.amountRaw,'500');});
