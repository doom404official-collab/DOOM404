-- Preserve every fact row and its original provenance. A stronger balance-backed
-- proof may append beside an earlier instruction-only proof of the same event.
-- Existing service-only grants, RLS, CAS, functions and namespaces are unchanged.
alter table public.scanner_token_fact_evidence
 drop constraint scanner_token_fact_evidence_pkey,
 add constraint scanner_token_fact_evidence_pkey primary key(namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw,subject_token_account,verification_status);
