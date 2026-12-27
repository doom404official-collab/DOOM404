import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PublicKey,Keypair} from '@solana/web3.js';
import {withScannerAdmissionFixture} from './helpers/scanner-admission-fixture.mjs';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {discoverHolderCandidates} from '../lib/holderCandidateExpansion.mjs';
import {summarizeResolvedTokenAccounts} from '../lib/tokenAccountOwnership.js';
import {hasAlignedConcentrationContext} from '../lib/concentrationContext.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',T22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const mint=Keypair.generate().publicKey.toBase58(),wallet=Keypair.generate().publicKey.toBase58(),addresses=Array.from({length:3},()=>Keypair.generate().publicKey.toBase58());
const source=withScannerAdmissionFixture(readFileSync(new URL('../app/api/token-concentration/route.js',import.meta.url),'utf8'));
const build=new Function('traceEvent','createAccountEvidenceStore','createScannerScopedFetch','discoverHolderCandidates','classifyHolderAllocations','withProviderUsage','NextResponse','PublicKey','createReliableConnection','summarizeResolvedTokenAccounts','hasAlignedConcentrationContext','fetch','process',source.replace(/^import .*;\n/gm,'').replace('export const dynamic','const dynamic').replace('export async function GET','async function GET')+'\nreturn GET;');
async function observe({program=TOKEN,discoverySlot=100,batchSlot=100,supply='1000',decimals=6,amounts=['100','200','50'],discoveryAmounts=['100','200'],extend=false,mutateMint=x=>x,ownerFailure=false,owners=null}={}){
 const calls=[];
 const keysForTest=owners?owners.map(()=>Keypair.generate().publicKey.toBase58()):addresses;
 const largestKeys=owners?keysForTest:addresses.slice(0,2);
 const connection={
  getTokenSupply:async()=>assert.fail('Redundant supply RPC is forbidden'),
  getTokenLargestAccounts:async()=>{calls.push('largest');return {context:{slot:discoverySlot},value:largestKeys.map((address,i)=>({address:new PublicKey(address),amount:discoveryAmounts[i],uiAmountString:discoveryAmounts[i]}))};},
  getMultipleParsedAccounts:async(keys,config)=>{
   calls.push('mint_and_accounts');assert.equal(config.minContextSlot,discoverySlot);
   const mintAccount=mutateMint({owner:new PublicKey(program),executable:false,data:{parsed:{type:'mint',info:{isInitialized:true,supply,decimals}}}});
   return {context:{slot:batchSlot},value:[mintAccount,...keys.slice(1).map(key=>({owner:new PublicKey(program),executable:false,data:{parsed:{type:'account',info:{mint,owner:owners?.[keysForTest.indexOf(key.toBase58())]??wallet,state:'initialized',tokenAmount:{amount:amounts[keysForTest.indexOf(key.toBase58())],decimals:6}}}}}))]};
  },
  getMultipleAccountsInfoAndContext:async(keys,config)=>{calls.push('owner_controls');if(ownerFailure)throw Error('unavailable');assert.equal(config.minContextSlot,batchSlot);return {context:{slot:Math.max(100,batchSlot)},value:keys.map(()=>null)};}
 };
 const fetch=async(_url,options)=>{
  calls.push('candidate_index');
  assert.equal(JSON.parse(options.body).method,'getTokenAccounts');
  return new Response(JSON.stringify({jsonrpc:'2.0',id:'holder-candidate-expansion',result:{token_accounts:[{mint,address:addresses[2],amount:'99999999999999999999'}]}}),{headers:{'content-type':'application/json'}});
 };
 const get=build(()=>{},()=>({read:async()=>[]}),()=>fetch,discoverHolderCandidates,classifyHolderAllocations,(fn,req)=>fn(req),{json:(body,options)=>({body,options})},PublicKey,()=>connection,summarizeResolvedTokenAccounts,hasAlignedConcentrationContext,fetch,{env:{ALCHEMY_RPC_URL:'https://alchemy.fixture.invalid',HELIUS_RPC_URL:'https://helius.fixture.invalid'}});
 const response=await get({url:'https://fixture.invalid/api/token-concentration?mint='+mint+(extend?'&extend=1':''),signal:new AbortController().signal});
 return {...response,calls};
}

for(const program of [TOKEN,T22])test('actual holder route uses exact batch mint supply and existing owner aggregation for '+program,async()=>{
 const r=await observe({program});
 assert.equal(r.body.status,'observed_token_accounts');
 assert.deepEqual(r.calls,['largest','mint_and_accounts','owner_controls']);
 assert.equal(r.body.totalRawSupply,'1000');
 assert.equal(r.body.decimals,6);
 assert.equal(r.body.top20TokenAccountSharePct,30);
 assert.equal(r.body.sampledWalletObservation.supplyRaw,'1000');
 assert.deepEqual(r.body.sampledWalletObservation.wallets,[{wallet,amountRaw:'300'}]);
 assert.equal(r.body.sampledWalletObservation.observedSharePct,30);
 assert.equal(r.body.sampledWalletObservation.atomicSubset,true);
 assert.equal(r.body.sampledWalletObservation.atomic,false);
 assert.equal(r.body.sampledWalletObservation.allocationClassification.accounting.denominatorPolicy,'full_raw_mint_supply_unchanged');
});

