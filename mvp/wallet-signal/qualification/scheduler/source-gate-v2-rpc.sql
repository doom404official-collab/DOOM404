-- UNAPPLIED OFFLINE CANDIDATE. Review exact hosted ownership/default ACLs before use.
-- Requires control.sql + source-gate-v2.sql; existing service_role only.
begin;
create function public.scanner_historical_scheduler_enter_v2(p_source text,p_worker_id uuid,p_worker_owner uuid,p_attempt uuid default null,p_attempt_owner uuid default null) returns boolean
language sql volatile security definer set search_path='' as $$
 select scanner_scheduler_private.enter_worker(p_source,p_worker_id,p_worker_owner,p_attempt,p_attempt_owner);
$$;
create function public.scanner_historical_scheduler_finish_v2(p_worker_id uuid,p_worker_owner uuid,p_certain boolean) returns boolean
language sql volatile security definer set search_path='' as $$
 select scanner_scheduler_private.finish_worker(p_worker_id,p_worker_owner,p_certain);
$$;
revoke all on function public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid) to service_role;
grant execute on function public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean) to service_role;
do $$declare f text; r text; t text;begin
 foreach r in array array['anon','authenticated'] loop
  if has_schema_privilege(r,'scanner_scheduler_private','USAGE') then raise exception 'SOURCE_GATE_SCHEMA_ACL_INVALID';end if;
  foreach t in array array['scanner_scheduler_private.control','scanner_scheduler_private.attempts','scanner_scheduler_private.worker_permits'] loop
   if has_table_privilege(r,t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then raise exception 'SOURCE_GATE_TABLE_ACL_INVALID';end if;
  end loop;
 end loop;
 foreach f in array array['public.scanner_historical_scheduler_enter_v2(text,uuid,uuid,uuid,uuid)','public.scanner_historical_scheduler_finish_v2(uuid,uuid,boolean)'] loop
  if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') or not has_function_privilege('service_role',f,'EXECUTE') then raise exception 'SOURCE_GATE_ACL_INVALID';end if;
 end loop;
end$$;
commit;
