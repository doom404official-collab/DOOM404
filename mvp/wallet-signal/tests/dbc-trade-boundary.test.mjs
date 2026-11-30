import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Keypair,PublicKey} from '@solana/web3.js';
import {inspectDirectDbcTrade} from '../lib/dbcTradeBoundary.mjs';
const DBC='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',SYSTEM='11111111111111111111111111111111',WSOL='So11111111111111111111111111111111111111112';
const key=n=>Keypair.fromSeed(new Uint8Array(32).fill(n)).publicKey.toBase58(),pk=s=>new PublicKey(s),pda=seeds=>PublicKey.findProgramAddressSync(seeds,pk(DBC))[0].toBase58();
function fixture({seed=10,direction=1,targetRole='base',native=false,birthOutput=false,seeded=false}={}){
 const creator=key(seed),base=key(seed+1),quote=native?WSOL:key(seed+2),config=key(seed+3),inputUser=seeded?new PublicKey(createHash('sha256').update(Buffer.concat([pk(creator).toBuffer(),Buffer.from('input'),pk(TOKEN).toBuffer()])).digest()).toBase58():key(seed+4),outputUser=seeded?new PublicKey(createHash('sha256').update(Buffer.concat([pk(creator).toBuffer(),Buffer.from('output'),pk(TOKEN).toBuffer()])).digest()).toBase58():key(seed+5),ordered=[pk(base).toBuffer(),pk(quote).toBuffer()].sort(Buffer.compare),pool=pda([Buffer.from('pool'),pk(config).toBuffer(),ordered[1],ordered[0]]),authority=pda([Buffer.from('pool_authority')]),baseVault=pda([Buffer.from('token_vault'),pk(base).toBuffer(),pk(pool).toBuffer()]),quoteVault=pda([Buffer.from('token_vault'),pk(quote).toBuffer(),pk(pool).toBuffer()]),eventAuthority=pda([Buffer.from('__event_authority')]);
 const accounts=[authority,config,pool,inputUser,outputUser,baseVault,quoteVault,base,quote,creator,TOKEN,TOKEN,DBC,eventAuthority,DBC],mint=targetRole==='base'?base:quote,inputMint=direction===1?quote:base,outputMint=direction===1?base:quote,inputVault=direction===1?quoteVault:baseVault,outputVault=direction===1?baseVault:quoteVault,inputAmount=1000n,outputAmount=300n,fee=50,rent=77,clock=200n,net=direction===1?992n:1000n;
 const outer=[],prefix=(programId,type,info)=>outer.push({programId,parsed:{type,info}}),born=new Set(),temporary=new Set(),nativeExpected={value:-fee};
 function birth(account,asset){born.add(account);prefix(SYSTEM,seeded?'createAccountWithSeed':'createAccount',{source:creator,newAccount:account,owner:TOKEN,space:165,lamports:rent,...(seeded?{base:creator,seed:account===inputUser?'input':'output'}:{})});prefix(TOKEN,'initializeAccount3',{account,mint:asset,owner:creator});if(asset!==WSOL)nativeExpected.value-=rent;}
 if(inputMint===WSOL){birth(inputUser,WSOL);temporary.add(inputUser);prefix(SYSTEM,'transfer',{source:creator,destination:inputUser,lamports:Number(inputAmount)});prefix(TOKEN,'syncNative',{account:inputUser});nativeExpected.value-=Number(inputAmount);}
 if(outputMint===WSOL){birth(outputUser,WSOL);temporary.add(outputUser);nativeExpected.value+=Number(outputAmount);}
 else if(birthOutput)birth(outputUser,outputMint);
 const instructionIndex=outer.length,data=Buffer.alloc(24);Buffer.from('f8c69e91e17587c8','hex').copy(data);data.writeBigUInt64LE(inputAmount,8);data.writeBigUInt64LE(250n,16);outer.push({programId:DBC,accounts,data});
 for(const account of temporary)prefix(TOKEN,'closeAccount',{account,owner:creator,destination:creator});
 const decimals=asset=>asset===base?6:9,transfer=(source,destination,asset,owner,amount)=>({programId:TOKEN,stackHeight:2,parsed:{type:'transferChecked',info:{source,destination,mint:asset,authority:owner,tokenAmount:{amount:String(amount),decimals:decimals(asset)}}}});
 function event(name,length){const b=Buffer.alloc(length);Buffer.from('e445a52e51cb9a1d','hex').copy(b);createHash('sha256').update('event:'+name).digest().copy(b,8,0,8);pk(pool).toBuffer().copy(b,16);pk(config).toBuffer().copy(b,48);b[80]=direction;return b;}
 const e1=event('EvtSwap',170),e2=event('EvtSwap2',195),e3=event('EvtSwap3',172);for(const [b,fields]of [[e1,[[82,inputAmount],[90,250n],[98,net],[106,outputAmount],[114,12345n],[130,6n],[138,2n],[146,0n],[154,inputAmount],[162,clock]]],[e2,[[82,inputAmount],[90,250n],[99,inputAmount],[107,net],[115,0n],[123,outputAmount],[131,12345n],[147,6n],[155,2n],[163,0n],[171,9000n],[179,100000n],[187,clock]]],[e3,[[84,inputAmount],[92,inputAmount],[100,outputAmount],[108,outputAmount],[116,6n],[124,2n],[132,0n],[140,12345n],[156,9000n],[164,clock]]]])for(const [offset,value]of fields)b.writeBigUInt64LE(value,offset);
 const child=[transfer(inputUser,inputVault,inputMint,creator,inputAmount),transfer(outputVault,outputUser,outputMint,authority,outputAmount),...[e1,e2,e3].map(data=>({programId:DBC,accounts:[eventAuthority],stackHeight:2,data}))];
 const keys=[...new Set([creator,...accounts,SYSTEM])],accountKeys=keys.map(pubkey=>({pubkey,signer:pubkey===creator,writable:true})),preBalances=keys.map(()=>1000),postBalances=[...preBalances],preTokenBalances=[],postTokenBalances=[];
 preBalances[0]=1000000;postBalances[0]=1000000+nativeExpected.value;
 const row=(account,asset,owner,amount)=>({accountIndex:keys.indexOf(account),mint:asset,owner,programId:TOKEN,uiTokenAmount:{amount:String(amount),decimals:decimals(asset)}});
 for(const [vault,asset]of [[baseVault,base],[quoteVault,quote]]){const start=1000000n,end=start+(vault===inputVault?inputAmount:-outputAmount);preTokenBalances.push(row(vault,asset,authority,start));postTokenBalances.push(row(vault,asset,authority,end));if(asset===WSOL){preBalances[keys.indexOf(vault)]=Number(start)+rent;postBalances[keys.indexOf(vault)]=Number(end)+rent;}}
 for(const [account,asset]of [[inputUser,inputMint],[outputUser,outputMint]]){if(temporary.has(account)){preBalances[keys.indexOf(account)]=0;postBalances[keys.indexOf(account)]=0;continue;}const before=born.has(account)?0n:10000n,after=before+(account===inputUser?-inputAmount:outputAmount);if(!born.has(account))preTokenBalances.push(row(account,asset,creator,before));else{preBalances[keys.indexOf(account)]=0;postBalances[keys.indexOf(account)]=rent;}postTokenBalances.push(row(account,asset,creator,after));}
 const signature='generated-dbc-exchange-'+seed+'-'+direction+'-'+targetRole,transaction={version:'legacy',slot:1234,blockTime:201,transaction:{signatures:[signature],message:{accountKeys,instructions:outer}},meta:{err:null,fee,preBalances,postBalances,preTokenBalances,postTokenBalances,innerInstructions:[{index:instructionIndex,instructions:child}]}};
 return {mint,creator,signature,transaction,accounts,base,quote,inputMint,outputMint,inputAmount,outputAmount,instructionIndex,child,e1,e2,e3,inputUser,outputUser,baseVault,quoteVault};
}
const inspect=f=>inspectDirectDbcTrade(f);
for(const direction of [0,1])for(const targetRole of ['base','quote'])test(`unrelated generated direct DBC ${direction} target ${targetRole} verifies actual actor exchange roles`,()=>{
 const f=fixture({seed:10+direction*10+(targetRole==='quote'?5:0),direction,targetRole}),r=inspect(f),sale=f.inputMint===f.mint;assert.equal(r.status,'verified_target_trade',r.reason);assert.equal(r.event.type,sale?'VERIFIED_SALE':'PURCHASE');assert.equal(r.event.amountRaw,String(sale?f.inputAmount:f.outputAmount));assert.equal(r.event.quoteMint,sale?f.outputMint:f.inputMint);assert.equal(r.event.quoteAmountRaw,String(sale?f.outputAmount:f.inputAmount));assert.equal(r.event.protocolClockTimestamp,200);assert.equal(r.event.timestamp,201);assert.equal(r.event.historyComplete,false);assert.equal(r.event.creator,f.creator);assert.equal(r.event.observedSwapFees.grossTargetDispositionIncludesFees,sale&&direction===1);
});
for(const direction of [0,1])test(`temporary WSOL ${direction===1?'funding':'output refund'} and account rent reconcile without invented token balances`,()=>{
 const f=fixture({seed:50+direction,direction,native:true,birthOutput:direction===1}),r=inspect(f);assert.equal(r.status,'verified_target_trade',r.reason);assert.equal(r.event.quoteMint,WSOL);assert.equal(r.event.quoteSettlement,'verified_native_and_wrapped_sol_boundary');
});
test('assessed quote disposition preserves gross input, actual counter asset and included quote fees',()=>{const f=fixture({seed:80,targetRole:'quote'}),e=inspect(f).event;assert.equal(e.type,'VERIFIED_SALE');assert.equal(e.amountRaw,'1000');assert.equal(e.quoteMint,f.base);assert.equal(e.quoteAmountRaw,'300');assert.equal(e.inputAfterTradingFeesRaw,'992');assert.deepEqual(e.observedSwapFees,{mint:f.quote,tradingFeeRaw:'6',protocolFeeRaw:'2',referralFeeRaw:'0',includedInGrossInput:true,grossTargetDispositionIncludesFees:true});assert.equal(e.usdValue,undefined);});
const changes=[
 ['PDA spoof',f=>{f.accounts[2]=key(101);}],
 ['different swap actor',f=>{f.accounts[9]=key(102);}],
 ['missing signer',f=>{f.transaction.transaction.message.accountKeys[0].signer=false;}],
 ['unsupported Token2022',f=>{f.accounts[10]='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';}],
 ['referral role',f=>{f.accounts[12]=key(103);}],
 ['wrong instruction amount',f=>{f.transaction.transaction.message.instructions[f.instructionIndex].data.writeBigUInt64LE(999n,8);}],
 ['missing quote payment',f=>{f.child.splice(0,1);}],
 ['wrong quote authority',f=>{f.child[0].parsed.info.authority=key(104);}],
 ['wrong output destination',f=>{f.child[1].parsed.info.destination=key(105);}],
 ['wrong event pool',f=>{pk(key(106)).toBuffer().copy(f.e2,16);}],
 ['fee event disagreement',f=>{f.e3.writeBigUInt64LE(5n,116);}],
 ['typed event missing',f=>{f.child.pop();}],
 ['wrong event authority',f=>{f.child[2].accounts=[key(107)];}],
 ['CPI depth spoof',f=>{f.child[0].stackHeight=3;}],
 ['hidden extra actor transfer',f=>{f.child.push(structuredClone(f.child[0]));}],
 ['target balance mismatch',f=>{f.transaction.meta.postTokenBalances.find(b=>b.owner===f.creator&&b.mint===f.mint).uiTokenAmount.amount='10400';}],
 ['counter balance mismatch',f=>{f.transaction.meta.postTokenBalances.find(b=>b.owner===f.creator&&b.mint===f.inputMint).uiTokenAmount.amount='9001';}],
 ['native fee mismatch',f=>{f.transaction.meta.postBalances[0]--;}],
 ['authority change',f=>{f.transaction.transaction.message.instructions.unshift({programId:TOKEN,parsed:{type:'setAuthority',info:{account:f.inputUser}}});f.transaction.meta.innerInstructions[0].index++;}],
 ['same discriminator under DLMMPro',f=>{f.transaction.transaction.message.instructions[f.instructionIndex].programId='dPro1D5wiqnGMH8vMDG23jh35btTHoWdyqXjqkqxe8n';}],
 ['unknown router wrapper',f=>{f.transaction.transaction.message.instructions.unshift({programId:'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4',accounts:[],data:Buffer.from([1])});f.transaction.meta.innerInstructions[0].index++;}],
 ['duplicate balance index',f=>{f.transaction.meta.preTokenBalances.push(structuredClone(f.transaction.meta.preTokenBalances[0]));}],
 ['unknown raw token instruction',f=>{f.transaction.transaction.message.instructions.push({programId:TOKEN,accounts:[f.inputUser],data:Buffer.from([99])});}]
];
for(const [name,change]of changes)test('rejects '+name,()=>{const f=fixture({seed:90});change(f);assert.equal(inspect(f).event,null,name);});
for(const [name,change]of [
 ['missing initialization',f=>{f.transaction.transaction.message.instructions[1].parsed.info.owner=key(110);}],
 ['missing WSOL funding',f=>{const ix=f.transaction.transaction.message.instructions.find(i=>i.parsed?.type==='transfer');ix.parsed.info.lamports=999;}],
 ['unverified closure authority',f=>{f.transaction.transaction.message.instructions.at(-1).parsed.info.owner=key(111);}],
 ['unexplained rent',f=>{f.transaction.meta.postBalances[0]-=1;}]
])test('native boundary rejects '+name,()=>{const f=fixture({seed:120,native:true,birthOutput:true});change(f);assert.equal(inspect(f).event,null);});

for(const native of [false,true])test('deterministic seeded DBC account preserves token settlement and native rent '+native,()=>{const f=fixture({seed:150,native,birthOutput:true,seeded:true});assert.equal(inspect(f).event?.amountRaw,'300');});
for(const [name,change]of [['seed',i=>i.seed='bad'],['base',i=>i.base=key(200)],['size',i=>i.space=164],['owner',i=>i.owner=key(201)]])test('seeded DBC birth rejects '+name,()=>{const f=fixture({seed:160,native:true,birthOutput:true,seeded:true});change(f.transaction.transaction.message.instructions.find(x=>x.parsed?.type==='createAccountWithSeed').parsed.info);assert.equal(inspect(f).event,null);});
