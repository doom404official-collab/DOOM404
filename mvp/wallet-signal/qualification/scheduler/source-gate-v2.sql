-- OFFLINE CANDIDATE ONLY. Requires control.sql. No hosted apply/grants/activation.
-- A read-only gate cannot protect a source switch after its transaction ends.
-- Hold a durable worker permit until completion; uncertain work blocks handoff.
alter table scanner_scheduler_private.control add column revision bigint not null default 1;
create table scanner_scheduler_private.worker_permits (
 id uuid primary key, owner uuid not null, source text not null check(source in ('github','supabase')),
 revision bigint not null, attempt uuid, started_at timestamptz not null default clock_timestamp(),
 lease_until timestamptz not null default clock_timestamp()+interval '180 seconds',
 completed_at timestamptz, outcome text not null default 'ADMITTED'
);
alter table scanner_scheduler_private.worker_permits enable row level security;
revoke all on scanner_scheduler_private.worker_permits from public;
create function scanner_scheduler_private.enter_worker(p_source text,p_id uuid,p_owner uuid,p_attempt uuid default null,p_attempt_owner uuid default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare c scanner_scheduler_private.control;
begin
 select * into c from scanner_scheduler_private.control where singleton for update;
 if not c.enabled or c.expires_at<=clock_timestamp() or p_source not in ('github','supabase') or c.source<>p_source or p_id is null or p_owner is null then return false;end if;
 if exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null) then
  if exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null and lease_until<=clock_timestamp()) then
   update scanner_scheduler_private.control set enabled=false where singleton;
   update scanner_scheduler_private.worker_permits set outcome='EXPIRED_UNCERTAIN' where completed_at is null and lease_until<=clock_timestamp();
  end if;return false;
 end if;
 if p_source='github' then
  if c.active_attempt is not null or p_attempt is not null or p_attempt_owner is not null then return false;end if;
 else
  if c.github_disabled_verified_at is null or not exists(select 1 from scanner_scheduler_private.attempts a where a.id=c.active_attempt and a.id=p_attempt and a.owner=p_attempt_owner and a.outcome='RELAY_ACCEPTED' and a.dispatch_marked_at is not null and a.completed_at is null and a.lease_until>clock_timestamp()) then return false;end if;
  -- The same accepted ticket may enter the worker only once, even after finish.
  if exists(select 1 from scanner_scheduler_private.worker_permits where attempt=p_attempt) then return false;end if;
 end if;
 insert into scanner_scheduler_private.worker_permits(id,owner,source,revision,attempt) values(p_id,p_owner,p_source,c.revision,p_attempt) on conflict do nothing;
 return found;
end $$;
create function scanner_scheduler_private.finish_worker(p_id uuid,p_owner uuid,p_certain boolean) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform 1 from scanner_scheduler_private.control where singleton for update;
 if p_certain is not true then
  update scanner_scheduler_private.worker_permits set outcome='COMPLETION_UNCERTAIN' where id=p_id and owner=p_owner and completed_at is null;
  if found then update scanner_scheduler_private.control set enabled=false where singleton;end if;
  return false;
 end if;
 update scanner_scheduler_private.worker_permits set outcome='COMPLETE',completed_at=clock_timestamp() where id=p_id and owner=p_owner and completed_at is null and lease_until>clock_timestamp() and outcome='ADMITTED';
 get diagnostics n=row_count;return n=1;
end $$;
create function scanner_scheduler_private.select_source(p_source text,p_expected_revision bigint,p_github_disabled_verified_at timestamptz default null) returns boolean
language plpgsql security invoker set search_path='' as $$
declare c scanner_scheduler_private.control;
begin
 select * into c from scanner_scheduler_private.control where singleton for update;
 if c.enabled or c.revision<>p_expected_revision or p_source not in ('none','github','supabase') or c.active_attempt is not null or exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null) then return false;end if;
 if p_source='supabase' and (p_github_disabled_verified_at is null or p_github_disabled_verified_at>clock_timestamp()) then return false;end if;
 update scanner_scheduler_private.control set source=p_source,revision=revision+1,github_disabled_verified_at=case when p_source='supabase' then p_github_disabled_verified_at else null end where singleton;
 -- Remains disabled: selecting a source is not activation.
 return true;
end $$;
revoke all on all functions in schema scanner_scheduler_private from public;
