-- Staged provider-aware capacity. No live activation, credentials or guessed
-- provider billing allowances are installed by this migration.
create table scanner_security.capacity_state(id boolean primary key default true check(id),active boolean not null default false,activated_at timestamptz);
insert into scanner_security.capacity_state(id,active) values(true,false);
create table scanner_security.server_principals(
 id uuid primary key,credential_hash text unique not null check(credential_hash~'^[a-f0-9]{64}$'),
 lane text not null check(lane in('production','engineering')),enabled boolean not null default false,
 project_id text not null check(project_id='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'),branch text not null check(branch='integration/glitch-app-main-20261118'),candidate_sha text,run_id text,expires_at timestamptz not null,
 check(lane='production' or(candidate_sha is not null and run_id is not null and candidate_sha~'^[a-f0-9]{40}$' and (run_id~'^[0-9]+-[0-9]+$' or run_id~'^hosted:dpl_[A-Za-z0-9]{10,100}$')))
);
create table scanner_security.provider_accounts(provider text primary key check(provider in('alchemy','helius','configured_rpc')),enabled boolean not null default false,billing_unit text not null,throughput_unit text not null,required_methods text[] not null default '{}');
insert into scanner_security.provider_accounts(provider,billing_unit,throughput_unit) values('alchemy','alchemy_cu','tcu'),('helius','helius_credits','requests'),('configured_rpc','unconfigured','unconfigured');
create table scanner_security.provider_billing_windows(
 id uuid primary key,provider text not null references scanner_security.provider_accounts(provider),starts_at timestamptz not null,ends_at timestamptz not null,valid_until timestamptz not null,
 total_units numeric(30,0) not null,baseline_used_units numeric(30,0) not null,production_reserved_units numeric(30,0) not null,engineering_max_units numeric(30,0) not null,
 verified_at timestamptz not null,verification_source text not null,enabled boolean not null default false,alert_thresholds integer[] not null default array[80,95,100] check(cardinality(alert_thresholds) between 1 and 8 and array_position(alert_thresholds,null) is null and 0<all(alert_thresholds) and 100>=all(alert_thresholds)),
 check(ends_at>starts_at and valid_until<=ends_at and valid_until>verified_at and total_units>0 and baseline_used_units>=0 and production_reserved_units>0 and engineering_max_units>0 and baseline_used_units+production_reserved_units+engineering_max_units<=total_units and length(verification_source)>0)
);
create table scanner_security.provider_method_weights(
 window_id uuid not null references scanner_security.provider_billing_windows(id),method text not null check(length(method) between 1 and 160),
 billing_base_units numeric(30,0) not null,billing_step_units numeric(30,0) not null default 0,tcu_base_units numeric(30,0) not null,tcu_step_units numeric(30,0) not null default 0,
 results_per_step integer,default_max_results integer,max_results integer,signatures_only_supported boolean not null default false,signatures_only_units numeric(30,0),
 verified boolean not null default false,verification_source text not null,rate_group text not null default 'rpc' check(rate_group~'^[a-z][a-z0-9_-]{0,63}$'),max_batch_calls integer not null default 100 check(max_batch_calls between 1 and 100),primary key(window_id,method),
 check(billing_base_units>=0 and billing_step_units>=0 and tcu_base_units>=0 and tcu_step_units>=0 and billing_base_units+billing_step_units>0 and tcu_base_units+tcu_step_units>0 and length(verification_source)>0),
 check((results_per_step is null and default_max_results is null and max_results is null and billing_step_units=0 and tcu_step_units=0) or(results_per_step is not null and default_max_results is not null and max_results is not null and results_per_step between 1 and 1000 and default_max_results between 1 and 1000 and max_results between default_max_results and 1000)),
 check(not signatures_only_supported or(signatures_only_units is not null and signatures_only_units>0))
);
create table scanner_security.provider_rate_windows(
 window_id uuid not null references scanner_security.provider_billing_windows(id),window_seconds integer not null check(window_seconds between 1 and 3600),
 max_requests bigint not null,production_reserved_requests bigint not null,engineering_max_requests bigint not null,
 max_tcu numeric(30,0) not null,production_reserved_tcu numeric(30,0) not null,engineering_max_tcu numeric(30,0) not null,
 verified boolean not null default false,verification_source text not null,rate_group text not null default 'all' check(rate_group~'^[a-z][a-z0-9_-]{0,63}$'),request_counting text not null default 'logical_calls' check(request_counting in('logical_calls','transport')),primary key(window_id,rate_group,window_seconds),
 check(max_requests>0 and production_reserved_requests>0 and engineering_max_requests>0 and production_reserved_requests+engineering_max_requests<=max_requests),
 check(max_tcu>0 and production_reserved_tcu>0 and engineering_max_tcu>0 and production_reserved_tcu+engineering_max_tcu<=max_tcu and length(verification_source)>0)
);
create table scanner_security.capacity_execution_policy(
 id boolean primary key default true check(id),max_leases integer not null,production_reserved_leases integer not null,engineering_max_leases integer not null,
 max_workers integer not null,production_reserved_workers integer not null,engineering_max_workers integer not null,
 check(max_leases between 2 and 100 and production_reserved_leases>0 and engineering_max_leases>0 and production_reserved_leases+engineering_max_leases<=max_leases),
 check(max_workers between 2 and 24 and production_reserved_workers>0 and engineering_max_workers>0 and production_reserved_workers+engineering_max_workers<=max_workers)
);
create table scanner_security.lease_principals(lease_id uuid primary key references scanner_security.leases(id) on delete cascade,principal_id uuid not null references scanner_security.server_principals(id),lane text not null check(lane in('production','engineering')));
create table scanner_security.billing_usage(window_id uuid not null references scanner_security.provider_billing_windows(id),lane text not null check(lane in('production','engineering')),units numeric(30,0) not null check(units>=0),logical_calls bigint not null check(logical_calls>=0),primary key(window_id,lane));
create table scanner_security.rate_usage(window_id uuid not null references scanner_security.provider_billing_windows(id),window_seconds integer not null,bucket bigint not null,lane text not null check(lane in('production','engineering')),requests bigint not null check(requests>=0),tcu numeric(30,0) not null check(tcu>=0),rate_group text not null default 'all',primary key(window_id,rate_group,window_seconds,bucket,lane));
-- Immutable private rate receipts enforce true trailing windows; buckets remain diagnostics only.
create table scanner_security.rate_debit_events(id bigint generated always as identity primary key,dispatch_id uuid not null default gen_random_uuid(),window_id uuid not null references scanner_security.provider_billing_windows(id),rate_group text not null,window_seconds integer not null check(window_seconds between 1 and 3600),lane text not null check(lane in('production','engineering')),principal_id uuid not null references scanner_security.server_principals(id),requests bigint not null check(requests>0),tcu numeric(30,0) not null check(tcu>=0),charged_at timestamptz not null,unique(dispatch_id,rate_group));
create index rate_debit_events_window_time on scanner_security.rate_debit_events(window_id,rate_group,charged_at);
create index rate_debit_events_cleanup_time on scanner_security.rate_debit_events(charged_at);
create table scanner_security.capacity_debit_log(id bigint generated always as identity primary key,lease_id uuid not null,principal_id uuid not null,window_id uuid not null,methods jsonb not null,logical_calls integer not null,billing_units numeric(30,0) not null,tcu_units numeric(30,0) not null,charged_at timestamptz not null default clock_timestamp());
create table scanner_security.capacity_alerts(window_id uuid not null references scanner_security.provider_billing_windows(id),lane text not null check(lane in('production','engineering')),threshold_percent integer not null check(threshold_percent between 1 and 100),used_units numeric(30,0) not null,limit_units numeric(30,0) not null,first_observed_at timestamptz not null default clock_timestamp(),primary key(window_id,lane,threshold_percent));
-- Configuration and accounting are admin-owned, never writable by app keys.
do $$declare name text;begin foreach name in array array['capacity_state','server_principals','provider_accounts','provider_billing_windows','provider_method_weights','provider_rate_windows','capacity_execution_policy','lease_principals','billing_usage','rate_usage','rate_debit_events','capacity_debit_log','capacity_alerts'] loop execute format('alter table scanner_security.%I enable row level security',name);execute format('revoke all on scanner_security.%I from public,anon,authenticated,service_role',name);end loop;end$$;
grant select on scanner_security.capacity_state to service_role;
revoke all on all sequences in schema scanner_security from public,anon,authenticated,service_role;

