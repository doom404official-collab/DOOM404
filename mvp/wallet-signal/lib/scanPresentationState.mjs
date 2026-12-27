/** Presentation states are separate from risk and coverage. A source failure is
 * never evidence of a completed investigation. Legacy saved reports remain readable. */
export function scanPresentationState({progress,investigation,assessed=false,complete=false,hasEvidence=false}={}){
 const stage=progress?.stage;
 const interrupted=stage==='bounded_stopped'||stage==='interrupted'||progress?.state==='interrupted';
 const active=!interrupted&&['initial_in_progress','deep_in_progress','initializing','collecting_evidence','assessment_in_progress'].includes(stage);
 const state=interrupted?'interrupted':active?(stage==='initializing'?'initializing':hasEvidence?'assessment_in_progress':'collecting_evidence'):assessed?(complete?'complete':'complete_partial'):'complete_insufficient';
 const conflict=investigation?.creator?.reason==='conflicting_full_receipt_variants'||investigation?.execution?.stopReason==='conflicting_full_receipt_variants';
 const failures=investigation?.execution?.failures;
 const stale=Array.isArray(failures)&&failures.some(f=>f?.phase==='mint_holder_snapshot'&&f.failureCode===-32016);
 if(!active&&(conflict||stale)){
  const status=['Partial assessment.',conflict&&'Transaction records differ. Creator and origin could not be verified.',stale&&'The provider had not reached the required snapshot slot. Holder history is incomplete.',!assessed&&'Insufficient evidence for an overall score.'].filter(Boolean).join(' ');
  return {state:'interrupted',active:false,provisional:false,status,riskLabel:null,supporting:null};
 }
 return {state,active,provisional:active&&assessed,status:interrupted?'Scan interrupted · Available evidence retained.':active?'Analyzing token risks…':state==='complete'?'Scan complete.':state==='complete_partial'?'Scan complete · Some evidence remains unverified.':'Scan complete · Insufficient evidence for an overall score.',riskLabel:active?(assessed?'Provisional observed risk':'Calculating risk…'):null,supporting:active?'Collecting token intelligence.':null};
}
