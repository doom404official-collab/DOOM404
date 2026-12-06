-- SEPARATE MANAGED INITIAL DISABLED SETUP PROPOSAL. Existing variants remain unchanged.
-- Four owner-only bounded configuration RPCs and one service-role metadata binder.
-- No arbitrary SQL, endpoint or provider dispatch.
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
set local search_path=pg_catalog,pg_temp;
set local lock_timeout='5s';
set local statement_timeout='30s';
select pg_advisory_xact_lock(409404,6120601);
do $non_superuser_preconditions$
declare actor pg_catalog.record; r pg_catalog.text; d pg_catalog.record;
begin
 select * into strict actor from pg_catalog.pg_roles where rolname=current_user;
 select oid,datname,datdba into strict d from pg_catalog.pg_database where datname=current_database();
 if actor.rolsuper or not actor.rolcreaterole or current_user<>session_user then raise exception 'GITHUB_NON_SUPERUSER_ACTOR_REQUIRED';end if;
 if (select datdba from pg_catalog.pg_database where datname=current_database())<>actor.oid then raise exception 'GITHUB_NON_SUPERUSER_DATABASE_OWNER_REQUIRED';end if;
 if not has_schema_privilege(current_user,'public','CREATE WITH GRANT OPTION') then raise exception 'GITHUB_NON_SUPERUSER_PUBLIC_GRANT_REQUIRED';end if;
 if to_regnamespace('scanner_scheduler_private') is not null
  or exists(select 1 from pg_catalog.pg_roles where rolname in ('doom404_scheduler_gate_owner','doom404_scheduler_gate_installer_tmp'))
  or to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_gate_v1(text,uuid,uuid)') is not null
  or to_regprocedure('public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)') is not null
  then raise exception 'GITHUB_DISABLED_INSTALL_COLLISION';end if;
 foreach r in array array['anon','authenticated','service_role'] loop
  if not exists(select 1 from pg_catalog.pg_roles where rolname=r) then raise exception 'GITHUB_DISABLED_INSTALL_ROLE_MISSING';end if;
 end loop;
 if to_regprocedure('pg_catalog.sha256(bytea)') is null then raise exception 'GITHUB_QUALIFICATION_HASH_UNAVAILABLE';end if;

 if to_regprocedure('public.scanner_github_qualification_provision_v1(text,text)') is not null
  or to_regprocedure('public.scanner_github_qualification_enable_v1(uuid,text,bigint)') is not null
  or to_regprocedure('public.scanner_github_qualification_disable_v1()') is not null
  or to_regprocedure('public.scanner_github_qualification_status_v1()') is not null
  or to_regprocedure('public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid)') is not null then raise exception 'GITHUB_MANAGED_INSTALL_COLLISION';end if;
 perform set_config('doom404.github_managed_actor',jsonb_build_object('actorOid',actor.oid,'actorName',actor.rolname,'databaseOid',d.oid,'databaseName',d.datname,'databaseOwnerOid',d.datdba)::pg_catalog.text,true);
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
declare c scanner_scheduler_private.control; v_id pg_catalog.uuid; v_owner pg_catalog.uuid;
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
declare n pg_catalog.int4;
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
declare n pg_catalog.int4;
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
do $$declare f pg_catalog.text; r pg_catalog.text; t pg_catalog.text;begin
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
declare v_owner pg_catalog.oid; v_role pg_catalog.record; v_schema_owner pg_catalog.oid; v_name pg_catalog.text; v_func regprocedure;
begin
 v_func:=to_regprocedure('public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)');
 if v_func is null or to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)') is null then raise exception 'GITHUB_QUALIFICATION_V2_REQUIRED';end if;
 select proowner into v_owner from pg_catalog.pg_proc where oid=v_func;
 select * into strict v_role from pg_catalog.pg_roles where oid=v_owner;
 if v_role.rolsuper or v_role.rolcanlogin or v_role.rolbypassrls or v_role.rolcreaterole or v_role.rolcreatedb or v_role.rolreplication or v_role.rolinherit
  or v_role.rolname in ('anon','authenticated','service_role') then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 if (select proowner from pg_catalog.pg_proc where oid=to_regprocedure('public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)'))<>v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 select nspowner into v_schema_owner from pg_catalog.pg_namespace where nspname='scanner_scheduler_private';
 if v_schema_owner is distinct from v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
 foreach v_name in array array['control','attempts','worker_permits'] loop
  if (select c.relowner from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relname=v_name and c.relkind='r') is distinct from v_owner then raise exception 'GITHUB_QUALIFICATION_OWNER_INVALID';end if;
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
 admission_lease uuid unique,admission_bound_at timestamptz,
 check((admission_lease is null)=(admission_bound_at is null)),
 primary key(policy,run_id)
);
alter table scanner_scheduler_private.github_qualification_policies enable row level security;
alter table scanner_scheduler_private.github_invocations enable row level security;
revoke all on scanner_scheduler_private.github_qualification_policies,scanner_scheduler_private.github_invocations from public,anon,authenticated,service_role;
create function public.scanner_historical_scheduler_enter_github_qualification_v1(
 p_policy uuid,p_policy_sha256 text,p_run_id text,p_run_attempt integer,
 p_runtime_sha text,p_deployment text,p_worker_id uuid,p_worker_owner uuid,p_cohort_sha256 text
) returns boolean language plpgsql volatile security definer set search_path='' as $entry$
declare c scanner_scheduler_private.control; p scanner_scheduler_private.github_qualification_policies; v_now pg_catalog.timestamptz; v_entered pg_catalog.bool;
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
  or p.cohort_sha256 is distinct from encode(pg_catalog.sha256(convert_to(array_to_json(p.mints)::pg_catalog.text,'UTF8')),'hex') then return false;end if;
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
declare v_owner pg_catalog.name; r pg_catalog.text; t pg_catalog.text; f pg_catalog.text;
begin
 select pg_get_userbyid(proowner) into strict v_owner from pg_catalog.pg_proc where oid='public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)'::pg_catalog.regprocedure;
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



