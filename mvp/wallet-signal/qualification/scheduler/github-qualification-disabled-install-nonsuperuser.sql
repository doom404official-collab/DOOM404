-- SEPARATE UNAPPLIED OFFLINE PROPOSAL. No automatic fallback from the strict
-- superuser installer. Requires a legitimately authorized NONSUPERUSER CREATEROLE
-- session that owns this database and can grant CREATE on public. No hosted
-- installation, temporary-role provisioning or activation is authorized here.
-- Creates only the new disabled source-gate namespace/objects and a fresh strict
-- NOLOGIN owner. A fresh NOLOGIN CREATEROLE intermediary is dropped before commit,
-- removing its PostgreSQL bootstrap-admin memberships by documented DROP ROLE
-- lifecycle, not by editing catalogs or impersonating a privileged grantor.
-- Existing qualification roles/tickets, principals, provider ledgers, endpoints,
-- credentials and production objects remain untouched. No policy is inserted.
begin;
set local lock_timeout='5s';
set local statement_timeout='30s';
select pg_advisory_xact_lock(409404,6120601);
do $non_superuser_preconditions$
declare actor record; r text;
begin
 select * into strict actor from pg_roles where rolname=current_user;
 if actor.rolsuper or not actor.rolcreaterole or current_user<>session_user then raise exception 'GITHUB_NON_SUPERUSER_ACTOR_REQUIRED';end if;
 if (select datdba from pg_database where datname=current_database())<>actor.oid then raise exception 'GITHUB_NON_SUPERUSER_DATABASE_OWNER_REQUIRED';end if;
 if not has_schema_privilege(current_user,'public','CREATE WITH GRANT OPTION') then raise exception 'GITHUB_NON_SUPERUSER_PUBLIC_GRANT_REQUIRED';end if;
 if to_regnamespace('scanner_scheduler_private') is not null
  or exists(select 1 from pg_roles where rolname in ('doom404_scheduler_gate_owner','doom404_scheduler_gate_installer_tmp'))
  or to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_gate_v1(text,uuid,uuid)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)') is not null
  then raise exception 'GITHUB_DISABLED_INSTALL_COLLISION';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
  if not exists(select 1 from pg_roles where rolname=r) then raise exception 'GITHUB_DISABLED_INSTALL_ROLE_MISSING';end if;
 end loop;
 if to_regprocedure('pg_catalog.sha256(bytea)') is null then raise exception 'GITHUB_QUALIFICATION_HASH_UNAVAILABLE';end if;
end $non_superuser_preconditions$;
create role doom404_scheduler_gate_installer_tmp nologin noinherit nosuperuser createrole nocreatedb noreplication nobypassrls;
grant doom404_scheduler_gate_installer_tmp to current_user with inherit false,set true;
set local role doom404_scheduler_gate_installer_tmp;
create role doom404_scheduler_gate_owner nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
grant doom404_scheduler_gate_owner to current_user with inherit false,set true;
reset role;
do $owner_creation_permissions$ begin
 execute format('grant create on database %I to doom404_scheduler_gate_owner',current_database());
end $owner_creation_permissions$;
grant usage,create on schema public to doom404_scheduler_gate_owner;
set local role doom404_scheduler_gate_owner;
-- Every durable object and ACL grant below is authored by the final owner.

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

-- Harden only the newly created private namespace against hosted default ACLs.
revoke all on schema scanner_scheduler_private from public,anon,authenticated,service_role;
revoke all on all tables in schema scanner_scheduler_private from public,anon,authenticated,service_role;
revoke all on all functions in schema scanner_scheduler_private from public,anon,authenticated,service_role;

-- UNAPPLIED OFFLINE CANDIDATE. Review exact hosted ownership/default ACLs before use.
-- Requires control.sql + source-gate-v2.sql; existing service_role only.
create function public.scanner_historical_scheduler_enter_v2(p_source text,p_worker_id uuid,p_worker_owner uuid,p_attempt uuid default null,p_attempt_owner uuid default null) returns boolean
language sql volatile security definer set search_path='' as $$
 select scanner_scheduler_private.enter_worker(p_source,p_worker_id,p_worker_owner,p_attempt,p_attempt_owner);
