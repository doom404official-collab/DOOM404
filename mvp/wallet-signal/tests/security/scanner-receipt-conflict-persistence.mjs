import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {investigateToken} from '../../lib/boundedTokenInvestigation.mjs';

// Actual investigation quarantine output must satisfy the unchanged hosted SQL
// envelope contract while preserving abstention and immutable evidence rows.
export async function verifyReceiptConflictPersistence(db){
 const mint='98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump';
 const owner='70c03d68-68f9-48bb-b058-65901d9f9043';
 const a=JSON.parse(fs.readFileSync(new URL('../fixtures/creator-launch-447328096.json',import.meta.url))).transaction;
 const b=structuredClone(a);b.meta.fee++;
 const record=transaction=>({transaction,receiptHash:createHash('sha256').update(JSON.stringify(transaction)).digest('hex'),sourceProvider:'alchemy',sourceMethod:'getTransaction'});
 const observation=await investigateToken({mint,loadMintOriginReceipts:async()=>[record(a),record(b)],rpc:async method=>{if(method==='getSignaturesForAddress')return [];throw Error('FIXTURE_UNAVAILABLE');}});
 assert.equal(observation.creator.status,'attribution_conflict');
 assert.equal(observation.creatorAccounting,null);
 assert.equal(observation.historyComplete,false);
 assert.deepEqual(observation.transactionCache,[]);
 assert.deepEqual(observation.tokenIssuanceEvidence,{schemaVersion:1,mint,facts:[],historyComplete:false});
 assert.equal(observation.execution.stopReason,'conflicting_full_receipt_variants');
 const before=(await db.query('select count(*)::int n from public.scanner_token_fact_evidence')).rows[0].n;
 assert.equal((await db.query('select public.scanner_claim_investigation_v1($1,$2) r',[mint,owner])).rows[0].r.status,'claimed');
 // Reproduce the original producer defect against the actual strict migration.
 const original=structuredClone(observation);delete original.tokenIssuanceEvidence.schemaVersion;
 await assert.rejects(db.query('select public.scanner_finish_investigation_v1($1,$2,$3)',[mint,owner,original]),/INVALID_TOKEN_FACT_ARRAY/);
 assert.equal((await db.query('select status from public.scanner_token_investigations where mint=$1',[mint])).rows[0].status,'running');
 assert.equal((await db.query('select public.scanner_finish_investigation_v1($1,$2,$3) r',[mint,owner,observation])).rows[0].r,true);
 const saved=(await db.query('select observation from public.scanner_token_investigations where mint=$1',[mint])).rows[0].observation;
 assert.deepEqual(saved,JSON.parse(JSON.stringify(observation)));
 assert.equal((await db.query('select count(*)::int n from public.scanner_token_fact_evidence')).rows[0].n,before);
 return {status:'PASS',legacyMissingVersionRejected:true,actualQuarantinePersists:true,quarantineUnchanged:true,noIssuanceFactsAdded:true,providerRequests:0};
}