-- Owner-only bounded configuration, captured from the original authenticated
-- database owner before any SET ROLE. This is a new explicit proposal, not an
-- authorization to deploy, provision a policy, enable a source or run providers.
create table scanner_scheduler_private.owner_administration(
 singleton boolean primary key default true check(singleton),
 actor_oid oid not null,actor_name name not null,
 database_oid oid not null,database_name name not null,database_owner_oid oid not null,
 maximum_expires_at timestamptz not null,installed_at timestamptz not null default clock_timestamp()
);
alter table scanner_scheduler_private.owner_administration enable row level security;
revoke all on scanner_scheduler_private.owner_administration from public,anon,authenticated,service_role;
do $capture_owner_administration$
declare a pg_catalog.jsonb; d pg_catalog.record; r pg_catalog.record;
begin
 a:=current_setting('doom404.github_managed_actor')::pg_catalog.jsonb;
 select oid,rolname,rolsuper into strict r from pg_catalog.pg_roles where rolname=session_user;
 select oid,datname,datdba into strict d from pg_catalog.pg_database where datname=current_database();
 if r.rolsuper or a->>'actorName' is distinct from r.rolname::pg_catalog.text or (a->>'actorOid')::pg_catalog.oid<>r.oid
  or (a->>'databaseOid')::pg_catalog.oid<>d.oid or a->>'databaseName' is distinct from d.datname::pg_catalog.text
  or (a->>'databaseOwnerOid')::pg_catalog.oid<>d.datdba or d.datdba<>r.oid then raise exception 'GITHUB_MANAGED_ACTOR_CAPTURE_INVALID';end if;
 insert into scanner_scheduler_private.owner_administration(singleton,actor_oid,actor_name,database_oid,database_name,database_owner_oid,maximum_expires_at)
 select true,r.oid,r.rolname,d.oid,d.datname,d.datdba,c.expires_at from scanner_scheduler_private.control c where c.singleton and not c.enabled and c.source='none';
 if not found then raise exception 'GITHUB_MANAGED_DISABLED_INSTALL_REQUIRED';end if;
end $capture_owner_administration$;
create table scanner_scheduler_private.github_policy_lifecycle(
 policy uuid primary key references scanner_scheduler_private.github_qualification_policies(id),
 policy_raw text not null check(octet_length(convert_to(policy_raw,'UTF8'))<=4096),
 policy_sha256 text not null check(policy_sha256 ~ '^[0-9a-f]{64}$'),
 provisioned_at timestamptz not null default clock_timestamp(),
 activated_at timestamptz,disabled_at timestamptz
);
alter table scanner_scheduler_private.github_policy_lifecycle enable row level security;
revoke all on scanner_scheduler_private.github_policy_lifecycle from public,anon,authenticated,service_role;

create function scanner_scheduler_private.reject_owner_binding_change() returns trigger language plpgsql security invoker set search_path='' as $$
begin raise exception 'GITHUB_MANAGED_ACTOR_IMMUTABLE';end $$;
create trigger github_owner_administration_immutable before update or delete on scanner_scheduler_private.owner_administration for each row execute function scanner_scheduler_private.reject_owner_binding_change();
create function scanner_scheduler_private.guard_policy_lifecycle() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'GITHUB_MANAGED_HISTORY_IMMUTABLE';end if;
 if row(new.policy,new.policy_raw,new.policy_sha256,new.provisioned_at) is distinct from row(old.policy,old.policy_raw,old.policy_sha256,old.provisioned_at)
  or old.activated_at is not null and new.activated_at is distinct from old.activated_at
  or old.disabled_at is not null and new.disabled_at is distinct from old.disabled_at
  or old.disabled_at is not null and old.activated_at is null and new.activated_at is not null
  then raise exception 'GITHUB_MANAGED_LIFECYCLE_IMMUTABLE';end if;
 return new;
