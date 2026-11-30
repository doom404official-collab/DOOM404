import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Keypair} from '@solana/web3.js';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const original=JSON.parse(fs.readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump',creator=verifyBoundedCreatorOrigin(original,mint).creator;
const fresh=()=>Keypair.generate().publicKey.toBase58();
function setup({cancel=false,extraReceipts=0,extraHistoryReceipts=0,oversizedDiscovery=false}={}){
 const origin=structuredClone(original);
 origin.meta.postTokenBalances=origin.meta.postTokenBalances.filter(b=>b.owner!==creator);
 const source=fresh(),historical=fresh(),sender=fresh(),current=fresh(),calls=[],controller=new AbortController();
 const row=(accountIndex,owner,amount)=>({accountIndex,mint,owner,programId:TOKEN,uiTokenAmount:{amount,decimals:6}});
 const association={version:0,slot:origin.slot+1,blockTime:origin.blockTime+1,transaction:{signatures:['discovery-association'],message:{accountKeys:[{pubkey:historical},{pubkey:creator}],instructions:[]}},meta:{err:null,innerInstructions:[],preTokenBalances:[row(0,creator,'0')],postTokenBalances:[row(0,creator,'0')]}};
 const acquisition={version:0,slot:origin.slot+2,blockTime:origin.blockTime+2,transaction:{signatures:['recovered-acquisition'],message:{accountKeys:[{pubkey:source},{pubkey:historical},{pubkey:sender,signer:true},{pubkey:creator}],instructions:[{programId:TOKEN,parsed:{type:'transferChecked',info:{source,destination:historical,mint,authority:sender,tokenAmount:{amount:'100',decimals:6}}}}]}},meta:{err:null,innerInstructions:[],preTokenBalances:[row(0,sender,'200'),row(1,creator,'0')],postTokenBalances:[row(0,sender,'100'),row(1,creator,'100')]}};
 const rpc=async(method,params)=>{
  calls.push({method,params});
  if(method==='getTokenLargestAccounts')return {context:{slot:origin.slot+10},value:[]};
  if(method==='getTokenAccountsByOwner')return {context:{slot:origin.slot+10},value:[{pubkey:current,account:{owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner:creator,tokenAmount:{amount:'0',decimals:6}}}}}}]};
  if(method==='getTransactionsForAddress'){
   const address=params[0];
   if(address===mint)return {data:[origin],paginationToken:null};
   if(address===creator){if(cancel)controller.abort();return {data:[association,...Array.from({length:extraReceipts},(_,i)=>({...association,transaction:{...association.transaction,signatures:['association-'+i]}}))],paginationToken:'wallet-next',...(oversizedDiscovery?{padding:'x'.repeat(2000001)}:{})};}
   if(address===historical)return {data:[acquisition,...Array.from({length:extraHistoryReceipts},(_,i)=>({...acquisition,transaction:{...acquisition.transaction,signatures:['extra-acquisition-'+i]}}))],paginationToken:null};
   return {data:[],paginationToken:null};
  }
  throw Error('Unexpected RPC '+method);
 };
 return {rpc,calls,controller,historical,origin,acquisition};
}

test('one normal investigation discovers an omitted account and reconstructs acquisition in the same scan',async()=>{
 const s=setup();
 const result=await investigateToken({mint,rpc:s.rpc,signal:s.controller.signal});
 const recovered=result.creator.events.filter(e=>e.signature===s.acquisition.transaction.signatures[0]);
 assert.equal(recovered.length,1);
 assert.equal(recovered[0].type,'EXTERNAL_RECEIPT');
 assert.equal(recovered[0].amountRaw,'100');
 assert.equal(recovered[0].purchaseVerified,false);
 assert.equal(recovered[0].evidenceProvenance.transactionSignature,s.acquisition.transaction.signatures[0]);
 assert.equal(recovered[0].evidenceProvenance.sourceMethod,'getTransactionsForAddress');
 assert.equal(result.creator.behaviourV2.totalAcquiredRaw,'100');
 assert.equal(result.creator.behaviourV2.historyComplete,false);
 assert.equal(result.creatorAccounting.continuousHistoryVerified,false);
 assert.equal(result.creatorRecoveryPlan.samePass.recoveredReceipts,2);
 assert.equal(s.calls.filter(c=>c.method==='getTokenAccountsByOwner').length,1);
 assert.equal(s.calls.filter(c=>c.params[0]===s.historical).length,1);
 assert.ok(result.execution.requests<=18);
 assert.equal(result.creatorHistoryCheckpoint.walletDiscovery.transactions,undefined);
 assert.equal(result.creatorRecoveryPlan.transactions,undefined);
});

