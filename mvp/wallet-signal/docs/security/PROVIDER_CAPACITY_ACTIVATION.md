# Provider-aware capacity — staged installation and activation

This document concerns `db/migrations/20261129073933_scanner_provider_capacity_allocations.sql`. Installation creates a disabled control plane. It does **not** activate capacity accounting, create usable credentials, populate a paid plan or authorize a production release. No hosted migration or activation has been performed by this document.

## Required gates

1. Independently verify current backup/restore availability for the existing Vault; record the available recovery point and restore mechanism. An unverified backup is a blocking gate.
2. Review the exact migration SHA, PostgreSQL security CI and the intended project. Execute the complete migration transaction as the database owner, with a finite lock timeout. A partial installation is unacceptable.
3. Provision separate high-entropy server-only tokens for production, CI engineering and hosted-preview engineering. Store **only SHA-256 hashes** in `scanner_security.server_principals`; plaintext belongs only in the corresponding protected server/CI secret store. Do not print tokens or commit them.
4. Configure actual verified provider billing periods, units, already-spent baseline, production reserve and engineering allocation; configure method prices separately from throughput/TCU weights. Use actual account limits, method-family RPS and verified batch rules. Unknown values remain unconfigured and both lanes fail closed after activation.
5. Deploy the new server RPC integration to a protected preview first. Engineering has no legacy fallback. Hosted engineering must use the actual platform deployment in `hosted:dpl_...`; GitHub engineering uses the actual numeric run-attempt ID. Each engineering principal binds the exact reviewed SHA, run, project, branch and expiry.
6. Review configuration and rollout readiness, quiesce old requests and allow their current provider rate window to finish. Activate explicitly only after all gates pass.

## Administrative configuration template

The following is a template for a privileged, parameter-bound admin client. Every `$N` value must be supplied from reviewed operational evidence. These are **not** live seed statements; no capacity, billing rate, remaining budget or credential hash is guessed here.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Bind hash produced securely outside SQL; never pass plaintext into a report.
INSERT INTO scanner_security.server_principals
  (id, credential_hash, lane, enabled, project_id, branch,
   candidate_sha, run_id, expires_at)
VALUES ($1, $2, $3, true, $4, $5, $6, $7, $8);

-- Explicit billing boundaries preserve calendar/monthly account semantics.
-- Baseline includes verified usage already spent, including relevant external
-- use of a shared provider key. Reservations govern this guard's traffic only.
INSERT INTO scanner_security.provider_billing_windows
  (id, provider, starts_at, ends_at, valid_until, total_units,
   baseline_used_units, production_reserved_units, engineering_max_units,
   verified_at, verification_source, enabled, alert_thresholds)
VALUES ($9, $10, $11, $12, $13, $14, $15, $16, $17,
        $18, $19, true, $20);

INSERT INTO scanner_security.provider_method_weights
  (window_id, method, billing_base_units, billing_step_units,
   tcu_base_units, tcu_step_units, results_per_step,
   default_max_results, max_results, signatures_only_supported,
   signatures_only_units, verified, verification_source,
   rate_group, max_batch_calls)
VALUES ($9, $21, $22, $23, $24, $25, $26, $27, $28,
        $29, $30, true, $31, $32, $33);

INSERT INTO scanner_security.provider_rate_windows
  (window_id, rate_group, window_seconds, max_requests,
   production_reserved_requests, engineering_max_requests,
   max_tcu, production_reserved_tcu, engineering_max_tcu,
   request_counting, verified, verification_source)
VALUES ($9, $34, $35, $36, $37, $38, $39, $40, $41,
        $42, true, $43);

-- Supply reviewed execution concurrency and reserved production slots/workers.
INSERT INTO scanner_security.capacity_execution_policy
  (id, max_leases, production_reserved_leases, engineering_max_leases,
   max_workers, production_reserved_workers, engineering_max_workers)
VALUES (true, $44, $45, $46, $47, $48, $49);