end $$;
create trigger github_policy_lifecycle_immutable before update or delete on scanner_scheduler_private.github_policy_lifecycle for each row execute function scanner_scheduler_private.guard_policy_lifecycle();
create function scanner_scheduler_private.guard_policy_identity() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'GITHUB_MANAGED_HISTORY_IMMUTABLE';end if;
 if row(new.id,new.policy_sha256,new.runtime_sha,new.deployment_id,new.cohort_sha256,new.mints,new.not_before,new.expires_at,new.max_ticks)
  is distinct from row(old.id,old.policy_sha256,old.runtime_sha,old.deployment_id,old.cohort_sha256,old.mints,old.not_before,old.expires_at,old.max_ticks)
  or new.ticks_used<old.ticks_used or new.ticks_used>old.ticks_used+1 then raise exception 'GITHUB_MANAGED_POLICY_IMMUTABLE';end if;
 return new;
end $$;
create trigger github_policy_identity_immutable before update or delete on scanner_scheduler_private.github_qualification_policies for each row execute function scanner_scheduler_private.guard_policy_identity();

-- Durable metadata binding only: the UUID is supplied by the separately
-- confirmed admission response. This namespace neither reads that ledger nor
-- grants provider admission, and never retries a failed/uncertain admission.
create function scanner_scheduler_private.guard_github_invocation() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='DELETE' then raise exception 'GITHUB_MANAGED_HISTORY_IMMUTABLE';end if;
 if row(new.policy,new.run_id,new.worker_id,new.started_at) is distinct from row(old.policy,old.run_id,old.worker_id,old.started_at)
  or old.admission_lease is not null and row(new.admission_lease,new.admission_bound_at) is distinct from row(old.admission_lease,old.admission_bound_at)
  or (new.admission_lease is null) is distinct from (new.admission_bound_at is null)
  then raise exception 'GITHUB_MANAGED_INVOCATION_IMMUTABLE';end if;
 return new;
end $$;
create trigger github_invocation_admission_immutable before update or delete on scanner_scheduler_private.github_invocations for each row execute function scanner_scheduler_private.guard_github_invocation();
alter table scanner_scheduler_private.github_invocations enable always trigger github_invocation_admission_immutable;

create function public.scanner_historical_scheduler_bind_github_admission_v1(
 p_policy uuid,p_run_id text,p_worker_id uuid,p_worker_owner uuid,p_admission_lease uuid
) returns boolean language plpgsql volatile security definer set search_path='' as $$
declare i scanner_scheduler_private.github_invocations; w scanner_scheduler_private.worker_permits;
begin
 if p_policy is null or p_run_id is null or p_run_id !~ '^[1-9][0-9]{0,19}$' or p_worker_id is null or p_worker_owner is null or p_admission_lease is null then return false;end if;
 -- Serialize with entry, finish and disable; disabling stops new entries but
 -- does not revoke an already-held bounded worker permit.
 perform 1 from scanner_scheduler_private.control where singleton for update;
 if not found then return false;end if;
 select * into i from scanner_scheduler_private.github_invocations where policy=p_policy and run_id=p_run_id and worker_id=p_worker_id for update;
 if not found then return false;end if;
 select * into w from scanner_scheduler_private.worker_permits where id=p_worker_id and owner=p_worker_owner for update;
 if not found or w.source<>'github' or w.outcome<>'ADMITTED' or w.completed_at is not null or w.lease_until<=clock_timestamp() then return false;end if;
 if i.admission_lease is not null then return i.admission_lease=p_admission_lease;end if;
 begin
  update scanner_scheduler_private.github_invocations set admission_lease=p_admission_lease,admission_bound_at=clock_timestamp() where policy=p_policy and run_id=p_run_id and worker_id=p_worker_id and admission_lease is null;
  return found;
 exception when unique_violation then return false;
 end;
end $$;
revoke all on function public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid) to service_role;

-- This independent GitHub-only setup never creates relay attempts. Any such
-- record is outside this proposal's qualified path and blocks provision/enable,
-- including completed error outcomes; management never deletes or reconciles it.
alter table scanner_scheduler_private.owner_administration enable always trigger github_owner_administration_immutable;
alter table scanner_scheduler_private.github_policy_lifecycle enable always trigger github_policy_lifecycle_immutable;
alter table scanner_scheduler_private.github_qualification_policies enable always trigger github_policy_identity_immutable;

