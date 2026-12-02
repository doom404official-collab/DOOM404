-- ISOLATED PROPOSAL, NOT A LIVE MIGRATION. No extension install, cron job or credential.
-- Existing worker source-gate support + authenticated relay ingress remain deployment prerequisites.
create schema scanner_scheduler_private;
revoke all on schema scanner_scheduler_private from public;
create table scanner_scheduler_private.control (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 source text not null default 'none' check(source in ('none','github','supabase')),
 expires_at timestamptz not null default '2026-12-30T00:00Z',
 github_disabled_verified_at timestamptz,
 minimum_interval interval not null default interval '5 minutes' check(minimum_interval>=interval '5 minutes'),
 active_attempt uuid, last_started_at timestamptz
);
insert into scanner_scheduler_private.control(singleton) values(true);
create table scanner_scheduler_private.attempts (
 id uuid primary key, owner uuid not null, source text not null check(source='supabase'),
 started_at timestamptz not null default clock_timestamp(), lease_until timestamptz not null,
 dispatch_marked_at timestamptz, completed_at timestamptz,
 outcome text not null default 'CLAIMED', http_status integer,
 dispatched boolean not null default false
);
alter table scanner_scheduler_private.control enable row level security;
alter table scanner_scheduler_private.attempts enable row level security;
revoke all on all tables in schema scanner_scheduler_private from public;
-- Functions are private + SECURITY INVOKER. Only a dedicated server connection
-- with explicit existing authorized access can execute them; no public RPC grant.
create function scanner_scheduler_private.claim(p_source text) returns table(id uuid,owner uuid)
language plpgsql security invoker set search_path='' as $$
declare c scanner_scheduler_private.control; v_id uuid; v_owner uuid;
begin
 select * into c from scanner_scheduler_private.control where singleton for update;
 if not c.enabled or c.source<>'supabase' or p_source<>'supabase' or c.expires_at<=clock_timestamp() or c.github_disabled_verified_at is null then return; end if;
 -- Uncertain/crashed leases require reconciliation, never automatic dispatch retry.
 if c.active_attempt is not null then
  if exists(select 1 from scanner_scheduler_private.attempts a where a.id=c.active_attempt and a.lease_until<clock_timestamp()) then
   update scanner_scheduler_private.attempts set outcome='LEASE_EXPIRED_UNCERTAIN' where attempts.id=c.active_attempt and completed_at is null;
   update scanner_scheduler_private.control set enabled=false where singleton;
  end if;return;
 end if;
 if c.last_started_at is not null and c.last_started_at+c.minimum_interval>clock_timestamp() then return; end if;
 v_id=gen_random_uuid();v_owner=gen_random_uuid();
 insert into scanner_scheduler_private.attempts(id,owner,source,lease_until) values(v_id,v_owner,'supabase',clock_timestamp()+interval '180 seconds');
 update scanner_scheduler_private.control set active_attempt=v_id,last_started_at=clock_timestamp() where singleton;
 return query select v_id,v_owner;
end $$;
create function scanner_scheduler_private.mark_dispatch(p_id uuid,p_owner uuid) returns boolean
language plpgsql security invoker set search_path='' as $$
declare n integer;
begin
 perform 1 from scanner_scheduler_private.control where singleton for update;
 update scanner_scheduler_private.attempts a set dispatch_marked_at=clock_timestamp(),dispatched=true
 from scanner_scheduler_private.control c where c.singleton and c.enabled and c.source='supabase' and c.active_attempt=a.id and c.expires_at>clock_timestamp() and a.id=p_id and a.owner=p_owner and a.dispatch_marked_at is null and a.completed_at is null and a.lease_until>clock_timestamp();
 get diagnostics n=row_count;return n=1;
end $$;
create function scanner_scheduler_private.finish(p_id uuid,p_owner uuid,p_outcome text,p_status integer) returns boolean
language plpgsql security invoker set search_path='' as $$
declare a scanner_scheduler_private.attempts;
begin
 perform 1 from scanner_scheduler_private.control where singleton for update;
 select * into a from scanner_scheduler_private.attempts where id=p_id and owner=p_owner and completed_at is null and lease_until>clock_timestamp() and id=(select active_attempt from scanner_scheduler_private.control where singleton) for update;
 if not found then return false; end if;
 if p_outcome not in ('IDLE','BATCH_RETURNED_UNRECONCILED','CAPACITY_DEFERRED','AUTHENTICATION_FAILURE','DISABLED_OR_INFRASTRUCTURE_FAILURE','UNEXPECTED_WORKER_RESULT','REDIRECT_REJECTED','RUNTIME_IDENTITY_MISMATCH','CREDENTIAL_CONFIGURATION','DISABLED_BEFORE_DISPATCH','RESPONSE_LIMIT','INVALID_CONTENT_TYPE','INVALID_BODY','INVALID_JSON','INVALID_SCHEMA','PREFLIGHT_FAILURE','DISPATCH_UNCERTAIN','PREFLIGHT_TRANSPORT_FAILURE') then raise exception 'INVALID_OUTCOME'; end if;
 update scanner_scheduler_private.attempts set outcome=p_outcome,http_status=p_status,completed_at=clock_timestamp() where id=p_id;
 -- Capacity deferral is retained distinctly and not counted as recovery.
 -- Repeated deferrals require operator/provider reconciliation too.
 update scanner_scheduler_private.control set active_attempt=null,enabled=enabled and p_outcome in ('IDLE','BATCH_RETURNED_UNRECONCILED') where singleton and active_attempt=p_id;
 return true;
end $$;
revoke all on all functions in schema scanner_scheduler_private from public;
