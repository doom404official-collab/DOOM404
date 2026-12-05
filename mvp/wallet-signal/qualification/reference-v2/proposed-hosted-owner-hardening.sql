-- PROPOSAL ONLY: disabled additive privilege hardening, NOT applied hosted.
-- Requires exact independent review and owner authorization before installation.
-- No provider transport, runtime flag, principal, quota or scoring changes.
-- Existing postgres administrator retains ADMIN ONLY over the new NOLOGIN role:
-- INHERIT FALSE / SET FALSE. Temporary owner-transfer SET/CREATE rights end here.
begin;
do $$
declare
 owner_name constant text:='doom404_reference_v2_owner';
 owner_oid oid;administrator_oid oid;fn text;tab text;api text;reviewed_function record;
 before_principals jsonb;before_windows jsonb;before_debits jsonb;before_methods jsonb;
 before_memberships jsonb;before_roles jsonb;before_defaults jsonb;before_policies jsonb;
 before_core jsonb;before_core_acl jsonb;before_db_acl jsonb;before_private jsonb;after_private jsonb;priv text;
 existing_policy_names constant text[]:=array['reference_v2_engineering_principal_select','reference_v2_engineering_lease_select','reference_v2_engineering_mapping_select','reference_v2_engineering_debit_select'];
begin
 if current_user<>'postgres' then raise exception 'CANONICAL_ADMINISTRATOR_REQUIRED';end if;
 select oid into administrator_oid from pg_roles where rolname=current_user;
 if not has_database_privilege(current_user,current_database(),'CREATE WITH GRANT OPTION') or not has_schema_privilege(current_user,'public','CREATE WITH GRANT OPTION') then raise exception 'BOOTSTRAP_GRANT_OPTIONS_REQUIRED';end if;
 if exists(select 1 from pg_roles where rolname=owner_name) then raise exception 'OWNER_ROLE_ALREADY_EXISTS_REVIEW_REQUIRED';end if;
 if not exists(select 1 from pg_namespace where nspname='scanner_reference_v2' and nspowner=administrator_oid) then raise exception 'EXACT_DISABLED_PREPARATION_REQUIRED';end if;
 if(select count(*) from pg_class where relnamespace='scanner_reference_v2'::regnamespace and relkind='r')<>3 or exists(select 1 from pg_class where relnamespace='scanner_reference_v2'::regnamespace and relkind not in('r','i')) or(select count(*) from pg_proc where pronamespace='scanner_reference_v2'::regnamespace)<>2 or(select count(*) from pg_proc where pronamespace='public'::regnamespace and proname in('scanner_reference_v2_plan','scanner_reference_v2_reserve','scanner_reference_v2_complete'))<>3 or exists(select 1 from pg_trigger where not tgisinternal and tgrelid in(select oid from pg_class where relnamespace='scanner_reference_v2'::regnamespace)) then raise exception 'UNEXPECTED_V2_OBJECT_OR_OVERLOAD';end if;
 if exists(select 1 from scanner_reference_v2.reference_attempts) then raise exception 'ZERO_ATTEMPTS_REQUIRED_FOR_TRANSFER';end if;
 if(select count(*) from scanner_reference_v2.reference_enabled where id and not enabled and expires_at='-infinity')<>1
 or(select count(*) from scanner_reference_v2.reference_frames where frame_hash='dc04e6d74b6e4c78a1cfea269cb65b62a1b128239c63e3bccceb4790fa02506f')<>1
 then raise exception 'DISABLED_PINNED_FRAME_REQUIRED';end if;
 for reviewed_function in select * from(values
 ('scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','456570b13c1cb8c90bf0f5d42842c672259975011bc1c5881ceae2899aa1fa27'),
 ('public.scanner_reference_v2_plan(uuid,text,text,text)','d96ba4d9b53d122583bb82d2aa56ca75a8133f77d2d0094545103450374c4808'),
 ('public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','56129a5fe612d73aeaf064d99d5eed6c585cbba3e34d305bedcdc63cfbf71f4c'),
 ('scanner_reference_v2.reference_pubkey(text)','7ebcbd937d22b3e2f87ebe8858692ebff71f7255403782874004092f1300bad3'),
 ('public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)','77d92f9f7f6bf59d55fd76482f4f60f563ab81e1ec1159657d81da9b94bf0331')
 )v(signature,sha) loop
  if not exists(select 1 from pg_proc where oid=to_regprocedure(reviewed_function.signature) and proowner=administrator_oid and proconfig=array['search_path=pg_catalog'] and prosecdef=(reviewed_function.signature like 'public.%') and encode(sha256(convert_to(prosrc,'UTF8')),'hex')=reviewed_function.sha) then raise exception 'V2_FUNCTION_PREIMAGE_MISMATCH';end if;
 end loop;
 foreach tab in array array['server_principals','leases','lease_principals','capacity_debit_log'] loop
  if not exists(select 1 from pg_class where oid=to_regclass('scanner_security.'||tab) and relrowsecurity) then raise exception 'EXISTING_RLS_REQUIRED';end if;
 end loop;
 if exists(select 1 from pg_policy where polname=any(existing_policy_names)) then raise exception 'POLICY_NAME_COLLISION';end if;
 select jsonb_agg(to_jsonb(p) order by p.id) into before_principals from scanner_security.server_principals p;
 select jsonb_agg(to_jsonb(w) order by w.id) into before_windows from scanner_security.provider_billing_windows w;
 select jsonb_agg(to_jsonb(d) order by d.id) into before_debits from scanner_security.capacity_debit_log d;
 select jsonb_agg(to_jsonb(m) order by m.window_id,m.method) into before_methods from scanner_security.provider_method_weights m;
 select jsonb_agg(to_jsonb(m) order by m.roleid,m.member,m.grantor) into before_memberships from pg_auth_members m;
 select jsonb_agg(to_jsonb(r) order by r.oid) into before_roles from pg_roles r;
 select jsonb_agg(to_jsonb(a) order by a.oid) into before_defaults from pg_default_acl a;
 select jsonb_agg(to_jsonb(p) order by p.oid) into before_policies from pg_policy p;
 select jsonb_agg(jsonb_build_object('id',p.oid,'body',pg_get_functiondef(p.oid),'owner',p.proowner,'config',p.proconfig) order by p.oid) into before_core from pg_proc p where p.oid in('scanner_security.capacity_principal(text)'::regprocedure,'public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure);
 select jsonb_agg(jsonb_build_object('fn',p.oid,'grantee',a.grantee,'grantor',a.grantor,'privilege',a.privilege_type,'grantable',a.is_grantable) order by p.oid,a.grantee,a.grantor,a.privilege_type) into before_core_acl from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid in('scanner_security.capacity_principal(text)'::regprocedure,'public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure);
 select jsonb_agg(jsonb_build_object('grantee',a.grantee,'grantor',a.grantor,'privilege',a.privilege_type,'grantable',a.is_grantable) order by a.grantee,a.grantor,a.privilege_type) into before_db_acl from pg_database d cross join lateral aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a where d.datname=current_database();
 select jsonb_build_object('control',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x) order by x.frame_hash) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x)) into before_private;
 create role doom404_reference_v2_owner nologin nosuperuser nocreatedb nocreaterole noinherit noreplication nobypassrls;
 select oid into owner_oid from pg_roles where rolname=owner_name;
 -- SET is bootstrap-only. ADMIN-only maintenance is retained, explicitly below.
 grant doom404_reference_v2_owner to postgres with inherit false,set true;
 execute format('grant create on database %I to doom404_reference_v2_owner',current_database());
 grant create on schema public to doom404_reference_v2_owner;
 grant usage,create on schema scanner_reference_v2 to doom404_reference_v2_owner;
 grant usage on schema scanner_security to doom404_reference_v2_owner;
 grant select on scanner_security.server_principals,scanner_security.leases,scanner_security.lease_principals,scanner_security.capacity_debit_log to doom404_reference_v2_owner;
 -- RLS policies affect only this new NOLOGIN role. Production and API roles
 -- receive no membership, grants, policies or changed effective permissions.
 create policy reference_v2_engineering_principal_select on scanner_security.server_principals for select to doom404_reference_v2_owner using(lane='engineering' and enabled and expires_at>clock_timestamp());
 create policy reference_v2_engineering_mapping_select on scanner_security.lease_principals for select to doom404_reference_v2_owner using(lane='engineering' and exists(select 1 from scanner_security.server_principals p where p.id=lease_principals.principal_id));
 create policy reference_v2_engineering_lease_select on scanner_security.leases for select to doom404_reference_v2_owner using(expires_at>clock_timestamp() and exists(select 1 from scanner_security.lease_principals lp where lp.lease_id=leases.id and lp.lane='engineering'));
 create policy reference_v2_engineering_debit_select on scanner_security.capacity_debit_log for select to doom404_reference_v2_owner using(exists(select 1 from scanner_security.server_principals p where p.id=capacity_debit_log.principal_id));
 grant execute on function scanner_security.capacity_principal(text),public.scanner_debit_v2(uuid,text,text,jsonb,text) to doom404_reference_v2_owner;
 foreach tab in array array['reference_enabled','reference_frames','reference_attempts'] loop execute format('alter table scanner_reference_v2.%I owner to doom404_reference_v2_owner',tab);end loop;
 foreach fn in array array['scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)','scanner_reference_v2.reference_pubkey(text)','public.scanner_reference_v2_plan(uuid,text,text,text)','public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)','public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)'] loop execute 'alter function '||fn||' owner to doom404_reference_v2_owner';end loop;
 alter schema scanner_reference_v2 owner to doom404_reference_v2_owner;
 revoke create on schema public from doom404_reference_v2_owner;
 execute format('revoke create on database %I from doom404_reference_v2_owner',current_database());
 -- Read private data as its new owner, then restore the administrator. No
 -- temporary private-table privilege is left on the administrator or API roles.
 set local role doom404_reference_v2_owner;
 select jsonb_build_object('control',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_enabled x),'frames',(select jsonb_agg(to_jsonb(x) order by x.frame_hash) from scanner_reference_v2.reference_frames x),'attempts',(select jsonb_agg(to_jsonb(x) order by x.id) from scanner_reference_v2.reference_attempts x)) into after_private;
 grant usage on schema scanner_reference_v2 to postgres;
 grant select on scanner_reference_v2.reference_enabled to postgres;
 set local role postgres;
 if before_private is distinct from after_private then raise exception 'PRIVATE_EVIDENCE_CHANGED';end if;
 revoke doom404_reference_v2_owner from postgres granted by postgres;
 if exists(select 1 from pg_roles where oid=owner_oid and(rolcanlogin or rolsuper or rolcreatedb or rolcreaterole or rolinherit or rolreplication or rolbypassrls)) then raise exception 'OWNER_ROLE_ATTRIBUTES_INVALID';end if;
 if(select count(*) from pg_auth_members where roleid=owner_oid)<>1 or not exists(select 1 from pg_auth_members where roleid=owner_oid and member=administrator_oid and admin_option and not inherit_option and not set_option) then raise exception 'OWNER_ADMIN_ONLY_MEMBERSHIP_REQUIRED';end if;
 if pg_has_role(current_user,owner_name,'USAGE') or pg_has_role(current_user,owner_name,'SET') then raise exception 'PERSISTENT_TRANSFER_ELEVATION';end if;
 if not has_schema_privilege('postgres','scanner_reference_v2','USAGE') or not has_table_privilege('postgres','scanner_reference_v2.reference_enabled','SELECT') or has_schema_privilege('postgres','scanner_reference_v2','CREATE') or has_table_privilege('postgres','scanner_reference_v2.reference_enabled','INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'ADMIN_CONTROL_READ_SCOPE_INVALID';end if;
 if has_database_privilege(owner_name,current_database(),'CREATE') then raise exception 'PERSISTENT_DATABASE_CREATE_ESCAPE';end if;
 if has_schema_privilege(owner_name,'public','CREATE') or has_schema_privilege(owner_name,'scanner_security','CREATE') then raise exception 'OWNER_SCHEMA_CREATE_ESCAPE';end if;
 foreach api in array array['anon','authenticated','service_role','authenticator'] loop
  if pg_has_role(api,owner_name,'MEMBER') or pg_has_role(api,owner_name,'USAGE') or pg_has_role(api,owner_name,'SET') then raise exception 'API_OWNER_MEMBERSHIP_ESCAPE';end if;
  if has_schema_privilege(api,'scanner_reference_v2','USAGE,CREATE') then raise exception 'API_PRIVATE_SCHEMA_ESCAPE';end if;
 end loop;
 foreach tab in array array['reference_enabled','reference_frames','reference_attempts'] loop
  if(select relowner from pg_class where oid=to_regclass('scanner_reference_v2.'||tab))<>owner_oid then raise exception 'PRIVATE_TABLE_OWNER_MISMATCH';end if;
  foreach api in array array['anon','authenticated','service_role','authenticator'] loop
   if has_table_privilege(api,'scanner_reference_v2.'||tab,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'API_TABLE_PRIVILEGE_ESCAPE';end if;
  end loop;
 end loop;
 for reviewed_function in select oid,pronamespace::regnamespace::text ns,proowner,prosecdef,proconfig from pg_proc where oid in('scanner_reference_v2.bound_principal(uuid,text,text,text,boolean)'::regprocedure,'scanner_reference_v2.reference_pubkey(text)'::regprocedure,'public.scanner_reference_v2_plan(uuid,text,text,text)'::regprocedure,'public.scanner_reference_v2_reserve(uuid,text,text,text,jsonb)'::regprocedure,'public.scanner_reference_v2_complete(uuid,text,text,text,text,text,integer,boolean,text)'::regprocedure) loop
  if reviewed_function.proowner<>owner_oid or reviewed_function.proconfig is distinct from array['search_path=pg_catalog'] then raise exception 'FUNCTION_OWNER_OR_SEARCH_PATH_MISMATCH';end if;
  foreach api in array array['anon','authenticated','service_role','authenticator'] loop
   if reviewed_function.prosecdef is distinct from (reviewed_function.ns='public') then raise exception 'FUNCTION_DEFINER_FLAG_MISMATCH';end if;
   if has_function_privilege(api,reviewed_function.oid,'EXECUTE') is distinct from (api='service_role' and reviewed_function.ns='public') then raise exception 'FUNCTION_PERMISSION_ESCAPE';end if;
  end loop;
 end loop;
 foreach tab in array array['server_principals','leases','lease_principals','capacity_debit_log'] loop
  if not has_table_privilege(owner_name,'scanner_security.'||tab,'SELECT') or has_table_privilege(owner_name,'scanner_security.'||tab,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'OWNER_SECURITY_TABLE_WRITE_ESCAPE';end if;
 end loop;
 if(select count(*) from pg_policy where polname=any(existing_policy_names) and polroles=array[owner_oid] and polcmd='r' and polpermissive)<>4 then raise exception 'EXACT_OWNER_ONLY_SELECT_POLICIES_REQUIRED';end if;
 if before_memberships is distinct from(select jsonb_agg(to_jsonb(m) order by m.roleid,m.member,m.grantor) from pg_auth_members m where m.roleid<>owner_oid and m.member<>owner_oid) then raise exception 'EXISTING_MEMBERSHIPS_CHANGED';end if;
 if before_roles is distinct from(select jsonb_agg(to_jsonb(r) order by r.oid) from pg_roles r where r.oid<>owner_oid) then raise exception 'EXISTING_ROLES_CHANGED';end if;
 if before_defaults is distinct from(select jsonb_agg(to_jsonb(a) order by a.oid) from pg_default_acl a) then raise exception 'DEFAULT_PRIVILEGES_CHANGED';end if;
 if before_policies is distinct from(select jsonb_agg(to_jsonb(p) order by p.oid) from pg_policy p where not(p.polname=any(existing_policy_names))) then raise exception 'EXISTING_RLS_POLICIES_CHANGED';end if;
 if before_core_acl is distinct from(select jsonb_agg(jsonb_build_object('fn',p.oid,'grantee',a.grantee,'grantor',a.grantor,'privilege',a.privilege_type,'grantable',a.is_grantable) order by p.oid,a.grantee,a.grantor,a.privilege_type) from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid in('scanner_security.capacity_principal(text)'::regprocedure,'public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure) and a.grantee<>owner_oid)
 or(select count(*) from pg_proc p cross join lateral aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a where p.oid in('scanner_security.capacity_principal(text)'::regprocedure,'public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure) and a.grantee=owner_oid and a.grantor=administrator_oid and a.privilege_type='EXECUTE' and not a.is_grantable)<>2 then raise exception 'CORE_ACL_DELTA_INVALID';end if;
 if before_db_acl is distinct from(select jsonb_agg(jsonb_build_object('grantee',a.grantee,'grantor',a.grantor,'privilege',a.privilege_type,'grantable',a.is_grantable) order by a.grantee,a.grantor,a.privilege_type) from pg_database d cross join lateral aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a where d.datname=current_database()) then raise exception 'DATABASE_EFFECTIVE_ACL_CHANGED';end if;
 if before_core is distinct from(select jsonb_agg(jsonb_build_object('id',p.oid,'body',pg_get_functiondef(p.oid),'owner',p.proowner,'config',p.proconfig) order by p.oid) from pg_proc p where p.oid in('scanner_security.capacity_principal(text)'::regprocedure,'public.scanner_debit_v2(uuid,text,text,jsonb,text)'::regprocedure)) then raise exception 'EXISTING_CORE_FUNCTION_CHANGED';end if;
 if before_principals is distinct from(select jsonb_agg(to_jsonb(p) order by p.id) from scanner_security.server_principals p)
 or before_windows is distinct from(select jsonb_agg(to_jsonb(w) order by w.id) from scanner_security.provider_billing_windows w)
 or before_debits is distinct from(select jsonb_agg(to_jsonb(d) order by d.id) from scanner_security.capacity_debit_log d)
 or before_methods is distinct from(select jsonb_agg(to_jsonb(m) order by m.window_id,m.method) from scanner_security.provider_method_weights m)
 then raise exception 'PROTECTED_STATE_CHANGED';end if;
end$$;
commit;
-- This does NOT isolate the shared V2 method in scanner_debit_v2. Its existing
-- cross-lane eligibility remains a separate explicit-approval correction.