create function scanner_scheduler_private.assert_owner_administrator() returns scanner_scheduler_private.owner_administration
language plpgsql stable security invoker set search_path='' as $$
declare a scanner_scheduler_private.owner_administration; r pg_catalog.record; d pg_catalog.record;
begin
 select * into a from scanner_scheduler_private.owner_administration where singleton;
 select oid,rolname,rolsuper,rolcanlogin into r from pg_catalog.pg_roles where rolname=session_user;
 select oid,datname,datdba into d from pg_catalog.pg_database where datname=current_database();
 if a.actor_oid is null or r.oid is distinct from a.actor_oid or r.rolname is distinct from a.actor_name or r.rolsuper or not r.rolcanlogin
  or d.oid is distinct from a.database_oid or d.datname is distinct from a.database_name
  or d.datdba is distinct from a.database_owner_oid or d.datdba is distinct from a.actor_oid
  then raise exception using errcode='42501',message='GITHUB_MANAGED_ACTOR_DENIED';end if;
 return a;
end $$;
revoke all on all functions in schema scanner_scheduler_private from public,anon,authenticated,service_role;

create function public.scanner_github_qualification_provision_v1(p_policy_raw text,p_expected_sha256 text) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare a scanner_scheduler_private.owner_administration; c scanner_scheduler_private.control; j pg_catalog.json; p pg_catalog.jsonb; n pg_catalog.int4; distinct_n pg_catalog.int4; keys pg_catalog.text[]; k pg_catalog.text; m pg_catalog.text[]; start_at pg_catalog.timestamptz; end_at pg_catalog.timestamptz; policy_id pg_catalog.uuid; ticks pg_catalog.int4; digest pg_catalog.text;
begin
 a:=scanner_scheduler_private.assert_owner_administrator();
 if p_policy_raw is null or octet_length(convert_to(p_policy_raw,'UTF8'))>4096 or p_expected_sha256 is null or p_expected_sha256 !~ '^[0-9a-f]{64}$' then return false;end if;
 digest:=encode(pg_catalog.sha256(convert_to(p_policy_raw,'UTF8')),'hex');if digest is distinct from p_expected_sha256 then return false;end if;
 begin
  j:=p_policy_raw::pg_catalog.json;if json_typeof(j) is distinct from 'object' then return false;end if;
  select count(*),count(distinct key collate "C"),array_agg(key order by key collate "C") into n,distinct_n,keys from json_each(j);
  if n<>13 or distinct_n<>13 or keys is distinct from array['authorizationId','branch','candidateSha','deploymentId','expiresUTC','maxRequestsPerTick','maxTicks','minimumIntervalSeconds','mints','notBeforeUTC','projectId','schemaVersion','targetUrl'] then return false;end if;
  p:=p_policy_raw::pg_catalog.jsonb;
  foreach k in array array['authorizationId','branch','candidateSha','deploymentId','expiresUTC','notBeforeUTC','projectId','targetUrl'] loop
   if jsonb_typeof(p->k) is distinct from 'string' then return false;end if;
  end loop;
  if jsonb_typeof(p->'schemaVersion') is distinct from 'number' or p->'schemaVersion' is distinct from '1'::pg_catalog.jsonb
   or jsonb_typeof(p->'maxTicks') is distinct from 'number' or p->'maxTicks' not in ('1'::pg_catalog.jsonb,'2'::pg_catalog.jsonb)
   or jsonb_typeof(p->'minimumIntervalSeconds') is distinct from 'number' or p->'minimumIntervalSeconds' is distinct from '300'::pg_catalog.jsonb
   or jsonb_typeof(p->'maxRequestsPerTick') is distinct from 'number' or p->'maxRequestsPerTick' is distinct from '18'::pg_catalog.jsonb then return false;end if;
  if p->>'authorizationId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   or p->>'candidateSha' !~ '^[0-9a-f]{40}$' or p->>'deploymentId' !~ '^dpl_[A-Za-z0-9]{1,80}$'
   or p->>'projectId'<>'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e' or p->>'branch'<>'integration/glitch-app-main-20261118'
   or p->>'targetUrl' !~ '^https://doom404-wallet-signal-[a-z0-9]+-doom-404[.]vercel[.]app/api/token-investigation$'
   or p->>'targetUrl' ~ '[[:space:]]'
   or jsonb_typeof(p->'mints') is distinct from 'array' then return false;end if;
  if jsonb_array_length(p->'mints') not between 1 and 2 or exists(select 1 from jsonb_array_elements(p->'mints') v where jsonb_typeof(v) is distinct from 'string' or v#>>'{}' !~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$') then return false;end if;
  select array_agg(v#>>'{}' order by ord) into m from jsonb_array_elements(p->'mints') with ordinality x(v,ord);
  if cardinality(m)<>(select count(distinct v collate "C") from unnest(m) v) then return false;end if;
  if p->>'notBeforeUTC' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,3})?Z$'
   or p->>'expiresUTC' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}([.][0-9]{1,3})?Z$' then return false;end if;
  start_at:=(p->>'notBeforeUTC')::timestamptz;end_at:=(p->>'expiresUTC')::timestamptz;
  if end_at<=start_at or end_at>start_at+interval '30 minutes' or end_at<=clock_timestamp() or end_at>a.maximum_expires_at then return false;end if;
  policy_id:=(p->>'authorizationId')::pg_catalog.uuid;ticks:=(p->>'maxTicks')::pg_catalog.numeric::pg_catalog.int4;
 exception when data_exception then return false;
 end;
 select * into c from scanner_scheduler_private.control where singleton for update;
 if not found or c.enabled or c.source not in ('none','github') or c.active_attempt is not null or c.expires_at>a.maximum_expires_at or end_at>c.expires_at
  or exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null or outcome<>'COMPLETE')
  or exists(select 1 from scanner_scheduler_private.attempts)
  or exists(select 1 from scanner_scheduler_private.github_qualification_policies where enabled or id=policy_id)
  then return false;end if;
 insert into scanner_scheduler_private.github_qualification_policies(id,policy_sha256,runtime_sha,deployment_id,cohort_sha256,mints,not_before,expires_at,max_ticks,enabled)
 values(policy_id,digest,p->>'candidateSha',p->>'deploymentId',encode(pg_catalog.sha256(convert_to(array_to_json(m)::pg_catalog.text,'UTF8')),'hex'),m,start_at,end_at,ticks,false);
 insert into scanner_scheduler_private.github_policy_lifecycle(policy,policy_raw,policy_sha256) values(policy_id,p_policy_raw,digest);
 return true;
