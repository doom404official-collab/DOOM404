import bs58 from 'bs58';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Keypair,PublicKey} from '@solana/web3.js';
import {inspectLegacyDbcTrade} from '../lib/dbcLegacyTradeBoundary.mjs';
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

function legacy(f){f.child.pop(); f.transaction.meta.logMessages=trace(f.transaction);return f;}
function trace(tx){const logs=[];for(const [n,ix]of tx.transaction.message.instructions.entries()){const stack=[ix.programId];logs.push(`Program ${ix.programId} invoke [1]`);for(const c of tx.meta.innerInstructions.find(g=>g.index===n)?.instructions||[]){const depth=c.stackHeight;while(stack.length>=depth)logs.push(`Program ${stack.pop()} success`);logs.push(`Program ${c.programId} invoke [${depth}]`);stack.push(c.programId);}while(stack.length)logs.push(`Program ${stack.pop()} success`);}return logs;}
for(const direction of [0,1])for(const native of [false,true])test(`legacy two-event exact exchange direction${direction} native${native}`,()=>{const f=legacy(fixture({direction,native,birthOutput:native&&direction===1})),r=inspectLegacyDbcTrade(f);assert.equal(r.status,'verified_target_trade',r.reason);assert.equal(r.event.type,direction===1?'PURCHASE':'VERIFIED_SALE');assert.equal(r.event.historyComplete,false);assert.equal(r.event.observedSwapFees.denominationVerified,false);assert.equal(inspectLegacyDbcTrade(JSON.parse(JSON.stringify({mint:f.mint,creator:f.creator,signature:f.signature,transaction:f.transaction},(k,v)=>v?.type==='Buffer'?bs58.encode(Buffer.from(v.data)):v))).event.amountRaw,r.event.amountRaw);});
const negatives=[
 ['caught CPI failure',f=>f.transaction.meta.logMessages.splice(2,0,`Program ${TOKEN} failed: caught`)],
 ['missing runtime proof',f=>delete f.transaction.meta.logMessages],
 ['unrelated parent',f=>f.transaction.transaction.message.instructions[f.instructionIndex].programId=key(130)],
 ['wrong token program',f=>f.child[0].programId=key(131)],
 ['wrong mint',f=>f.child[1].parsed.info.mint=key(132)],
 ['wrong authority',f=>f.child[0].parsed.info.authority=key(133)],
 ['changed owner',f=>f.transaction.meta.postTokenBalances[0].owner=key(134)],
 ['extra token leg',f=>f.child.push(structuredClone(f.child[0]))],
 ['fee contradiction',f=>f.e2.writeBigUInt64LE(999n,107)],
 ['wrong pool',f=>f.transaction.transaction.message.instructions[f.instructionIndex].accounts[2]=key(135)],
 ['duplicate balance',f=>f.transaction.meta.postTokenBalances.push(f.transaction.meta.postTokenBalances[0])],
 ['event disagreement',f=>f.e1.writeBigUInt64LE(301n,106)]
];
for(const [name,mutate]of negatives)test(`legacy abstains ${name}`,()=>{const f=legacy(fixture());mutate(f);assert.equal(inspectLegacyDbcTrade(f).event,null);});
function initialized(){
 const f=legacy(fixture({native:true,birthOutput:true})),tx=f.transaction,m=tx.transaction.message,meta=tx.meta,rent=77,metadataProgram='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s',metadata=PublicKey.findProgramAddressSync([Buffer.from('metadata'),pk(metadataProgram).toBuffer(),pk(f.mint).toBuffer()],pk(metadataProgram))[0].toBase58();
 const extra=[metadata,metadataProgram];for(const pubkey of extra){m.accountKeys.push({pubkey,signer:false,writable:true});meta.preBalances.push(0);meta.postBalances.push(pubkey===metadata?rent:0);}
 m.accountKeys.find(k=>k.pubkey===f.mint).signer=true;
 const ix={programId:DBC,accounts:[f.accounts[1],f.accounts[0],f.creator,f.mint,WSOL,f.accounts[2],f.baseVault,f.quoteVault,metadata,metadataProgram,f.creator,TOKEN,TOKEN,SYSTEM,f.accounts[13],DBC],data:Buffer.concat([Buffer.from('8c55d7b06636684f','hex'),Buffer.alloc(12)])};
 const child=[],add=(programId,type,info)=>child.push({programId,stackHeight:2,parsed:{type,info}}),index=account=>m.accountKeys.findIndex(k=>k.pubkey===account);
 for(const [account,owner,space]of [[f.mint,TOKEN,82],[f.accounts[2],DBC,424],[f.baseVault,TOKEN,165],[f.quoteVault,TOKEN,165]]){add(SYSTEM,'createAccount',{source:f.creator,newAccount:account,owner,space,lamports:rent});meta.preBalances[index(account)]=0;meta.postBalances[index(account)]=rent;}
 add(TOKEN,'initializeMint2',{mint:f.mint,mintAuthority:f.accounts[0],decimals:6});
 for(const [account,mint]of [[f.baseVault,f.mint],[f.quoteVault,WSOL]])add(TOKEN,'initializeAccount3',{account,mint,owner:f.accounts[0]});
 child.push({programId:metadataProgram,stackHeight:2,accounts:[metadata,f.mint,f.accounts[0],f.creator,SYSTEM],data:Buffer.from([33])});
 child.push({programId:SYSTEM,stackHeight:3,parsed:{type:'transfer',info:{source:f.creator,destination:metadata,lamports:rent}}});
 add(TOKEN,'mintTo',{mint:f.mint,account:f.baseVault,mintAuthority:f.accounts[0],amount:'1000000'});
 add(TOKEN,'setAuthority',{mint:f.mint,authority:f.accounts[0],authorityType:'mintTokens',newAuthority:null});
 const event=Buffer.alloc(153);Buffer.from('e445a52e51cb9a1d','hex').copy(event);createHash('sha256').update('event:EvtInitializePool').digest().subarray(0,8).copy(event,8);for(const [value,offset]of [[f.accounts[2],16],[f.accounts[1],48],[f.creator,80],[f.mint,112]])pk(value).toBuffer().copy(event,offset);event.writeBigUInt64LE(200n,145);child.push({programId:DBC,stackHeight:2,accounts:[f.accounts[13]],data:event});
 m.instructions.unshift(ix);meta.innerInstructions[0].index++;meta.innerInstructions.unshift({index:0,instructions:child});f.instructionIndex++;
 meta.preTokenBalances=meta.preTokenBalances.filter(b=>![index(f.baseVault),index(f.quoteVault)].includes(b.accountIndex));
 const quote=meta.postTokenBalances.find(b=>b.accountIndex===index(f.quoteVault));quote.uiTokenAmount.amount='1000';meta.postBalances[index(f.quoteVault)]=1077;
 meta.postBalances[0]-=5*rent;meta.logMessages=trace(tx);return f;
}
test('unrelated generated canonical pool initialization then initial purchase has exact separate native accounting',()=>{const f=initialized(),r=inspectLegacyDbcTrade(f);assert.equal(r.status,'verified_target_trade',r.reason);assert.equal(r.event.type,'PURCHASE');assert.equal(r.event.amountRaw,'300');assert.equal(r.event.normalizationScope.creatorInitializationNativeDebitRaw,'385');assert.equal(r.event.quoteAmountRaw,'1000');assert.equal(r.event.instructionIndex,f.instructionIndex);assert.equal(r.event.historyComplete,false);});
for(const [name,change]of [
 ['owner',f=>f.transaction.meta.innerInstructions[0].instructions.find(i=>i.parsed?.type==='initializeAccount3').parsed.info.owner=key(155)],
 ['program',f=>f.transaction.meta.innerInstructions[0].instructions.find(i=>i.parsed?.type==='mintTo').programId=key(156)],
 ['mint amount',f=>f.transaction.meta.innerInstructions[0].instructions.find(i=>i.parsed?.type==='mintTo').parsed.info.amount='999999'],
 ['native debit',f=>f.transaction.meta.postBalances[0]--],
 ['caught prefix failure',f=>f.transaction.meta.logMessages.splice(2,0,`Program ${SYSTEM} failed: caught`)],
 ['recreation',f=>f.transaction.meta.innerInstructions[0].instructions.push(structuredClone(f.transaction.meta.innerInstructions[0].instructions[4]))],
 ['creator mismatch',f=>f.creator=key(157)]
])test(`initialization abstains ${name}`,()=>{const f=initialized();change(f);assert.equal(inspectLegacyDbcTrade(f).event,null);});
test('mint-only investigation processes origin purchase once and revalidates JSON-restored cache during provider loss',async()=>{
 const {investigateToken}=await import('../lib/boundedTokenInvestigation.mjs'),f=initialized(),calls=[];
 const rpc=async(method)=>{calls.push(method);if(method==='getTransactionsForAddress')return {data:[f.transaction],paginationToken:null};if(method==='getSignaturesForAddress')return [];throw Error('UNAVAILABLE_TEST_SCOPE');};
 const cold=await investigateToken({mint:f.mint,rpc,now:()=>210000});assert.equal(cold.creator.creator,f.creator);assert.equal(cold.creator.events.filter(e=>e.type==='PURCHASE').length,1);assert.equal(cold.creator.behaviourV2.ledger.purchasedRaw,'300');assert.equal(cold.creator.events.some(e=>e.type==='DIRECT_MINT_RECEIPT'),false);assert.ok(cold.execution.requests<=18);assert.equal(cold.creator.behaviourV2.historyComplete,false);
 const saved=JSON.parse(JSON.stringify(cold,(k,v)=>v?.type==='Buffer'?bs58.encode(Buffer.from(v.data)):v));
 const warm=await investigateToken({mint:f.mint,previousObservation:saved,now:()=>211000,rpc:async(method)=>{if(method==='getSignaturesForAddress')return [];throw Error('PROVIDER_LOST');}});assert.equal(warm.creator.behaviourV2.ledger.purchasedRaw,'300');assert.equal(warm.creator.events.filter(e=>e.type==='PURCHASE'&&e.independentlyVerified).length,1);assert.ok(warm.execution.requests<=18);
});
test('legacy archive contract rejects lost proof scope, hash, invented fee denomination and inconsistent settlement',async()=>{
 const {validLegacyDbcTradeContract}=await import('../lib/dbcLegacyTradeContract.mjs'),event=inspectLegacyDbcTrade(initialized()).event;assert.equal(validLegacyDbcTradeContract(event),true);
 for(const change of [e=>delete e.receiptSha256,e=>delete e.runtimeInvocationVerified,e=>e.normalizationScope.initializationInstructionIndex=e.instructionIndex,e=>e.observedSwapFees.mint=WSOL,e=>e.observedSwapFees.denominationVerified=true,e=>e.quoteAmountRaw='1001',e=>e.protocolOutputMint=key(160),e=>e.historyComplete=true]){const e=structuredClone(event);change(e);assert.equal(validLegacyDbcTradeContract(e),false);}
});
test('multiple authenticated mint legs into newly initialized pool are summed exactly without a creator allocation',()=>{const f=initialized(),g=f.transaction.meta.innerInstructions[0].instructions,i=g.findIndex(x=>x.parsed?.type==='mintTo'),mint=g[i];mint.parsed.info.amount='400000';const second=structuredClone(mint);second.parsed.info.amount='600000';g.splice(i+1,0,second);f.transaction.meta.logMessages=trace(f.transaction);const r=inspectLegacyDbcTrade(f);assert.equal(r.event?.type,'PURCHASE',r.reason);assert.equal(r.event.normalizationScope.mintIssuanceIntoPoolRaw,'1000000');assert.equal(r.event.amountRaw,'300');});
test('multiple swaps including opposing zero-net trades remain explicitly unsupported rather than inferred from net balance',()=>{const f=legacy(fixture()),outer=f.transaction.transaction.message.instructions,extra=structuredClone(outer[f.instructionIndex]);outer.push(extra);f.transaction.meta.innerInstructions.push({index:outer.length-1,instructions:structuredClone(f.child)});f.transaction.meta.logMessages=trace(f.transaction);const r=inspectLegacyDbcTrade(f);assert.equal(r.event,null);assert.equal(r.reason,'ambiguous_direct_dbc_swap_count');});
