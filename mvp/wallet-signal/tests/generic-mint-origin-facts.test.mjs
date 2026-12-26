import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,PublicKey,SystemProgram} from '@solana/web3.js';
import {createInitializeMintInstruction,createInitializeMint2Instruction,createMintToCheckedInstruction,TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID} from '@solana/spl-token';
import {inspectGenericMintOrigin,genericMintOriginEvidence} from '../lib/genericMintOriginFacts.mjs';
import {publicTokenObservation} from '../lib/tokenInvestigationStore.mjs';
const fresh=()=>Keypair.generate().publicKey;
function fixture({program=TOKEN_PROGRAM_ID,freeze=null,mint2=true,cpi=false,compiled=false,seeded=false}={}){
 const authority=fresh(),payer=fresh(),destination=fresh(),recipient=fresh(),parent=fresh(),base=fresh(),seed='generic-origin';
 const mint=seeded?new PublicKey(Buffer.from(awaitlessDerived(base,seed,program))):fresh();
 const init=(mint2?createInitializeMint2Instruction:createInitializeMintInstruction)(mint,6,authority,freeze,program);
 const create=seeded?SystemProgram.createAccountWithSeed({fromPubkey:payer,newAccountPubkey:mint,basePubkey:base,seed,lamports:1,space:82,programId:program}):SystemProgram.createAccount({fromPubkey:payer,newAccountPubkey:mint,lamports:1,space:82,programId:program});
 const issue=createMintToCheckedInstruction(mint,destination,authority,123456789012345n,6,[],program);
 const raw=[create,init,issue],addresses=[payer,mint,authority,base,destination,recipient,parent,SystemProgram.programId,program,...raw.flatMap(i=>i.keys.map(k=>k.pubkey))].map(p=>p.toBase58()).filter((k,i,a)=>a.indexOf(k)===i);
 const keys=addresses.map(pubkey=>({pubkey,signer:[payer,authority,...(seeded?[base]:[mint])].some(p=>p.toBase58()===pubkey),writable:true}));
 const ix=i=>({programId:i.programId.toBase58(),accounts:i.keys.map(k=>k.pubkey.toBase58()),data:Buffer.from(i.data)});
 const instructions=cpi?[{programId:parent.toBase58(),accounts:[mint.toBase58()],data:Buffer.from([1])}]:raw.map(ix);
 const tx={version:compiled?0:'legacy',slot:123,blockTime:100,transaction:{signatures:['synthetic-generic-origin'],message:{accountKeys:keys,instructions}},meta:{err:null,innerInstructions:cpi?[{index:0,instructions:raw.map(i=>({...ix(i),stackHeight:2}))}]:[],preTokenBalances:[{accountIndex:addresses.indexOf(destination.toBase58()),mint:mint.toBase58(),owner:recipient.toBase58(),programId:program.toBase58(),uiTokenAmount:{amount:'0',decimals:6}}],postTokenBalances:[{accountIndex:addresses.indexOf(destination.toBase58()),mint:mint.toBase58(),owner:recipient.toBase58(),programId:program.toBase58(),uiTokenAmount:{amount:'123456789012345',decimals:6}}]}};
 if(cpi)tx.meta.logMessages=[`Program ${parent.toBase58()} invoke [1]`,...raw.flatMap(i=>[`Program ${i.programId.toBase58()} invoke [2]`,`Program ${i.programId.toBase58()} success`]),`Program ${parent.toBase58()} success`];
 if(compiled){const ordered=[...keys.filter(k=>k.signer),...keys.filter(k=>!k.signer)],loaded=ordered.splice(-2),index=k=>[...ordered,...loaded].findIndex(x=>x.pubkey===k),convert=i=>({programIdIndex:index(i.programId),accounts:i.accounts.map(index),data:i.data,...(i.stackHeight?{stackHeight:i.stackHeight}:{})});const m=tx.transaction.message;m.staticAccountKeys=ordered.map(k=>k.pubkey);delete m.accountKeys;m.header={numRequiredSignatures:ordered.filter(k=>k.signer).length};m.instructions=m.instructions.map(convert);tx.meta.innerInstructions=tx.meta.innerInstructions.map(g=>({...g,instructions:g.instructions.map(convert)}));tx.meta.loadedAddresses={writable:loaded.map(k=>k.pubkey),readonly:[]};for(const n of ['preTokenBalances','postTokenBalances'])for(const b of tx.meta[n])b.accountIndex=index(destination.toBase58());}
 return {mint:mint.toBase58(),transaction:tx,authority:authority.toBase58(),destination:destination.toBase58(),initBytes:init.data.length};
}
import {createHash} from 'node:crypto';
function awaitlessDerived(base,seed,owner){return createHash('sha256').update(Buffer.concat([base.toBuffer(),Buffer.from(seed),owner.toBuffer()])).digest();}
for(const program of [TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID])for(const mint2 of [false,true])for(const freeze of [null,fresh()])test(`canonical SDK ${program.equals(TOKEN_PROGRAM_ID)?'SPL':'T22'} ${mint2?'Mint2':'Mint'} ${freeze?'freeze':'no-freeze'}`,()=>{const f=fixture({program,mint2,freeze});assert.equal(f.initBytes,freeze?67:35);const r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,2);assert.equal(r.facts[0].initialMintAuthority,f.authority);assert.equal(r.facts[0].initialFreezeAuthority,freeze?.toBase58()??null);assert.equal(r.facts[1].creationMethod,'system_create_account');assert.equal(r.facts[0].firstEverBirthVerified,false);assert.equal(r.facts[0].creatorIdentityEstablished,false);});
for(const compiled of [false,true])test(`CPI canonical raw mint and exact issuance, versioned ALT=${compiled}`,()=>{const f=fixture({cpi:true,compiled});const r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,2,JSON.stringify(r.diagnostics));assert.equal(r.facts[0].instructionIndex,0);assert.equal(r.facts[0].innerInstructionIndex,1);assert.equal(r.cpiIssuanceFacts.length,1,JSON.stringify(r.diagnostics));const e=r.cpiIssuanceFacts[0];assert.equal(e.innerInstructionIndex,2);assert.equal(e.amountRaw,'123456789012345');assert.equal(e.allocationBalanceVerified,false);assert.equal(e.recipientAuthorityAtTransaction,null);assert.equal(e.authorityAuthorization,'cpi_with_transaction_signer');assert.equal(e.economicCreatorEstablished,false);});
test('matching seeded creation verifies derivation without equating base or payer with creator',()=>{const f=fixture({seeded:true}),r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,2);assert.equal(r.facts[1].creationMethod,'system_create_with_seed');assert.equal(r.facts[1].creator,undefined);});
test('CPI nonsigner invocation proves instruction authorization without controller',()=>{const f=fixture({cpi:true});f.transaction.transaction.message.accountKeys.find(k=>k.pubkey===f.authority).signer=false;const r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,2);assert.equal(r.cpiIssuanceFacts.length,1);assert.equal(r.cpiIssuanceFacts[0].authorityAuthorization,'successful_canonical_token_invocation');assert.equal(r.cpiIssuanceFacts[0].beneficialOwnershipEstablished,false);});
test('instruction-only CPI issuance does not invent recipient control',()=>{const f=fixture({cpi:true});f.transaction.meta.preTokenBalances=[];f.transaction.meta.postTokenBalances=[];const r=inspectGenericMintOrigin(f);assert.equal(r.cpiIssuanceFacts.length,1);assert.equal(r.cpiIssuanceFacts[0].allocationBalanceVerified,false);assert.equal(r.cpiIssuanceFacts[0].recipientAuthorityAtTransaction,null);});
for(const [name,mutate]of [
 ['wrong mint',f=>f.mint=fresh().toBase58()],
 ['duplicate inner group',f=>f.transaction.meta.innerInstructions.push(structuredClone(f.transaction.meta.innerInstructions[0]))],
 ['invalid coordinate',f=>f.transaction.meta.innerInstructions[0].index=1],
 ['failed receipt',f=>f.transaction.meta.err={InstructionError:[0,'error']}],
 ['multiple initialization/recreation',f=>f.transaction.meta.innerInstructions[0].instructions.push(structuredClone(f.transaction.meta.innerInstructions[0].instructions[1]))],
 ['closure',f=>f.transaction.meta.innerInstructions[0].instructions.push({programId:TOKEN_PROGRAM_ID.toBase58(),parsed:{type:'closeAccount',info:{account:f.mint}}})],
 ['raw closure',f=>f.transaction.meta.innerInstructions[0].instructions.push({programId:TOKEN_PROGRAM_ID.toBase58(),accounts:[f.mint],data:Buffer.from([9])})],
 ['malformed freeze-option',f=>f.transaction.meta.innerInstructions[0].instructions[1].data[34]=2],
])test(`reject ${name}`,()=>{const f=fixture({cpi:true});mutate(f);const r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,0,JSON.stringify(r));});
test('seeded wrong derivation never verifies creation',()=>{const f=fixture({seeded:true});f.transaction.transaction.message.instructions[0].data[52]^=1;assert.equal(inspectGenericMintOrigin(f).facts.some(x=>x.type==='MINT_ACCOUNT_CREATION'),false);});
test('wrong destination delta never becomes verified CPI allocation',()=>{const f=fixture({cpi:true});f.transaction.meta.postTokenBalances[0].uiTokenAmount.amount='9';const r=inspectGenericMintOrigin(f);assert.equal(r.facts.length,2);assert.equal(r.cpiIssuanceFacts.length,1);assert.equal(r.cpiIssuanceFacts[0].allocationBalanceVerified,false);assert.equal(r.cpiIssuanceFacts[0].balanceAfterRaw,null);});
test('bounded public projection revalidates raw cache, strips raw and forged typed claims',()=>{const f=fixture({cpi:true});const observation={mint:f.mint,transactionCache:[f.transaction],tokenOriginEvidence:{facts:[{creator:true,amountRaw:'fake'}]}};const p=publicTokenObservation(observation);assert.equal(p.transactionCache,undefined);assert.equal(p.tokenOriginEvidence.facts.length,2);assert.equal(p.tokenOriginEvidence.cpiIssuanceFacts.length,1);assert.equal(JSON.stringify(p).includes('staticAccountKeys'),false);assert.equal(publicTokenObservation({...observation,transactionCache:[]}).tokenOriginEvidence.facts.length,0);});
test('duplicate receipts deduplicate and semantic conflicts quarantine the entire signature',()=>{const f=fixture();assert.equal(genericMintOriginEvidence(f.mint,[f.transaction,f.transaction]).facts.length,2);const other=structuredClone(f.transaction);other.transaction.message.instructions[1].data[1]=7;assert.equal(genericMintOriginEvidence(f.mint,[f.transaction,other]).facts.length,0);});
test('invalid empty identities never crash or fabricate facts',()=>{for(const x of [undefined,{}, {mint:'bad'}, {mint:fresh().toBase58()}])assert.deepEqual(inspectGenericMintOrigin(x).facts,[]);assert.equal(genericMintOriginEvidence(undefined,[]),null);});
test('parsed initialization preserves omitted freeze authority as unknown, not verified absence',()=>{const f=fixture();const ix=f.transaction.transaction.message.instructions[1];f.transaction.transaction.message.instructions[1]={programId:ix.programId,parsed:{type:'initializeMint2',info:{mint:f.mint,decimals:6,mintAuthority:f.authority}}};const r=inspectGenericMintOrigin(f);assert.equal(r.facts[0].initialFreezeAuthorityStatus,'not_reported');assert.equal(r.facts[0].initialFreezeAuthority,null);});
test('canonical later authority revocation does not erase receipt-local original authority',()=>{const f=fixture();f.transaction.transaction.message.instructions.push({programId:TOKEN_PROGRAM_ID.toBase58(),parsed:{type:'setAuthority',info:{account:f.mint,authorityType:'mintTokens',authority:f.authority,newAuthority:null}}});const r=inspectGenericMintOrigin(f);assert.equal(r.facts[0].initialMintAuthority,f.authority);assert.equal(r.facts[0].currentMintAuthority,undefined);});
test('retained actual launch receipt supplies generic origin independently of its protocol creator role',async()=>{const {readFile}=await import('node:fs/promises');const saved=JSON.parse(await readFile(new URL('./fixtures/creator-launch-447328096.json',import.meta.url)));const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',r=inspectGenericMintOrigin({mint,transaction:saved.transaction});assert.equal(r.facts.length,2);assert.equal(r.facts[0].initialMintAuthority,'TSLvdd1pWpHVjahSpsvCXUbgwsL3JAcvokwaKt1eokM');assert.equal(r.facts[0].instructionIndex,2);assert.equal(r.facts[0].innerInstructionIndex,2);assert.equal(r.facts[1].innerInstructionIndex,0);assert.equal(r.facts[1].space,234);assert.equal(r.cpiIssuanceFacts.length,1);assert.equal(r.cpiIssuanceFacts[0].authorityAuthorization,'successful_canonical_token_invocation');assert.equal(r.cpiIssuanceFacts[0].allocationBalanceVerified,false);});
test('mint-only autonomous pipeline persists bounded raw origin and CPI facts through warm provider loss',async()=>{const {investigateToken}=await import('../lib/boundedTokenInvestigation.mjs');const f=fixture({cpi:true}),now=()=>200000;const rpc=async method=>{if(method==='getTransactionsForAddress')return {data:[f.transaction],paginationToken:null};if(method==='getSignaturesForAddress')return [];throw Error('OTHER_SCOPES_UNAVAILABLE');};const cold=await investigateToken({mint:f.mint,rpc,now});assert.equal(cold.creator.creator,undefined);assert.equal(cold.transactionCache.length,1);assert.equal(cold.tokenOriginEvidence.facts.length,2);assert.equal(cold.tokenOriginEvidence.cpiIssuanceFacts.length,1);assert.equal(cold.tokenIssuanceEvidence.facts.length,0,'inner facts never enter outer-only issuance archive');assert.equal(cold.creator.events,undefined);const warm=await investigateToken({mint:f.mint,previousObservation:JSON.parse(JSON.stringify(cold)),now,rpc:async method=>{if(method==='getSignaturesForAddress')return [];throw Error('UNAVAILABLE');}});assert.equal(warm.tokenOriginEvidence.facts.length,2);assert.equal(warm.tokenOriginEvidence.cpiIssuanceFacts.length,1);assert.equal(warm.creator.creator,undefined);assert.ok(warm.execution.requests<=18);assert.equal(publicTokenObservation(warm).transactionCache,undefined);});
test('receipt hash variants abstain despite identical semantic facts pending compatibility verification',()=>{const f=fixture(),other=structuredClone(f.transaction);other.meta.computeUnitsConsumed=12;const e=genericMintOriginEvidence(f.mint,[f.transaction,other]);assert.equal(e.facts.length,0);assert.ok(e.diagnostics.some(d=>d.reason==='conflicting_receipts'));});
test('mixed outer/inner issuance cannot publish a partial balance-reconciliation group',()=>{const f=fixture({cpi:true}),inner=f.transaction.meta.innerInstructions[0].instructions;f.transaction.transaction.message.instructions.push({...structuredClone(inner[2]),stackHeight:null});f.transaction.meta.logMessages.push(`Program ${inner[2].programId} invoke [1]`,`Program ${inner[2].programId} success`);f.transaction.meta.postTokenBalances[0].uiTokenAmount.amount='246913578024690';const r=inspectGenericMintOrigin(f);assert.equal(r.cpiIssuanceFacts.length,0);assert.ok(r.diagnostics.some(d=>d.reason==='mixed_outer_inner_issuance_group_unprojected'));});

for(const [name,mutate] of [
 ['missing trace',tx=>delete tx.meta.logMessages],
 ['forged trace',tx=>tx.meta.logMessages=tx.meta.logMessages.map(s=>'Program log: '+s)],
 ['unmatched trace',tx=>tx.meta.logMessages.splice(1,2)],
 ['caught failed System CPI',tx=>tx.meta.logMessages[2]=tx.meta.logMessages[2].replace(' success',' failed: caught')],
 ['caught failed initialize CPI',tx=>tx.meta.logMessages[4]=tx.meta.logMessages[4].replace(' success',' failed: caught')],
 ['caught failed signer mint CPI',tx=>tx.meta.logMessages[6]=tx.meta.logMessages[6].replace(' success',' failed: caught')],
])test(`all inner origin facts require successful complete invocation: ${name}`,()=>{const f=fixture({cpi:true});mutate(f.transaction);const r=inspectGenericMintOrigin(f);assert.equal(f.transaction.meta.err,null);assert.equal(r.facts.length,0);assert.equal(r.cpiIssuanceFacts.length,0);});
for(const mode of ['valid','caught_failure','missing','forged','unmatched'])test(`multisig CPI requires complete successful invocation: ${mode}`,()=>{const f=fixture({cpi:true}),tx=f.transaction,inner=tx.meta.innerInstructions[0].instructions,program=inner[2].programId;inner[2]={programId:program,stackHeight:2,parsed:{type:'mintToChecked',info:{mint:f.mint,account:f.destination,multisigMintAuthority:f.authority,signers:[f.authority],tokenAmount:{amount:'123456789012345',decimals:6}}}};if(mode==='caught_failure')tx.meta.logMessages[6]=`Program ${program} failed: caught`;if(mode==='missing')delete tx.meta.logMessages;if(mode==='forged')tx.meta.logMessages=tx.meta.logMessages.map(s=>'Program log: '+s);if(mode==='unmatched')tx.meta.logMessages.splice(5,2);const r=inspectGenericMintOrigin(f);assert.equal(tx.meta.err,null);assert.equal(r.cpiIssuanceFacts.length,mode==='valid'?1:0);if(mode==='valid')assert.equal(r.cpiIssuanceFacts[0].authorityAuthorization,'cpi_with_transaction_multisig_signers');else assert.equal(r.facts.length,0);});

import bs58 from 'bs58';
import {identifyMintCreation,projectMintCreation} from '../lib/genericMintOriginFacts.mjs';

function creationFixture(opts={}){
 const {mint,transaction:tx}=fixture(opts);
 const m=tx.transaction.message;
 const keys=m.accountKeys?.map(k=>k.pubkey)??[...m.staticAccountKeys,...tx.meta.loadedAddresses.writable];
 tx.meta.preBalances=keys.map(()=>0);
 tx.meta.postBalances=keys.map(k=>k===mint?1:0);
 const count=m.header?.numRequiredSignatures??m.accountKeys.filter(k=>k.signer).length;
 tx.transaction.signatures=Array.from({length:count},(_,i)=>bs58.encode(Buffer.alloc(64,i+2)));
 if(!opts.cpi)tx.meta.logMessages=m.instructions.flatMap(ix=>{
  const id=ix.programId??keys[ix.programIdIndex];
  return ['Program '+id+' invoke [1]','Program '+id+' success'];
 });
 return {mint,tx};
}
for(const program of [TOKEN_PROGRAM_ID,TOKEN_2022_PROGRAM_ID])for(const compiled of [true,false]){
 test('transaction-local top-level origin '+program+' compiled='+compiled,()=>{
  const {mint,tx}=creationFixture({program,compiled,mint2:compiled});
  const observation={mint,transactionCache:[tx],mintCreation:{mechanism:'forged'}};
  const result=publicTokenObservation(observation).mintCreation;
  assert.equal(result.mechanism,program===TOKEN_PROGRAM_ID?'direct_spl':'token_2022');
  assert.equal(result.creatorEvidence,null);
  assert.equal(result.firstEverBirthVerified,false);
  assert.equal(result.issuance[0].amountRaw,'123456789012345');
  assert.deepEqual(projectMintCreation({mint},{receipts:[{transaction:tx}]}),result);
  assert.equal(projectMintCreation(observation,{quarantinedSignatures:['variant']}).mechanism,'unknown');
  const variant=structuredClone(tx);variant.slot++;
  assert.equal(projectMintCreation(observation,{receipts:[{transaction:variant}]}).mechanism,'unknown');
 });
}
test('nested Token-2022 is not a direct or custom proof, with either Compute Budget log format',()=>{
 const {mint,tx}=creationFixture({cpi:true,program:TOKEN_2022_PROGRAM_ID});
 const m=tx.transaction.message,programId='ComputeBudget111111111111111111111111111111';
 m.accountKeys.push({pubkey:programId,signer:false,writable:false});
 m.instructions.unshift({programId,accounts:[],data:Buffer.from([2,1,0,0,0])});
 tx.meta.innerInstructions[0].index=1;
 for(const explicit of [false,true]){
  if(explicit)tx.meta.logMessages.unshift('Program '+programId+' invoke [1]','Program '+programId+' success');
  const r=identifyMintCreation(mint,[tx]);
  assert.equal(r.mechanism,'unknown');
  assert.equal(r.programFamily,'token_2022');
  assert.equal(r.parent.programId,m.instructions[1].programId);
  assert.deepEqual(r.initialization,{outer:1,inner:1});
  assert.equal(r.creatorEvidence,null);
 }
 const broken=structuredClone(tx);broken.meta.logMessages.pop();
 assert.equal(identifyMintCreation(mint,[broken]).reason,'incomplete_invocation_trace');
});
test('a nested wrapper is distinct from the immediate executing program',()=>{
 const {mint,tx}=creationFixture({cpi:true}),m=tx.transaction.message;
 const child=m.instructions[0],wrapper=fresh().toBase58();
 m.accountKeys.push({pubkey:wrapper,signer:false});
 m.instructions=[{programId:wrapper,accounts:[mint,child.programId],data:Buffer.from([1])}];
 const group=tx.meta.innerInstructions[0];
 group.instructions.forEach(ix=>ix.stackHeight=3);
 group.instructions.unshift({...child,stackHeight:2});
 tx.meta.logMessages=['Program '+wrapper+' invoke [1]',...tx.meta.logMessages.map(s=>s.replace('[2]','[3]').replace('[1]','[2]')),'Program '+wrapper+' success'];
 const r=identifyMintCreation(mint,[tx]);
 assert.deepEqual(r.parent,{outer:0,inner:0,programId:child.programId});
 assert.equal(r.mechanism,'unknown');
 group.instructions[2].stackHeight=2;
 assert.equal(identifyMintCreation(mint,[tx]).reason,'incomplete_invocation_trace');
});
for(const [name,mutate] of [
 ['failure',tx=>tx.meta.err='error'],
 ['caught error',tx=>tx.meta.logMessages.push('Program 11111111111111111111111111111111 failed: caught')],
 ['truncation',tx=>tx.meta.logMessages.push('Log truncated')],
 ['wrong owner',tx=>tx.transaction.message.instructions[0].data[20]^=1],
 ['existing balance',tx=>tx.meta.preBalances.fill(1)],
 ['missing signer',tx=>tx.transaction.message.accountKeys[1].signer=false],
 ['missing birth',tx=>{tx.transaction.message.instructions.shift();tx.meta.logMessages.splice(0,2);}],
 ['issuance alone',tx=>{tx.transaction.message.instructions.splice(0,2);tx.meta.logMessages.splice(0,4);}]
])test('abstain on '+name,()=>{
 const {mint,tx}=creationFixture();mutate(tx);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
});

test('Token-2022 metadata pointer requires an exact initialization and adequate allocated space',()=>{
 const {mint,tx}=creationFixture({program:TOKEN_2022_PROGRAM_ID});
 const list=tx.transaction.message.instructions;
 list[0].data.writeBigUInt64LE(234n,12);
 const programId=TOKEN_2022_PROGRAM_ID.toBase58();
 const pointer={programId,accounts:[mint],data:Buffer.concat([Buffer.from([39,0]),Buffer.alloc(32),new PublicKey(mint).toBuffer()])};
 list.splice(1,0,pointer);
 tx.meta.logMessages.splice(2,0,'Program '+programId+' invoke [1]','Program '+programId+' success');
 const r=identifyMintCreation(mint,[tx]);
 assert.equal(r.mechanism,'token_2022');
 assert.deepEqual(r.observedExtensionInstructions,[{outer:1,inner:null,type:'initializeMetadataPointer'}]);
 assert.equal(r.extensionLayoutVerified,false);
 list[0].data.writeBigUInt64LE(233n,12);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
 list[0].data.writeBigUInt64LE(234n,12);
 pointer.data[1]=1;
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
});

test('Classic None authority allows zero padding only. Signed instruction bytes remain unchanged.',()=>{
 const {mint,tx}=creationFixture();
 const init=tx.transaction.message.instructions[1];
 init.data=Buffer.concat([init.data,Buffer.alloc(32)]);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'direct_spl');
 assert.equal(init.data.length,67);
 init.data[66]=1;
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
});
test('creation may include authority revocation, never a substituted mint or unknown instruction',()=>{
 const {mint,tx}=creationFixture();
 const programId=TOKEN_PROGRAM_ID.toBase58();
 const [authority]=tx.transaction.message.instructions[0].accounts;
 const revoke={programId,accounts:[mint,authority],data:Buffer.from([6,0,0])};
 tx.transaction.message.instructions.push(revoke);
 tx.meta.logMessages.push('Program '+programId+' invoke [1]','Program '+programId+' success');
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'direct_spl');
 revoke.accounts[0]=authority;
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
 revoke.accounts[0]=mint;
 revoke.data=Buffer.from([6,0,0,0,1]);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
});
test('fee configuration requires the exact Token-2022 layout and valid basis points',()=>{
 const {mint,tx}=creationFixture({program:TOKEN_2022_PROGRAM_ID});
 const programId=TOKEN_2022_PROGRAM_ID.toBase58();
 const list=tx.transaction.message.instructions;
 list[0].data.writeBigUInt64LE(278n,12);
 const data=Buffer.alloc(14);
 data[0]=26;data.writeUInt16LE(400,4);
 list.splice(1,0,{programId,accounts:[mint],data});
 tx.meta.logMessages.splice(2,0,'Program '+programId+' invoke [1]','Program '+programId+' success');
 const r=identifyMintCreation(mint,[tx]);
 assert.equal(r.mechanism,'token_2022');
 assert.equal(r.observedExtensionInstructions[0].type,'initializeTransferFeeConfig');
 assert.equal(r.extensionLayoutVerified,false);
 list[0].data.writeBigUInt64LE(277n,12);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
 list[0].data.writeBigUInt64LE(278n,12);
 data.writeUInt16LE(10001,4);
 assert.equal(identifyMintCreation(mint,[tx]).mechanism,'unknown');
});