$$;
create function public.scanner_historical_scheduler_finish_v2(p_worker_id uuid,p_worker_owner uuid,p_certain boolean) returns boolean
language sql volatile security definer set search_path='' as $$
 select scanner_scheduler_private.finish_worker(p_worker_id,p_worker_owner,p_certain);
$$;
revoke all on function public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid) to service_role;
grant execute on function public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean) to service_role;
do $$declare f text; r text; t text;begin
 foreach r in array array['anon','authenticated'] loop
  if has_schema_privilege(r,'scanner_scheduler_private','USAGE') then raise exception 'SOURCE_GATE_SCHEMA_ACL_INVALID';end if;
  foreach t in array array['scanner_scheduler_private.control','scanner_scheduler_private.attempts','scanner_scheduler_private.worker_permits'] loop
   if has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'SOURCE_GATE_TABLE_ACL_INVALID';end if;
  end loop;
 end loop;
 foreach f in array array['public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)'] loop
  if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or not has_function_privilege('service_role',f,'EXECUTE') then raise exception 'SOURCE_GATE_ACL_INVALID';end if;
 end loop;
end$$;


-- OFFLINE DISABLED INSTALL ONLY. Requires reviewed control.sql + source-gate-v2.sql
-- and source-gate-v2-rpc.sql under one least-privilege owner. No policy is inserted
-- or enabled here. No endpoint, relay, Cron, extension, secret or provider access.
do $preflight$
declare v_owner oid; v_role record; v_schema_owner oid; v_name text; v_func regprocedure;
begin
 v_func:=to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)');
 if v_func is null or to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)') is null then raise exception 'GITHUB_QUALIFICATION_V2_REQUIRED';end if;
 select proowner into v_owner from pg_proc where oid=v_func;
 select * into strict v_role from pg_roles where oid=v_owner;
 if v_role.rolsuper or v_role.rolcanlogin or v_role.rolbypassrls or v_role.rolcreaterole or v_role.rolcreatedb or v_role.rolreplication or v_role.rolinherit
  or v_role.rolname in ('anon','authenticated','service_role') then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 if (select proowner from pg_proc where oid=to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)'))<>v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 select nspowner into v_schema_owner from pg_namespace where nspname='scanner_scheduler_private';
 if v_schema_owner is distinct from v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 foreach v_name in array array['control','attempts','worker_permits'] loop
  if (select c.relowner from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relname=v_name and c.relkind='r') is distinct from v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 end loop;
 if to_regprocedure('pg_catalog.sha256(bytea)') is null then raise exception 'GITHUB_QUALIFICATION_HASH_UNAVAILABLE';end if;
 if to_regclass('scanner_scheduler_private.github_qualification_policies') is not null
  or to_regclass('scanner_scheduler_private.github_invocations') is not null
  or to_regprocedure('public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)') is not null then raise exception 'GITHUB_QUALIFICATION_COLLISION';end if;
 if not exists(select 1 from scanner_scheduler_private.control where singleton and not enabled and source='none' and active_attempt is null)
  or exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null) then raise exception 'GITHUB_QUALIFICATION_DISABLED_INSTALL_REQUIRED';end if;
 foreach v_name in array array['anon','authenticated','service_role'] loop
  if pg_has_role(v_name,v_owner,'MEMBER') or has_schema_privilege(v_name,'scanner_scheduler_private','USAGE,CREATE') then raise exception 'GITHUB_QUALIFICATION_PRIVATE_ACL_INVALID';end if;
 end loop;