end $$;

create function public.scanner_github_qualification_enable_v1(p_policy uuid,p_policy_sha256 text,p_expected_revision bigint) returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare a scanner_scheduler_private.owner_administration; c scanner_scheduler_private.control; p scanner_scheduler_private.github_qualification_policies; l scanner_scheduler_private.github_policy_lifecycle; t pg_catalog.timestamptz;
begin
 a:=scanner_scheduler_private.assert_owner_administrator();
 if p_policy is null or p_policy_sha256 is null or p_policy_sha256 !~ '^[0-9a-f]{64}$' or p_expected_revision is null then return false;end if;
 select * into c from scanner_scheduler_private.control where singleton for update;
 select * into p from scanner_scheduler_private.github_qualification_policies where id=p_policy for update;
 if not found then return false;end if;
 select * into l from scanner_scheduler_private.github_policy_lifecycle where policy=p_policy for update;
 if not found then return false;end if;t:=clock_timestamp();
 if c.enabled or c.source not in ('none','github') or c.revision is distinct from p_expected_revision or c.active_attempt is not null
  or c.expires_at<=t or c.expires_at>a.maximum_expires_at or p.expires_at>c.expires_at or p.expires_at>a.maximum_expires_at
  or p.policy_sha256 is distinct from p_policy_sha256 or l.policy_sha256 is distinct from p.policy_sha256
  or encode(pg_catalog.sha256(convert_to(l.policy_raw,'UTF8')),'hex') is distinct from p.policy_sha256
  or p.not_before>t or p.expires_at<=t or p.enabled or p.ticks_used<>0 or l.activated_at is not null or l.disabled_at is not null
  or exists(select 1 from scanner_scheduler_private.github_qualification_policies where enabled)
  or exists(select 1 from scanner_scheduler_private.worker_permits where completed_at is null or outcome<>'COMPLETE')
  or exists(select 1 from scanner_scheduler_private.attempts)
  then return false;end if;
 update scanner_scheduler_private.github_policy_lifecycle set activated_at=t where policy=p_policy;
 update scanner_scheduler_private.github_qualification_policies set enabled=true where id=p_policy;
 update scanner_scheduler_private.control set source='github',enabled=true,revision=revision+1 where singleton;
 return true;
end $$;

