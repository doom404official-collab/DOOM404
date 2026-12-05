-- PROPOSED HOSTED CONFIGURATION ONLY: NOT APPLIED OR AUTHORIZED FOR INSTALLATION.
-- Existing engineering admission/debit policy remains authoritative. Disabled by
-- default; single original Token2022 frame, permanent maximum2 requests/40CU.
-- No scheduler, principal, method registry, allocation or reserve changes.
begin;
create schema scanner_reference_v2;
revoke all on schema scanner_reference_v2 from public,anon,authenticated,service_role;
create table scanner_reference_v2.reference_enabled(id boolean primary key check(id),enabled boolean not null,expires_at timestamptz not null default '-infinity');
insert into scanner_reference_v2.reference_enabled values(true,false,'-infinity');
create table scanner_reference_v2.reference_frames(
 frame_hash text primary key,
 operation jsonb not null,
 check(frame_hash='dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f'),
 check(operation->>'method'='getProgramAccounts' and operation->>'provider'='alchemy')
);
-- Fixed mapping of independently hash-verified originals to non-sensitive normalized
-- filters; original private file bytes/correspondence are not published here.
alter table scanner_reference_v2.reference_frames add constraint pinned_original_filter_mapping check(operation='{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":202},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5Wyk"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb);
insert into scanner_reference_v2.reference_frames(frame_hash,operation) values('dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f','{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":202},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5Wyk"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb);
create table scanner_reference_v2.reference_attempts(
 id uuid primary key default gen_random_uuid(),frame_hash text not null references scanner_reference_v2.reference_frames,
 page integer not null check(page between 1 and 2),principal_id uuid not null references scanner_security.server_principals,
 lease_id uuid not null,request jsonb not null,status text not null check(status in('RESERVED','ACCEPTED','FAILED','AMBIGUOUS')),
 debit_id bigint not null references scanner_security.capacity_debit_log,billing_cu integer not null check(billing_cu=20),
 raw_response text,raw_bytes bytea,raw_sha256 text generated always as(case when raw_bytes is null then null else encode(sha256(raw_bytes),'hex') end) stored,observation_slot bigint,next_cursor text,http_status integer,response_complete boolean not null default false,diagnostic text,
 unique(frame_hash,page),unique(debit_id),
 check(raw_bytes is null or octet_length(raw_bytes)<=65536),check(diagnostic is null or diagnostic in('CAPTURED','REFERENCE_RPC_ERROR','REFERENCE_INVALID_RESPONSE','REFERENCE_HTTP_ERROR','REFERENCE_REDIRECT_REJECTED','REFERENCE_RESPONSE_BYTE_LIMIT','REFERENCE_TRANSPORT_AMBIGUOUS','REFERENCE_ABORTED','REFERENCE_INVALID_UTF8'))
);
alter table scanner_reference_v2.reference_enabled enable row level security;
alter table scanner_reference_v2.reference_frames enable row level security;
alter table scanner_reference_v2.reference_attempts enable row level security;
revoke all on scanner_reference_v2.reference_enabled,scanner_reference_v2.reference_frames,scanner_reference_v2.reference_attempts from public,anon,authenticated,service_role;
create function scanner_reference_v2.bound_principal(p_lease uuid,p_credential text,p_sha text,p_deployment text,check_lease boolean default true) returns scanner_security.server_principals
language plpgsql security invoker set search_path=pg_catalog as $$
declare principal scanner_security.server_principals%rowtype;
begin
 principal:=scanner_security.capacity_principal(p_credential);
 if principal.id is null or principal.lane<>'engineering' or principal.project_id is distinct from 'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e' or principal.branch is distinct from 'integration/glitch-app-main-20261118' or p_sha !~ '^[a-f0-9]{40}$' or p_deployment !~ '^dpl_[A-Za-z0-9]{10,100}$' or principal.candidate_sha is distinct from p_sha or principal.run_id is distinct from 'hosted:'||p_deployment then raise exception 'SERVER_AUTH_REQUIRED';end if;
 if check_lease and not exists(select 1 from scanner_security.leases l join scanner_security.lease_principals lp on lp.lease_id=l.id where l.id=p_lease and lp.principal_id=principal.id and lp.lane='engineering' and l.expires_at>clock_timestamp()) then raise exception 'LEASE_EXPIRED';end if;
 return principal;
end$$;
revoke all on function scanner_reference_v2.bound_principal(uuid,text,text,text,boolean) from public,anon,authenticated,service_role;
create function public.scanner_reference_v2_plan(p_lease uuid,p_credential text,p_sha text,p_deployment text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare principal scanner_security.server_principals%rowtype;f scanner_reference_v2.reference_frames%rowtype;prior scanner_reference_v2.reference_attempts%rowtype;control scanner_reference_v2.reference_enabled%rowtype;page_no integer;opts jsonb;request jsonb;pages jsonb;
begin
 principal:=scanner_reference_v2.bound_principal(p_lease,p_credential,p_sha,p_deployment);
 select * into strict control from scanner_reference_v2.reference_enabled where id;
 if not control.enabled or control.expires_at<=clock_timestamp() then return jsonb_build_object('status','V2_DISABLED');end if;
 select * into strict f from scanner_reference_v2.reference_frames;
 select * into prior from scanner_reference_v2.reference_attempts order by page desc limit 1;
 if found and(prior.status<>'ACCEPTED' or prior.next_cursor is null) then return jsonb_build_object('status','NO_RETRY_OR_CONTINUATION');end if;
 select count(*)+1 into page_no from scanner_reference_v2.reference_attempts;
 if page_no>2 then return jsonb_build_object('status','FRAME_BUDGET_EXHAUSTED');end if;
 opts:=(f.operation->'params'->1)||jsonb_build_object('limit',32);
 if page_no=2 then opts:=opts||jsonb_build_object('paginationKey',prior.next_cursor);end if;
 request:=jsonb_build_object('jsonrpc','2.0','id',page_no,'method','getProgramAccountsV2','params',jsonb_build_array(f.operation->'params'->0,opts));
 select coalesce(jsonb_agg(jsonb_build_object('request',a.request,'raw',a.raw_response,'sha256',a.raw_sha256) order by a.page),'[]'::jsonb) into pages from scanner_reference_v2.reference_attempts a where a.status='ACCEPTED';
 return jsonb_build_object('status','PLANNED','frameHash',f.frame_hash,'page',page_no,'request',request,'priorPages',pages);
end$$;
create function public.scanner_reference_v2_reserve(p_lease uuid,p_credential text,p_sha text,p_deployment text,p_request jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare principal scanner_security.server_principals%rowtype;f scanner_reference_v2.reference_frames%rowtype;prior scanner_reference_v2.reference_attempts%rowtype;page_no integer;op jsonb;opts jsonb;req jsonb;decision jsonb;new_id uuid;debit_id bigint;is_enabled boolean;expiry timestamptz;
begin
 principal:=scanner_reference_v2.bound_principal(p_lease,p_credential,p_sha,p_deployment);
 select enabled,expires_at into is_enabled,expiry from scanner_reference_v2.reference_enabled where id for update;
 if is_enabled is distinct from true or expiry<=clock_timestamp() then return jsonb_build_object('status','V2_DISABLED');end if;
 select * into f from scanner_reference_v2.reference_frames for update;
 if not found then return jsonb_build_object('status','UNREGISTERED_FROZEN_FRAME');end if;
 select * into prior from scanner_reference_v2.reference_attempts order by page desc limit 1;
 if found and(prior.status<>'ACCEPTED' or prior.next_cursor is null) then return jsonb_build_object('status','NO_RETRY_OR_CONTINUATION','priorStatus',prior.status);end if;
 select count(*)+1 into page_no from scanner_reference_v2.reference_attempts ;
 if page_no>2 or(select coalesce(sum(billing_cu),0) from scanner_reference_v2.reference_attempts  )+20>40 then return jsonb_build_object('status','FRAME_BUDGET_EXHAUSTED');end if;
 op:=f.operation;opts:=(op->'params'->1)||jsonb_build_object('limit',32);
 if page_no=2 then opts:=opts||jsonb_build_object('paginationKey',prior.next_cursor);end if;
 req:=jsonb_build_object('jsonrpc','2.0','id',page_no,'method','getProgramAccountsV2','params',jsonb_build_array(op->'params'->0,opts));
 if req is distinct from p_request then return jsonb_build_object('status','STALE_OR_CHANGED_REQUEST');end if;
 -- Existing authentication, pricing, reserves and debit execute in this SAME
 -- transaction as the unique frame/page reservation. Neither is committed alone.
 decision:=public.scanner_debit_v2(p_lease,'rpc','alchemy','[{"method":"getProgramAccountsV2","calls":1}]'::jsonb,p_credential);
 if decision->>'status'<>'ADMITTED' then return decision;end if;
 if decision->>'billingUnits'<>'20' or decision->>'throughputUnits'<>'20' then raise exception 'UNQUALIFIED_V2_WEIGHTS';end if;
 select id into debit_id from scanner_security.capacity_debit_log where lease_id=p_lease order by id desc limit 1;
 insert into scanner_reference_v2.reference_attempts(frame_hash,page,principal_id,lease_id,request,status,debit_id,billing_cu) values(f.frame_hash,page_no,principal.id,p_lease,req,'RESERVED',debit_id,20) returning id into new_id;
 return jsonb_build_object('status','RESERVED','attemptId',new_id,'request',req,'debitId',debit_id,'billingCU',20,'page',page_no);
end$$;
-- Exact base58 address byte-length validation, including leading_zeroes zero bytes.
create function scanner_reference_v2.reference_pubkey(p text) returns boolean
language plpgsql immutable set search_path=pg_catalog as $$
declare alphabet constant text:='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';n numeric:=0;leading_zeroes integer:=0;bytes integer:=0;i integer;digit integer;
begin
 if p is null or length(p) not between 32 and 44 then return false;end if;
 for i in 1..length(p) loop
  digit:=strpos(alphabet,substr(p,i,1))-1;if digit<0 then return false;end if;
  n:=n*58+digit;
 end loop;
 while leading_zeroes<length(p) and substr(p,leading_zeroes+1,1)='1' loop leading_zeroes:=leading_zeroes+1;end loop;
 while n>0 loop bytes:=bytes+1;n:=trunc(n/256);end loop;
 return leading_zeroes+bytes=32;
end$$;
revoke all on function scanner_reference_v2.reference_pubkey(text) from public,anon,authenticated,service_role;
create function public.scanner_reference_v2_complete(p_attempt uuid,p_credential text,p_sha text,p_deployment text,p_raw_base64 text,p_outcome text,p_http_status integer,p_response_complete boolean,p_diagnostic text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare principal scanner_security.server_principals%rowtype;a scanner_reference_v2.reference_attempts%rowtype;frame text;body jsonb;cursor text;slot_value bigint;accepted boolean:=false;new_status text;op jsonb;response_rows jsonb;p_raw text;wire bytea;
begin
 principal:=scanner_reference_v2.bound_principal(null,p_credential,p_sha,p_deployment,false);
 select frame_hash into frame from scanner_reference_v2.reference_attempts where id=p_attempt and principal_id=principal.id;
 if not found then return jsonb_build_object('status','ATTEMPT_UNAVAILABLE');end if;
 perform 1 from scanner_reference_v2.reference_frames where frame_hash=frame for update;
 select * into a from scanner_reference_v2.reference_attempts where id=p_attempt for update;
 if a.status<>'RESERVED' then return jsonb_build_object('status','IMMUTABLE_OUTCOME');end if;
 if p_outcome not in('accepted','failed','ambiguous') or p_outcome is null or p_raw_base64 is not null and length(p_raw_base64)>87384 or p_response_complete is null or p_http_status is not null and p_http_status not between 100 and 599 then raise exception 'INVALID_COMPLETION';end if;
 wire:=case when p_raw_base64 is null then null else decode(p_raw_base64,'base64') end;
 if wire is not null and octet_length(wire)>65536 then raise exception 'INVALID_COMPLETION';end if;
 begin p_raw:=convert_from(wire,'UTF8');exception when others then p_raw:=null;end;
 if p_outcome='accepted' and(p_http_status is distinct from 200 or not p_response_complete or p_raw is null) then raise exception 'INVALID_SUCCESSFUL_COMPLETION';end if;
 if p_outcome='accepted' then
  begin
   body:=p_raw::jsonb;select operation into op from scanner_reference_v2.reference_frames where frame_hash=frame;
   accepted:=body->>'jsonrpc'='2.0' and body->'id'=to_jsonb(a.page) and not(body?'error') and jsonb_typeof(body->'result'->'context'->'slot')='number' and (body->'result'->'context'->>'slot')~'^[0-9]+$' and jsonb_typeof(body->'result'->'value'->'accounts')='array' and jsonb_array_length(body->'result'->'value'->'accounts')<=32 and body->'result'->'value'?'paginationKey' and(body->'result'->'value'->'paginationKey'='null'::jsonb or jsonb_typeof(body->'result'->'value'->'paginationKey')='string' and length(body->'result'->'value'->>'paginationKey') between 1 and 2048);
   if accepted then
    response_rows:=body->'result'->'value'->'accounts';
    accepted:=jsonb_typeof(body->'result')='object' and jsonb_typeof(body->'result'->'context')='object' and jsonb_typeof(body->'result'->'value')='object'
     and not exists(select 1 from jsonb_object_keys(body->'result') k where k not in('context','value'))
     and not exists(select 1 from jsonb_object_keys(body->'result'->'context') k where k not in('slot','apiVersion'))
     and not exists(select 1 from jsonb_object_keys(body->'result'->'value') k where k not in('accounts','paginationKey'))
     and (body->'result'->'context'->>'slot')::numeric<=9007199254740991
     and not exists(select 1 from jsonb_array_elements(response_rows) r where
      jsonb_typeof(r)<>'object' or not scanner_reference_v2.reference_pubkey(r->>'pubkey') or jsonb_typeof(r->'account')<>'object'
      or exists(select 1 from jsonb_object_keys(r) k where k not in('pubkey','account'))
      or exists(select 1 from jsonb_object_keys(r->'account') k where k not in('owner','executable','space','data','lamports','rentEpoch'))
      or r->'account'->'owner' is distinct from op->'params'->0
      or r->'account'->'executable' is distinct from 'false'::jsonb
      or r->'account'->'space' is distinct from op->'params'->1->'filters'->0->'dataSize'
      or r->'account'->'data' is distinct from '["","base64"]'::jsonb)
     and (select count(*) from jsonb_array_elements(response_rows))=(select count(distinct r->>'pubkey') from jsonb_array_elements(response_rows) r)
     and not exists(select 1 from jsonb_array_elements(response_rows) r join scanner_reference_v2.reference_attempts old on old.frame_hash=frame and old.status='ACCEPTED' cross join lateral jsonb_array_elements(old.raw_response::jsonb->'result'->'value'->'accounts') oldrow where oldrow->>'pubkey'=r->>'pubkey');
   end if;
   if accepted then
    cursor:=body->'result'->'value'->>'paginationKey';slot_value:=(body->'result'->'context'->>'slot')::bigint;
    accepted:=not exists(select 1 from scanner_reference_v2.reference_attempts where frame_hash=frame and next_cursor=cursor);
   end if;
  exception when others then accepted:=false;
  end;
 end if;
 new_status:=case when p_outcome='ambiguous' then 'AMBIGUOUS' when accepted is true then 'ACCEPTED' else 'FAILED' end;
 update scanner_reference_v2.reference_attempts set status=new_status,raw_response=p_raw,raw_bytes=wire,http_status=p_http_status,response_complete=p_response_complete,diagnostic=p_diagnostic,observation_slot=case when new_status='ACCEPTED' then slot_value else null end,next_cursor=case when new_status='ACCEPTED' then cursor else null end where id=p_attempt;
 return jsonb_build_object('status',new_status,'discoveryStatus','INCOMPLETE_UNQUALIFIED','snapshotVerified',false,'accountLayoutVerified',false,'selectionQualified',false,'rawSha256',case when wire is null then null else encode(sha256(wire),'hex') end,'debitId',a.debit_id);
end$$;
revoke all on function public.scanner_reference_v2_plan(uuid,text,text,text),public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb),public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.scanner_reference_v2_plan(uuid,text,text,text),public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb),public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text) to service_role;
do $$declare fn text;role_name text;tab text;begin
 if exists(select 1 from scanner_reference_v2.reference_enabled where enabled or expires_at>'-infinity'::timestamptz) then raise exception 'V2_MUST_REMAIN_DISABLED';end if;
 foreach fn in array array['public.scanner_reference_v2_plan(uuid,text,text,text)','public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)'] loop
  foreach role_name in array array['anon','authenticated'] loop
   if has_function_privilege(role_name,fn,'EXECUTE') then raise exception 'PUBLIC_PRIVILEGE_ESCAPE';end if;
  end loop;
  if not has_function_privilege('service_role',fn,'EXECUTE') then raise exception 'SERVICE_RPC_PERMISSION_MISSING';end if;
 end loop;
 foreach tab in array array['reference_enabled','reference_frames','reference_attempts'] loop
  foreach role_name in array array['anon','authenticated','service_role'] loop
   if has_table_privilege(role_name,'scanner_reference_v2.'||tab,'SELECT,INSERT,UPDATE,DELETE') then raise exception 'DIRECT_TABLE_PERMISSION_ESCAPE';end if;
  end loop;
 end loop;
end$$;
commit;