test('Metaplex fungible CreateV1 binds the mint, PDA, signing roles and deployment',()=>{
 const {mint,tx}=creationFixture({cpi:true});
 const m=tx.transaction.message,parent=m.instructions[0],old=parent.programId;
 const id='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
 const sysvar='Sysvar1nstructions1111111111111111111111111';
 const program=new PublicKey(id);
 const [metadata]=PublicKey.findProgramAddressSync([
  Buffer.from('metadata'),program.toBuffer(),new PublicKey(mint).toBuffer()
 ],program);
 const payer=m.accountKeys[0].pubkey,authority=m.accountKeys[2].pubkey;
 for(const pubkey of [id,sysvar,metadata.toBase58()]){
  m.accountKeys.push({pubkey,signer:false,writable:pubkey===metadata.toBase58()});
  tx.meta.preBalances.push(0);
  tx.meta.postBalances.push(0);
 }
 tx.slot=400000000;
 parent.programId=id;
 parent.accounts=[metadata.toBase58(),id,mint,authority,payer,authority,SystemProgram.programId.toBase58(),sysvar,TOKEN_PROGRAM_ID.toBase58()];
 parent.data=Buffer.from([42,0,...Array(12).fill(0),0,0,0,0,1,2,0,0,0,0,1,6,0]);
 tx.meta.logMessages=tx.meta.logMessages.map(s=>s.replace(old,id));
 const accepted=identifyMintCreation(mint,[tx]);
 assert.equal(accepted.mechanism,'metaplex_create_v1');
 assert.equal(accepted.programEvidence.metadata,metadata.toBase58());
 assert.equal(accepted.creatorEvidence,null);
 assert.equal(accepted.programEvidence.deploymentReference.sourceBuildVerified,false);
 for(const mutate of [
  t=>{t.slot=accepted.programEvidence.deploymentReference.upgradeSlot;},
  t=>{t.transaction.message.instructions[0].accounts[0]=payer;},
  t=>{t.transaction.message.instructions[0].accounts[3]=payer;},
  t=>{t.transaction.message.instructions[0].data[19]=4;},
  t=>{t.transaction.message.instructions[0].data[25]=9;},
  t=>{t.meta.logMessages=null;}
 ]){
  const candidate=structuredClone(tx);
  mutate(candidate);
  assert.equal(identifyMintCreation(mint,[candidate]).mechanism,'unknown');
 }
});
