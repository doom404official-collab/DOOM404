-- Extend existing selection and attempt metering together. No row rewrite.
begin;
do $guard$ begin
 if (select md5(prosrc) from pg_proc where oid='public.scanner_claim_progressive_investigation_v1(text,uuid)'::regprocedure) is distinct from 'fd7c428b2f6d1f353cc2b118a86baeec'
 or (select md5(prosrc) from pg_proc where oid='public.scanner_select_progressive_candidates_v1(text,integer)'::regprocedure) is distinct from '4fc1acf12ce6e5585b254459b6f3ff92'
 then raise exception 'unexpected continuation implementation'; end if;
end $guard$;
create function public.scanner_disputed_receipts_pending_v1(o jsonb)
returns boolean language plpgsql immutable security invoker set search_path to 'pg_catalog' as $$
declare rows jsonb:=o->'receiptConflictDiagnostics'; item jsonb; sig text; seen text[]:='{}'; hashes jsonb;
begin
 if (o->>'investigationRevision'='32' and o->>'status'='investigation_completed' and o->'historyComplete'='false'::jsonb
 and o#>>'{creator,reason}'='conflicting_full_receipt_variants' and o#>>'{creator,creator}' is null
 and o#>>'{execution,stopReason}'='conflicting_full_receipt_variants'
 and jsonb_typeof(rows)='array') is not true then return false; end if;
 if jsonb_array_length(rows) not between 1 and 64 then return false; end if;
 if o?'receiptRecovery' and (o#>>'{receiptRecovery,version}'='1' and o#>>'{receiptRecovery,pending}' ~ '^([1-9]|[1-5][0-9]|6[0-4])$') is not true then return false; end if;
 for item in select value from jsonb_array_elements(rows) loop
  sig:=item->>'signature';hashes:=item->'receiptHashes';
  if item->>'reason' is distinct from 'conflicting_full_receipt_variants' or sig is null or sig !~ '^[1-9A-HJ-NP-Za-km-z]{64,88}$'
   or sig=any(seen) or jsonb_typeof(hashes) is distinct from 'array' then return false; end if;
  if jsonb_array_length(hashes) not between 2 and 8 or
    (select count(distinct value) from jsonb_array_elements_text(hashes) where value ~ '^[0-9a-f]{64}$')<>jsonb_array_length(hashes) then return false; end if;
  seen:=array_append(seen,sig);
 end loop;
 return true;
end; $$;
revoke all on function public.scanner_disputed_receipts_pending_v1(jsonb) from public,anon,authenticated;
grant execute on function public.scanner_disputed_receipts_pending_v1(jsonb) to service_role;
create or replace function public.scanner_claim_progressive_investigation_v1(p_mint text,p_owner uuid)
returns jsonb language plpgsql set search_path to 'pg_catalog' as $$
declare r public.scanner_token_investigations%rowtype;
 a public.scanner_continuation_attempts%rowtype;
 t timestamptz; result jsonb; pending boolean; stalls integer;
begin
 if p_mint is null or p_mint !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$' or p_owner is null then return jsonb_build_object('status','invalid'); end if;
 perform pg_advisory_xact_lock(hashtextextended('scanner-intelligence:'||p_mint,0));
 t:=clock_timestamp();
 select * into r from public.scanner_token_investigations where mint=p_mint;
 if r.status='running' and r.lease_until>t then return jsonb_build_object('status','assessment_in_progress'); end if;
 pending:=coalesce(r.observation#>>'{adaptiveCreator,paginationRemaining}'='true',false) or (r.observation->>'mint'=p_mint and public.scanner_disputed_receipts_pending_v1(r.observation));
 select * into a from public.scanner_continuation_attempts where mint=p_mint;
 if pending then
  if r.observation#>>'{progressiveContinuation,cycle}'='true' or coalesce(a.attempts,0)>=64 then return jsonb_build_object('status','cached','observation',r.observation); end if;
  stalls:=case when r.observation#>>'{progressiveContinuation,stalls}' ~ '^[0-3]$' then (r.observation#>>'{progressiveContinuation,stalls}')::integer else 0 end;
  if stalls>=3 or greatest(r.updated_at,coalesce(a.last_attempt_at,r.updated_at))+make_interval(secs=>60*(1<<stalls))>t then return jsonb_build_object('status','cached','observation',r.observation); end if;
  -- Existing claim sees only this exact completed snapshot expired; lock is shared with legacy claim.
  if r.status='complete' then update public.scanner_token_investigations set expires_at=t where mint=p_mint and status='complete'; end if;
 end if;
 if r.status='complete' and r.expires_at>t and not pending then return jsonb_build_object('status','cached','observation',r.observation); end if;
 insert into public.scanner_token_investigations(mint,status,lease_owner,lease_until,expires_at)
 values(p_mint,'running',p_owner,t+interval '50 seconds',t+interval '50 seconds')
 on conflict(mint) do update set status='running',lease_owner=p_owner,lease_until=t+interval '50 seconds',expires_at=t+interval '50 seconds',updated_at=t;
 result:=jsonb_build_object('status','claimed');
 if pending and result->>'status'='claimed' then
  insert into public.scanner_continuation_attempts(mint,attempts,last_attempt_at,last_owner) values(p_mint,1,t,p_owner)
  on conflict(mint) do update set attempts=scanner_continuation_attempts.attempts+1,last_attempt_at=t,last_owner=p_owner;
 end if;
 return result;
end; $$;
create or replace function public.scanner_select_progressive_candidates_v1(p_after text default '',p_limit integer default 16)
returns table(mint text) language plpgsql stable set search_path to 'pg_catalog' as $$
begin
 if p_after is null or (p_after<>'' and p_after !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$') or p_limit is null or p_limit not between 1 and 64 then raise exception 'INVALID_CANDIDATE_PAGE'; end if;
 return query
 select r.mint from public.scanner_token_investigations r
 left join public.scanner_continuation_attempts a on a.mint=r.mint
 where r.mint collate "C">p_after collate "C"
 and (r.status='complete' or (r.status='running' and r.lease_until<=statement_timestamp()))
 and r.observation->>'mint'=r.mint
 and (public.scanner_disputed_receipts_pending_v1(r.observation) or (r.observation#>>'{adaptiveCreator,paginationRemaining}'='true'
 and r.observation#>>'{adaptiveCreator,checkpoint,mint}'=r.mint
 and r.observation#>>'{adaptiveCreator,checkpoint,creator}'=r.observation#>>'{creator,creator}'
 and r.observation#>'{adaptiveCreator,checkpoint,historyComplete}'='false'::jsonb
 and jsonb_typeof(r.observation#>'{adaptiveCreator,checkpoint,targetAddress}')='string'
 and jsonb_typeof(r.observation#>'{adaptiveCreator,checkpoint,paginationToken}')='string'
 and length(r.observation#>>'{adaptiveCreator,checkpoint,paginationToken}')>0))
 and coalesce(r.observation#>>'{progressiveContinuation,cycle}','false')<>'true'
 and coalesce(a.attempts,0)<64
 and case when r.observation#>>'{progressiveContinuation,stalls}' ~ '^[0-3]$' then (r.observation#>>'{progressiveContinuation,stalls}')::integer else 0 end<3
 and greatest(r.updated_at,coalesce(a.last_attempt_at,r.updated_at))+make_interval(secs=>60*(1<<case when r.observation#>>'{progressiveContinuation,stalls}' ~ '^[0-3]$' then (r.observation#>>'{progressiveContinuation,stalls}')::integer else 0 end))<=statement_timestamp()
 order by r.mint collate "C" limit p_limit;
end; $$;
revoke all on function public.scanner_select_progressive_candidates_v1(text,integer) from public,anon,authenticated;
grant execute on function public.scanner_select_progressive_candidates_v1(text,integer) to service_role;
commit;
