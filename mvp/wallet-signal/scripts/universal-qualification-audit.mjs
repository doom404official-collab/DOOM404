import fs from 'node:fs';
import {pathToFileURL} from 'node:url';

export const strata = Object.freeze({pump_fun:20,raydium_launchlab:15,meteora_dbc:15,other_launchpads:10,direct_spl:15,token_2022:10,older_tokens:10,custom:5});

// Offline record audit only. This does not authenticate receipts, create labels,
// run token scans, or certify model accuracy or production release readiness.
export function auditQualification(input={}) {
  const cases=Array.isArray(input?.cases)?input.cases:[], issues=[], seen=new Set();
  const counts=Object.fromEntries(Object.keys(strata).map(k=>[k,0]));
  let labelled=0,tp=0,fp=0,fn=0,completed=0,originalFailures=0;
  for(const [index,c] of cases.entries()) {
    const id=c?.mint;
    if(typeof id!=='string'||! /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(id)||seen.has(id)) {issues.push({index,reason:'invalid_or_duplicate_mint'});continue;}
    seen.add(id);
    if(!Object.hasOwn(strata,c.stratum))issues.push({mint:id,reason:'unknown_primary_stratum'});
    else counts[c.stratum]++;
    const attempts=Array.isArray(c.attempts)?c.attempts:[];
    originalFailures+=attempts.filter(a=>a?.outcome==='failed'||a?.outcome==='cancelled').length;
    if(!attempts.length)issues.push({mint:id,reason:'missing_attempt_history'});
    const latest=attempts.at(-1);
    if(latest?.outcome==='completed')completed++;
    const ref=c.reference;
    const validEvents=xs=>Array.isArray(xs)&&xs.every(x=>typeof x==='string'&&x.length>0)&&new Set(xs).size===xs.length;
    const qualified=ref?.independent===true&&ref?.completeWithinScope===true&&typeof ref?.scope==='string'&&ref.scope.trim().length>0&&Array.isArray(ref.receiptHashes)&&ref.receiptHashes.length>0&&ref.receiptHashes.every(h=>/^[a-f0-9]{64}$/.test(h))&&validEvents(ref.eventIds);
    if(!qualified||!latest||!validEvents(latest.eventIds)) {issues.push({mint:id,reason:'missing_independent_complete_scope_labels_or_unique_detection_ids'});continue;}
    labelled++;
    // A failed/uncertain capture cannot be silently dropped from recall.
    const detected=new Set(latest.outcome==='completed'?latest.eventIds:[]), truth=new Set(ref.eventIds);
    for(const e of detected)truth.has(e)?tp++:fp++;
    for(const e of truth)if(!detected.has(e))fn++;
    if(latest.outcome!=='completed')issues.push({mint:id,reason:'latest_attempt_not_completed'});
    if(!Number.isFinite(latest.fullReportMs)||latest.fullReportMs<0||latest.fullReportMs>10000)issues.push({mint:id,reason:'full_report_timing_unqualified'});
  }
  for(const [name,expected]of Object.entries(strata))if(counts[name]!==expected)issues.push({stratum:name,expected,actual:counts[name],reason:'stratum_denominator_mismatch'});
  if(cases.length!==100||seen.size!==100)issues.push({reason:'original_100_case_denominator_not_satisfied'});
  const denominatorsComplete=labelled===100&&seen.size===100;
  return {kind:'offline_record_consistency_audit',releaseReady:false,independentReceiptVerification:'NOT PERFORMED',expectedCases:100,recordedCases:cases.length,uniqueMints:seen.size,labelledCases:labelled,completedCases:completed,preservedFailedOrCancelledAttempts:originalFailures,strata:counts,eventCounts:{tp,fp,fn},precision:denominatorsComplete&&tp+fp>0?tp/(tp+fp):null,recall:denominatorsComplete&&tp+fn>0?tp/(tp+fn):null,metricsScope:denominatorsComplete?'submitted independently labelled scope; external verification still required':'incomplete denominator; no population accuracy claim',status:issues.length?'NOT_QUALIFIED':'RECORDS_READY_FOR_INDEPENDENT_REVIEW',issues};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const file=process.argv[2];
  if(!file)throw new Error('Provide a qualification JSON file; no token/provider requests are made.');
  const result=auditQualification(JSON.parse(fs.readFileSync(file,'utf8')));
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='RECORDS_READY_FOR_INDEPENDENT_REVIEW')process.exitCode=1;
}
