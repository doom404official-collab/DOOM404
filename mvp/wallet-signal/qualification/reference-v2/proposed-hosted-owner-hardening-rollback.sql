-- PROPOSAL ONLY: non-destructive rollback after separately reviewed authorization.
-- Restores V2 object ownership/permissions to the prepared postgres-owned state.
-- Preserves every attempt, native response, hash, debit, principal and method row.
-- The new NOLOGIN role remains dormant with ADMIN-only maintenance membership;
-- no SET/INHERIT right, security-table grant or role-targeted RLS policy remains.
begin;
do $$
declare reviewed_function record;owner_oid oid;administrator_oid oid;fn text;tab text;api text;prior_private jsonb;after_private jsonb;prior_protected jsonb;after_protected jsonb;core_body text;
begin
 if current_user<>'postgres' then raise exception 'CANONICAL_ADMINISTRATOR_REQUIRED';end if;
 select oid into owner_oid from pg_roles where rolname='doom404_reference_v2_owner' and not rolcanlogin and not rolsuper and not rolinherit and not rolbypassrls and not rolcreaterole and not rolcreatedb and not rolreplication;
 select oid into administrator_oid from pg_roles where rolname='postgres';
 if owner_oid is null or not exists(select 1 from pg_auth_members where roleid=owner_oid and member=administrator_oid and admin_option and not inherit_option and not set_option) then raise exception 'EXACT_OWNER_ADMIN_ONLY_PREIMAGE_REQUIRED';end if;
 if(select nspowner from pg_namespace where nspname='scanner_reference_v2') is distinct from owner_oid then raise exception 'OWNER_SCHEMA_PREIMAGE_REQUIRED';end if;
 if(select count(*) from pg_policy where polname in('reference_v2_engineering_principal_select','reference_v2_engineering_lease_select','reference_v2_engineering_mapping_select','reference_v2_engineering_debit_select') and polroles=array[owner_oid] and polcmd='r')<>4 then raise exception 'EXACT_ADDITIVE_POLICIES_REQUIRED';end if;
 grant doom404_reference_v2_owner to postgres with inherit true,set true;
 if(select count(*) from scanner_reference_v2.reference_enabled where id and not enabled and expires_at='-infinity')<>1 then raise exception 'CONTROL_MUST_REMAIN_DISABLED';end if;
 select jsonb_build_object('control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x) order by x.frame_hash) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x)) into prior_private;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x)) into prior_protected;
 select pg_get_functiondef('public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure) into core_body;
 foreach fn in array array['scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','scanner_reference_v2.reference_pubkey(text)','public.scanner_reference_v2_plan(uuid,text,text,text)','public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)'] loop
  if(select proowner from pg_proc where oid=to_regprocedure(fn)) is distinct from owner_oid then raise exception 'FUNCTION_OWNER_PREIMAGE_REQUIRED';end if;
 end loop;
 for reviewed_function in select * from(values
 ('scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','456570b13c1cb8c90bf0f5d42842c672259975011bc1c5881ceae2899aa1fa27'),
 ('public.scanner_reference_v2_plan(uuid,text,text,text)','d96ba4d9b53d122583bb82d2aa56ca75a8133f77d2d0094545103450374c4808'),
 ('public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','56129a5fe612d73aeaf064d99d5eed6c585cbba3e34d305bedcdc63cfbf71f4c'),
 ('scanner_reference_v2.reference_pubkey(text)','7ebcbd937d22b3e2f87ebe8858692ebff71f7255403782874004092f1300bad3'),
 ('public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)','77d92f9f7f6bf59d55fd76482f4f60f563ab81e1ec1159657d81da9b94bf0331')
 )v(signature,sha) loop
  if not exists(select 1 from pg_proc where oid=to_regprocedure(reviewed_function.signature) and proowner=owner_oid and proconfig=array['search_path=pg_catalog'] and prosecdef=(reviewed_function.signature like 'public.%') and encode(sha256(convert_to(prosrc,'UTF8')),'hex')=reviewed_function.sha) then raise exception 'V2_FUNCTION_PREIMAGE_MISMATCH';end if;
 end loop;
 alter schema scanner_reference_v2 owner to postgres;
 foreach tab in array array['reference_enabled','reference_frames','reference_attempts'] loop execute format('alter table scanner_reference_v2.%I owner to postgres',tab);end loop;
 foreach fn in array array['scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','scanner_reference_v2.reference_pubkey(text)','public.scanner_reference_v2_plan(uuid,text,text,text)','public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)'] loop execute 'alter function '||fn||' owner to postgres';end loop;
 drop policy reference_v2_engineering_principal_select on scanner_security.server_principals;
 drop policy reference_v2_engineering_mapping_select on scanner_security.lease_principals;
 drop policy reference_v2_engineering_lease_select on scanner_security.leases;
 drop policy reference_v2_engineering_debit_select on scanner_security.capacity_debit_log;
 revoke select on scanner_security.server_principals,scanner_security.leases,scanner_security.lease_principals,scanner_security.capacity_debit_log from doom404_reference_v2_owner;
 revoke execute on function scanner_security.capacity_principal(text),public.scanner_debit_v2(uuid,text,text,jsonb,text) from doom404_reference_v2_owner;
 revoke usage on schema scanner_security from doom404_reference_v2_owner;
 revoke doom404_reference_v2_owner from postgres granted by postgres;
 if pg_has_role('postgres','doom404_reference_v2_owner','USAGE') or pg_has_role('postgres','doom404_reference_v2_owner','SET') then raise exception 'ROLLBACK_TEMPORARY_ELEVATION_REMAINS';end if;
 if core_body is distinct from pg_get_functiondef('public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure) then raise exception 'ROLLBACK_SHARED_FUNCTION_CHANGED';end if;
 foreach api in array array['anon','authenticated','service_role','authenticator'] loop
  if has_schema_privilege(api,'scanner_reference_v2','USAGE,CREATE') or pg_has_role(api,'doom404_reference_v2_owner','MEMBER') or pg_has_role(api,'doom404_reference_v2_owner','SET') then raise exception 'ROLLBACK_API_ESCAPE';end if;
 end loop;
 foreach tab in array array['reference_enabled','reference_frames','reference_attempts'] loop
  foreach api in array array['anon','authenticated','service_role','authenticator'] loop
   if has_table_privilege(api,'scanner_reference_v2.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'ROLLBACK_PRIVATE_TABLE_PERMISSION_ESCAPE';end if;
  end loop;
 end loop;
 foreach tab in array array['server_principals','leases','lease_principals','capacity_debit_log'] loop
  if has_table_privilege('doom404_reference_v2_owner','scanner_security.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'ROLLBACK_DORMANT_ROLE_PRIVILEGE_REMAINS';end if;
 end loop;
 if exists(select 1 from pg_policy where owner_oid=any(polroles)) then raise exception 'ROLLBACK_OWNER_POLICY_REMAINS';end if;
 select jsonb_build_object('control',(select jsonb_agg(to_jsonb(x)) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x) order by x.frame_hash) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x)) into after_private;
 select jsonb_build_object('principals',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.server_principals x),'windows',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.provider_billing_windows x),'methods',(select jsonb_agg(to_jsonb(x) order by x.window_id,x.method) from scanner_security.provider_method_weights x),'debits',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_security.capacity_debit_log x)) into after_protected;
 if prior_private is distinct from after_private or prior_protected is distinct from after_protected then raise exception 'ROLLBACK_EVIDENCE_OR_PROTECTED_STATE_CHANGED';end if;
end$$;
commit;
