import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {Connection,SolanaJSONRPCError} from '@solana/web3.js';
const require=createRequire(import.meta.url);

test('patched jayson preserves web3 HTTP success and JSON-RPC error semantics without network',async()=>{
 const requests=[];let failure=false;
 const connection=new Connection('https://offline.invalid',{fetch:async(_url,init)=>{
  const body=JSON.parse(init.body);requests.push(body);
  return Response.json({jsonrpc:'2.0',id:body.id,...(failure?{error:{code:-32000,message:'fixture unavailable'}}:{result:123})});
 }});
 assert.equal(await connection.getSlot('finalized'),123);
 failure=true;await assert.rejects(connection.getSlot('finalized'),error=>error instanceof SolanaJSONRPCError&&error.code===-32000);
 assert.equal(requests.length,2);assert.ok(requests.every(r=>r.jsonrpc==='2.0'&&r.method==='getSlot'&&typeof r.id==='string'&&r.id.length>0));
 assert.notEqual(requests[0].id,requests[1].id);
});

test('patched Anchor TOML dependency retains Buffer config parsing and prevents prototype writes',()=>{
 const anchorRequire=createRequire(require.resolve('@coral-xyz/anchor'));
 const toml=anchorRequire('toml');
 const config=toml.parse(Buffer.from('[programs.localnet]\nscanner = "11111111111111111111111111111111"\n[provider]\ncluster = "localnet"\n'));
 assert.equal(config.programs.localnet.scanner,'11111111111111111111111111111111');assert.equal(config.provider.cluster,'localnet');
 for(const raw of ['__proto__.doom404DependencyPolluted = "unsafe"','[constructor.prototype]\ndoom404DependencyPolluted = "unsafe"']){
  try{toml.parse(raw);}catch(error){assert.ok(error instanceof Error);}
  assert.equal(Object.prototype.doom404DependencyPolluted,undefined);
 }
});

for(const parent of ['jayson','rpc-websockets'])test('patched '+parent+' websocket dependency preserves local ping and message handling',async t=>{
 const parentRequire=createRequire(require.resolve(parent));const WebSocket=parentRequire('ws');
 const server=new WebSocket.Server({host:'127.0.0.1',port:0});
 await new Promise((resolve,reject)=>{server.once('listening',resolve);server.once('error',reject);});
 const client=new WebSocket('ws://127.0.0.1:'+server.address().port);
 t.after(async()=>{client.terminate();for(const peer of server.clients)peer.terminate();await new Promise(resolve=>server.close(resolve));});
 const exchange=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('LOCAL_WEBSOCKET_TIMEOUT')),3000);
  client.once('error',reject);client.once('message',data=>{clearTimeout(timeout);try{assert.equal(data.toString(),'evidence');resolve();}catch(error){reject(error);}});
 });
 server.once('connection',peer=>{peer.once('pong',()=>peer.send('evidence'));peer.ping('bounded');});
 await exchange;
});
