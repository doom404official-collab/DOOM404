-- Run as database owner. No provider calls. All fixture mutations roll back.
BEGIN;
SET LOCAL lock_timeout='2s';
SELECT pg_advisory_xact_lock(404,2701);
DO $test$
declare pr record; c text:=repeat('a',64); k text:=repeat('b',64); ck text; sec bigint:=floor(extract(epoch from clock_timestamp())); r jsonb; lease_id_test uuid; i integer;
begin
 for pr in select sp.id,sp.lane from scanner_security.server_principals sp where enabled loop
 ck:=encode(sha256(convert_to(pr.lane||':'||pr.id||':'||c,'UTF8')),'hex');
 insert into scanner_security.counters values('client',ck,3600,sec/3600,360) on conflict(scope,identity,window_seconds,bucket) do update set used=360;
 lease_id_test:=gen_random_uuid();
 r:=scanner_security.capacity_admit(pr.id,c,k,'token-current',lease_id_test);
 if pr.lane='production' then
  if r->>'status'<>'RATE_LIMIT' then raise exception 'production 360 ceiling regression: %',r;end if;
 else
  if r->>'status'<>'ADMITTED' then raise exception 'engineering at 360 should admit: %',r;end if;
  delete from scanner_security.leases where leases.id=lease_id_test;
  update scanner_security.counters set used=3600 where scope='client' and identity=ck and window_seconds=3600 and bucket=sec/3600;
  r:=scanner_security.capacity_admit(pr.id,c,repeat('c',64),'token-current',gen_random_uuid());
  if r->>'status'<>'RATE_LIMIT' then raise exception 'engineering 3600 ceiling regression: %',r;end if;
  if (r->>'retryAfter')::integer not between 1 and 3600 then raise exception 'bad reset';end if;
 end if;
 end loop;
 r:=scanner_security.capacity_admit(gen_random_uuid(),c,k,'token-current',gen_random_uuid());
 if r->>'status'<>'SERVER_AUTH_REQUIRED' then raise exception 'unknown principal accepted';end if;
 if has_table_privilege('anon','scanner_security.admission_policy','SELECT') or has_table_privilege('authenticated','scanner_security.admission_policy','SELECT') or has_table_privilege('service_role','scanner_security.admission_policy','UPDATE') then raise exception 'policy privilege regression';end if;
end $test$;
ROLLBACK;