test('newer batch supply never gives stale discovery balances atomic percentages',async()=>{
 const r=await observe({batchSlot:101,discoveryAmounts:['700','200']});
 assert.equal(r.body.top20TokenAccountSharePct,null);
 assert.equal(r.body.accounts[0].amount,'700');
 assert.equal(r.body.accounts[0].sharePct,null);
 assert.equal(r.body.sampledWalletObservation.observedSharePct,30);
 assert.equal(r.body.sampledWalletObservation.contextSlots.mint,101);
 assert.equal(r.body.sampledWalletObservation.contextSlots.sampledAccounts,101);
 assert.equal(r.body.sampledWalletObservation.contextSlots.discovery,100);
});

test('extended holder route saves the separate supply read and verifies index candidates in the atomic batch',async()=>{
 const r=await observe({extend:true});
 assert.deepEqual(r.calls,['largest','candidate_index','mint_and_accounts','owner_controls']);
 assert.equal(r.body.sampledWalletObservation.returnedAccounts,3);
 assert.equal(r.body.sampledWalletObservation.observedSharePct,35);
 assert.equal(r.body.sampledWalletObservation.candidateExpansion.newCandidates,1);
 assert.equal(r.body.sampledWalletObservation.rankingComplete,false);
});

for(const [name,mutateMint] of [
 ['unknown owner',x=>({...x,owner:new PublicKey(mint)})],
 ['executable mint',x=>({...x,executable:true})],
 ['wrong parsed account type',x=>({...x,data:{parsed:{...x.data.parsed,type:'account'}}})],
 ['uninitialized mint',x=>{x.data.parsed.info.isInitialized=false;return x;}],
 ['missing decimals',x=>{delete x.data.parsed.info.decimals;return x;}],
 ['fractional decimals',x=>{x.data.parsed.info.decimals=6.5;return x;}],
 ['out of range decimals',x=>{x.data.parsed.info.decimals=256;return x;}],
 ['numeric supply',x=>{x.data.parsed.info.supply=1000;return x;}],
 ['oversized supply',x=>{x.data.parsed.info.supply='18446744073709551616';return x;}],
])test('malformed mint snapshot abstains without another supply lookup: '+name,async()=>{
 const r=await observe({mutateMint});
 assert.equal(r.options.status,503);
 assert.equal(r.body.reason,'invalid_mint_snapshot');
 assert.equal(r.body.sampledWalletObservation,undefined);
 assert.deepEqual(r.calls,['largest','mint_and_accounts']);
});

test('a batch older than requested discovery context cannot claim an atomic holder observation',async()=>{
 const r=await observe({discoverySlot:101,batchSlot:100});
 assert.equal(r.body.sampledWalletObservation,null);
 assert.equal(r.body.top20TokenAccountSharePct,null);
});

test('unknown authority controls withhold empty percentages after reconciliation',async()=>{
 const r=await observe({ownerFailure:true});
 const sample=r.body.sampledWalletObservation;
 assert.equal(sample.observedSharePct,null);assert.equal(sample.largestSharePct,null);
 const {reconcileHolderAccountFacts}=await import('../lib/sharedAccountEvidence.mjs');
 const out=reconcileHolderAccountFacts(sample,{mint,accounts:[]});
 assert.equal(out.observedSharePct,null);assert.equal(out.largestSharePct,null);
});
test('grouped owner percentages round after raw aggregation',async()=>{
 const r=await observe({supply:'3',amounts:['1','1'],discoveryAmounts:['1','1']});
 assert.equal(r.body.ownership.observedOwnerGroups[0].sharePct,66.6666);
 const s=await observe({supply:'6',amounts:['1','1'],discoveryAmounts:['1','1']});
 assert.equal(s.body.ownership.observedOwnerGroups[0].sharePct,33.3333);
});
test('complete authority ranking requires same-slot controls and full supply',async()=>{
 const {reconcileHolderAccountFacts}=await import('../lib/sharedAccountEvidence.mjs');
 const {needsHolderCandidateExpansion}=await import('../lib/holderExpansionPolicy.mjs');
 const owners=Array.from({length:20},()=>Keypair.generate().publicKey.toBase58()),amounts=owners.map((_,i)=>String(20-i));
 for(const [supply,batchSlot,complete] of [['210',100,true],['211',100,false],['210',99,false]]){
  const r=await observe({owners,amounts,discoveryAmounts:amounts,supply,batchSlot,discoverySlot:batchSlot});
  const sample=reconcileHolderAccountFacts(r.body.sampledWalletObservation,{mint,accounts:[]});
  assert.equal(sample.rankingComplete,complete);
  assert.equal(sample.wallets.length,20);assert.equal(sample.wallets[0].wallet,owners[0]);
  if(complete)assert.equal(needsHolderCandidateExpansion({mint,sample}),false);
 }
});
test('late large candidate can enter the bounded verification set but carries no balance proof',async()=>{
 const existing=Array.from({length:20},()=>Keypair.generate().publicKey.toBase58());
 const page=Array.from({length:60},(_,i)=>({address:Keypair.generate().publicKey.toBase58(),mint,amount:i<59?'1':'9007199254740993'}));
 const out=await discoverHolderCandidates({mint,existing,lookupPage:async()=>({token_accounts:page})});
 assert.equal(out.addresses.length,60);assert.ok(out.addresses.includes(page.at(-1).address));assert.equal(out.rankingComplete,false);
 assert.equal(out.wallets,undefined);
});
