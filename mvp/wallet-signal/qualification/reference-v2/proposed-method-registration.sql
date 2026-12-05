-- PROPOSAL ONLY. DO NOT APPLY WITHOUT EXACT OWNER AUTHORIZATION.
-- Does not enable a transport, scheduler, principal or production promotion.
-- Official provider method cost:20 CU; blank throughput defaults to20 TCU.
-- https://www.alchemy.com/docs/reference/compute-unit-costs
-- https://www.alchemy.com/docs/reference/compute-units
-- Independently revalidate entitlement and this statement immediately before use.
begin;
do $$
declare selected_window uuid;window_count integer;before_windows jsonb;before_principals jsonb;
begin
 select jsonb_agg(to_jsonb(w) order by w.id) into before_windows from scanner_security.provider_billing_windows w;
 -- Credential hashes are compared inside the transaction, never returned/logged.
 select jsonb_agg(to_jsonb(p) order by p.id) into before_principals from scanner_security.server_principals p;
 select count(*),min(id::text)::uuid into window_count,selected_window
 from scanner_security.provider_billing_windows
 where provider='alchemy' and enabled and starts_at<=clock_timestamp()
 and ends_at>clock_timestamp() and valid_until>clock_timestamp()
 and verified_at<=clock_timestamp();
 if window_count<>1 then raise exception 'UNIQUE_VERIFIED_ALCHEMY_WINDOW_REQUIRED';end if;
 if exists(select 1 from scanner_security.provider_method_weights where window_id=selected_window and method='getProgramAccountsV2') then raise exception 'V2_ALREADY_REGISTERED_REVIEW_REQUIRED';end if;
 insert into scanner_security.provider_method_weights(
 window_id,method,billing_base_units,billing_step_units,tcu_base_units,tcu_step_units,
 results_per_step,default_max_results,max_results,signatures_only_supported,verified,
 verification_source,rate_group,max_batch_calls)
 values(selected_window,'getProgramAccountsV2',20,0,20,0,null,null,null,false,true,
 'Official Alchemy compute-unit-costs plus compute-units default-throughput rule; verified2026-12-05; account entitlement independently read back; exact-owner-approval required','rpc',1);
 if before_windows is distinct from (select jsonb_agg(to_jsonb(w) order by w.id) from scanner_security.provider_billing_windows w)
 or before_principals is distinct from (select jsonb_agg(to_jsonb(p) order by p.id) from scanner_security.server_principals p)
 then raise exception 'UNAUTHORIZED_CONFIGURATION_CHANGE';end if;
 if(select count(*) from scanner_security.provider_method_weights where window_id=selected_window and method='getProgramAccountsV2' and billing_base_units=20 and tcu_base_units=20 and billing_step_units=0 and tcu_step_units=0 and max_batch_calls=1 and verified)<>1 then raise exception 'V2_REGISTRATION_ASSERTION';end if;
end$$;
commit;
-- Proposed immediate V2-specific disable (requires its own authorized exact scope):
-- update scanner_security.provider_method_weights set verified=false
-- where window_id=<exact-authorized-window-id> and method='getProgramAccountsV2';
-- Keep the row and all debit/evidence history. No allocation/reserve changes.
-- This proposal is not hosted-qualified SQL and is NOT an activation request.
