-- ISOLATED CANDIDATE. Read-only boolean gate; service_role only, never returns secrets.
create function public.scanner_historical_scheduler_gate_v1(p_source text,p_id uuid default null,p_owner uuid default null) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from scanner_scheduler_private.control c where c.singleton and c.enabled and c.expires_at>statement_timestamp() and c.source=p_source and (
  (p_source='github' and c.active_attempt is null)
  or (p_source='supabase' and c.github_disabled_verified_at is not null and exists(select 1 from scanner_scheduler_private.attempts a where a.id=c.active_attempt and a.id=p_id and a.owner=p_owner and a.outcome='RELAY_ACCEPTED' and a.dispatch_marked_at is not null and a.completed_at is null and a.lease_until>statement_timestamp()))
 ));
$$;
revoke all on function public.scanner_historical_scheduler_gate_v1(text,uuid,uuid) from public;
-- Hosted grant to existing service_role must be reviewed/applied with candidate migration.
