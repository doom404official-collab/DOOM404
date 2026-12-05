import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {prepareFrame,replayPages,LIMITS} from './offline.mjs';
import {classifyCapacityRequest} from '../../lib/scannerCapacityRequest.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const program='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const key=n=>new PublicKey(Uint8Array.from({length:32},(_,i)=>i===31?n:0)).toBase58();
const op={method:'getProgramAccounts',provider:'alchemy',params:[program,{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:0,length:0},filters:[{dataSize:202},{memcmp:{offset:45,bytes:'2'}},{memcmp:{offset:0,bytes:bs58.encode(Buffer.from([1,0,0,0,7]))}},{memcmp:{offset:165,bytes:'2'}}]}]};
const raw=JSON.stringify(op),frame=()=>prepareFrame(raw,hash(raw));
const row=n=>({pubkey:key(n),account:{owner:program,executable:false,space:202,data:['','base64'],lamports:1,rentEpoch:0}});
function page(id,accounts=[],next=null,prior=null){
 const request={jsonrpc:'2.0',id,method:'getProgramAccountsV2',params:[program,{...op.params[1],limit:32,...(prior===null?{}:{paginationKey:prior})}]};
 const raw=JSON.stringify({jsonrpc:'2.0',id,result:{context:{slot:123+id},value:{accounts,paginationKey:next}}});
 return {request,raw,sha256:hash(raw)};
}
function edit(p,fn){const b=JSON.parse(p.raw);fn(b);p.raw=JSON.stringify(b);p.sha256=hash(p.raw);return p;}
test('empty nonterminal page continues; terminal does not qualify snapshot',()=>{const r=replayPages(frame(),[page(1,[],'next'),page(2,[row(1)],null,'next')]);assert.equal(r.uniqueAccounts,1);assert.equal(r.paginationExhausted,true);assert.equal(r.selectionQualified,false);assert.equal(r.snapshotVerified,false);assert.equal(r.networkRequests,0);assert.equal(r.plannedBillingCU,40);});
test('short page remains incomplete',()=>{const r=replayPages(frame(),[page(1,[row(1)],'next')]);assert.equal(r.paginationExhausted,false);assert.equal(r.discoveryStatus,'INCOMPLETE_UNQUALIFIED');});
test('frozen hash mismatch',()=>assert.throws(()=>prepareFrame(raw,'0'.repeat(64)),/FROZEN_HASH/));
test('changed filters rejected by existing normalizer',()=>{const x=structuredClone(op);x.params[1].filters.pop();const s=JSON.stringify(x);assert.throws(()=>prepareFrame(s,hash(s)));});
test('page budget',()=>assert.throws(()=>replayPages(frame(),[page(1),page(2),page(3)]),/PAGE_BUDGET/));
test('after terminal',()=>assert.throws(()=>replayPages(frame(),[page(1),page(2)]),/AFTER_TERMINAL/));
test('cross page duplicate',()=>assert.throws(()=>replayPages(frame(),[page(1,[row(1)],'a'),page(2,[row(1)],null,'a')]),/ACCOUNT_BINDING/));
test('repeated cursor',()=>assert.throws(()=>replayPages(frame(),[page(1,[],'a'),page(2,[],'a','a')]),/CURSOR_INVALID/));
test('wrong cursor request',()=>assert.throws(()=>replayPages(frame(),[page(1,[],'a'),page(2,[],null,'b')]),/REQUEST_BINDING/));
test('raw tamper',()=>{const p=page(1);p.raw+=' ';assert.throws(()=>replayPages(frame(),[p]),/RAW_INTEGRITY/);});
for(const [name,fn,code] of [
 ['wrong id',b=>b.id=2,'RPC_ENVELOPE'],
 ['rpc error',b=>b.error={code:-32000},'RPC_ENVELOPE'],
 ['missing cursor',b=>delete b.result.value.paginationKey,'PAGE_SHAPE'],
 ['oversized page',b=>b.result.value.accounts=Array.from({length:33},(_,i)=>row(i+1)),'PAGE_SHAPE'],
 ['unsafe slot',b=>b.result.context.slot=2**53,'PAGE_SHAPE'],
 ['wrong owner',b=>b.result.value.accounts[0].account.owner=key(2),'ACCOUNT_BINDING'],
 ['wrong size',b=>b.result.value.accounts[0].account.space=82,'ACCOUNT_BINDING'],
 ['nonempty slice',b=>b.result.value.accounts[0].account.data[0]='AA==','ACCOUNT_BINDING'],
 ['empty cursor',b=>b.result.value.paginationKey='','CURSOR_INVALID']
])test(name,()=>assert.throws(()=>replayPages(frame(),[edit(page(1,[row(1)]),fn)]),new RegExp(code)));
test('byte ceiling',()=>{const p=page(1);p.raw+=' '.repeat(LIMITS.bytes);p.sha256=hash(p.raw);assert.throws(()=>replayPages(frame(),[p]),/RAW_INTEGRITY/);});
test('actual outgoing method classified, not caller price',()=>{const url='https://solana-mainnet.g.alchemy.com/v2/fixture';const r=classifyCapacityRequest(url,{body:JSON.stringify(page(1).request)},{strict:true,env:{ALCHEMY_RPC_URL:url}});assert.deepEqual(r,{kind:'rpc',provider:'alchemy',calls:1,methods:[{method:'getProgramAccountsV2',calls:1}]});});
test('unconfigured destination rejected',()=>assert.throws(()=>classifyCapacityRequest('https://solana-mainnet.g.alchemy.com/v2/other',{body:JSON.stringify(page(1).request)},{strict:true,env:{ALCHEMY_RPC_URL:'https://solana-mainnet.g.alchemy.com/v2/fixture'}}),/PROVIDER_NOT_CONFIGURED/));
