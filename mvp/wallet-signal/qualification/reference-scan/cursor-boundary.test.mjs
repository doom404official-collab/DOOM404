import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initialScanOperation,continuedScanOperation,scanHash} from '../../lib/engineeringScanContract.mjs';

test('full 2048-byte decoded cursor remains bounded after canonical JSON escaping',()=>{
 const cursor='\u0001'.repeat(2048),raw=Buffer.from(JSON.stringify({data:[],paginationToken:cursor,scan:{stoppedOn:'budget',scannedTransactions:10000,matchedTransactions:0,creditsCharged:20}}));
 const binding={policyId:randomUUID(),principalId:randomUUID(),candidateSha:'a'.repeat(40),deploymentId:'dpl_FixtureScanOnly'};
 const parent={...binding,stratum:'direct_spl',page:1,bodyHash:initialScanOperation('direct_spl').bodyHash,outcome:'ACCEPTED',accounting:'CONFIRMED',attemptId:randomUUID(),responseHash:scanHash(raw),rawResponseBase64:raw.toString('base64')};
 const op=continuedScanOperation('direct_spl',parent,binding);
 assert.equal(Buffer.byteLength(cursor),2048);assert.equal(JSON.parse(op.rawBody).paginationToken,cursor);assert.ok(op.bodyBytes>8192&&op.bodyBytes<=16384);assert.equal(scanHash(op.rawBody),op.bodyHash);
});