end $preflight$;
create table scanner_scheduler_private.github_qualification_policies(
 id uuid primary key,
 policy_sha256 text not null check(policy_sha256 ~ '^[0-9a-f]{64}$'),
 runtime_sha text not null check(runtime_sha ~ '^[0-9a-f]{40}$'),
 deployment_id text not null check(deployment_id ~ '^dpl_[A-Za-z0-9]{1,80}$'),
 cohort_sha256 text not null check(cohort_sha256 ~ '^[0-9a-f]{64}$'),
 mints text[] not null check(array_ndims(mints)=1 and cardinality(mints) between 1 and 2 and array_position(mints,null) is null),
 not_before timestamptz not null,expires_at timestamptz not null,
 max_ticks integer not null default 2 check(max_ticks between 1 and 2),
 ticks_used integer not null default 0 check(ticks_used between 0 and max_ticks),
 last_started_at timestamptz,
 enabled boolean not null default false,
 check(expires_at>not_before and expires_at<=not_before+interval '30 minutes')
);
create table scanner_scheduler_private.github_invocations(
 policy uuid not null references scanner_scheduler_private.github_qualification_policies(id),
 run_id text not null check(run_id ~ '^[1-9][0-9]{0,19}$'),
 worker_id uuid not null unique references scanner_scheduler_private.worker_permits(id),
 started_at timestamptz not null default clock_timestamp(),
 primary key(policy,run_id)
);
alter table scanner_scheduler_private.github_qualification_policies enable row level security;
alter table scanner_scheduler_private.github_invocations enable row level security;
revoke all on scanner_scheduler_private.github_qualification_policies,scanner_scheduler_private.github_invocations from public,anon,authenticated,service_role;
create function public.scanner_historical_scheduler_enter_github_qualification_v1(
 p_policy uuid,p_policy_sha256 text,p_run_id text,p_run_attempt integer,
 p_runtime_sha text,p_deployment text,p_worker_id uuid,p_worker_owner uuid,p_cohort_sha256 text
) returns boolean language plpgsql volatile security definer set search_path='' as $entry$
declare c scanner_scheduler_private.control; p scanner_scheduler_private.github_qualification_policies; v_now timestamptz; v_entered boolean;
begin
 -- Same lock order as existing v2 entry/finish/source change; serialize policy use.
 select * into c from scanner_scheduler_private.control where singleton for update;
 if not found then return false;end if;
 select * into p from scanner_scheduler_private.github_qualification_policies where id=p_policy for update;
 if not found then return false;end if;
 v_now:=clock_timestamp();
 if p_run_attempt is distinct from 1 or p_policy_sha256 is distinct from p.policy_sha256
  or p_runtime_sha is distinct from p.runtime_sha or p_deployment is distinct from p.deployment_id
  or p_cohort_sha256 is distinct from p.cohort_sha256
  or p_run_id is null or p_run_id !~ '^[1-9][0-9]{0,19}$' or p_worker_id is null or p_worker_owner is null then return false;end if;
 if not c.enabled or c.source<>'github' or c.expires_at<=v_now or c.active_attempt is not null
  or not p.enabled or p.not_before>v_now or p.expires_at<=v_now or p.expires_at>c.expires_at or p.ticks_used>=p.max_ticks then return false;end if;
 if p.last_started_at is not null and p.last_started_at+interval '300 seconds'>v_now then return false;end if;
 if exists(select 1 from unnest(p.mints) as x(mint) where mint !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$')
  or cardinality(p.mints)<>(select count(distinct mint) from unnest(p.mints) as x(mint))
  or p.cohort_sha256 is distinct from encode(pg_catalog.sha256(convert_to(array_to_json(p.mints)::text,'UTF8')),'hex') then return false;end if;
 if exists(select 1 from scanner_scheduler_private.github_invocations where policy=p_policy and run_id=p_run_id)
  or exists(select 1 from scanner_scheduler_private.worker_permits where id=p_worker_id) then return false;end if;
 v_entered:=scanner_scheduler_private.enter_worker('github',p_worker_id,p_worker_owner,null,null);
 if v_entered is distinct from true then return false;end if;
 -- Claim and both counters commit atomically. Failed/ambiguous downstream work
 -- consumes this authorization; existing v2 finish retains uncertainty and halts.
 insert into scanner_scheduler_private.github_invocations(policy,run_id,worker_id) values(p_policy,p_run_id,p_worker_id);
 update scanner_scheduler_private.github_qualification_policies
  set ticks_used=ticks_used+1,last_started_at=v_now,enabled=(ticks_used+1<max_ticks) where id=p_policy;
 return true;
end $entry$;
revoke all on function public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text) to service_role;
do $owners_and_assertions$
declare v_owner name; r text; t text; f text;
begin
 select pg_get_userbyid(proowner) into strict v_owner from pg_proc where oid='public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)'::regprocedure;
 execute format('alter table scanner_scheduler_private.github_qualification_policies owner to %I',v_owner);
 execute format('alter table scanner_scheduler_private.github_invocations owner to %I',v_owner);
 execute format('alter function public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text) owner to %I',v_owner);
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'scanner_scheduler_private','USAGE,CREATE') or pg_has_role(r,v_owner,'MEMBER') then raise exception 'GITHUB_QUALIFICATION_PRIVATE_ACL_INVALID';end if;
  foreach t in array array['control','attempts','worker_permits','github_qualification_policies','github_invocations'] loop
   if has_table_privilege(r,'scanner_scheduler_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'GITHUB_QUALIFICATION_PRIVATE_ACL_INVALID';end if;
  end loop;
 end loop;
 f:='public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)';
 if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or not has_function_privilege('service_role',f,'EXECUTE') then raise exception 'GITHUB_QUALIFICATION_RPC_ACL_INVALID';end if;
 if exists(select 1 from scanner_scheduler_private.github_qualification_policies) or exists(select 1 from scanner_scheduler_private.github_invocations)
  or not exists(select 1 from scanner_scheduler_private.control where singleton and not enabled and source='none' and active_attempt is null) then raise exception 'GITHUB_QUALIFICATION_DISABLED_INSTALL_REQUIRED';end if;
end $owners_and_assertions$;



-- Fresh-owner default ACLs are hardened globally as well as for this private
-- namespace. Per-schema REVOKE alone cannot undo a global default grant.
alter default privileges revoke all on functions from public,anon,authenticated,service_role;
alter default privileges revoke all on tables from public,anon,authenticated,service_role;
alter default privileges revoke all on schemas from public,anon,authenticated,service_role;
alter default privileges in schema scanner_scheduler_private revoke all on functions from public,anon,authenticated,service_role;
alter default privileges in schema scanner_scheduler_private revoke all on tables from public,anon,authenticated,service_role;
reset role;
revoke all on schema public from doom404_scheduler_gate_owner;
do $revoke_creation_permissions$ begin
 execute format('revoke create on database %I from doom404_scheduler_gate_owner',current_database());
end $revoke_creation_permissions$;
-- Check private state while the temporary SET chain still exists. The entire
-- fresh namespace is uncommitted, so no external session can change that state.
set local role doom404_scheduler_gate_owner;

do $commit_assertions$
declare r text; t text; f text; owner_id oid; owner_row record;
begin
 select oid into strict owner_id from pg_roles where rolname='doom404_scheduler_gate_owner';
 select * into strict owner_row from pg_roles where oid=owner_id;
 if owner_row.rolcanlogin or owner_row.rolsuper or owner_row.rolinherit or owner_row.rolbypassrls or owner_row.rolcreaterole or owner_row.rolcreatedb or owner_row.rolreplication then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_ATTRIBUTES_INVALID';end if;
 if has_database_privilege(owner_id,current_database(),'CREATE') then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_DATABASE_CREATE_INVALID';end if;
 if has_schema_privilege(owner_id,'public','CREATE') then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_PUBLIC_CREATE_INVALID';end if;
 if (select nspowner from pg_namespace where nspname='scanner_scheduler_private') is distinct from owner_id then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_INVALID';end if;
 foreach t in array array['control','attempts','worker_permits','github_qualification_policies','github_invocations'] loop
  if not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relname=t and c.relowner=owner_id and c.relrowsecurity) then raise exception 'GITHUB_DISABLED_INSTALL_TABLE_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,'scanner_scheduler_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
  end loop;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'scanner_scheduler_private','USAGE,CREATE') or pg_has_role(r,owner_id,'MEMBER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
 end loop;
 for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='scanner_scheduler_private' loop
  if (select proowner from pg_proc where oid=f::regprocedure)<>owner_id
   or has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or has_function_privilege('service_role',f,'EXECUTE') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
 end loop;
 foreach f in array array['public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)','public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)'] loop
  if not exists(select 1 from pg_proc p where p.oid=f::regprocedure and p.proowner=owner_id and p.prosecdef and p.proconfig @> array['search_path=""'])
   or has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or not has_function_privilege('service_role',f,'EXECUTE') then raise exception 'GITHUB_DISABLED_INSTALL_RPC_INVALID';end if;
 end loop;
 if (select count(*) from scanner_scheduler_private.control)<>1 or not exists(select 1 from scanner_scheduler_private.control where singleton and not enabled and source='none' and revision=1 and active_attempt is null and last_started_at is null)
  or exists(select 1 from scanner_scheduler_private.attempts) or exists(select 1 from scanner_scheduler_private.worker_permits)
  or exists(select 1 from scanner_scheduler_private.github_qualification_policies) or exists(select 1 from scanner_scheduler_private.github_invocations)
  then raise exception 'GITHUB_DISABLED_INSTALL_STATE_INVALID';end if;
end $commit_assertions$;


reset role;
-- Do not revoke the bootstrap-admin grant or broad DROP OWNED. The intermediary
-- owns no durable objects/ACLs. PostgreSQL drops only this fresh empty role and
-- automatically removes all of its incoming/outgoing membership rows.
drop role doom404_scheduler_gate_installer_tmp;
do $final_catalog_assertions$
declare v_owner oid; o record; r text;
begin
 select oid into strict v_owner from pg_roles where rolname='doom404_scheduler_gate_owner';
 if current_user<>session_user or exists(select 1 from pg_roles where rolname=current_user and rolsuper) then raise exception 'GITHUB_NON_SUPERUSER_FINAL_ACTOR_INVALID';end if;
 if exists(select 1 from pg_roles where rolname='doom404_scheduler_gate_installer_tmp') then raise exception 'GITHUB_NON_SUPERUSER_TEMP_ROLE_REMAINS';end if;
 if exists(select 1 from pg_auth_members where roleid=v_owner or member=v_owner) then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_MEMBERSHIP_INVALID';end if;
 if exists(select 1 from pg_roles where oid=v_owner and (rolcanlogin or rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_ATTRIBUTES_INVALID';end if;
 if has_database_privilege(v_owner,current_database(),'CREATE') or has_schema_privilege(v_owner,'public','CREATE') then raise exception 'GITHUB_NON_SUPERUSER_OWNER_CREATE_REMAINS';end if;
 if (select nspowner from pg_namespace where nspname='scanner_scheduler_private') is distinct from v_owner then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_INVALID';end if;
 if exists(select 1 from pg_default_acl d cross join lateral aclexplode(d.defaclacl) a where d.defaclrole=v_owner and a.grantee<>v_owner) then raise exception 'GITHUB_NON_SUPERUSER_DEFAULT_ACL_INVALID';end if;
 -- Use catalog OIDs after ownership isolation; no post-cleanup private SELECT
 -- or schema membership is given back to the DDL actor for these assertions.
 for o in select c.oid,c.relowner,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relkind='r' loop
  if o.relowner<>v_owner or not o.relrowsecurity then raise exception 'GITHUB_DISABLED_INSTALL_TABLE_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,o.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
  end loop;
 end loop;
 for o in select p.oid,p.proowner,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='scanner_scheduler_private' loop
  if o.proowner<>v_owner or o.prosecdef then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_function_privilege(r,o.oid,'EXECUTE') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
  end loop;
 end loop;
end $final_catalog_assertions$;
commit;