create function public.scanner_github_qualification_disable_v1() returns boolean
language plpgsql volatile security definer set search_path='' as $$
declare a scanner_scheduler_private.owner_administration; t pg_catalog.timestamptz;
begin
 a:=scanner_scheduler_private.assert_owner_administrator();
 perform 1 from scanner_scheduler_private.control where singleton for update;if not found then return false;end if;t:=clock_timestamp();
 update scanner_scheduler_private.control set enabled=false,revision=revision+1 where singleton;
 update scanner_scheduler_private.github_qualification_policies set enabled=false where enabled;
 update scanner_scheduler_private.github_policy_lifecycle set disabled_at=coalesce(disabled_at,t);
 -- Stop new entries only. Existing admitted bounded passes may finish; preserve
 -- their permits, active-attempt pointer, counts, cursors and accounting history.
 return true;
end $$;

create function public.scanner_github_qualification_status_v1() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a scanner_scheduler_private.owner_administration; result pg_catalog.jsonb;
begin
 a:=scanner_scheduler_private.assert_owner_administrator();
 select jsonb_build_object('enabled',c.enabled,'source',c.source,'revision',c.revision,'expiresAt',c.expires_at,'maximumExpiresAt',a.maximum_expires_at,
  'activeWorkerPermits',(select count(*) from scanner_scheduler_private.worker_permits where completed_at is null),
  'uncertainWorkerPermits',(select count(*) from scanner_scheduler_private.worker_permits where outcome<>'COMPLETE' and (completed_at is not null or outcome<>'ADMITTED' or lease_until<=clock_timestamp())),
  'activeAttempts',(select count(*) from scanner_scheduler_private.attempts where completed_at is null),
  'blockingRelayAttempts',(select count(*) from scanner_scheduler_private.attempts),
  'uncertainAttempts',(select count(*) from scanner_scheduler_private.attempts where dispatched or outcome like '%UNCERTAIN%' or outcome like '%UNRECONCILED%' or completed_at is null and lease_until<=clock_timestamp()),
  'policyCount',(select count(*) from scanner_scheduler_private.github_qualification_policies),
  'policies',coalesce((select jsonb_agg(x.item order by x.provisioned_at desc,x.policy) from (select l.provisioned_at,l.policy,jsonb_build_object('id',p.id,'policySha256',p.policy_sha256,'cohortSha256',p.cohort_sha256,'notBefore',p.not_before,'expiresAt',p.expires_at,'maxTicks',p.max_ticks,'ticksUsed',p.ticks_used,'enabled',p.enabled,'provisionedAt',l.provisioned_at,'activatedAt',l.activated_at,'disabledAt',l.disabled_at) item from scanner_scheduler_private.github_qualification_policies p join scanner_scheduler_private.github_policy_lifecycle l on l.policy=p.id order by l.provisioned_at desc,l.policy limit 20) x),'[]'::pg_catalog.jsonb),
  'policiesTruncated',(select count(*)>20 from scanner_scheduler_private.github_qualification_policies),
  'invocationCount',(select count(*) from scanner_scheduler_private.github_invocations),
  'boundAdmissionCount',(select count(*) from scanner_scheduler_private.github_invocations where admission_lease is not null),
  'unboundAdmissionCount',(select count(*) from scanner_scheduler_private.github_invocations where admission_lease is null),
  'invocations',coalesce((select jsonb_agg(x.item order by x.started_at desc,x.policy,x.run_id) from (select i.started_at,i.policy,i.run_id,jsonb_build_object('policyId',i.policy,'runId',i.run_id,'workerId',i.worker_id,'admissionLease',i.admission_lease,'boundAt',i.admission_bound_at,'startedAt',i.started_at,'workerOutcome',w.outcome,'workerCompletedAt',w.completed_at,'workerLeaseUntil',w.lease_until) item from scanner_scheduler_private.github_invocations i join scanner_scheduler_private.worker_permits w on w.id=i.worker_id order by i.started_at desc,i.policy,i.run_id limit 20) x),'[]'::pg_catalog.jsonb),
  'invocationsTruncated',(select count(*)>20 from scanner_scheduler_private.github_invocations)) into result
 from scanner_scheduler_private.control c where c.singleton;
 return result;
end $$;

revoke all on function public.scanner_github_qualification_provision_v1(text,text),public.scanner_github_qualification_enable_v1(uuid,text,bigint),public.scanner_github_qualification_disable_v1(),public.scanner_github_qualification_status_v1() from public,anon,authenticated,service_role;
do $grant_captured_administrator$
declare a pg_catalog.name; f pg_catalog.text;
begin
 select actor_name into strict a from scanner_scheduler_private.owner_administration where singleton;
 foreach f in array array['public.scanner_github_qualification_provision_v1(text,text)','public.scanner_github_qualification_enable_v1(uuid,text,bigint)','public.scanner_github_qualification_disable_v1()','public.scanner_github_qualification_status_v1()'] loop execute format('grant execute on function %s to %I',f,a);end loop;
