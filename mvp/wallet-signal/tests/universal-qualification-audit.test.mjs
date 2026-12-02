import test from 'node:test';
import assert from 'node:assert/strict';
import {auditQualification,strata} from '../scripts/universal-qualification-audit.mjs';

// Synthetic record-contract tests, expressly not a live 100-token corpus.
function corpus(){let n=0;return {cases:Object.entries(strata).flatMap(([stratum,count])=>Array.from({length:count},()=>({mint:'1'.repeat(30)+String(++n).replaceAll('0','A').padStart(3,'B'),stratum,reference:{independent:true,completeWithinScope:true,scope:'fixture event window',receiptHashes:['a'.repeat(64)],eventIds:['event']},attempts:[{outcome:'completed',eventIds:['event'],fullReportMs:9000}]})))};}
test('empty corpus never claims accuracy or release readiness',()=>{const r=auditQualification();assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.precision,null);assert.equal(r.recall,null);assert.equal(r.releaseReady,false);});
test('complete synthetic record contract remains independent-review only',()=>{const r=auditQualification(corpus());assert.equal(r.status,'RECORDS_READY_FOR_INDEPENDENT_REVIEW');assert.equal(r.precision,1);assert.equal(r.releaseReady,false);});
test('failed latest capture remains in recall denominator',()=>{const c=corpus();c.cases[0].attempts=[{outcome:'failed',eventIds:['event'],fullReportMs:9000}];const r=auditQualification(c);assert.equal(r.eventCounts.fn,1);assert.equal(r.recall,0.99);assert.equal(r.preservedFailedOrCancelledAttempts,1);});
test('duplicate detections cannot inflate precision',()=>{const c=corpus();c.cases[0].attempts[0].eventIds=['event','event'];const r=auditQualification(c);assert.equal(r.precision,null);assert.equal(r.labelledCases,99);});
test('missing reference scope and mislabeled cohort fail closed',()=>{const c=corpus();delete c.cases[0].reference.scope;c.cases[1].stratum='custom';const r=auditQualification(c);assert.equal(r.status,'NOT_QUALIFIED');assert.equal(r.recall,null);assert.ok(r.issues.some(x=>x.reason==='stratum_denominator_mismatch'));});
test('a successful successor preserves earlier failures',()=>{const c=corpus();c.cases[0].attempts.unshift({outcome:'failed',eventIds:[]});assert.equal(auditQualification(c).preservedFailedOrCancelledAttempts,1);});
