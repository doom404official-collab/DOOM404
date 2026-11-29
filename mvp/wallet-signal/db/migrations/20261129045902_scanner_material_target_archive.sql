-- Add immutable original material targets to the existing private fact archive.
-- Existing rows remain unchanged; no historical targets are fabricated/backfilled.
alter table public.scanner_token_fact_evidence drop constraint scanner_token_fact_evidence_evidence_type_check,
 add constraint scanner_token_fact_evidence_evidence_type_check check(evidence_type in ('token_issuance','recipient_account_transfer','material_transfer_target'));

create function public.scanner_retain_material_targets_v1(p_namespace text,p_candidate_sha text,p_observation jsonb) returns integer
language plpgsql security invoker set search_path=pg_catalog as $$
declare e jsonb; s jsonb; p jsonb; identifier text; inner_id text; variant text; n integer; total integer:=0;
begin
 if not(coalesce(p_namespace='runtime' and p_candidate_sha='',false) or coalesce(p_namespace ~ '^qualification:[0-9]+-[0-9]+$' and p_candidate_sha ~ '^[a-f0-9]{40}$',false)) then raise exception 'INVALID_TARGET_NAMESPACE';end if;
 if p_observation->>'status' is distinct from 'investigation_completed' or not(p_observation ? 'materialTransferTargetFacts') then return 0;end if;
 if jsonb_typeof(p_observation->'materialTransferTargetFacts') is distinct from 'array' or jsonb_array_length(p_observation->'materialTransferTargetFacts')>16 then raise exception 'INVALID_MATERIAL_TARGET_ARRAY';end if;
 for e in select value from jsonb_array_elements(p_observation->'materialTransferTargetFacts') loop
  s:=e->'sourceEvent';p:=s->'evidenceProvenance';
  if e->>'mint' is distinct from p_observation->>'mint' or e->>'creator' is distinct from p_observation->'creator'->>'creator' or coalesce(e->>'creator','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or e->>'evidenceType' is distinct from 'material_transfer_target' or e->>'decoderVersion' is distinct from 'material-transfer-target-v1' or e->>'verificationStatus' is distinct from 'verified_material_transfer_target' or e->>'classification' is distinct from 'verified_external_transfer' or e->>'saleEstablished' is distinct from 'false' or e->>'recipientCreatorControlEstablished' is distinct from 'false' or coalesce(e->>'signature','')='' or length(e->>'signature')>128 then raise exception 'MATERIAL_TARGET_IDENTITY_MISMATCH';end if;
  if coalesce(e->>'amountRaw','') !~ '^[1-9][0-9]{0,19}$' or (e->>'amountRaw')::numeric>18446744073709551615 or coalesce(e->>'supplyRawAtObservation','') !~ '^[1-9][0-9]{0,19}$' or (e->>'supplyRawAtObservation')::numeric>18446744073709551615 or (e->>'amountRaw')::numeric*100<(e->>'supplyRawAtObservation')::numeric*5 or coalesce(e->>'slot','') !~ '^(0|[1-9][0-9]{0,15})$' or (e->>'slot')::numeric>9007199254740991 or coalesce(e->>'timestamp','') !~ '^[1-9][0-9]{0,11}$' or (e->>'timestamp')::numeric>253402300799 or coalesce(e->>'decimals','') !~ '^(0|[1-9][0-9]{0,2})$' or (e->>'decimals')::numeric>255 or coalesce(e->>'instructionIndex','') !~ '^(0|[1-9][0-9]{0,3})$' or (e->>'instructionIndex')::integer>1024 then raise exception 'MATERIAL_TARGET_AMOUNT_OR_POSITION_INVALID';end if;
  if e->'innerInstructionIndex' is null or e->'innerInstructionIndex'='null'::jsonb then inner_id:='outer';
  elsif coalesce(e->>'innerInstructionIndex','') ~ '^(0|[1-9][0-9]{0,3})$' and (e->>'innerInstructionIndex')::integer<=4096 then inner_id:=e->>'innerInstructionIndex';
  else raise exception 'MATERIAL_TARGET_POSITION_INVALID';end if;
  identifier:=(e->>'signature')||':'||(e->>'instructionIndex')||':'||inner_id;
  if coalesce(e->>'sourceTokenAccount','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or coalesce(e->>'destinationTokenAccount','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or coalesce(e->>'recipientAuthorityAtTransfer','') !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or e->>'sourceTokenAccount'=e->>'destinationTokenAccount' or e->>'recipientAuthorityAtTransfer'=e->>'creator' or coalesce(e->>'tokenProgram','') not in ('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') then raise exception 'MATERIAL_TARGET_ACCOUNT_INVALID';end if;
  if s->>'mint' is distinct from e->>'mint' or s->>'creator' is distinct from e->>'creator' or s->>'signature' is distinct from e->>'signature' or s->>'instructionIndex' is distinct from e->>'instructionIndex' or coalesce(s->>'innerInstructionIndex','outer') is distinct from coalesce(e->>'innerInstructionIndex','outer') or s->>'slot' is distinct from e->>'slot' or s->>'timestamp' is distinct from e->>'timestamp' or s->>'amountRaw' is distinct from e->>'amountRaw' or s->>'sourceTokenAccount' is distinct from e->>'sourceTokenAccount' or s->>'destinationTokenAccount' is distinct from e->>'destinationTokenAccount' or s->>'type' is distinct from 'EXTERNAL_TRANSFER_OUT' or s->>'independentlyVerified' is distinct from 'true' or s->>'instructionVerified' is distinct from 'true' or s->>'materialTargetProofVerified' is distinct from 'true' or s->>'decoderVersion' is distinct from 'material-transfer-target-v1' then raise exception 'MATERIAL_TARGET_SOURCE_EVENT_INVALID';end if;
  if p->>'mint' is distinct from e->>'mint' or p->>'transactionSignature' is distinct from e->>'signature' or p->>'instructionIdentifier' is distinct from identifier or p->>'slot' is distinct from e->>'slot' or p->>'amountRaw' is distinct from e->>'amountRaw' or p->>'decoderVersion' is distinct from 'material-transfer-target-v1' or p->>'sourceProvider' is distinct from e->>'sourceProvider' or p->>'sourceMethod' is distinct from e->>'sourceMethod' or p->>'observedAt' is distinct from e->>'observedAt' or coalesce(e->>'sourceProvider','') !~ '^[a-z][a-z0-9_]{0,63}$' or coalesce(e->>'sourceMethod','') not in ('getTransactionsForAddress','getTransaction','retained_verified_receipt') or coalesce(e->>'observedAt','')='' then raise exception 'MATERIAL_TARGET_PROVENANCE_INVALID';end if;
  -- Different immutable account/control variants must append instead of being
  -- discarded by ON CONFLICT. Observation time/provider/supply are not identity.
  variant:='verified_material_transfer_target:'||md5((e-'sourceEvent'-'observedAt'-'sourceProvider'-'sourceMethod'-'supplyRawAtObservation')::text);
  insert into public.scanner_token_fact_evidence(namespace,candidate_sha,mint,signature,instruction_id,evidence_type,decoder_version,amount_raw,slot,block_timestamp,subject_token_account,origin_signature,token_program,source_provider,source_method,observed_at,attribution_basis,verification_status,evidence)
  values(p_namespace,p_candidate_sha,e->>'mint',e->>'signature',identifier,'material_transfer_target','material-transfer-target-v1',(e->>'amountRaw')::numeric,(e->>'slot')::bigint,(e->>'timestamp')::bigint,e->>'destinationTokenAccount',e->>'signature',e->>'tokenProgram',e->>'sourceProvider',e->>'sourceMethod',(e->>'observedAt')::timestamptz,'verified_original_material_transfer_target_no_ownership_inference',variant,e)
  on conflict do nothing;
  get diagnostics n=row_count;total:=total+n;
 end loop;
 return total;
end; $$;
revoke all on function public.scanner_retain_material_targets_v1(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.scanner_retain_material_targets_v1(text,text,jsonb) to service_role;

create function public.scanner_archive_material_targets_v1() returns trigger
language plpgsql security invoker set search_path=pg_catalog as $$
begin
 if tg_table_name='scanner_token_investigations' then
  if new.status='complete' and new.observation is distinct from old.observation then perform public.scanner_retain_material_targets_v1('runtime','',new.observation);end if;
 else perform public.scanner_retain_material_targets_v1('qualification:'||new.run_id,new.candidate_sha,new.observation);
 end if;
 return new;
end; $$;
revoke all on function public.scanner_archive_material_targets_v1() from public,anon,authenticated;
grant execute on function public.scanner_archive_material_targets_v1() to service_role;
create trigger scanner_material_target_runtime_archive after update of observation on public.scanner_token_investigations for each row execute function public.scanner_archive_material_targets_v1();
create trigger scanner_material_target_qualification_archive after insert on public.scanner_qualification_observations for each row execute function public.scanner_archive_material_targets_v1();
-- RLS, service-only SELECT/INSERT grants, existing facts, CAS leases, all quota
-- functions and the original atomic archive producers remain unchanged.
