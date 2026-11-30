import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {resolveCachedCreator} from '../lib/resolveCachedCreator.mjs';
import {recoverCreatorOriginCandidates} from '../lib/autonomousOriginFallback.mjs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';

const tx=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/cate-origin.json',import.meta.url))).response.result;
const mint='Ai66LHZG9MCzg1WKdawwqduVAXpNDUuV8M3uyq5ppump',creator=verifyBoundedCreatorOrigin(tx,mint).creator;
const record={mint,indexed_creator:creator,status:'INDEXED_UNVERIFIED',creation_timestamp:new Date(tx.blockTime*1000).toISOString()};
const lookup=row=>resolveCachedCreator({mint,vault:{getAttribution:async()=>row,getCreatorEvidence:async()=>{throw Error('Indexed candidate is not verified evidence');}}});

test('retained indexed creation time survives cache lookup and narrows bounded origin receipt selection',async()=>{
 const candidate=await lookup(record);
 assert.equal(candidate.createdTimestamp,tx.blockTime);
 assert.equal(candidate.source,'INTELLIGENCE_VAULT_INDEXED_CANDIDATE');
 assert.equal(candidate.status,'INDEXED_UNVERIFIED');
 assert.deepEqual(candidate.evidence,[]);
 const outside={...tx,blockTime:tx.blockTime+7201,transaction:{...tx.transaction,signatures:['outside-window-signature']}};
 const calls=[];
 const result=await recoverCreatorOriginCandidates({mint,indexedCandidates:[candidate],read:async(method,params)=>{
  calls.push({method,params});
  return {data:params[0]===creator?[outside,tx]:[],paginationToken:null};
 }});
 assert.equal(calls.length,2);
 assert.deepEqual(result.data,[tx]);
 assert.equal(result.originRetrieval.attempts[1].candidateVerified,false);
 assert.equal(result.originRetrieval.terminalReason,'protocol_origin_receipt_recovered');
});

test('invalid, future, non-string and cross-mint timestamps never constrain origin discovery',async()=>{
 for(const row of [{...record,creation_timestamp:'not-a-date'},{...record,creation_timestamp:Date.now()},
  {...record,creation_timestamp:'2999-01-01T00:00:00Z'},{...record,mint:creator},{...record,creation_timestamp:null}]){
  const result=await lookup(row);
  assert.equal(result.createdTimestamp,null);
  assert.equal(result.status,'INDEXED_UNVERIFIED');
  assert.deepEqual(result.evidence,[]);
 }
});

test('pre-2001 indexed dates use seconds so the fallback does not mistake milliseconds for seconds',async()=>{
 const result=await lookup({...record,creation_timestamp:'2000-01-01T00:00:00Z'});
 assert.equal(result.createdTimestamp,946684800);
});
