-- Append-only issuance and recipient-account facts. No economic creator or
-- beneficial-owner attribution is inferred, and dynamic snapshots are excluded.
create table public.scanner_token_fact_evidence(
 namespace text not null check(namespace='runtime' or namespace ~ '^qualification:[0-9]+-[0-9]+$'),
 candidate_sha text not null default '',
 mint text not null check(mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 signature text not null check(length(signature) between 1 and 128),
 instruction_id text not null,
 evidence_type text not null check(evidence_type in ('token_issuance','recipient_account_transfer')),
 decoder_version text not null,
 amount_raw numeric(20,0) not null check(amount_raw>0 and amount_raw<=18446744073709551615),
 slot bigint not null check(slot>=0), block_timestamp bigint not null check(block_timestamp>0),
 subject_token_account text not null check(subject_token_account ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 origin_signature text,
 token_program text not null check(token_program in ('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')),
 source_provider text not null, source_method text not null,
 observed_at timestamptz not null, attribution_basis text not null,
 verification_status text not null, evidence jsonb not null check(octet_length(evidence::text)<=32768),
 retained_at timestamptz not null default clock_timestamp(),
 check((namespace='runtime' and candidate_sha='') or(namespace ~ '^qualification:[0-9]+-[0-9]+$' and candidate_sha ~ '^[a-f0-9]{40}$')),
 primary key(namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw,subject_token_account)
);
alter table public.scanner_token_fact_evidence enable row level security;
revoke all on public.scanner_token_fact_evidence from public,anon,authenticated,service_role;
grant select,insert on public.scanner_token_fact_evidence to service_role;
comment on table public.scanner_token_fact_evidence is 'Private append-only finalized issuance/recipient facts; qualification namespaces never certify runtime scans. Dynamic balances and private raw receipts are not archived here.';

create function public.scanner_retain_token_fact_evidence_v1(p_namespace text,p_candidate_sha text,p_observation jsonb) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare packet jsonb; e jsonb; r jsonb; issued jsonb:='[]'::jsonb; recipients jsonb:='[]'::jsonb; packets jsonb:='[]'::jsonb;
 total integer:=0; n integer; ordinal integer; inner_id text; identifier text; provider text; method text; at_text text; kind text; subject text; basis text;
begin
 if not(coalesce(p_namespace='runtime' and p_candidate_sha='',false) or coalesce(p_namespace ~ '^qualification:[0-9]+-[0-9]+$' and p_candidate_sha ~ '^[a-f0-9]{40}$',false)) then raise exception 'INVALID_TOKEN_FACT_NAMESPACE';end if;
 if p_observation->>'status' is distinct from 'investigation_completed' then return 0;end if;
 if coalesce(p_observation->>'mint','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' then raise exception 'TOKEN_FACT_IDENTITY_MISMATCH';end if;
 if p_observation ? 'tokenIssuanceEvidence' and p_observation->'tokenIssuanceEvidence' <> 'null'::jsonb then
  if p_observation->'tokenIssuanceEvidence'->>'schemaVersion' is distinct from '1' or p_observation->'tokenIssuanceEvidence'->>'mint' is distinct from p_observation->>'mint' or jsonb_typeof(p_observation->'tokenIssuanceEvidence'->'facts') is distinct from 'array' then raise exception 'INVALID_TOKEN_FACT_ARRAY';end if;
  issued:=p_observation->'tokenIssuanceEvidence'->'facts';
  if jsonb_array_length(issued)>256 then raise exception 'TOKEN_FACT_ARCHIVE_BOUND';end if;
  for e in select value from jsonb_array_elements(issued) loop packets:=packets||jsonb_build_array(jsonb_build_object('fact',e,'kind','token_issuance','subject',e->>'destinationTokenAccount','origin',null));end loop;
 end if;
 if p_observation ? 'materialTransferInvestigations' then
  if jsonb_typeof(p_observation->'materialTransferInvestigations') is distinct from 'array' or jsonb_array_length(p_observation->'materialTransferInvestigations')>16 then raise exception 'INVALID_RECIPIENT_FACT_ARRAY';end if;
  for r in select value from jsonb_array_elements(p_observation->'materialTransferInvestigations') loop
   if not(r ? 'recipientHistory') then continue;end if;
   if r->'recipientHistory'='null'::jsonb then continue;end if;
   if r->>'mint' is distinct from p_observation->>'mint' or r->>'classification' is distinct from 'verified_external_transfer' or r->>'saleEstablished' is distinct from 'false' or r->>'recipientCreatorControlEstablished' is distinct from 'false' or r->'recipientHistory'->>'mint' is distinct from r->>'mint' or r->'recipientHistory'->>'tokenAccount' is distinct from r->>'destinationTokenAccount' or r->'recipientHistory'->>'originSignature' is distinct from r->>'signature' or r->'recipientHistory'->>'decoderVersion' is distinct from 'material-recipient-account-boundary-v1' or jsonb_typeof(r->'recipientHistory'->'events') is distinct from 'array' then raise exception 'RECIPIENT_FACT_IDENTITY_MISMATCH';end if;
   recipients:=r->'recipientHistory'->'events';
   if jsonb_array_length(recipients)>96 then raise exception 'TOKEN_FACT_ARCHIVE_BOUND';end if;
   for e in select value from jsonb_array_elements(recipients) loop
    if e->>'tokenProgram' is distinct from r->>'tokenProgram' then raise exception 'RECIPIENT_FACT_IDENTITY_MISMATCH';end if;
    packets:=packets||jsonb_build_array(jsonb_build_object('fact',e,'kind','recipient_account_transfer','subject',r->>'destinationTokenAccount','origin',r->>'signature'));
   end loop;
  end loop;
 end if;
 if jsonb_array_length(packets)>512 then raise exception 'TOKEN_FACT_ARCHIVE_BOUND';end if;
 for packet in select value from jsonb_array_elements(packets) loop
  e:=packet->'fact';kind:=packet->>'kind';subject:=packet->>'subject';provider:=e->>'sourceProvider';method:=e->>'sourceMethod';at_text:=coalesce(e->>'observedAt',p_observation->>'observedAt');
  if e->>'mint' is distinct from p_observation->>'mint' or coalesce(e->>'signature','')='' or length(e->>'signature')>128 or e->>'evidenceType' is distinct from kind or coalesce(e->>'amountRaw','') !~ '^[1-9][0-9]*$' or length(e->>'amountRaw')>20 or (e->>'amountRaw')::numeric>18446744073709551615 or coalesce(e->>'slot','') !~ '^(0|[1-9][0-9]*)$' or length(e->>'slot')>16 or (e->>'slot')::numeric>9007199254740991 or coalesce(e->>'timestamp','') !~ '^[1-9][0-9]*$' or length(e->>'timestamp')>12 or (e->>'timestamp')::numeric>253402300799 or coalesce(e->>'instructionIndex','') !~ '^(0|[1-9][0-9]*)$' or length(e->>'instructionIndex')>4 or (e->>'instructionIndex')::numeric>1024 or coalesce(e->>'decoderVersion','') !~ '^[a-z0-9][a-z0-9_-]{0,127}$' or coalesce(subject,'') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or e->>'tokenProgram' not in ('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') or coalesce(provider,'') !~ '^[a-z][a-z0-9_]{0,63}$' or method not in ('getTransactionsForAddress','getTransaction','retained_verified_receipt') or coalesce(at_text,'')='' then raise exception 'TOKEN_FACT_IDENTITY_MISMATCH';end if;
  ordinal:=(e->>'instructionIndex')::integer;
  if e->'innerInstructionIndex' is null or e->'innerInstructionIndex'='null'::jsonb then inner_id:='outer';
  elsif coalesce(e->>'innerInstructionIndex','') ~ '^(0|[1-9][0-9]*)$' and length(e->>'innerInstructionIndex')<=4 and (e->>'innerInstructionIndex')::numeric<=4096 then inner_id:=e->>'innerInstructionIndex';
  else raise exception 'TOKEN_FACT_IDENTITY_MISMATCH';end if;
  identifier:=(e->>'signature')||':'||ordinal::text||':'||inner_id;
  if kind='token_issuance' then
   if e->>'type' is distinct from 'TOKEN_ISSUANCE' or e->>'instructionVerified' is distinct from 'true' or e->>'economicCreatorEstablished' is distinct from 'false' or e->>'issuerIdentityEstablished' is distinct from 'false' or e->>'beneficialOwnershipEstablished' is distinct from 'false' or e->>'authorityRole' is distinct from 'mint_instruction_authority' or coalesce(e->>'observedMintAuthority','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or inner_id<>'outer' then raise exception 'TOKEN_FACT_VERIFICATION_MISMATCH';end if;
   if e->>'allocationBalanceVerified'='true' then
    if e->>'verificationStatus' is distinct from 'verified_instruction_and_destination_balance' or coalesce(e->>'balanceBeforeRaw','') !~ '^(0|[1-9][0-9]*)$' or coalesce(e->>'balanceAfterRaw','') !~ '^(0|[1-9][0-9]*)$' or length(e->>'balanceBeforeRaw')>20 or length(e->>'balanceAfterRaw')>20 or (e->>'balanceBeforeRaw')::numeric>18446744073709551615 or (e->>'balanceAfterRaw')::numeric>18446744073709551615 or (e->>'balanceAfterRaw')::numeric-(e->>'balanceBeforeRaw')::numeric<(e->>'amountRaw')::numeric then raise exception 'TOKEN_FACT_VERIFICATION_MISMATCH';end if;
   elsif e->>'allocationBalanceVerified'='false' then
    if e->>'verificationStatus' is distinct from 'verified_finalized_instruction_only' or e->>'recipientAuthorityAtTransaction' is not null or e->>'balanceBeforeRaw' is not null or e->>'balanceAfterRaw' is not null then raise exception 'TOKEN_FACT_VERIFICATION_MISMATCH';end if;
   else raise exception 'TOKEN_FACT_VERIFICATION_MISMATCH';end if;
   basis:='direct_token_issuance_instruction_no_creator_inference';
  else
   if e->>'classification' is distinct from 'verified_recipient_account_transfer' or e->>'verificationStatus' is distinct from 'verified_instruction_and_account_balance' or e->>'saleEstablished' is distinct from 'false' or e->>'recipientCreatorControlEstablished' is distinct from 'false' or coalesce(e->>'sourceTokenAccount','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or coalesce(e->>'destinationTokenAccount','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or e->>'sourceTokenAccount'=e->>'destinationTokenAccount' or subject not in (e->>'sourceTokenAccount',e->>'destinationTokenAccount') or e->>'direction' not in ('incoming','outgoing') then raise exception 'TOKEN_FACT_VERIFICATION_MISMATCH';end if;
   basis:='verified_material_recipient_account_binding_no_ownership_inference';
  end if;
  insert into public.scanner_token_fact_evidence(namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw,slot,block_timestamp,subject_token_account,origin_signature,token_program,source_provider,source_method,observed_at,attribution_basis,verification_status,evidence)
  values(p_namespace,p_candidate_sha,e->>'mint',e->>'signature',identifier,kind,e->>'decoderVersion',(e->>'amountRaw')::numeric,(e->>'slot')::bigint,(e->>'timestamp')::bigint,subject,packet->>'origin',e->>'tokenProgram',provider,method,at_text::timestamptz,basis,e->>'verificationStatus',e)
  on conflict do nothing;
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end; $$;
revoke all on function public.scanner_retain_token_fact_evidence_v1(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.scanner_retain_token_fact_evidence_v1(text,text,jsonb) to service_role;

-- Preserve the original CAS, size, lease, TTL and creator archive contracts.
-- Both fact categories and the final observation commit in one transaction.
create or replace function public.scanner_finish_investigation_v1(p_mint text,p_owner uuid,p_observation jsonb) returns boolean
language plpgsql security invoker set search_path=pg_catalog as $$
declare t timestamptz:=clock_timestamp(); n integer;
begin
 if p_observation is null or p_observation->>'mint' is distinct from p_mint or p_observation->>'status' is distinct from 'investigation_completed' or octet_length(p_observation::text)>262144 then return false;end if;
 update public.scanner_token_investigations set status='complete',observation=p_observation,lease_owner=null,lease_until=null,updated_at=t,
 expires_at=t+case when p_observation->'adaptiveCreator'->>'paginationRemaining'='true' then interval '15 seconds' else interval '1 hour' end
 where mint=p_mint and status='running' and lease_owner=p_owner and lease_until>t;
 get diagnostics n=row_count;
 if n=1 then
  perform public.scanner_retain_creator_evidence_v1('runtime',p_observation);
  perform public.scanner_retain_token_fact_evidence_v1('runtime','',p_observation);
 end if;
 return n=1;
end; $$;
create or replace function public.scanner_archive_qualification_v1() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 perform public.scanner_retain_creator_evidence_v1('qualification:'||new.run_id,new.observation);
 perform public.scanner_retain_token_fact_evidence_v1('qualification:'||new.run_id,new.candidate_sha,new.observation);
 return new;
end; $$;
-- CREATE OR REPLACE preserves existing ACLs; reassert service-only execution.
revoke all on function public.scanner_finish_investigation_v1(text,uuid,jsonb),public.scanner_archive_qualification_v1() from public,anon,authenticated;
grant execute on function public.scanner_finish_investigation_v1(text,uuid,jsonb),public.scanner_archive_qualification_v1() to service_role;
