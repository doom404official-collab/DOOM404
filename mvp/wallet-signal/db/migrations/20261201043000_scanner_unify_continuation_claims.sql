begin;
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
 pending:=coalesce(r.observation#>>'{adaptiveCreator,paginationRemaining}'='true',false);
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
-- Both entry points enforce the same ledger. No separately callable unmetered core.
create or replace function public.scanner_claim_investigation_v1(p_mint text,p_owner uuid)
returns jsonb language plpgsql set search_path to 'pg_catalog' as $$
begin
 return public.scanner_claim_progressive_investigation_v1(p_mint,p_owner);
end; $$;
revoke all on function public.scanner_claim_investigation_v1(text,uuid) from public,anon,authenticated;
grant execute on function public.scanner_claim_investigation_v1(text,uuid) to service_role;
commit;
