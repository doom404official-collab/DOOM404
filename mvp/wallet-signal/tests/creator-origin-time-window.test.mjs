import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {recoverCreatorOriginCandidates} from '../lib/autonomousOriginFallback.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
const tx=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/cate-origin.json',import.meta.url))).response.result;
const mint='Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump',creator=verifyBoundedCreatorOrigin(tx,mint).creator;
const window={gte:tx.blockTime-7200,lte:tx.blockTime+7200};

test('timestamp candidate recovers a busy wallet launch with one server-targeted full receipt page',async()=>{
 const calls=[];
 const result=await recoverCreatorOriginCandidates({mint,indexedCandidates:[{creator,createdTimestamp:tx.blockTime*1000}],read:async(method,params)=>{
  calls.push({method,params});
  if(params[0]!==creator)return {data:[],paginationToken:null};
  assert.deepEqual(params[1].filters,{status:'succeeded',blockTime:window});
  assert.equal(params[1].transactionDetails,'full');
  assert.equal(params[1].limit,12);
  return {data:[tx],paginationToken:null};
 }});
 assert.equal(calls.length,2);
 assert.equal(result.originRetrieval.terminalReason,'protocol_origin_receipt_recovered');
 assert.equal(result.originRetrieval.attempts[1].candidateVerified,false);
 assert.deepEqual(result.data,[tx]);
});

test('targeted pagination resumes only the exact candidate time window',async()=>{
 const first=await recoverCreatorOriginCandidates({mint,indexedCandidates:[{creator,createdTimestamp:tx.blockTime}],read:async(method,params)=>method==='getSignaturesForAddress'?[]:{data:[],paginationToken:params[0]===creator?'narrow-page-2':null}});
 const cursor=first.originDiscoveryCheckpoint.cursors.find(c=>c.address===creator);
 assert.equal(cursor.createdTimestamp,tx.blockTime);
 assert.equal(cursor.timeWindowSeconds,7200);
 for(const [previous,createdTimestamp,expectedCursor] of [
  [first.originDiscoveryCheckpoint,tx.blockTime,'narrow-page-2'],
  [first.originDiscoveryCheckpoint,tx.blockTime+10,undefined],
  [{version:1,mint,cursors:[{address:creator,provider:'primary',paginationToken:'legacy-unfiltered'}]},tx.blockTime,undefined],
  [first.originDiscoveryCheckpoint,null,undefined],
 ]){
  let checked=false;
  await recoverCreatorOriginCandidates({mint,indexedCandidates:[{creator,createdTimestamp}],previous,read:async(method,params)=>{
   if(method==='getSignaturesForAddress')return [];
   if(params[0]===creator){checked=true;assert.equal(params[1].paginationToken,expectedCursor);}
   return {data:[],paginationToken:null};
  }});
  assert.equal(checked,true);
 }
});

test('targeted index responses remain locally time-bound and never verify the candidate alone',async()=>{
 const outside={...tx,blockTime:tx.blockTime+7201};
 const result=await recoverCreatorOriginCandidates({mint,indexedCandidates:[{creator,createdTimestamp:tx.blockTime}],read:async(method,params)=>method==='getSignaturesForAddress'?[]:{data:params[0]===creator?[outside]:[],paginationToken:null}});
 assert.deepEqual(result.data,[]);
 assert.equal(result.originRetrieval.historyComplete,false);
 assert.notEqual(result.originRetrieval.attributionConfidence.status,'VERIFIED_ONCHAIN_CREATOR_ROLE');
});

test('invalid candidate timestamp is omitted without broadening privilege or adding requests',async()=>{
 let calls=0;
 await recoverCreatorOriginCandidates({mint,indexedCandidates:[{creator,createdTimestamp:Number.MAX_SAFE_INTEGER}],read:async(method,params)=>{
  calls++;
  if(method==='getSignaturesForAddress')return [];
  if(params[0]===creator)assert.deepEqual(params[1].filters,{status:'succeeded'});
  return {data:[],paginationToken:null};
 }});
 assert.equal(calls,3);
});
test('failed origin reads preserve both pagination positions without same-pass retries',async()=>{
 const cursors=[{address:mint,provider:'primary',paginationToken:'a'},{address:creator,provider:'primary',paginationToken:'b',createdTimestamp:tx.blockTime,timeWindowSeconds:7200}];
 const reads=[];
 const result=await recoverCreatorOriginCandidates({mint,previous:{mint,version:1,cursors},indexedCandidates:[{creator,createdTimestamp:tx.blockTime}],read:async(method,[,options])=>{
  if(method==='getSignaturesForAddress')return [];
  reads.push(options.paginationToken);throw Error('unavailable');
 }});
 assert.deepEqual(reads,['a','b']);assert.deepEqual(result.originDiscoveryCheckpoint.cursors,cursors);
});
