-- PROPOSAL ONLY: separate reviewed authorization required before hosted apply.
-- Existing V2 control stays disabled; no provider transport, allocation or ledger reset.
-- Shared generic V2 admission is always rejected. Only inaccessible NOLOGIN owner
-- can invoke fixed-purpose private capacity helper from atomic dedicated reserve.
begin;
do $migration$
declare checked_function record;api text;core record;reservation record;owner_oid oid;helper_oid oid;new_core text;new_reservation text;helper_body text;before_state jsonb;after_state jsonb;before_members jsonb;before_defaults jsonb;
 old_guard constant text:=$oldguard$  -- V2-only scope guard. Other methods never resolve the optional private
  -- schema, preserving pre-V2 startup and ordinary production behavior.
  if method_name='getProgramAccountsV2' then
   if principal.lane is distinct from 'engineering' then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','engineering_only_reference_method');end if;
   if to_regclass('scanner_reference_v2.reference_enabled') is null then return jsonb_build_object('status','V2_DISABLED');end if;
   -- Do not take a control row lock here: reserve already locks control before
   -- entering this globally locked debit function. Reverse order can deadlock.
   if not exists(select 1 from scanner_reference_v2.reference_enabled where id and enabled and expires_at>clock_timestamp()) then return jsonb_build_object('status','V2_DISABLED');end if;
  end if;
$oldguard$;
 new_guard constant text:=$newguard$  -- V2 transport requires the dedicated atomic reservation authority.
  if method_name='getProgramAccountsV2' then
   if principal.lane is distinct from 'engineering' then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','engineering_only_reference_method');end if;
   return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','dedicated_reference_reservation_required');
  end if;
