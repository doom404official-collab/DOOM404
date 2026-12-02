# Isolated scheduler candidate — NOT DEPLOYED

These files are engineering prototypes, not live migrations or an activation instruction. Nothing is imported by a deployed route. pg_cron/pg_net remain uninstalled and no Edge Function exists in the authorized Vault project as of the read-only2December2026 inspection.

## Architecture and credential boundaries

Cron must first commit a due permit in a private durable ledger. An issuer then reads a dedicated seal key from a fixed-name Vault entry and generates an encrypt-then-MAC,60-second, exact-audience/exact-runtime ticket. pg_net may carry only this ciphertext envelope, with no worker, preview, Vault key, database key or reusable bearer authorization header. The relay authenticates/decrypts and atomically accepts the existing permit once. A replay, including ciphertext forwarded by a redirect, cannot issue a fresh permit or choose another destination. **Ciphertext remains a short-lived replayable invocation artifact until accepted**; it is not claimed to prevent network forwarding itself. The old credential-bearing pg_net design is rejected.

`seal.sql` exposes ONLY a revoked, private fixture issuer for cross-implementation tests. A hosted fixed-name Vault issuer, pg_net queue ACL hardening, cron installation, service adapter and deployment wrapper are not implemented or approved here. Do not deploy the fixture issuer or pass secret parameters to an operator SQL console.

The relay's outward fetch uses exact HTTPS target, redirect:manual, identity preflight, bounded streaming JSON, no retry and a70-second operation deadline. Worker credential is loaded only after preflight. Claim/finalization each have5-second bounds; authenticated ingress body/key/accept are separately bounded. No HTTP200 is treated as verified recovery: BATCH_RETURNED_UNRECONCILED is explicit.401/403/503, unexpected results, uncertainty and capacity429 stop further dispatch via the durable control. TLS uses the platform's standard verified HTTPS stack; actual hosted certificate/DNS/Edge transport and TLS database connection remain NOT VERIFIED, and certificate bypass options are prohibited.

`vault.mjs` accepts only an existing authorized server-side parameterized query adapter and fixed worker/preview names. It never logs secrets. Live metadata: anon/authenticated lack vault schema usage and decrypted SELECT; existing service_role has access; Vault secret count0. No actual secret was retrieved, copied or provisioned. Hosted provisioning must use owner-controlled secure interfaces and retain existing worker/preview scopes/expiries. The new relay seal key would authorize only these one-use engineering permits, never provider calls directly. Its provisioning requires a separately reviewed secure setup step.

## Admission and single-scheduler boundary

The relay posts only{} to the already admitted worker endpoint, adds no capacity-lane selection and does not call a provider directly. Existing worker authentication, engineering principal binding, provider debit-before-dispatch, spending limits, production reserves and investigation claims remain authoritative. Source code inspection and isolated request assertions establish this path; actual hosted admission/accounting through this relay remain NOT VERIFIED.

The private control defaults disabled/source none and refuses missing GitHub-disable verification, expired authorization, an active/uncertain permit or a tick within five minutes. Twelve simultaneous SQL claimants produce one lease. Tickets bind to its id/owner. Expired uncertainty disables rather than retries. A dispatch marker is committed and rechecks the kill switch before the request. Do not infer actual dispatch from the marker; it conservatively reserves a potentially uncertain operation.

**Important deployment prerequisite:** the existing GitHub workflow does not consult this new candidate control. SQL source exclusion alone cannot prevent a legacy GitHub invocation. Before hosted activation, independently disable the GitHub variable/workflow, verify no in-flight run, review older enabled scheduled workflows, and qualify a common worker-side source gate or equivalent hard exclusion on the exact approved preview. Do not activate Supabase while GitHub remains enabled. Do not alter unrelated old previews.

## Isolation tests and rollback

Run `node --test tests/scheduler-relay.test.mjs tests/scheduler-vault.test.mjs` from application root (33checks). Run `node qualification/scheduler/qualify-postgres.mjs <isolated-loopback-url>` only against127.0.0.1:55439/postgres; the script creates and removes its own database. Local fixture password is not a credential for any hosted system. External test tooling used embedded-postgres19.0.0-beta.20; server reports19.0. Exact Supabase PostgreSQL/extension compatibility is not certified by this test.

49 isolated PostgreSQL checks PASS:12 concurrent claims, duplicate/stale rejection, cadence, expiry, source exclusion, public-role denial, conservative disable/rollback and retained attempts, pgcrypto-to-WebCrypto envelope compatibility, tamper/audience/destination/expiry rejection, and end-to-end ticket acceptance/replay rejection with two simulated target requests and zero actual provider requests. pgcrypto was installed only in the disposable local database. pg_cron and pg_net were not installed there or live. Earlier environment startup failures (rootless apt permission and Unix socket path) and an intermediate duplicate local variable syntax failure are preserved in the workstream report; they were not hosted qualification failures.

Rollback: disable the candidate control and cron first; verify no new permits; let admitted worker/investigation leases finish or expire; retain attempts, encrypted ticket metadata, debits, cursors and evidence. Never automatically re-enable GitHub while a Supabase permit is active or uncertain. No rollback deletes accounting/evidence. Hosted rollback and exact common-source gate remain prerequisites, not PASS claims.

## Activation status

NOT READY FOR HOSTED ACTIVATION APPROVAL. Remaining: fixed-name Vault issuer + least-privilege grants, deployed authenticated wrapper and existing allowance verification, actual pg_net/cron ACL and delivery tests, exact TLS transport, common-source exclusion with current GitHub, provider debit/evidence correlation and safe hosted rollback. No activation requested in this checkpoint.
