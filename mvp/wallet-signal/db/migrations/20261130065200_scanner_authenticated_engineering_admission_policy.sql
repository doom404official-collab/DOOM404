CREATE TABLE scanner_security.admission_policy (
 lane text PRIMARY KEY CHECK (lane IN ('production','engineering')),
 client_minute integer NOT NULL CHECK(client_minute BETWEEN 1 AND 600),
 client_hour integer NOT NULL CHECK(client_hour BETWEEN 1 AND 20000),
 client_day integer NOT NULL CHECK(client_day BETWEEN 1 AND 20000),
 lane_minute integer NOT NULL CHECK(lane_minute BETWEEN 1 AND 600),
 lane_day integer NOT NULL CHECK(lane_day BETWEEN 1 AND 20000)
);
ALTER TABLE scanner_security.admission_policy ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON scanner_security.admission_policy FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO scanner_security.admission_policy VALUES
 ('production',60,360,1500,600,20000),
 ('engineering',120,3600,20000,600,20000);
CREATE OR REPLACE FUNCTION scanner_security.capacity_admit(p_principal uuid, p_client text, p_key text, p_route text, p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog'
AS $function$
declare admission_limits scanner_security.admission_policy%rowtype;t timestamptz:=clock_timestamp();sec bigint:=floor(extract(epoch from t));principal scanner_security.server_principals%rowtype;q scanner_security.policy%rowtype;limits scanner_security.capacity_execution_policy%rowtype;x record;used_now integer;prod integer;eng integer;prod_workers integer;eng_workers integer;cached scanner_security.response_cache%rowtype;client_key text;effective_key text;
begin
 select * into principal from scanner_security.server_principals where id=p_principal and enabled and expires_at>t;if not found then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 if p_client is null or p_client!~'^[a-f0-9]{64}$' or p_key is null or p_key!~'^[a-f0-9]{64}$' or p_id is null then return jsonb_build_object('status','INVALID');end if;
 select * into q from scanner_security.policy where route=p_route;if not found then return jsonb_build_object('status','INVALID');end if;
 select * into limits from scanner_security.capacity_execution_policy where id;if not found then return jsonb_build_object('status','CAPACITY_UNAVAILABLE');end if;
 client_key:=encode(sha256(convert_to(principal.lane||':'||principal.id||':'||p_client,'UTF8')),'hex');effective_key:=encode(sha256(convert_to(principal.lane||':'||principal.id||':'||p_key,'UTF8')),'hex');
 delete from scanner_security.leases where expires_at<=t;
 -- Security abuse limits are distinct from provider cost capacity. Namespaced
 -- lanes prevent engineering HTTP/cache traffic from spending production limits.
 select * into admission_limits from scanner_security.admission_policy where lane=principal.lane;
 if not found then return jsonb_build_object('status','CAPACITY_UNAVAILABLE');end if;
 for x in select * from(values('client',client_key,60,admission_limits.client_minute),('client',client_key,3600,admission_limits.client_hour),('client',client_key,86400,admission_limits.client_day),('http',principal.lane,60,admission_limits.lane_minute),('http',principal.lane,86400,admission_limits.lane_day))v(s,i,w,lim) loop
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
end$function$