test('receipt budget exhaustion persists associations without advancing past omitted recovery receipts',async()=>{
 const s=setup({extraReceipts:2});
 const result=await investigateToken({mint,rpc:s.rpc,maxTransactions:1});
 assert.equal(result.creatorRecoveryPlan.samePass.omittedReceipts,2);
 assert.equal(result.creatorHistoryCheckpoint.walletDiscovery.paginationToken,null);
 assert.equal(result.creatorHistoryCheckpoint.walletDiscovery.exhausted,false);
 assert.ok(result.creatorHistoryCheckpoint.accountAssociations.some(a=>a.address===s.historical));
 assert.equal(s.calls.filter(c=>c.params[0]===s.historical).length,0);
 assert.equal(result.creatorRecoveryPlan.historyComplete,false);
 assert.ok(result.execution.requests<=18);
});

test('caller cancellation after account discovery prevents recovery classification and additional RPC',async()=>{
 const s=setup({cancel:true});
 await assert.rejects(investigateToken({mint,rpc:s.rpc,signal:s.controller.signal}),{name:'AbortError'});
 assert.equal(s.calls.at(-1).params[0],creator);
 assert.equal(s.calls.filter(c=>c.params[0]===s.historical).length,0);
});

test('oversized private discovery page cannot become retained receipts or trigger an extra account-history read',async()=>{
 const s=setup({oversizedDiscovery:true});
 const result=await investigateToken({mint,rpc:s.rpc});
 assert.equal(result.creatorRecoveryPlan.status,'bounded_account_discovery_unavailable');
 assert.equal(result.creator.events.some(e=>e.signature===s.acquisition.transaction.signatures[0]),false);
 assert.equal(s.calls.filter(c=>c.params[0]===s.historical).length,0);
 assert.equal(JSON.stringify(result).includes('padding'),false);
 assert.ok(result.execution.requests<=18);
});

test('partially interpreted token-account recovery page does not advance its historical checkpoint',async()=>{
 const s=setup({extraHistoryReceipts:1});
 const result=await investigateToken({mint,rpc:s.rpc,maxTransactions:2});
 assert.equal(result.creatorRecoveryPlan.samePass.historyStatus,'receipt_budget_exhausted_page_not_advanced');
 assert.equal(result.creatorRecoveryPlan.samePass.omittedReceipts,1);
 assert.equal(result.creatorHistoryCheckpoint.completedTargets.includes(s.historical),false);
 assert.equal(result.adaptiveCreator.paginationRemaining,true);
});

test('unchanged request ceiling and reserved control capacity prevent an extra discrepancy read',async()=>{
 const origin=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/basket-origin.json',import.meta.url))).response.result;
 const mint='3Tg6YnNrfPdFfsY14MaNsDMWLseAyrUDS3myJtbaJN6f',creator=verifyBoundedCreatorOrigin(origin,mint).creator;
 origin.meta.postTokenBalances=origin.meta.postTokenBalances.filter(b=>b.owner!==creator);
 const holders=[fresh(),fresh(),fresh()],accounts=[fresh(),fresh(),fresh()],current=fresh(),calls=[];
 const account=owner=>({owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner,tokenAmount:{amount:'100',decimals:6}}}}});
 let pages=0;
 const result=await investigateToken({mint,rpc:async(method,params)=>{
  calls.push({method,params});
  if(method==='getTransactionsForAddress')return params[0]===mint?{data:[origin],paginationToken:null}:{data:[],paginationToken:'page-'+(++pages)};
  if(method==='getTokenLargestAccounts')return {context:{slot:origin.slot+100},value:accounts.map(address=>({address}))};
  if(method==='getMultipleAccounts')return params[0][0]===mint?{context:{slot:origin.slot+100},value:[{owner:TOKEN,executable:false,data:{parsed:{type:'mint',info:{isInitialized:true,supply:'1000000',decimals:6}}}},...holders.map(account)]}:{context:{slot:origin.slot+100},value:holders.map(()=>null)};
  if(method==='getSignaturesForAddress')return Array.from({length:2},(_,i)=>({signature:'recent-'+params[0]+'-'+i,err:null,slot:origin.slot+100,blockTime:Math.floor(Date.now()/1000)}));
  if(method==='getTokenAccountsByOwner')return {context:{slot:origin.slot+100},value:[{pubkey:current,account:account(creator)}]};
  if(method==='getTransaction')return {version:0,slot:origin.slot+10,blockTime:origin.blockTime+10,transaction:{signatures:[params[0]],message:{accountKeys:[{pubkey:mint}],instructions:[]}},meta:{err:null,innerInstructions:[],preTokenBalances:[],postTokenBalances:[]}};
  throw Error('unexpected');
 }});
 assert.equal(result.execution.requests,17);
 assert.equal(calls.length,17);
 assert.equal(result.creatorRecoveryPlan.status,'bounded_recovery_deferred_request_budget');
 assert.equal(calls.some(c=>c.method==='getTransactionsForAddress'&&c.params[0]===creator),false);
 assert.equal(result.creator.behaviourV2.historyComplete,false);
});