$newguard$;
begin
 if current_user<>'postgres' or session_user<>'postgres' or(select rolsuper from pg_roles where rolname=current_user) then raise exception 'CANONICAL_NONSUPER_SESSION_REQUIRED';end if;
 select oid into owner_oid from pg_roles where rolname='doom404_reference_v2_owner' and not rolcanlogin and not rolsuper and not rolinherit and not rolcreatedb and not rolcreaterole and not rolbypassrls and not rolreplication;
 if owner_oid is null or pg_has_role('postgres',owner_oid,'SET') or pg_has_role('postgres',owner_oid,'USAGE') or not exists(select 1 from pg_auth_members where roleid=owner_oid and member=(select oid from pg_roles where rolname='postgres') and admin_option and not inherit_option and not set_option) then raise exception 'EXACT_MAINTAINABLE_OWNER_REQUIRED';end if;
 select *,pg_get_functiondef(oid) definition into core from pg_proc where oid='public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure;
 select *,pg_get_functiondef(oid) definition into reservation from pg_proc where oid='public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)'::regprocedure;
 if core.proowner<>(select oid from pg_roles where rolname='postgres') or not core.prosecdef or core.proconfig is distinct from array['search_path=pg_catalog'] or encode(sha256(convert_to(core.prosrc,'UTF8')),'hex')<>'b9a6908472a0abd1a8c7dc574c55a7596fb0dcc35ce9e70c8d90f7d7fb287303' then raise exception 'EXACT_A_SUCCESSOR_REQUIRED';end if;
 if reservation.proowner<>owner_oid or not reservation.prosecdef or reservation.proconfig is distinct from array['search_path=pg_catalog'] or encode(sha256(convert_to(reservation.prosrc,'UTF8')),'hex')<>'56129a5fe612d73aeaf064d99d5eed6c585cbba3e34d305bedcdc63cfbf71f4c' then raise exception 'EXACT_RESERVATION_PREIMAGE_REQUIRED';end if;
 if to_regprocedure('scanner_reference_v2.debit_reserved_v2(uuid,text)') is not null or(select count(*) from pg_proc where pronamespace='scanner_reference_v2'::regnamespace)<>2 or(select count(*) from pg_proc where proowner=owner_oid)<>5 then raise exception 'UNEXPECTED_OWNER_FUNCTION_OR_PRIVATE_OBJECT';end if;
 select jsonb_agg(to_jsonb(x) order by x.roleid,x.member,x.grantor) into before_members from pg_auth_members x;
 select jsonb_agg(to_jsonb(x) order by x.oid) into before_defaults from pg_default_acl x;
 grant doom404_reference_v2_owner to postgres with inherit true,set true;
 for checked_function in select * from(values
 ('scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','456570b13c1cb8c90bf0f5d42842c672259975011bc1c5881ceae2899aa1fa27'),
 ('public.scanner_reference_v2_plan(uuid,text,text,text)','d96ba4d9b53d122583bb82d2aa56ca75a8133f77d2d0094545103450374c4808'),
 ('public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','56129a5fe612d73aeaf064d99d5eed6c585cbba3e34d305bedcdc63cfbf71f4c'),
 ('scanner_reference_v2.reference_pubkey(text)','7ebcbd937d22b3e2f87ebe8858692ebff71f7255403782874004092f1300bad3'),
 ('public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)','77d92f9f7f6bf59d55fd76482f4f60f563ab81e1ec1159657d81da9b94bf0331')
 )v(signature,sha) loop
  if not exists(select 1 from pg_proc where oid=to_regprocedure(checked_function.signature) and proowner=owner_oid and proconfig=array['search_path=pg_catalog'] and prosecdef=(checked_function.signature like 'public.%') and encode(sha256(convert_to(prosrc,'UTF8')),'hex')=checked_function.sha) then raise exception 'V2_FUNCTION_PREIMAGE_MISMATCH';end if;
 end loop;
 for checked_function in select oid,pronamespace from pg_proc where proowner=owner_oid loop
  foreach api in array array['anon','authenticated','authenticator'] loop
   if has_function_privilege(api,checked_function.oid,'EXECUTE') then raise exception 'API_OWNER_FUNCTION_ESCAPE';end if;
  end loop;
  if has_function_privilege('service_role',checked_function.oid,'EXECUTE') is distinct from(checked_function.pronamespace='public'::regnamespace) then raise exception 'SERVICE_OWNER_FUNCTION_ACL_MISMATCH';end if;
 end loop;
 perform 1 from scanner_reference_v2.reference_enabled where id for update;
 if(select count(*) from scanner_reference_v2.reference_enabled where id and not enabled and expires_at='-infinity')<>1 or exists(select 1 from scanner_reference_v2.reference_attempts) then raise exception 'DISABLED_ZERO_ATTEMPTS_REQUIRED';end if;
 if exists(select 1 from pg_roles r where r.rolname in('anon','authenticated','service_role','authenticator') and (pg_has_role(r.oid,owner_oid,'MEMBER') or pg_has_role(r.oid,owner_oid,'SET') or has_schema_privilege(r.oid,'scanner_reference_v2','USAGE,CREATE'))) then raise exception 'API_OWNER_BOUNDARY_REQUIRED';end if;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x),'control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_attempts x)) into before_state;
 -- Temporary administration restores no lasting SET or INHERIT authority.
 helper_body:=replace(core.prosrc,'declare t timestamptz;', $constants$declare p_kind constant text:='rpc';p_provider constant text:='alchemy';p_methods constant jsonb:='[{"method":"getProgramAccountsV2","calls":1}]'::jsonb;t timestamptz;$constants$);
 if encode(sha256(convert_to(helper_body,'UTF8')),'hex')<>'d00c0289d3407feaafefd6b0a7dc897eee0def983331534725dca2c34655c51b' then raise exception 'EXACT_FIXED_HELPER_REQUIRED';end if;
 execute format('create function scanner_reference_v2.debit_reserved_v2(p_id uuid,p_credential text) returns jsonb language plpgsql security definer set search_path=pg_catalog as %L',helper_body);
 revoke all on function scanner_reference_v2.debit_reserved_v2(uuid,text) from public,anon,authenticated,service_role,authenticator;
 grant execute on function scanner_reference_v2.debit_reserved_v2(uuid,text) to doom404_reference_v2_owner;
 new_core:=replace(core.prosrc,old_guard,new_guard);
 if encode(sha256(convert_to(new_core,'UTF8')),'hex')<>'bb7b7204bc579dd7cef041426fdf6799cfea312176352364047416a240e1e22e' then raise exception 'EXACT_GENERIC_SUCCESSOR_REQUIRED';end if;
 execute replace(core.definition,core.prosrc,new_core);
 new_reservation:=replace(reservation.prosrc,$oldcall$public.scanner_debit_v2(p_lease,'rpc','alchemy','[{"method":"getProgramAccountsV2","calls":1}]'::jsonb,p_credential)$oldcall$,'scanner_reference_v2.debit_reserved_v2(p_lease,p_credential)');
 if encode(sha256(convert_to(new_reservation,'UTF8')),'hex')<>'71f6dcc4c484af268cb9d0799108ea76b748ac891206d703baca792e608cc476' then raise exception 'EXACT_RESERVATION_SUCCESSOR_REQUIRED';end if;
 execute replace(reservation.definition,reservation.prosrc,new_reservation);
 if not exists(select 1 from pg_proc where oid=core.oid and proowner=core.proowner and prosecdef=core.prosecdef and proconfig is not distinct from core.proconfig and proacl is not distinct from core.proacl and prosrc=new_core) or not exists(select 1 from pg_proc where oid=reservation.oid and proowner=reservation.proowner and prosecdef=reservation.prosecdef and proconfig is not distinct from reservation.proconfig and proacl is not distinct from reservation.proacl and prosrc=new_reservation) then raise exception 'IDENTITY_OR_PRIVILEGE_CHANGED';end if;
 select oid into helper_oid from pg_proc where oid='scanner_reference_v2.debit_reserved_v2(uuid,text)'::regprocedure and proowner=(select oid from pg_roles where rolname='postgres') and prosecdef and proconfig=array['search_path=pg_catalog'] and prosrc=helper_body;
 if helper_oid is null or exists(select 1 from pg_roles r where r.rolname in('anon','authenticated','service_role','authenticator') and has_function_privilege(r.oid,helper_oid,'EXECUTE')) or exists(select 1 from aclexplode((select proacl from pg_proc where oid=helper_oid)) a where a.grantee not in(owner_oid,(select oid from pg_roles where rolname='postgres')) or a.is_grantable) then raise exception 'PRIVATE_HELPER_PRIVILEGE_ESCAPE';end if;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x),'control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_attempts x)) into after_state;
 if before_state is distinct from after_state then raise exception 'PROTECTED_STATE_CHANGED';end if;
 revoke doom404_reference_v2_owner from postgres granted by postgres;
 if before_members is distinct from(select jsonb_agg(to_jsonb(x) order by x.roleid,x.member,x.grantor) from pg_auth_members x) or before_defaults is distinct from(select jsonb_agg(to_jsonb(x) order by x.oid) from pg_default_acl x) then raise exception 'MEMBERSHIP_OR_DEFAULT_PRIVILEGES_CHANGED';end if;
 if pg_has_role('postgres',owner_oid,'SET') or pg_has_role('postgres',owner_oid,'USAGE') then raise exception 'TEMPORARY_ADMINISTRATION_REMAINS';end if;

end$migration$;
commit;