-- Preserve old function bodies and signatures, but remove every direct entry to
-- those bodies. Before activation, legacy wrappers reproduce existing behaviour.
alter function public.scanner_admit_v1(text,text,text,uuid) set schema scanner_security;
alter function scanner_security.scanner_admit_v1(text,text,text,uuid) rename to legacy_admit_v1;
alter function public.scanner_admit_v2(text,text,text,uuid,text,text,text) set schema scanner_security;
alter function scanner_security.scanner_admit_v2(text,text,text,uuid,text,text,text) rename to legacy_admit_v2;
alter function public.scanner_debit_v1(uuid,text,text,integer) set schema scanner_security;
alter function scanner_security.scanner_debit_v1(uuid,text,text,integer) rename to legacy_debit_v1;
alter function public.scanner_finish_v1(uuid,jsonb,integer) set schema scanner_security;
alter function scanner_security.scanner_finish_v1(uuid,jsonb,integer) rename to legacy_finish_v1;
revoke all on function scanner_security.legacy_admit_v1(text,text,text,uuid),scanner_security.legacy_admit_v2(text,text,text,uuid,text,text,text),scanner_security.legacy_debit_v1(uuid,text,text,integer),scanner_security.legacy_finish_v1(uuid,jsonb,integer) from public,anon,authenticated,service_role;
create function public.scanner_admit_v1(p_client text,p_key text,p_route text,p_id uuid) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$begin if(select active from scanner_security.capacity_state where id) is distinct from false then return jsonb_build_object('status','SERVER_CREDENTIAL_REQUIRED');end if;return scanner_security.legacy_admit_v1(p_client,p_key,p_route,p_id);end$$;
create function public.scanner_admit_v2(p_client text,p_key text,p_route text,p_id uuid,p_environment text,p_sha text,p_deployment text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$begin if(select active from scanner_security.capacity_state where id) is distinct from false then return jsonb_build_object('status','SERVER_CREDENTIAL_REQUIRED');end if;return scanner_security.legacy_admit_v2(p_client,p_key,p_route,p_id,p_environment,p_sha,p_deployment);end$$;
create function public.scanner_debit_v1(p_id uuid,p_kind text,p_provider text,p_calls integer) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$begin if(select active from scanner_security.capacity_state where id) is distinct from false then return jsonb_build_object('status','SERVER_CREDENTIAL_REQUIRED');end if;return scanner_security.legacy_debit_v1(p_id,p_kind,p_provider,p_calls);end$$;
create function public.scanner_finish_v1(p_id uuid,p_body jsonb default null,p_status integer default 200) returns boolean language plpgsql security definer set search_path=pg_catalog as $$begin if(select active from scanner_security.capacity_state where id) is distinct from false then return false;end if;return scanner_security.legacy_finish_v1(p_id,p_body,p_status);end$$;

create function scanner_security.capacity_principal(p_credential text) returns scanner_security.server_principals language sql security invoker set search_path=pg_catalog as $$select p from scanner_security.server_principals p where p.enabled and p.expires_at>clock_timestamp() and length(p_credential) between 43 and 256 and p_credential~'^[A-Za-z0-9_-]+$' and p.credential_hash=encode(sha256(convert_to(p_credential,'UTF8')),'hex')$$;
create function scanner_security.capacity_configuration_ready() returns boolean language plpgsql security invoker set search_path=pg_catalog as $$
declare a scanner_security.provider_accounts%rowtype;w scanner_security.provider_billing_windows%rowtype;m scanner_security.provider_method_weights%rowtype;required_method text;n integer;t timestamptz:=clock_timestamp();
begin
 if not exists(select 1 from scanner_security.capacity_state where id) or not exists(select 1 from scanner_security.capacity_execution_policy where id) or not exists(select 1 from scanner_security.server_principals where enabled and lane='production' and expires_at>t) or not exists(select 1 from scanner_security.server_principals where enabled and lane='engineering' and expires_at>t) or not exists(select 1 from scanner_security.provider_accounts where enabled) then return false;end if;
 for a in select * from scanner_security.provider_accounts where enabled loop
  if cardinality(a.required_methods)=0 or a.billing_unit in('','unconfigured') or a.throughput_unit in('','unconfigured') then return false;end if;
  select count(*) into n from scanner_security.provider_billing_windows where provider=a.provider and enabled and starts_at<=t and ends_at>t;if n<>1 then return false;end if;
  select * into w from scanner_security.provider_billing_windows where provider=a.provider and enabled and starts_at<=t and ends_at>t and valid_until>t and verified_at<=t;if not found then return false;end if;
  if not exists(select 1 from scanner_security.provider_rate_windows where window_id=w.id and rate_group='all' and window_seconds=1 and verified) or exists(select 1 from scanner_security.provider_rate_windows where window_id=w.id and not verified) then return false;end if;
  foreach required_method in array a.required_methods loop
   if not exists(select 1 from scanner_security.provider_method_weights where window_id=w.id and method=required_method and verified) then return false;end if;
  end loop;
  for m in select * from scanner_security.provider_method_weights where window_id=w.id and verified loop
   if a.provider='helius' and m.method='getTransactionsForAddress' and(m.results_per_step is null or m.default_max_results is distinct from 1000 or m.max_results is distinct from 1000) then return false;end if;
   if m.rate_group<>'rpc' and not exists(select 1 from scanner_security.provider_rate_windows where window_id=w.id and rate_group=m.rate_group and window_seconds=1 and verified) then return false;end if;
  end loop;
 end loop;
 return true;
end$$;
create function scanner_security.activate_capacity_v1() returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$declare sec bigint;begin
 perform pg_advisory_xact_lock(404,2701);sec:=floor(extract(epoch from clock_timestamp()));
 if not scanner_security.capacity_configuration_ready() then return jsonb_build_object('status','CAPACITY_CONFIGURATION_INCOMPLETE');end if;
 if exists(select 1 from scanner_security.leases where expires_at>clock_timestamp()) then return jsonb_build_object('status','ACTIVE_LEASES_WAIT');end if;
 -- Do not reset an old transport window while moving to method-aware rates.
 if exists(select 1 from scanner_security.counters where used>0 and ((scope='provider' and window_seconds=60 and bucket>=sec/60-1) or(scope='rpc' and window_seconds=1 and bucket>=sec-1))) then return jsonb_build_object('status','RATE_WINDOW_WAIT');end if;
 revoke insert,update,delete,truncate,references,trigger on scanner_security.leases,scanner_security.counters,scanner_security.response_cache from service_role;
 update scanner_security.capacity_state set active=true,activated_at=clock_timestamp() where id;
 return jsonb_build_object('status','ACTIVE');
end$$;
-- Reversal is explicit and admin-only; all new usage and policy history survives.
create function scanner_security.deactivate_capacity_v1() returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$begin
 perform pg_advisory_xact_lock(404,2701);
 if not exists(select 1 from scanner_security.capacity_state where id) then return jsonb_build_object('status','CAPACITY_STATE_UNAVAILABLE');end if;
 if exists(select 1 from scanner_security.leases where expires_at>clock_timestamp()) then return jsonb_build_object('status','ACTIVE_LEASES_WAIT');end if;
 update scanner_security.capacity_state set active=false where id;
 grant select,insert,update,delete on scanner_security.leases,scanner_security.counters,scanner_security.response_cache to service_role;
 return jsonb_build_object('status','INACTIVE_LEGACY_RESTORED');
end$$;

create function scanner_security.capacity_admit(p_principal uuid,p_client text,p_key text,p_route text,p_id uuid) returns jsonb language plpgsql security invoker set search_path=pg_catalog as $$
declare t timestamptz:=clock_timestamp();sec bigint:=floor(extract(epoch from t));principal scanner_security.server_principals%rowtype;q scanner_security.policy%rowtype;limits scanner_security.capacity_execution_policy%rowtype;x record;used_now integer;prod integer;eng integer;prod_workers integer;eng_workers integer;cached scanner_security.response_cache%rowtype;client_key text;effective_key text;
begin
 select * into principal from scanner_security.server_principals where id=p_principal and enabled and expires_at>t;if not found then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 if p_client is null or p_client!~'^[a-f0-9]{64}$' or p_key is null or p_key!~'^[a-f0-9]{64}$' or p_id is null then return jsonb_build_object('status','INVALID');end if;
 select * into q from scanner_security.policy where route=p_route;if not found then return jsonb_build_object('status','INVALID');end if;
 select * into limits from scanner_security.capacity_execution_policy where id;if not found then return jsonb_build_object('status','CAPACITY_UNAVAILABLE');end if;
 client_key:=encode(sha256(convert_to(principal.lane||':'||principal.id||':'||p_client,'UTF8')),'hex');effective_key:=encode(sha256(convert_to(principal.lane||':'||principal.id||':'||p_key,'UTF8')),'hex');
 delete from scanner_security.leases where expires_at<=t;
 -- Security abuse limits are distinct from provider cost capacity. Namespaced
 -- lanes prevent engineering HTTP/cache traffic from spending production limits.
 for x in select * from(values('client',client_key,60,60),('client',client_key,3600,360),('client',client_key,86400,1500),('http',principal.lane,60,600),('http',principal.lane,86400,20000))v(s,i,w,lim) loop
  select used into used_now from scanner_security.counters where scope=x.s and identity=x.i and window_seconds=x.w and bucket=sec/x.w;
  if coalesce(used_now,0)>=x.lim then return jsonb_build_object('status','RATE_LIMIT','retryAfter',x.w-(sec%x.w));end if;
 end loop;
 for x in select * from(values('client',client_key,60),('client',client_key,3600),('client',client_key,86400),('http',principal.lane,60),('http',principal.lane,86400))v(s,i,w) loop
  insert into scanner_security.counters values(x.s,x.i,x.w,sec/x.w,1) on conflict(scope,identity,window_seconds,bucket) do update set used=scanner_security.counters.used+1;
 end loop;
 if q.cache_seconds>0 then select * into cached from scanner_security.response_cache where scanner_security.response_cache.request_key=effective_key and expires_at>t;if found then return jsonb_build_object('status','CACHED','body',cached.body,'httpStatus',cached.status,'capacityLane',principal.lane);end if;end if;
 if exists(select 1 from scanner_security.leases l where l.request_key=effective_key) then return jsonb_build_object('status','DUPLICATE','retryAfter',1);end if;
 select count(*) filter(where b.lane='production'),count(*) filter(where b.lane='engineering'),count(*) filter(where b.lane='production' and p.worker),count(*) filter(where b.lane='engineering' and p.worker) into prod,eng,prod_workers,eng_workers from scanner_security.leases l join scanner_security.lease_principals b on b.lease_id=l.id join scanner_security.policy p on p.route=l.route;
 if prod+eng>=limits.max_leases or(select count(*) from scanner_security.leases where client=client_key)>=8 or principal.lane='engineering' and(eng>=limits.engineering_max_leases or prod+eng+1>limits.max_leases-greatest(0,limits.production_reserved_leases-prod)) or q.worker and(prod_workers+eng_workers>=limits.max_workers or principal.lane='engineering' and(eng_workers>=limits.engineering_max_workers or prod_workers+eng_workers+1>limits.max_workers-greatest(0,limits.production_reserved_workers-prod_workers))) then return jsonb_build_object('status','CONCURRENT_LIMIT','retryAfter',2);end if;
 insert into scanner_security.leases(id,client,request_key,route,expires_at,rpc_used,market_used,other_used) values(p_id,client_key,effective_key,p_route,t+make_interval(secs=>q.deadline_seconds+5),0,0,0);
 insert into scanner_security.lease_principals values(p_id,principal.id,principal.lane);
 delete from scanner_security.counters where ctid in(select ctid from scanner_security.counters where bucket*window_seconds<sec-172800 limit 100);
 delete from scanner_security.response_cache where request_key in(select request_key from scanner_security.response_cache where expires_at<t limit 100);
 return jsonb_build_object('status','ADMITTED','lease',p_id,'deadlineMs',q.deadline_seconds*1000,'capacityLane',principal.lane);
end$$;
create function public.scanner_admit_v3(p_client text,p_key text,p_route text,p_id uuid,p_environment text,p_sha text,p_deployment text,p_project text,p_branch text,p_credential text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$declare principal scanner_security.server_principals%rowtype;begin
 perform pg_advisory_xact_lock(404,2701);
 if(select active from scanner_security.capacity_state where id) is distinct from true then return jsonb_build_object('status','CAPACITY_NOT_ACTIVE');end if;
 principal:=scanner_security.capacity_principal(p_credential);
 if principal.id is null or principal.lane<>'production' or principal.project_id is distinct from p_project or principal.branch is distinct from p_branch or p_sha is null or p_sha!~'^[a-f0-9]{40}$' or p_environment is null or p_environment not in('preview','production') or p_deployment is null or p_deployment!~'^dpl_[a-zA-Z0-9]{10,100}$' then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 if p_environment='production' and not exists(select 1 from scanner_security.release_approvals where commit_sha=p_sha and deployment_id=p_deployment and approved and expires_at>clock_timestamp()) then return jsonb_build_object('status','RELEASE_NOT_AUTHORIZED');end if;
 return scanner_security.capacity_admit(principal.id,p_client,p_key,p_route,p_id);
end$$;
create function public.scanner_admit_engineering_v1(p_client text,p_key text,p_route text,p_id uuid,p_sha text,p_run text,p_project text,p_branch text,p_credential text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$declare principal scanner_security.server_principals%rowtype;begin
 perform pg_advisory_xact_lock(404,2701);
 if(select active from scanner_security.capacity_state where id) is distinct from true then return jsonb_build_object('status','CAPACITY_NOT_ACTIVE');end if;
 principal:=scanner_security.capacity_principal(p_credential);
 if principal.id is null or principal.lane<>'engineering' or principal.project_id is distinct from p_project or principal.branch is distinct from p_branch or p_sha is null or p_sha!~'^[a-f0-9]{40}$' or p_run is null or p_run!~'^([0-9]+-[0-9]+|hosted:dpl_[A-Za-z0-9]{10,100})$' or principal.candidate_sha is distinct from p_sha or principal.run_id is distinct from p_run then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 return scanner_security.capacity_admit(principal.id,p_client,p_key,p_route,p_id);
end$$;

create function public.scanner_debit_v2(p_id uuid,p_kind text,p_provider text,p_methods jsonb,p_credential text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
declare t timestamptz;sec bigint;principal scanner_security.server_principals%rowtype;lease scanner_security.leases%rowtype;q scanner_security.policy%rowtype;w scanner_security.provider_billing_windows%rowtype;m scanner_security.provider_method_weights%rowtype;r scanner_security.provider_rate_windows%rowtype;e jsonb;method_name text;calls integer;total_calls integer:=0;result_bound integer;steps numeric;response_type text;bill numeric:=0;tcu numeric:=0;prod numeric;eng numeric;prod_requests bigint;eng_requests bigint;prod_tcu numeric;eng_tcu numeric;cap integer;already integer;windows integer;batch_cap integer:=100;group_calls jsonb:='{}'::jsonb;group_tcu jsonb:='{}'::jsonb;method_tcu numeric;rate_calls bigint;rate_tcu numeric;threshold integer;alert_used numeric;alert_limit numeric;inserted integer;new_alerts jsonb:='[]'::jsonb;rate_retry integer;rate_dispatch uuid:=gen_random_uuid();
begin
 perform pg_advisory_xact_lock(404,2701);t:=clock_timestamp();sec:=floor(extract(epoch from t));
 if(select active from scanner_security.capacity_state where id) is distinct from true then return jsonb_build_object('status','CAPACITY_NOT_ACTIVE');end if;
 principal:=scanner_security.capacity_principal(p_credential);
 if principal.id is null then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 select l.* into lease from scanner_security.leases l join scanner_security.lease_principals b on b.lease_id=l.id where l.id=p_id and b.principal_id=principal.id and b.lane=principal.lane and l.expires_at>t;
 if not found then return jsonb_build_object('status','LEASE_EXPIRED');end if;
 if p_kind in('market','other') then
  if p_provider is distinct from p_kind or p_methods is distinct from '[]'::jsonb then return jsonb_build_object('status','INVALID');end if;
  -- Preserve the separately bounded non-RPC route/technical controls. This
  -- branch never prices or admits a blockchain RPC method as free traffic.
  return scanner_security.legacy_debit_v1(p_id,p_kind,p_provider,1);
 end if;
 if p_kind is distinct from 'rpc' or p_provider is null or p_provider not in('alchemy','helius','configured_rpc') or jsonb_typeof(p_methods) is distinct from 'array' or jsonb_array_length(p_methods) not between 1 and 100 or octet_length(p_methods::text)>32768 then return jsonb_build_object('status','INVALID');end if;
 if not exists(select 1 from scanner_security.provider_accounts where provider=p_provider and enabled) then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
 select count(*) into windows from scanner_security.provider_billing_windows where provider=p_provider and enabled and starts_at<=t and ends_at>t;
 if windows<>1 then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
 select * into w from scanner_security.provider_billing_windows where provider=p_provider and enabled and starts_at<=t and ends_at>t and valid_until>t and verified_at<=t;
 if not found then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
 if not exists(select 1 from scanner_security.provider_rate_windows where window_id=w.id and verified and rate_group='all' and window_seconds=1) then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
 for e in select value from jsonb_array_elements(p_methods) loop
  if jsonb_typeof(e) is distinct from 'object' or exists(select 1 from jsonb_object_keys(e) k where k not in('method','calls','maxResults','responseType')) or jsonb_typeof(e->'method') is distinct from 'string' or length(e->>'method') not between 1 and 160 or jsonb_typeof(e->'calls') is distinct from 'number' or coalesce(e->>'calls','')!~'^[1-9][0-9]{0,2}$' then return jsonb_build_object('status','INVALID');end if;
  method_name:=e->>'method';calls:=(e->>'calls')::integer;total_calls:=total_calls+calls;
  if total_calls>100 then return jsonb_build_object('status','INVALID');end if;
  select * into m from scanner_security.provider_method_weights where window_id=w.id and method=method_name and verified;
  if not found then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','unpriced_method');end if;
  if m.rate_group<>'rpc' and not exists(select 1 from scanner_security.provider_rate_windows where window_id=w.id and rate_group=m.rate_group and window_seconds=1 and verified) then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','unconfigured_method_family');end if;
  batch_cap:=least(batch_cap,m.max_batch_calls);
  response_type:=coalesce(e->>'responseType','full');
  if response_type not in('full','signatures') or e ? 'responseType' and jsonb_typeof(e->'responseType') is distinct from 'string' then return jsonb_build_object('status','INVALID');end if;
  if m.results_per_step is null then
   if e ? 'maxResults' or response_type<>'full' then return jsonb_build_object('status','INVALID');end if;
   steps:=0;
  else
   if e ? 'maxResults' then
    if jsonb_typeof(e->'maxResults') is distinct from 'number' or coalesce(e->>'maxResults','')!~'^[1-9][0-9]{0,3}$' then return jsonb_build_object('status','INVALID');end if;
    result_bound:=(e->>'maxResults')::integer;
   else result_bound:=m.default_max_results;end if;
   -- The Helius endpoint's omitted limit is 1000, never a caller-favourable
   -- smaller estimate. Prices and throughput weights remain verified config.
   if p_provider='helius' and method_name='getTransactionsForAddress' then
    if m.default_max_results<>1000 or m.max_results<>1000 then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','incorrect_endpoint_result_bound');end if;
   end if;
   if result_bound is null or result_bound<1 or result_bound>1000 or result_bound>m.max_results then return jsonb_build_object('status','INVALID');end if;
   steps:=ceil(result_bound::numeric/m.results_per_step);
  end if;
  if response_type='signatures' then
   if not m.signatures_only_supported or m.signatures_only_units is null then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','unsupported_response_type');end if;
   bill:=bill+calls*m.signatures_only_units;
  else bill:=bill+calls*(m.billing_base_units+steps*m.billing_step_units);end if;
  method_tcu:=calls*(m.tcu_base_units+steps*m.tcu_step_units);tcu:=tcu+method_tcu;
  group_calls:=jsonb_set(group_calls,array[m.rate_group],to_jsonb(coalesce((group_calls->>m.rate_group)::integer,0)+calls),true);
  group_tcu:=jsonb_set(group_tcu,array[m.rate_group],to_jsonb(coalesce((group_tcu->>m.rate_group)::numeric,0)+method_tcu),true);
 end loop;
 if total_calls>batch_cap then return jsonb_build_object('status','INVALID','reason','method_batch_limit');end if;
 if total_calls<1 or bill<=0 or tcu<=0 then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
 select * into q from scanner_security.policy where route=lease.route;
 cap:=case p_kind when 'rpc' then q.rpc_limit when 'market' then q.market_limit else q.other_limit end;
 already:=case p_kind when 'rpc' then lease.rpc_used when 'market' then lease.market_used else lease.other_used end;
 if already+total_calls>cap then return jsonb_build_object('status','REQUEST_BUDGET','retryAfter',60);end if;
 select coalesce(sum(units) filter(where lane='production'),0),coalesce(sum(units) filter(where lane='engineering'),0) into prod,eng from scanner_security.billing_usage where window_id=w.id;
 if w.baseline_used_units+prod+eng+bill>w.total_units or principal.lane='engineering' and(eng+bill>w.engineering_max_units or w.baseline_used_units+prod+eng+bill>w.total_units-greatest(0,w.production_reserved_units-prod)) then return jsonb_build_object('status','CAPACITY_EXHAUSTED','retryAfter',greatest(1,ceil(extract(epoch from w.ends_at-t))::bigint),'quotaWindowSeconds',ceil(extract(epoch from w.ends_at-w.starts_at))::bigint,'quotaScope','provider_billing','capacityLane',principal.lane);end if;
 for r in select * from scanner_security.provider_rate_windows where window_id=w.id and(rate_group='all' or group_calls ? rate_group) loop
  if not r.verified then return jsonb_build_object('status','POLICY_UNAVAILABLE');end if;
  rate_calls:=case when r.request_counting='transport' then 1 when r.rate_group='all' then total_calls else(group_calls->>r.rate_group)::integer end;
  rate_tcu:=case when r.rate_group='all' then tcu else(group_tcu->>r.rate_group)::numeric end;
  select coalesce(sum(case when r.request_counting='transport' then 1 else requests end) filter(where lane='production'),0),coalesce(sum(case when r.request_counting='transport' then 1 else requests end) filter(where lane='engineering'),0),coalesce(sum(rate_debit_events.tcu) filter(where lane='production'),0),coalesce(sum(rate_debit_events.tcu) filter(where lane='engineering'),0) into prod_requests,eng_requests,prod_tcu,eng_tcu from scanner_security.rate_debit_events where window_id in(select prior.id from scanner_security.provider_billing_windows prior where prior.provider=p_provider) and rate_group=r.rate_group and charged_at>t-make_interval(secs=>r.window_seconds);
  if prod_requests+eng_requests+rate_calls>r.max_requests or prod_tcu+eng_tcu+rate_tcu>r.max_tcu or principal.lane='engineering' and(eng_requests+rate_calls>r.engineering_max_requests or prod_requests+eng_requests+rate_calls>r.max_requests-greatest(0,r.production_reserved_requests-prod_requests) or eng_tcu+rate_tcu>r.engineering_max_tcu or prod_tcu+eng_tcu+rate_tcu>r.max_tcu-greatest(0,r.production_reserved_tcu-prod_tcu)) then select greatest(1,ceil(extract(epoch from max(charged_at)+make_interval(secs=>r.window_seconds)-t))::integer) into rate_retry from scanner_security.rate_debit_events where window_id in(select prior.id from scanner_security.provider_billing_windows prior where prior.provider=p_provider) and rate_group=r.rate_group and charged_at>t-make_interval(secs=>r.window_seconds);return jsonb_build_object('status','CAPACITY_RATE_LIMIT','retryAfter',coalesce(rate_retry,r.window_seconds),'quotaWindowSeconds',r.window_seconds,'quotaScope','provider_rate:'||r.rate_group,'capacityLane',principal.lane);end if;
 end loop;
 -- Bounded indexed cleanup cannot affect any permitted trailing window (maximum3600s).
 delete from scanner_security.rate_debit_events where id in(select id from scanner_security.rate_debit_events where charged_at<t-interval '3600 seconds' order by charged_at limit 100);
 insert into scanner_security.billing_usage values(w.id,principal.lane,bill,total_calls) on conflict(window_id,lane) do update set units=scanner_security.billing_usage.units+excluded.units,logical_calls=scanner_security.billing_usage.logical_calls+excluded.logical_calls;
 for r in select * from scanner_security.provider_rate_windows where window_id=w.id and(rate_group='all' or group_calls ? rate_group) loop
  rate_calls:=case when r.request_counting='transport' then 1 when r.rate_group='all' then total_calls else(group_calls->>r.rate_group)::integer end;
  rate_tcu:=case when r.rate_group='all' then tcu else(group_tcu->>r.rate_group)::numeric end;
  insert into scanner_security.rate_debit_events(dispatch_id,window_id,rate_group,window_seconds,lane,principal_id,requests,tcu,charged_at) values(rate_dispatch,w.id,r.rate_group,r.window_seconds,principal.lane,principal.id,case when r.rate_group='all' then total_calls else(group_calls->>r.rate_group)::integer end,rate_tcu,t) on conflict(dispatch_id,rate_group) do nothing;
  insert into scanner_security.rate_usage(window_id,window_seconds,bucket,lane,requests,tcu,rate_group) values(w.id,r.window_seconds,sec/r.window_seconds,principal.lane,rate_calls,rate_tcu,r.rate_group) on conflict(window_id,rate_group,window_seconds,bucket,lane) do update set requests=scanner_security.rate_usage.requests+excluded.requests,tcu=scanner_security.rate_usage.tcu+excluded.tcu;
 end loop;
 update scanner_security.leases set rpc_used=rpc_used+case when p_kind='rpc' then total_calls else 0 end,market_used=market_used+case when p_kind='market' then total_calls else 0 end,other_used=other_used+case when p_kind='other' then total_calls else 0 end where id=p_id;
 insert into scanner_security.capacity_debit_log(lease_id,principal_id,window_id,methods,logical_calls,billing_units,tcu_units) values(p_id,principal.id,w.id,p_methods,total_calls,bill,tcu);
 alert_used:=case when principal.lane='engineering' then eng+bill else w.baseline_used_units+prod+eng+bill end;alert_limit:=case when principal.lane='engineering' then w.engineering_max_units else w.total_units end;
 foreach threshold in array w.alert_thresholds loop
  if alert_used*100>=alert_limit*threshold then
   insert into scanner_security.capacity_alerts(window_id,lane,threshold_percent,used_units,limit_units) values(w.id,principal.lane,threshold,alert_used,alert_limit) on conflict do nothing;
   get diagnostics inserted=row_count;if inserted=1 then new_alerts:=new_alerts||jsonb_build_array(threshold);end if;
  end if;
 end loop;

 return jsonb_build_object('status','ADMITTED','capacityLane',principal.lane,'logicalCalls',total_calls,'billingUnits',bill::text,'throughputUnits',tcu::text,'billingUnit',(select billing_unit from scanner_security.provider_accounts where provider=p_provider),'policyWindow',w.id,'newAlertThresholds',new_alerts);
end$$;
create function public.scanner_finish_v2(p_id uuid,p_credential text,p_body jsonb default null,p_status integer default 200) returns boolean language plpgsql security definer set search_path=pg_catalog as $$declare t timestamptz;principal scanner_security.server_principals%rowtype;l scanner_security.leases%rowtype;ttl integer;begin
 perform pg_advisory_xact_lock(404,2701);t:=clock_timestamp();
 if(select active from scanner_security.capacity_state where id) is distinct from true then return false;end if;
 principal:=scanner_security.capacity_principal(p_credential);if principal.id is null then return false;end if;
 select x.* into l from scanner_security.leases x join scanner_security.lease_principals b on b.lease_id=x.id where x.id=p_id and b.principal_id=principal.id and b.lane=principal.lane;if not found then return false;end if;
 delete from scanner_security.leases where id=p_id;
 select cache_seconds into ttl from scanner_security.policy where route=l.route;
 if p_body is not null and ttl>0 and p_status between 200 and 299 and octet_length(p_body::text)<=262144 and l.expires_at>t then insert into scanner_security.response_cache values(l.request_key,p_body,p_status,t+make_interval(secs=>ttl)) on conflict(request_key) do update set body=excluded.body,status=excluded.status,expires_at=excluded.expires_at;end if;
 return true;
end$$;
create function public.scanner_capacity_status_v1(p_credential text) returns jsonb language plpgsql security definer set search_path=pg_catalog as $$declare principal scanner_security.server_principals%rowtype;providers jsonb;ready boolean;is_active boolean;t timestamptz:=clock_timestamp();begin
 principal:=scanner_security.capacity_principal(p_credential);if principal.id is null then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 ready:=scanner_security.capacity_configuration_ready();select active into is_active from scanner_security.capacity_state where id;
 select coalesce(jsonb_agg(jsonb_build_object(
  'provider',a.provider,'billingUnit',a.billing_unit,'throughputUnit',a.throughput_unit,'policyWindow',w.id,
  'currentWindowCount',stats.range_count,'eligibleWindowCount',stats.eligible_count,'futureVerifiedWindowCount',stats.future_count,
  'verifiedAt',w.verified_at,'startsAt',w.starts_at,'endsAt',w.ends_at,'validUntil',w.valid_until,
  'ownLaneUsedUnits',case when w.id is null then null else coalesce(u.own,0)::text end,'remainingTotalUnits',case when w.id is null then null else greatest(0,w.total_units-w.baseline_used_units-coalesce(u.prod,0)-coalesce(u.eng,0))::text end,
  'productionReservedRemaining',case when w.id is null then null else greatest(0,w.production_reserved_units-coalesce(u.prod,0))::text end,
  'availableEngineeringUnits',case when w.id is null then null else greatest(0,least(w.engineering_max_units-coalesce(u.eng,0),w.total_units-w.baseline_used_units-coalesce(u.prod,0)-coalesce(u.eng,0)-greatest(0,w.production_reserved_units-coalesce(u.prod,0))))::text end,
  'alertThresholds',w.alert_thresholds,'recordedAlerts',(select coalesce(jsonb_agg(jsonb_build_object('thresholdPercent',threshold_percent,'firstObservedAt',first_observed_at)),'[]'::jsonb) from scanner_security.capacity_alerts where window_id=w.id and lane=principal.lane),
  'rates',(select coalesce(jsonb_agg(jsonb_build_object('group',r.rate_group,'windowSeconds',r.window_seconds,'requestCounting',r.request_counting,'enforcement','sliding','maxRequests',r.max_requests,'maxTCU',r.max_tcu::text,'ownLaneRequests',coalesce(used.requests,0),'ownLaneTCU',coalesce(used.tcu,0)::text)),'[]'::jsonb) from scanner_security.provider_rate_windows r left join lateral(select sum(case when r.request_counting='transport' then 1 else ev.requests end) requests,sum(ev.tcu) tcu from scanner_security.rate_debit_events ev where ev.window_id in(select prior.id from scanner_security.provider_billing_windows prior where prior.provider=a.provider) and ev.rate_group=r.rate_group and ev.charged_at>t-make_interval(secs=>r.window_seconds) and ev.lane=principal.lane) used on true where r.window_id=w.id),
  'alerts',case when stats.range_count<>1 or stats.eligible_count<>1 or w.id is null then jsonb_build_array('POLICY_UNAVAILABLE') when exists(select 1 from scanner_security.provider_rate_windows badrate where badrate.window_id=w.id and not badrate.verified) or exists(select 1 from scanner_security.provider_method_weights familymethod where familymethod.window_id=w.id and familymethod.verified and familymethod.rate_group<>'rpc' and not exists(select 1 from scanner_security.provider_rate_windows familyrate where familyrate.window_id=w.id and familyrate.rate_group=familymethod.rate_group and familyrate.window_seconds=1 and familyrate.verified)) or exists(select 1 from unnest(a.required_methods) required(method_name) where not exists(select 1 from scanner_security.provider_method_weights m where m.window_id=w.id and m.method=required.method_name and m.verified and(m.rate_group='rpc' or exists(select 1 from scanner_security.provider_rate_windows r where r.window_id=w.id and r.rate_group=m.rate_group and r.window_seconds=1 and r.verified)))) or not exists(select 1 from scanner_security.provider_rate_windows r where r.window_id=w.id and r.rate_group='all' and r.window_seconds=1 and r.verified) then jsonb_build_array('POLICY_UNAVAILABLE') else '[]'::jsonb end
 )),'[]'::jsonb) into providers
 from scanner_security.provider_accounts a
 left join lateral(select count(*) range_count,count(*) filter(where b.valid_until>t and b.verified_at<=t) eligible_count,count(*) filter(where b.verified_at>t) future_count from scanner_security.provider_billing_windows b where b.provider=a.provider and b.enabled and b.starts_at<=t and b.ends_at>t)stats on true
 left join lateral(select * from scanner_security.provider_billing_windows b where b.provider=a.provider and b.enabled and b.starts_at<=t and b.ends_at>t and b.valid_until>t and b.verified_at<=t and stats.range_count=1)w on true
 left join lateral(select sum(units) filter(where lane=principal.lane) own,sum(units) filter(where lane='production') prod,sum(units) filter(where lane='engineering') eng from scanner_security.billing_usage where window_id=w.id)u on true where a.enabled;
 return jsonb_build_object('status',case when is_active is distinct from true then 'CAPACITY_NOT_ACTIVE' when not ready then 'POLICY_UNAVAILABLE' else 'AVAILABLE' end,'configurationReady',ready,'capacityLane',principal.lane,'observedAt',t,'providers',providers);
end$$;

-- Explicit function ownership and ACLs are essential: service_role cannot alter
-- policy, forge a lease lane, reset usage or invoke private/activation functions.
do $$declare signature regprocedure;name text;begin
 foreach name in array array[
 'scanner_security.capacity_principal(text)','scanner_security.capacity_configuration_ready()','scanner_security.activate_capacity_v1()','scanner_security.deactivate_capacity_v1()','scanner_security.capacity_admit(uuid,text,text,text,uuid)',
 'scanner_security.legacy_admit_v1(text,text,text,uuid)','scanner_security.legacy_admit_v2(text,text,text,uuid,text,text,text)','scanner_security.legacy_debit_v1(uuid,text,text,integer)','scanner_security.legacy_finish_v1(uuid,jsonb,integer)'] loop
  signature:=name::regprocedure;execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);execute format('alter function %s owner to postgres',signature);
 end loop;
 foreach name in array array[
 'public.scanner_admit_v1(text,text,text,uuid)','public.scanner_admit_v2(text,text,text,uuid,text,text,text)','public.scanner_debit_v1(uuid,text,text,integer)','public.scanner_finish_v1(uuid,jsonb,integer)',
 'public.scanner_admit_v3(text,text,text,uuid,text,text,text,text,text,text)','public.scanner_admit_engineering_v1(text,text,text,uuid,text,text,text,text,text)','public.scanner_debit_v2(uuid,text,text,jsonb,text)','public.scanner_finish_v2(uuid,text,jsonb,integer)','public.scanner_capacity_status_v1(text)'] loop
  signature:=name::regprocedure;execute format('revoke all on function %s from public,anon,authenticated,service_role',signature);execute format('grant execute on function %s to service_role',signature);execute format('alter function %s owner to postgres',signature);
 end loop;
end$$;
comment on table scanner_security.provider_billing_windows is 'Admin-verified provider billing period and already-spent baseline; reservations apply only to guarded traffic, not unknown external key usage. No provider allowances are guessed or reset.';
comment on function scanner_security.activate_capacity_v1() is 'Admin-only separate activation gate. Requires verified policies, independently provisioned production/engineering credential hashes, server rollout readiness and external backup/restore approval. This function does not certify backups or deploy application code.';
