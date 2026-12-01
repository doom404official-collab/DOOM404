begin;
create table public.scanner_historical_scheduler_cursor (
 id boolean primary key default true check(id),
 after_mint text not null default '' check(after_mint='' or after_mint ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.scanner_historical_scheduler_cursor enable row level security;
revoke all on public.scanner_historical_scheduler_cursor from public,anon,authenticated;
grant select,insert,update on public.scanner_historical_scheduler_cursor to service_role;
create function public.scanner_next_progressive_candidate_v1()
returns jsonb language plpgsql set search_path to 'pg_catalog' as $$
declare pos text; candidate text;
begin
 insert into public.scanner_historical_scheduler_cursor(id) values(true) on conflict(id) do nothing;
 select after_mint into pos from public.scanner_historical_scheduler_cursor where id=true for update;
 select s.mint into candidate from public.scanner_select_progressive_candidates_v1(pos,1) s;
 if candidate is null and pos<>'' then
  select s.mint into candidate from public.scanner_select_progressive_candidates_v1('',1) s;
 end if;
 if candidate is null then return jsonb_build_object('status','idle'); end if;
 update public.scanner_historical_scheduler_cursor set after_mint=candidate,updated_at=clock_timestamp() where id=true;
 return jsonb_build_object('status','candidate','mint',candidate);
end; $$;
revoke all on function public.scanner_next_progressive_candidate_v1() from public,anon,authenticated;
grant execute on function public.scanner_next_progressive_candidate_v1() to service_role;
commit;