test('secondary historical fallback cannot consume the final request reserved for controls',async()=>{
 const origin=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/cate-origin.json',import.meta.url))).response.result;
 const mint='Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump',creator=verifyBoundedCreatorOrigin(origin,mint).creator;
 origin.meta.postTokenBalances=origin.meta.postTokenBalances.filter(b=>b.owner!==creator);
 const holders=[fresh(),fresh(),fresh()],accounts=[fresh(),fresh(),fresh()],current=fresh(),historical=fresh(),calls=[];
 const account=owner=>({owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner,tokenAmount:{amount:'0',decimals:6}}}}});
 const association={version:0,slot:origin.slot+1,blockTime:origin.blockTime+1,transaction:{signatures:['fallback-account-association'],message:{accountKeys:[{pubkey:historical},{pubkey:creator}],instructions:[]}},meta:{err:null,innerInstructions:[],preTokenBalances:[{accountIndex:0,mint,owner:creator,programId:TOKEN,uiTokenAmount:{amount:'0',decimals:6}}],postTokenBalances:[{accountIndex:0,mint,owner:creator,programId:TOKEN,uiTokenAmount:{amount:'0',decimals:6}}]}};
 const result=await investigateToken({mint,alternateProviderName:'helius',rpc:async(method,params,{provider})=>{
  calls.push({method,params,provider});
  if(method==='getTransactionsForAddress'){
   if(params[0]===mint)return {data:[origin],paginationToken:null};
   if(params[0]===creator)return {data:[association],paginationToken:null};
   if(params[0]===historical)throw Error('primary history unavailable');
   return {data:[],paginationToken:null};
  }
  if(method==='getTokenLargestAccounts')return {context:{slot:origin.slot+100},value:accounts.map(address=>({address}))};
  if(method==='getMultipleAccounts')return params[0][0]===mint?{context:{slot:origin.slot+100},value:[{owner:TOKEN,executable:false,data:{parsed:{type:'mint',info:{isInitialized:true,supply:'1000000',decimals:6}}}},...holders.map(owner=>{const a=account(owner);a.data.parsed.info.tokenAmount.amount='100';return a;})]}:{context:{slot:origin.slot+100},value:holders.map(()=>null)};
  if(method==='getSignaturesForAddress')return Array.from({length:2},(_,i)=>({signature:'recent-fallback-'+params[0]+'-'+i,err:null,slot:origin.slot+100,blockTime:Math.floor(Date.now()/1000)}));
  if(method==='getTokenAccountsByOwner')return {context:{slot:origin.slot+100},value:[{pubkey:current,account:account(creator)}]};
  if(method==='getTransaction')return {version:0,slot:origin.slot+10,blockTime:origin.blockTime+10,transaction:{signatures:[params[0]],message:{accountKeys:[{pubkey:mint}],instructions:[]}},meta:{err:null,innerInstructions:[],preTokenBalances:[],postTokenBalances:[]}};
  throw Error('unexpected');
 }});
 assert.equal(result.execution.requests,17);
 assert.equal(calls.filter(c=>c.params[0]===historical).length,1);
 assert.equal(calls.some(c=>c.provider==='secondary'),false);
 assert.equal(result.creatorRecoveryPlan.samePass.historyStatus,'targeted_history_unavailable');
 assert.ok(result.creatorHistoryCheckpoint.accountAssociations.some(a=>a.address===historical));
 assert.equal(result.creatorHistoryCheckpoint.completedTargets.includes(historical),false);
 assert.equal(result.creator.behaviourV2.historyComplete,false);
});
