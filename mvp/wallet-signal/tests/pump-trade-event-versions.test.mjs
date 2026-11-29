import test from 'node:test';
import assert from 'node:assert/strict';
import {Keypair,PublicKey} from '@solana/web3.js';
import {readPumpTradeEvent} from '../lib/pumpTradeEvent.mjs';
const PROGRAM='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
const key=()=>Keypair.generate().publicKey.toBase58(),pk=k=>new PublicKey(k).toBuffer(),u=n=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(BigInt(n));return b;};
// The historical complete Borsh schema is pinned to official pump-public-docs
// 82dacacf15ca93dc0444ab38714f2226210a0a3d / idl/pump.json / TradeEvent.
// Each test generates unrelated keys and bytes; no private receipt is imported.
function fixture({name='sell',newer=false}={}){
 const mint=key(),user=key(),eventAuthority=key(),size=Buffer.alloc(4);size.writeUInt32LE(Buffer.byteLength(name));
 const data=Buffer.concat([Buffer.from('e445a52e51cb9a1dbddb7fd34ee661ee','hex'),pk(mint),u(1000),u(500),Buffer.from([name==='sell'?0:1]),pk(user),u(1000),...Array.from({length:4},()=>u(0)),pk(key()),u(95),u(10),pk(key()),u(30),u(3),Buffer.from([0]),...Array.from({length:4},()=>u(0)),size,Buffer.from(name),Buffer.from([0]),u(0),u(0),...(newer?[u(5000),u(5)]:[])]);
 return {instructions:[{programId:PROGRAM,stackHeight:2,accounts:[eventAuthority],data}],program:PROGRAM,eventAuthority,depth:1,mint,user,amountRaw:'500',isSale:name==='sell'};
}
for(const name of ['sell','buy','buy_exact_sol_in'])test('complete documented historical cashback schema '+name,()=>{const i=fixture({name}),r=readPumpTradeEvent(i);assert.equal(r?.eventLayout,'complete_cashback_82dacacf');assert.equal(r.buybackFeeRaw,'0');assert.equal(r.protocolFeeRaw,'10');assert.equal(r.creatorFeeRaw,'3');assert.equal(r.instructionName,name);});
test('historical sell schema has exact291-byte complete body',()=>{const i=fixture();assert.equal(i.instructions[0].data.length,291);assert.ok(readPumpTradeEvent(i));});
test('newer required buyback prefix remains supported',()=>{const r=readPumpTradeEvent(fixture({newer:true}));assert.equal(r?.eventLayout,'buyback_prefix');assert.equal(r.buybackFeeRaw,'5');});
for(let bytes=1;bytes<16;bytes++)test('partial newer buyback tail rejects '+bytes+' bytes',()=>{const i=fixture();i.instructions[0].data=Buffer.concat([i.instructions[0].data,Buffer.alloc(bytes)]);assert.equal(readPumpTradeEvent(i),null);});
for(let missing=1;missing<=17;missing++)test('historical mandatory tail truncation rejects '+missing+' bytes',()=>{const i=fixture();i.instructions[0].data=i.instructions[0].data.subarray(0,-missing);assert.equal(readPumpTradeEvent(i),null);});
for(const[name,mutate]of[
 ['undocumented historical name',i=>{const alt=fixture({name:'sell_v3'});Object.assign(i,alt);}],
 ['historical name-side mismatch',i=>{i.isSale=false;i.instructions[0].data[64]=1;}],
 ['wrong mint',i=>i.mint=key()],
 ['wrong actor',i=>i.user=key()],
 ['wrong amount',i=>i.amountRaw='501'],
 ['wrong self-CPI program',i=>i.instructions[0].programId=key()],
 ['wrong self-CPI authority',i=>i.eventAuthority=key()],
 ['wrong self-CPI stack',i=>i.instructions[0].stackHeight=3],
 ['duplicate matching event',i=>i.instructions.push(structuredClone(i.instructions[0]))],
 ['invalid track-volume bool',i=>i.instructions[0].data[233]=2],
 ['invalid mayhem bool',i=>i.instructions[0].data[274]=2],
 ['oversized historical name',i=>i.instructions[0].data.writeUInt32LE(65,266)],
])test('historical grammar keeps authentication boundary '+name,()=>{const i=fixture();mutate(i);assert.equal(readPumpTradeEvent(i),null);});
