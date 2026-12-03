import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair} from '@solana/web3.js';
import {discoverHistoricalTokenAccounts,reusableHistoricalAccountAssociation,CREATOR_ACCOUNT_ASSOCIATION_EPOCH} from '../lib/historicalAccountDiscovery.mjs';
import {collectCreatorTokenHistory} from '../lib/creatorTokenHistoryV1.mjs';
import {discoverCreatorHistoricalAccounts} from '../lib/creatorRecoveryPlan.mjs';
const key=()=>Keypair.generate().publicKey.toBase58();
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',T22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SYSTEM='11111111111111111111111111111111';
// Entirely synthetic source fixtures; no private receipts or cohort identities.
function fixture({program=TOKEN,lookup=false}={}){
 const mint=key(),creator=key(),account=key();
 const birth={programId:SYSTEM,parsed:{type:'createAccount',info:{source:creator,newAccount:account,owner:program,space:165,lamports:2039280}}};
 const init={programId:program,parsed:{type:'initializeAccount3',info:{account,mint,owner:creator}}};
 const close={programId:program,parsed:{type:'closeAccount',info:{account,destination:creator,owner:creator}}};
 const tx={slot:23,blockTime:20,version:0,transaction:{signatures:['synthetic-init-close'],message:{accountKeys:[creator,mint,program,SYSTEM,...(lookup?[]:[account])],instructions:[birth,init,close]}},meta:{err:null,preTokenBalances:[],postTokenBalances:[],...(lookup?{loadedAddresses:{writable:[account],readonly:[]}}:{})}};
 return {mint,creator,account,tx,birth,init,close};
}
const inspect=f=>discoverHistoricalTokenAccounts({transaction:f.tx,mint:f.mint,creator:f.creator});
for(const program of [TOKEN,T22])test('canonical initialized+closed account proves past nominal ownership for '+program,()=>{
 const f=fixture({program,lookup:true}),a=inspect(f);assert.equal(a.length,1);assert.equal(a[0].address,f.account);assert.equal(a[0].source,'finalized_initialized_closed_token_account');assert.equal(a[0].tokenProgram,program);assert.equal(a[0].decoderVersion,CREATOR_ACCOUNT_ASSOCIATION_EPOCH);assert.equal(reusableHistoricalAccountAssociation(a[0],f.mint,f.creator),true);
 assert.equal(reusableHistoricalAccountAssociation({...a[0],initializePoint:a[0].closePoint},f.mint,f.creator),false);
});
for(const [name,mutate]of [
 ['failed receipt',f=>f.tx.meta.err={}],
 ['reinitialization',f=>f.tx.transaction.message.instructions.splice(2,0,structuredClone(f.init))],
 ['account reuse',f=>f.tx.transaction.message.instructions.push(structuredClone(f.birth))],
 ['seeded account reuse',f=>f.tx.transaction.message.instructions.push({programId:SYSTEM,parsed:{type:'createAccountWithSeed',info:{newAccount:f.account,owner:TOKEN}}})],
 ['unknown parsed token mutation',f=>f.tx.transaction.message.instructions.splice(2,0,{programId:TOKEN,parsed:{type:'unsupportedFutureMutation',info:{account:f.account}}})],
 ['owner mutation',f=>f.tx.transaction.message.instructions.splice(2,0,{programId:TOKEN,parsed:{type:'setAuthority',info:{account:f.account,newAuthority:key()}}})],
 ['conflicting owner',f=>f.init.parsed.info.owner=key()],
 ['conflicting mint',f=>f.init.parsed.info.mint=key()],
 ['wrong system owner program',f=>f.birth.parsed.info.owner=T22],
 ['unknown token program',f=>f.init.programId=key()],
 ['close before initialization',f=>f.tx.transaction.message.instructions=[f.birth,f.close,f.init]],
 ['unknown token mutation',f=>f.tx.transaction.message.instructions.splice(2,0,{programId:TOKEN,accounts:[f.account],data:'1'})],
 ['missing exact message account',f=>f.tx.transaction.message.accountKeys=f.tx.transaction.message.accountKeys.filter(k=>k!==f.account)],
 ['invalid account key',f=>f.tx.transaction.message.accountKeys.push('invalid-public-key')],
 ['malformed loaded key',f=>f.tx.meta.loadedAddresses={writable:['invalid-public-key'],readonly:[]}],
 ['system assign after close',f=>f.tx.transaction.message.instructions.push({programId:SYSTEM,parsed:{type:'assign',info:{account:f.account,owner:SYSTEM}}})],
 ['malformed instruction account index',f=>f.tx.transaction.message.instructions.push({programId:TOKEN,accountKeyIndexes:[999],data:'1'})],
 ['duplicate message key',f=>f.tx.transaction.message.accountKeys.push(f.account)],
 ['undersized system birth',f=>f.birth.parsed.info.space=82],
 ['contradictory balance metadata',f=>f.tx.meta.preTokenBalances=[{accountIndex:4,mint:f.mint,owner:key(),programId:TOKEN,uiTokenAmount:{amount:'0'}}]],
 ['ATA label alone',f=>f.tx.transaction.message.instructions=[{programId:SYSTEM,parsed:{type:'createAssociatedTokenAccount',info:{account:f.account,mint:f.mint,wallet:f.creator}}},f.close]]
])test('initialized+closed discovery rejects '+name,()=>{const f=fixture();mutate(f);assert.deepEqual(inspect(f),[]);});
test('balance metadata plus initialization returns one association with its original provenance',()=>{
 const f=fixture();f.tx.meta.preTokenBalances=[{accountIndex:4,mint:f.mint,owner:f.creator,programId:TOKEN,uiTokenAmount:{amount:'0'}}];
 const result=inspect(f);assert.equal(result.length,1);assert.equal(result[0].source,'finalized_token_balance');
});
test('proof survives bounded checkpoint restoration without current ownership or events',async()=>{
 const f=fixture(),read=async(method,params)=>method==='getTokenAccountsByOwner'?{context:{slot:30},value:[]}:(assert.equal(params[0],f.account),{data:[],paginationToken:null});
 const first=await collectCreatorTokenHistory({mint:f.mint,creator:f.creator,origin:{proof:{creationTime:10}},knownTransactions:[f.tx],read});
 assert.equal(first.currentWallet.rawBalance,'0');assert.equal(first.targetAddress,f.account);assert.equal(first.transactions.length,0);assert.equal(first.checkpoint.historyComplete,false);
 const restored=await collectCreatorTokenHistory({mint:f.mint,creator:f.creator,origin:{proof:{creationTime:10}},knownTransactions:[],previous:{...first.checkpoint,completedTargets:[],addressWindowExhausted:false},read});
 assert.equal(restored.targetAddress,f.account);assert.equal(restored.checkpoint.accountAssociations[0].source,'finalized_initialized_closed_token_account');
});
test('wallet discovery revalidates old exhausted epoch once and retains same-epoch exhaustion',async()=>{
 const f=fixture(),origin={proof:{creationSlot:1,creationTime:10}},now=30000;let reads=0;
 const read=async(method,params)=>{reads++;assert.equal(method,'getTransactionsForAddress');assert.equal(params[1].paginationToken,undefined);return {data:[f.tx],paginationToken:null};};
 const old={version:1,mint:f.mint,creator:f.creator,exhausted:true,paginationToken:'old-cursor',assessedAt:new Date(now).toISOString()};
 const r=await discoverCreatorHistoricalAccounts({mint:f.mint,creator:f.creator,origin,recoveryReason:'no_recovered_events',checkpoint:{walletDiscovery:old},read,now});
 assert.equal(reads,1);assert.equal(r.associations[0].address,f.account);assert.equal(r.associationEpoch,CREATOR_ACCOUNT_ASSOCIATION_EPOCH);assert.equal(r.economicEventsInferred,false);assert.equal(r.historyComplete,false);
 const repeated=await discoverCreatorHistoricalAccounts({mint:f.mint,creator:f.creator,origin,recoveryReason:'no_recovered_events',checkpoint:{walletDiscovery:r},read,now});assert.equal(reads,1);assert.equal(repeated.status,'known_wallet_window_exhausted_archival_completeness_unverified');
});