-- Enable only after every required method and applicable family policy exists.
UPDATE scanner_security.provider_accounts
SET enabled = true, billing_unit = $50, throughput_unit = $51,
    required_methods = $52
WHERE provider = $10;
COMMIT;
```

Repeat bounded method/rate/principal rows as needed; use reviewed parameter sets rather than unrelated providers' prices. Helius `getTransactionsForAddress` full responses reserve the requested result bound (1–1000, omitted limit 1000), not the smaller eventual response. For the documented credit model configure base 0, step 10, 100 results/step; signatures-only is enabled only when supported and verified. The SQL derives the charge from configuration, never from caller-supplied cost. JSON-RPC batch restrictions must agree with the server's body validation.

Alchemy billing CU and throughput TCU are distinct fields. Dollar-to-CU conversion is an administrative configuration decision based on current account evidence, not a runtime estimate. Do not reuse an old source-level request cap as a monetary budget. Other activity using the same provider key must be reflected in the verified baseline and policy freshness; this ledger cannot certify unknown external consumption.

Production reserves in this migration protect blockchain RPC billing, throughput and execution slots. Market-data and other HTTP requests retain the existing bounded non-RPC controls after credential/lease verification; their shared legacy limits are not newly partitioned into independent provider accounts. Do not claim complete isolation of every external service or of traffic outside this guard.

The `all` rate group applies to every call. Additional non-`rpc` method families require their own verified policy; applicable groups all charge atomically. `request_counting` is either verified transport requests or conservative logical RPC calls. Configuring a lower cost or family rate requires its own evidence review.

## Read-only preflight and explicit activation

```sql
SELECT active, activated_at FROM scanner_security.capacity_state;
SELECT scanner_security.capacity_configuration_ready();
SELECT count(*) AS active_leases
FROM scanner_security.leases WHERE expires_at > clock_timestamp();
SELECT provider, billing_unit, throughput_unit, required_methods
FROM scanner_security.provider_accounts WHERE enabled;
-- Review hashes/scopes privately; do not publish credential_hash values.
SELECT lane, project_id, branch, candidate_sha, run_id, expires_at, enabled
FROM scanner_security.server_principals;
```

After backup, policy, credential and server rollout review:

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT scanner_security.activate_capacity_v1();
-- COMMIT only if status is ACTIVE. Otherwise ROLLBACK and resolve the named gate.
COMMIT;
```

Activation refuses incomplete configuration, active leases and a still-used legacy rate window. It does not reset old counters or certify backups. It atomically revokes service-role mutation of leases/counters/cache; legacy RPCs then deny requests. Only the credential-bound security-definer entry points can charge or finish the matching principal's lease.

Verify anonymous/authenticated execution denial, service-role direct-DML denial, production release enforcement and one protected engineering request before qualification. Verify successful audit charges and authenticated status without publishing keys. Monthly billing usage, debit logs and alert deduplication records have no two-day cleanup. Private canonical rate receipts enforce true sliding windows across billing periods and rate-duration changes; successful debits delete at most100 indexed rate receipts strictly older than3600seconds, outside every permitted rate window. Billing records and blockchain evidence are untouched. Abuse counters and expired response-cache records retain bounded maintenance. Activation waits current and preceding legacy rate buckets.

## Configure more capacity without resetting usage

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
-- Parameter values are separately reviewed against the provider account.
UPDATE scanner_security.provider_billing_windows
SET total_units = $1, engineering_max_units = $2,
    valid_until = $3, verified_at = $4, verification_source = $5
