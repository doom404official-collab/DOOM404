-- OFFLINE DISABLED INSTALL ONLY. Requires reviewed control.sql + source-gate-v2.sql
-- and source-gate-v2-rpc.sql under one least-privilege owner. No policy is inserted
-- or enabled here. No endpoint, relay, Cron, extension, secret or provider access.
begin;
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
commit;
