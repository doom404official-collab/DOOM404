-- OFFLINE FIXTURE CODE ONLY. Actual existing hosted admission body retained
-- from read-only Dec5 preflight; no credentials or execution records included.
CREATE OR REPLACE FUNCTION public.scanner_debit_v2(p_id uuid, p_kind text, p_provider text, p_methods jsonb, p_credential text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare t timestamptz;sec bigint;principal scanner_security.server_principals%rowtype;lease scanner_security.leases%rowtype;q scanner_security.policy%rowtype;w scanner_security.provider_billing_windows%rowtype;m scanner_security.provider_method_weights%rowtype;r scanner_security.provider_rate_windows%rowtype;e jsonb;method_name text;calls integer;total_calls integer:=0;result_bound integer;steps numeric;response_type text;bill numeric:=0;tcu numeric:=0;prod numeric;eng numeric;prod_requests bigint;eng_requests bigint;prod_tcu numeric;eng_tcu numeric;cap integer;already integer;windows integer;batch_cap integer:=100;group_calls jsonb:='{}'::jsonb;group_tcu jsonb:='{}'::jsonb;method_tcu numeric;rate_calls bigint;rate_tcu numeric;threshold integer;alert_used numeric;alert_limit numeric;inserted integer;new_alerts jsonb:='[]'::jsonb;rate_retry integer;rate_dispatch uuid:=gen_random_uuid();
begin
 perform pg_advisory_xact_lock_shared(404,2701);
 perform pg_advisory_xact_lock(404,case p_kind when 'market' then 2811 when 'other' then 2812 else case p_provider when 'alchemy' then 2801 when 'helius' then 2802 when 'configured_rpc' then 2803 else 2809 end end);t:=clock_timestamp();sec:=floor(extract(epoch from t));
 if(select active from scanner_security.capacity_state where id) is distinct from true then return jsonb_build_object('status','CAPACITY_NOT_ACTIVE');end if;
 principal:=scanner_security.capacity_principal(p_credential);
 if principal.id is null then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 select l.* into lease from scanner_security.leases l join scanner_security.lease_principals b on b.lease_id=l.id where l.id=p_id and b.principal_id=principal.id and b.lane=principal.lane for update of l;
 if not found then return jsonb_build_object('status','LEASE_EXPIRED');end if;
 t:=clock_timestamp();sec:=floor(extract(epoch from t));
 if principal.expires_at<=t then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 if lease.expires_at<=t then return jsonb_build_object('status','LEASE_EXPIRED');end if;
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
 delete from scanner_security.rate_debit_events where id in(select id from scanner_security.rate_debit_events where window_id in(select id from scanner_security.provider_billing_windows where provider=p_provider) and charged_at<t-interval '3600 seconds' order by charged_at,id limit 100);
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
end$function$
;
