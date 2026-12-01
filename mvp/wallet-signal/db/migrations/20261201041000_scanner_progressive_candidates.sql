-- Candidate migration; isolated qualification required before activation.
begin;
create function public.scanner_select_progressive_candidates_v1(p_after text default '',p_limit integer default 16)
returns table(mint text) language plpgsql stable set search_path to 'pg_catalog' as $$
begin
 if p_after is null or (p_after<>'' and p_after !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$') or p_limit is null or p_limit not between 1 and 64 then raise exception 'INVALID_CANDIDATE_PAGE'; end if;
 return query
 select r.mint from public.scanner_token_investigations r
 left join public.scanner_continuation_attempts a on a.mint=r.mint
 where r.mint collate "C">p_after collate "C"
 and (r.status='complete' or (r.status='running' and r.lease_until<=statement_timestamp()))
 and r.observation#>>'{adaptiveCreator,paginationRemaining}'='true'
 and coalesce(r.observation#>>'{progressiveContinuation,cycle}','false')<>'true'
 and coalesce(a.attempts,0)<64
 and case when r.observation#>>'{progressiveContinuation,stalls}' ~ '^[0-3]$' then (r.observation#>>'{progressiveContinuation,stalls}')::integer else 0 end<3
 and greatest(r.updated_at,coalesce(a.last_attempt_at,r.updated_at))+make_interval(secs=>60*(1<<case when r.observation#>>'{progressiveContinuation,stalls}' ~ '^[0-3]$' then (r.observation#>>'{progressiveContinuation,stalls}')::integer else 0 end))<=statement_timestamp()
 order by r.mint collate "C" limit p_limit;
end; $$;
revoke all on function public.scanner_select_progressive_candidates_v1(text,integer) from public,anon,authenticated;
grant execute on function public.scanner_select_progressive_candidates_v1(text,integer) to service_role;
commit;
