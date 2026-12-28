import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recoverReceiptBodies} from '../lib/receiptBodyOperation.mjs';
import {readInvestigationRpc} from '../lib/investigationRpcTransport.mjs';
const tx=JSON.parse(readFileSync(new URL('./fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
const sig=tx.transaction.signatures[0],mint=tx.meta.postTokenBalances[0].mint;
const profile=()=>({qualification:{cron:true,receiptBodies:true,runId:'ticket',policy:{mints:[mint],notBeforeUTC:new Date(Date.now()-100).toISOString(),expiresUTC:new Date(Date.now()+60000).toISOString()}},
 lease:'lease',endpoints:{primary:'https://x.alchemy.com',secondary:'https://x.helius-rpc.com'},signal:new AbortController().signal});
test('independent body operation saves both original wire records privately once',async()=>{
 const calls=[],packets=[];
 const read=o=>readInvestigationRpc({...o,fetchImpl:async()=>{
  calls.push(o.provider);
  return Response.json({jsonrpc:'2.0',id:o.id,result:tx});
 }});
 const store={bodyOperation:async({packet})=>packet?!!packets.push(packet):[sig]};
 assert.equal(await recoverReceiptBodies({...profile(),store,read}),1);
 assert.deepEqual(calls,['primary','secondary']);
 assert.equal(packets[0].semantic.outcome,'identical');
 assert.deepEqual(JSON.parse(packets[0].helius.wire).result,tx);
});
test('duplicate, empty or oversized body claim never reaches transport',async()=>{
 for(const targets of [[sig,sig],[],Array(9).fill(sig)]){
  await assert.rejects(recoverReceiptBodies({...profile(),store:{bodyOperation:async()=>targets},read:assert.fail}),/BODY_CLAIM/);
 }
});