WHERE id = $6;
-- Do not UPDATE/DELETE billing_usage, rate_usage or capacity_debit_log.
COMMIT;
```

The PostgreSQL suite demonstrates that an approved configuration increase permits additional work while prior charges, authentication scope and function code remain unchanged. Administrative updates never imply a provider-plan upgrade. Status is service-only and credential-bound; 80/95/100 percent defaults are configurable alerts, not request or cost caps. Each window/lane/threshold records one alert and never sends an external message.

For an authenticated read-only operational check, run `node scripts/scanner-capacity-status.mjs` in the protected server environment or the bound GitHub qualification job. It reads credentials from protected environment variables, never command-line arguments. It reports configuration readiness, provider usage and remaining capacity, and returns a nonzero exit status when capacity is unavailable. Do not publish detailed operational output with private qualification records. Read `scanner_security.capacity_alerts` through the privileged administrative mechanism to review threshold crossings; no external notification service is introduced.

## Non-destructive rollback

Pause engineering workflows and preview traffic; let active leases finish or expire naturally. Check `active_leases = 0`; no forced deletion is needed.

```sql
BEGIN;
SET LOCAL lock_timeout = '5s';
SELECT scanner_security.deactivate_capacity_v1();
-- COMMIT only if status is INACTIVE_LEGACY_RESTORED; otherwise ROLLBACK.
COMMIT;
```

Rollback refuses an active lease boundary, sets the control plane inactive and restores the original service-role lease/counter/cache grants and legacy admission behaviour. New RPCs stop admitting work, so upgraded engineering cannot silently fall back. The old legacy cost limits are restored only as the explicit emergency rollback behaviour. All new billing windows, principals, usage, debit logs, alerts and blockchain evidence remain intact. Do not drop tables, revert the material-target archive, delete evidence or reset billing counters.

Verify the inactive state, restored legacy grants, preserved accounting row counts/digests and unchanged production deployment. Re-activation requires the full review and quiescence gates again.

The restored legacy call counters do not automatically incorporate provider-weighted charges made while the new mode was active. Keep provider traffic paused after rollback until actual remaining account capacity and the proposed legacy reopening limits are reviewed. Restoring old SQL interfaces is not proof of equivalent remaining spending protection.

## Non-daily service authorization and verified provider renewal

The original short launch-day expiry is a temporary operational horizon, not a provider billing boundary. Service identity validity and provider entitlement are separate controls. Routine renewal must preserve credential hashes, exact source/run/project/branch scopes, release approvals, production reserves, engineering allocations, method prices, throughput and all accumulated usage.

The reviewed longer-lived proposal is service authorization through 30 December 2026 00:00 UTC (under thirty days from review). Helius's verified native cycle is displayed as 8 November–8 December 2026; the existing row is explicitly a temporary operating envelope, not an asserted exact billing period. A conservative same-cycle operating horizon of 7 December 00:00 UTC is before the earliest possible civil-time 8 December boundary. This extension would retain the same row, baseline and every charge. Alchemy's actual verified boundary remains 1 December 00:00 UTC. No new-cycle allowance or zero usage is assumed.

**Not applied:** automatic approval review rejected those longer-term authorization dates because explicit owner approval of the exact targets, duration and scope is required. The existing launch-day authorizations remain in force. Do not retry through another credential or tool. Owner approval must identify the two existing server-principal expiry changes and the same Helius operating-envelope extension; it does not authorize production promotion or additional paid commitments.

`scripts/security/plan-capacity-renewal.py` reads reviewed nonsecret metadata from stdin and emits an advisory plan. It has no network, credential access, SQL execution or scheduler. Modes distinguish same-period validation, an explicitly proven temporary-envelope extension within the same native cycle, and an actual new billing period. Missing native evidence, scope changes, unexplained external consumption, allocation changes and guessed zero resets fail review.

A real billing rollover requires an authenticated native period/usage observation and a distinct nonoverlapping window preserving old usage and sliding rate receipts. The internal status script is not provider-native entitlement telemetry. A supported unattended billing adapter has not been installed; do not claim otherwise. This procedure removes unnecessary daily owner renewal once the finite authorization proposal is approved, but provider verification is still required at real billing boundaries. Missing or changed provider evidence continues to fail closed, with no legacy or alternative-key fallback.