end $grant_captured_administrator$;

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
declare r pg_catalog.text; t pg_catalog.text; f pg_catalog.text; owner_id pg_catalog.oid; owner_row pg_catalog.record;
begin
 select oid into strict owner_id from pg_catalog.pg_roles where rolname='doom404_scheduler_gate_owner';
 select * into strict owner_row from pg_catalog.pg_roles where oid=owner_id;
 if owner_row.rolcanlogin or owner_row.rolsuper or owner_row.rolinherit or owner_row.rolbypassrls or owner_row.rolcreaterole or owner_row.rolcreatedb or owner_row.rolreplication then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_ATTRIBUTES_INVALID';end if;
 if has_database_privilege(owner_id,current_database(),'CREATE') then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_DATABASE_CREATE_INVALID';end if;
 if has_schema_privilege(owner_id,'public','CREATE') then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_PUBLIC_CREATE_INVALID';end if;
 if (select nspowner from pg_catalog.pg_namespace where nspname='scanner_scheduler_private') is distinct from owner_id then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_INVALID';end if;
 foreach t in array array['control','attempts','worker_permits','github_qualification_policies','github_invocations'] loop
  if not exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relname=t and c.relowner=owner_id and c.relrowsecurity) then raise exception 'GITHUB_DISABLED_INSTALL_TABLE_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,'scanner_scheduler_private.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
  end loop;
 end loop;
 foreach r in array array['anon','authenticated','service_role'] loop
  if has_schema_privilege(r,'scanner_scheduler_private','USAGE,CREATE') or pg_has_role(r,owner_id,'MEMBER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
 end loop;
 for f in select p.oid::pg_catalog.regprocedure::pg_catalog.text from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='scanner_scheduler_private' loop
  if (select proowner from pg_catalog.pg_proc where oid=f::pg_catalog.regprocedure)<>owner_id
   or has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or has_function_privilege('service_role',f,'EXECUTE') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
 end loop;
 foreach f in array array['public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)','public.scanner_historical_scheduler_enter_github_qualification_v1(uuid,text,text,integer,text,text,uuid,uuid,text)','public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid)'] loop
  if not exists(select 1 from pg_catalog.pg_proc p where p.oid=f::pg_catalog.regprocedure and p.proowner=owner_id and p.prosecdef and p.proconfig @> array['search_path=""'])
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
declare v_owner pg_catalog.oid; o pg_catalog.record; r pg_catalog.text;
begin
 select oid into strict v_owner from pg_catalog.pg_roles where rolname='doom404_scheduler_gate_owner';
 if current_user<>session_user or exists(select 1 from pg_catalog.pg_roles where rolname=current_user and rolsuper) then raise exception 'GITHUB_NON_SUPERUSER_FINAL_ACTOR_INVALID';end if;
 if exists(select 1 from pg_catalog.pg_roles where rolname='doom404_scheduler_gate_installer_tmp') then raise exception 'GITHUB_NON_SUPERUSER_TEMP_ROLE_REMAINS';end if;
 if exists(select 1 from pg_catalog.pg_auth_members where roleid=v_owner or member=v_owner) then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_MEMBERSHIP_INVALID';end if;
 if exists(select 1 from pg_catalog.pg_roles where oid=v_owner and (rolcanlogin or rolsuper or rolinherit or rolbypassrls or rolcreaterole or rolcreatedb or rolreplication)) then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_ATTRIBUTES_INVALID';end if;
 if has_database_privilege(v_owner,current_database(),'CREATE') or has_schema_privilege(v_owner,'public','CREATE') then raise exception 'GITHUB_NON_SUPERUSER_OWNER_CREATE_REMAINS';end if;
 if (select nspowner from pg_catalog.pg_namespace where nspname='scanner_scheduler_private') is distinct from v_owner then raise exception 'GITHUB_DISABLED_INSTALL_OWNER_INVALID';end if;
 if exists(select 1 from pg_catalog.pg_default_acl d cross join lateral aclexplode(d.defaclacl) a where d.defaclrole=v_owner and a.grantee<>v_owner) then raise exception 'GITHUB_NON_SUPERUSER_DEFAULT_ACL_INVALID';end if;
 -- Use catalog OIDs after ownership isolation; no post-cleanup private SELECT
 -- or schema membership is given back to the DDL actor for these assertions.
 for o in select c.oid,c.relowner,c.relrowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and c.relkind='r' loop
  if o.relowner<>v_owner or not o.relrowsecurity then raise exception 'GITHUB_DISABLED_INSTALL_TABLE_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(r,o.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_ACL_INVALID';end if;
  end loop;
 end loop;
 for o in select p.oid,p.proowner,p.prosecdef from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname='scanner_scheduler_private' loop
  if o.proowner<>v_owner or o.prosecdef then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop
   if has_function_privilege(r,o.oid,'EXECUTE') then raise exception 'GITHUB_DISABLED_INSTALL_PRIVATE_FUNCTION_INVALID';end if;
  end loop;
 end loop;
end $final_catalog_assertions$;

do $managed_final_assertions$
declare a pg_catalog.record; f pg_catalog.text; p pg_catalog.record; r pg_catalog.text; owner_id pg_catalog.oid; spec pg_catalog.record;
begin
 select oid into strict owner_id from pg_catalog.pg_roles where rolname='doom404_scheduler_gate_owner';
 select oid,rolname into strict a from pg_catalog.pg_roles where rolname=session_user;
 foreach f in array array['public.scanner_github_qualification_provision_v1(text,text)','public.scanner_github_qualification_enable_v1(uuid,text,bigint)','public.scanner_github_qualification_disable_v1()','public.scanner_github_qualification_status_v1()'] loop
  select oid,proowner,prosecdef,proconfig,proacl into strict p from pg_catalog.pg_proc where oid=f::pg_catalog.regprocedure;
  if p.proowner<>owner_id or not p.prosecdef or not p.proconfig @> array['search_path=""'] or not has_function_privilege(a.oid,p.oid,'EXECUTE') then raise exception 'GITHUB_MANAGED_RPC_INVALID';end if;
  if exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee not in (owner_id,a.oid)) then raise exception 'GITHUB_MANAGED_RPC_ACL_INVALID';end if;
  foreach r in array array['anon','authenticated','service_role'] loop if has_function_privilege(r,p.oid,'EXECUTE') then raise exception 'GITHUB_MANAGED_RPC_ACL_INVALID';end if;end loop;
 end loop;
 if (select count(*) from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='scanner_scheduler_private' and not t.tgisinternal)<>4 then raise exception 'GITHUB_MANAGED_IMMUTABILITY_TRIGGER_INVALID';end if;
 for spec in select * from (values ('owner_administration','github_owner_administration_immutable','reject_owner_binding_change'),('github_policy_lifecycle','github_policy_lifecycle_immutable','guard_policy_lifecycle'),('github_qualification_policies','github_policy_identity_immutable','guard_policy_identity'),('github_invocations','github_invocation_admission_immutable','guard_github_invocation')) x(table_name,trigger_name,function_name) loop
  if not exists(select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid=t.tgrelid join pg_catalog.pg_namespace n on n.oid=c.relnamespace join pg_catalog.pg_proc fn on fn.oid=t.tgfoid join pg_catalog.pg_namespace f on f.oid=fn.pronamespace where n.nspname='scanner_scheduler_private' and c.relname=spec.table_name and t.tgname=spec.trigger_name and not t.tgisinternal and t.tgtype=27 and t.tgenabled='A' and t.tgqual is null and t.tgnargs=0 and f.nspname='scanner_scheduler_private' and fn.proname=spec.function_name and fn.proowner=owner_id and not fn.prosecdef) then raise exception 'GITHUB_MANAGED_IMMUTABILITY_TRIGGER_INVALID';end if;
 end loop;
 select oid,proowner,prosecdef,proconfig,proacl into strict p from pg_catalog.pg_proc where oid='public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid)'::pg_catalog.regprocedure;
 if p.proowner<>owner_id or not p.prosecdef or not p.proconfig @> array['search_path=""']
  or not has_function_privilege('service_role',p.oid,'EXECUTE')
  or has_function_privilege(a.oid,p.oid,'EXECUTE')
  or exists(select 1 from aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) x where x.grantee not in (owner_id,(select oid from pg_catalog.pg_roles where rolname='service_role')))
  then raise exception 'GITHUB_MANAGED_ADMISSION_RPC_ACL_INVALID';end if;
 if not exists(select 1 from pg_catalog.pg_constraint k join pg_catalog.pg_class t on t.oid=k.conrelid join pg_catalog.pg_namespace n on n.oid=t.relnamespace join pg_catalog.pg_attribute attr on attr.attrelid=t.oid and attr.attname='admission_lease' where n.nspname='scanner_scheduler_private' and t.relname='github_invocations' and k.contype='u' and k.conkey=array[attr.attnum] and k.convalidated)
  then raise exception 'GITHUB_MANAGED_ADMISSION_UNIQUENESS_INVALID';end if;
 if (public.scanner_github_qualification_status_v1()->>'enabled')::boolean or (public.scanner_github_qualification_status_v1()->>'policyCount')::pg_catalog.int4<>0 then raise exception 'GITHUB_MANAGED_DISABLED_INSTALL_REQUIRED';end if;
end $managed_final_assertions$;

commit;
