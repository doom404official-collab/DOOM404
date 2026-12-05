-- ROLLBACK PROPOSAL ONLY. Restores prior shared V2 admission behavior; separate exact owner
-- authorization is REQUIRED. Do not autoapply under a disabled-preparation grant.
-- Removes only the reviewed V2 lane/control guard. No method/principal/allocation,
-- production reserve, credential or ledger changes. No provider transport.
-- Prerequisite owner-hardening proposal grants canonical postgres USAGE on the
-- private schema and SELECT on its singleton control; no APIrole gets access.
begin;
do $review$
declare before_definition text;before_body text;after_body text;after_definition text;
 before_oid oid;before_owner oid;before_acl aclitem[];before_config text[];before_definer boolean;
 before_state jsonb;after_state jsonb;
 marker constant text:='  select * into m from scanner_security.provider_method_weights where window_id=w.id and method=method_name and verified;';
 addition constant text:=$v2guard$  -- V2-only scope guard. Other methods never resolve the optional private
  -- schema, preserving pre-V2 startup and ordinary production behavior.
  if method_name='getProgramAccountsV2' then
   if principal.lane is distinct from 'engineering' then return jsonb_build_object('status','POLICY_UNAVAILABLE','reason','engineering_only_reference_method');end if;
   if to_regclass('scanner_reference_v2.reference_enabled') is null then return jsonb_build_object('status','V2_DISABLED');end if;
   -- Do not take a control row lock here: reserve already locks control before
   -- entering this globally locked debit function. Reverse order can deadlock.
   if not exists(select 1 from scanner_reference_v2.reference_enabled where id and enabled and expires_at>clock_timestamp()) then return jsonb_build_object('status','V2_DISABLED');end if;
  end if;
$v2guard$;
begin
 if current_user<>'postgres' then raise exception 'CANONICAL_ADMINISTRATOR_REQUIRED';end if;
 select oid,prosrc,proowner,proacl,proconfig,prosecdef,pg_get_functiondef(oid) into before_oid,before_body,before_owner,before_acl,before_config,before_definer,before_definition from pg_proc where oid='public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure;
 if before_owner<>(select oid from pg_roles where rolname='postgres') or before_definer is distinct from true or before_config is distinct from array['search_path=pg_catalog'] or encode(sha256(convert_to(before_body,'UTF8')),'hex')<>'b9a6908472a0abd1a8c7dc574c55a7596fb0dcc35ce9e70c8d90f7d7fb287303' then raise exception 'EXACT_SHARED_FUNCTION_PREIMAGE_REQUIRED';end if;
 if to_regclass('scanner_reference_v2.reference_enabled') is null then raise exception 'DISABLED_PREPARATION_PREREQUISITE_REQUIRED';end if;
 if not has_schema_privilege('postgres','scanner_reference_v2','USAGE') or not has_table_privilege('postgres','scanner_reference_v2.reference_enabled','SELECT') then raise exception 'CANONICAL_CONTROL_READ_REQUIRED';end if;
 if(select count(*) from scanner_reference_v2.reference_enabled where id and not enabled and expires_at='-infinity')<>1 then raise exception 'CONTROL_MUST_REMAIN_DISABLED';end if;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x),'control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x)) into before_state;
 if position(marker in before_body)=0 or position(marker in substring(before_body from position(marker in before_body)+length(marker)))>0 then raise exception 'UNIQUE_INSERTION_BOUNDARY_REQUIRED';end if;
 if position(addition||marker in before_body)=0 then raise exception 'EXACT_REMOVAL_BOUNDARY_REQUIRED';end if;
 after_body:=replace(before_body,addition||marker,marker);
 if encode(sha256(convert_to(after_body,'UTF8')),'hex')<>'bfab4f7c6a248edefad8973f9d0a1caa14a79aa71445ae01205c4aa6e488bd42' then raise exception 'EXACT_SHARED_SUCCESSOR_REQUIRED';end if;
 after_definition:=replace(before_definition,before_body,after_body);
 execute after_definition;
 if not exists(select 1 from pg_proc where oid=before_oid and proowner=before_owner and proacl is not distinct from before_acl and proconfig is not distinct from before_config and prosecdef=before_definer and prosrc=after_body) then raise exception 'FUNCTION_IDENTITY_OR_PRIVILEGE_CHANGED';end if;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x),'control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x)) into after_state;
 if before_state is distinct from after_state then raise exception 'PROTECTED_STATE_CHANGED';end if;
end$review$;
commit;
-- WARNING: exact baseline restoration restores generic production V2 admission
-- through the shared method registry and ignores private V2 disabled control.
-- This is a rollback consequence, never authorization to dispatch providers.
