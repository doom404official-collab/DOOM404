-- DISPOSABLE POSTGRESQL PROOF ONLY. Not a hosted migration or dispatch endpoint.
-- Requires the v2_ capacity fixture installed by postgres.mjs. No provider I/O.
create table v2_security.reference_enabled(id boolean primary key check(id),enabled boolean not null);
insert into v2_security.reference_enabled values(true,false);
create table v2_security.reference_frames(
 frame_hash text primary key,
 operation jsonb not null,
 check(frame_hash in('d246fbf9fbd1bee1928382f46ca1920186ff5b4f88e28d7de7a515443017f3e2','dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f','070c5add24d04a8c23c9eb57792a88083f107869b7c64be9e0b2451317f7cf3e','717426be946a3f4abf676d0d03e71828d9d57710638d1c1fc038b8837d7f2b41')),
 check(operation->>'method'='getProgramAccounts' and operation->>'provider'='alchemy')
);
-- Fixed mapping of independently hash-verified originals to non-sensitive normalized
-- filters; original private file bytes/correspondence are not published here.
alter table v2_security.reference_frames add constraint pinned_original_filter_mapping check((frame_hash='d246fbf9fbd1bee1928382f46ca1920186ff5b4f88e28d7de7a515443017f3e2' and operation='{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":82},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5cnY"}}]}],"provider":"alchemy"}'::jsonb) or (frame_hash='dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f' and operation='{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":202},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5Wyk"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb) or (frame_hash='070c5add24d04a8c23c9eb57792a88083f107869b7c64be9e0b2451317f7cf3e' and operation='{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":234},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5m3W"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb) or (frame_hash='717426be946a3f4abf676d0d03e71828d9d57710638d1c1fc038b8837d7f2b41' and operation='{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":278},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5aam"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb));
insert into v2_security.reference_frames(frame_hash,operation) values('d246fbf9fbd1bee1928382f46ca1920186ff5b4f88e28d7de7a515443017f3e2','{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":82},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5cnY"}}]}],"provider":"alchemy"}'::jsonb);
insert into v2_security.reference_frames(frame_hash,operation) values('dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f','{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":202},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5Wyk"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb);
insert into v2_security.reference_frames(frame_hash,operation) values('070c5add24d04a8c23c9eb57792a88083f107869b7c64be9e0b2451317f7cf3e','{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":234},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5m3W"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb);
insert into v2_security.reference_frames(frame_hash,operation) values('717426be946a3f4abf676d0d03e71828d9d57710638d1c1fc038b8837d7f2b41','{"method":"getProgramAccounts","params":["TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",{"encoding":"base64","commitment":"finalized","withContext":true,"dataSlice":{"offset":0,"length":0},"filters":[{"dataSize":278},{"memcmp":{"offset":45,"bytes":"2"}},{"memcmp":{"offset":0,"bytes":"VtB5aam"}},{"memcmp":{"offset":165,"bytes":"2"}}]}],"provider":"alchemy"}'::jsonb);
create table v2_security.reference_attempts(
 id uuid primary key default gen_random_uuid(),frame_hash text not null references v2_security.reference_frames,
 page integer not null check(page between 1 and 2),principal_id uuid not null references v2_security.server_principals,
 lease_id uuid not null,request jsonb not null,status text not null check(status in('RESERVED','ACCEPTED','FAILED','AMBIGUOUS')),
 debit_id bigint not null references v2_security.capacity_debit_log,billing_cu integer not null check(billing_cu=20),
 raw_response text,raw_sha256 text,observation_slot bigint,next_cursor text,
 unique(frame_hash,page),unique(debit_id),
 check(raw_response is null or octet_length(raw_response)<=65536),
 check(raw_response is null and raw_sha256 is null or raw_sha256=encode(sha256(convert_to(raw_response,'UTF8')),'hex'))
);
alter table v2_security.reference_enabled enable row level security;
alter table v2_security.reference_frames enable row level security;
alter table v2_security.reference_attempts enable row level security;
revoke all on v2_security.reference_enabled,v2_security.reference_frames,v2_security.reference_attempts from public,anon,authenticated,service_role;
create function public.v2_reference_reserve(p_frame text,p_lease uuid,p_credential text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare principal v2_security.server_principals%rowtype;f v2_security.reference_frames%rowtype;prior v2_security.reference_attempts%rowtype;page_no integer;op jsonb;opts jsonb;req jsonb;decision jsonb;new_id uuid;debit_id bigint;is_enabled boolean;
begin
 principal:=v2_security.capacity_principal(p_credential);
 if principal.id is null or principal.lane<>'engineering' then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 if not exists(select 1 from v2_security.leases l join v2_security.lease_principals lp on lp.lease_id=l.id where l.id=p_lease and lp.principal_id=principal.id and lp.lane='engineering' and l.expires_at>clock_timestamp()) then return jsonb_build_object('status','LEASE_EXPIRED');end if;
 select enabled into is_enabled from v2_security.reference_enabled where id for share;
 if is_enabled is distinct from true then return jsonb_build_object('status','V2_DISABLED');end if;
 select * into f from v2_security.reference_frames where frame_hash=p_frame for update;
 if not found then return jsonb_build_object('status','UNREGISTERED_FROZEN_FRAME');end if;
 select * into prior from v2_security.reference_attempts where frame_hash=p_frame order by page desc limit 1;
 if found and(prior.status<>'ACCEPTED' or prior.next_cursor is null) then return jsonb_build_object('status','NO_RETRY_OR_CONTINUATION','priorStatus',prior.status);end if;
 select count(*)+1 into page_no from v2_security.reference_attempts where frame_hash=p_frame;
 if page_no>2 or(select coalesce(sum(billing_cu),0) from v2_security.reference_attempts where frame_hash=p_frame)+20>40 then return jsonb_build_object('status','FRAME_BUDGET_EXHAUSTED');end if;
 op:=f.operation;opts:=(op->'params'->1)||jsonb_build_object('limit',32);
 if page_no=2 then opts:=opts||jsonb_build_object('paginationKey',prior.next_cursor);end if;
 req:=jsonb_build_object('jsonrpc','2.0','id',page_no,'method','getProgramAccountsV2','params',jsonb_build_array(op->'params'->0,opts));
 -- Existing authentication, pricing, reserves and debit execute in this SAME
 -- transaction as the unique frame/page reservation. Neither is committed alone.
 decision:=public.v2_debit_v2(p_lease,'rpc','alchemy','[{"method":"getProgramAccountsV2","calls":1}]'::jsonb,p_credential);
 if decision->>'status'<>'ADMITTED' then return decision;end if;
 if decision->>'billingUnits'<>'20' or decision->>'throughputUnits'<>'20' then raise exception 'UNQUALIFIED_V2_WEIGHTS';end if;
 select id into debit_id from v2_security.capacity_debit_log where lease_id=p_lease order by id desc limit 1;
 insert into v2_security.reference_attempts(frame_hash,page,principal_id,lease_id,request,status,debit_id,billing_cu) values(p_frame,page_no,principal.id,p_lease,req,'RESERVED',debit_id,20) returning id into new_id;
 return jsonb_build_object('status','RESERVED','attemptId',new_id,'request',req,'debitId',debit_id,'billingCU',20,'page',page_no);
end$$;
-- Exact base58 address byte-length validation, including leading_zeroes zero bytes.
create function v2_security.reference_pubkey(p text) returns boolean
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
revoke all on function v2_security.reference_pubkey(text) from public,anon,authenticated,service_role;
create function public.v2_reference_complete(p_attempt uuid,p_credential text,p_raw text,p_outcome text) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare principal v2_security.server_principals%rowtype;a v2_security.reference_attempts%rowtype;frame text;body jsonb;cursor text;slot_value bigint;accepted boolean:=false;new_status text;op jsonb;response_rows jsonb;
begin
 principal:=v2_security.capacity_principal(p_credential);
 if principal.id is null or principal.lane<>'engineering' then return jsonb_build_object('status','SERVER_AUTH_REQUIRED');end if;
 select frame_hash into frame from v2_security.reference_attempts where id=p_attempt and principal_id=principal.id;
 if not found then return jsonb_build_object('status','ATTEMPT_UNAVAILABLE');end if;
 perform 1 from v2_security.reference_frames where frame_hash=frame for update;
 select * into a from v2_security.reference_attempts where id=p_attempt for update;
 if a.status<>'RESERVED' then return jsonb_build_object('status','IMMUTABLE_OUTCOME');end if;
 if p_outcome not in('accepted','failed','ambiguous') or p_outcome is null or p_raw is not null and octet_length(p_raw)>65536 then raise exception 'INVALID_COMPLETION';end if;
 if p_outcome='accepted' then
  begin
   body:=p_raw::jsonb;select operation into op from v2_security.reference_frames where frame_hash=frame;
   accepted:=body->>'jsonrpc'='2.0' and body->'id'=to_jsonb(a.page) and not(body?'error') and jsonb_typeof(body->'result'->'context'->'slot')='number' and (body->'result'->'context'->>'slot')~'^[0-9]+$' and jsonb_typeof(body->'result'->'value'->'accounts')='array' and jsonb_array_length(body->'result'->'value'->'accounts')<=32 and body->'result'->'value'?'paginationKey' and(body->'result'->'value'->'paginationKey'='null'::jsonb or jsonb_typeof(body->'result'->'value'->'paginationKey')='string' and length(body->'result'->'value'->>'paginationKey') between 1 and 2048);
   if accepted then
    response_rows:=body->'result'->'value'->'accounts';
    accepted:=jsonb_typeof(body->'result')='object' and jsonb_typeof(body->'result'->'context')='object' and jsonb_typeof(body->'result'->'value')='object'
     and not exists(select 1 from jsonb_object_keys(body->'result') k where k not in('context','value'))
     and not exists(select 1 from jsonb_object_keys(body->'result'->'context') k where k not in('slot','apiVersion'))
     and not exists(select 1 from jsonb_object_keys(body->'result'->'value') k where k not in('accounts','paginationKey'))
     and (body->'result'->'context'->>'slot')::numeric<=9007199254740991
     and not exists(select 1 from jsonb_array_elements(response_rows) r where
      jsonb_typeof(r)<>'object' or not v2_security.reference_pubkey(r->>'pubkey') or jsonb_typeof(r->'account')<>'object'
      or exists(select 1 from jsonb_object_keys(r) k where k not in('pubkey','account'))
      or exists(select 1 from jsonb_object_keys(r->'account') k where k not in('owner','executable','space','data','lamports','rentEpoch'))
      or r->'account'->'owner' is distinct from op->'params'->0
      or r->'account'->'executable' is distinct from 'false'::jsonb
      or r->'account'->'space' is distinct from op->'params'->1->'filters'->0->'dataSize'
      or r->'account'->'data' is distinct from '["","base64"]'::jsonb)
     and (select count(*) from jsonb_array_elements(response_rows))=(select count(distinct r->>'pubkey') from jsonb_array_elements(response_rows) r)
     and not exists(select 1 from jsonb_array_elements(response_rows) r join v2_security.reference_attempts old on old.frame_hash=frame and old.status='ACCEPTED' cross join lateral jsonb_array_elements(old.raw_response::jsonb->'result'->'value'->'accounts') oldrow where oldrow->>'pubkey'=r->>'pubkey');
   end if;
   if accepted then
    cursor:=body->'result'->'value'->>'paginationKey';slot_value:=(body->'result'->'context'->>'slot')::bigint;
    accepted:=not exists(select 1 from v2_security.reference_attempts where frame_hash=frame and next_cursor=cursor);
   end if;
  exception when others then accepted:=false;
  end;
 end if;
 new_status:=case when p_outcome='ambiguous' then 'AMBIGUOUS' when accepted is true then 'ACCEPTED' else 'FAILED' end;
 update v2_security.reference_attempts set status=new_status,raw_response=p_raw,raw_sha256=case when p_raw is null then null else encode(sha256(convert_to(p_raw,'UTF8')),'hex') end,observation_slot=case when new_status='ACCEPTED' then slot_value else null end,next_cursor=case when new_status='ACCEPTED' then cursor else null end where id=p_attempt;
 return jsonb_build_object('status',new_status,'discoveryStatus','INCOMPLETE_UNQUALIFIED','snapshotVerified',false,'accountLayoutVerified',false,'selectionQualified',false);
end$$;
revoke all on function public.v2_reference_reserve(text,uuid,text),public.v2_reference_complete(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.v2_reference_reserve(text,uuid,text),public.v2_reference_complete(uuid,text,text,text) to service_role;
