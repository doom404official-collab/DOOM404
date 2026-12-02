# Autonomous workstreams — continuation of6f67bd5

2December2026. Production promotion remains explicitly unauthorized. No live mutation was performed in this workstream: no schema/extension/cron installation, credential read/provision/rotation, trigger variable, deployment, alias, principal binding, capacity, reserve or spending change.

## A: Secure scheduler

PASS: finalized owner-ready GitHub support escalation in GITHUB_SCHEDULE_SUPPORT_ESCALATION_20261202.md. Not sent. Backend schedule root cause remains unestablished; no additional cron changes.

PASS (isolated only): relay27tests + Vault adapter6tests. Exact HTTPS target/runtime; no redirect forwarding of worker/preview secrets; bounded body/deadline; preflight before worker-secret read; no lane override; distinct idle/batch-unreconciled/authentication/capacity/infrastructure/uncertain outcomes; no retry after uncertain dispatch/finalization. SQL ledger49checks,12parallel claimants→one committed lease; stale/duplicate rejection, cadence, expiry, conservative disable, source exclusion and non-destructive rollback. Tests use PostgreSQL19.0 from embedded-postgres19.0.0-beta.20, not hosted Supabase's native extension runtime. pgcrypto installed only in a disposable local test database; pg_cron/pg_net not installed.

PASS (isolated crypto compatibility): PostgreSQLpgcrypto encrypted authenticated ticket decoded by WebCrypto; tamper, wrong audience/destination/deployment, expiry/future issuance and wrong key rejected. Ticket replay cannot mint or dispatch another permit. Ciphertext may still be forwarded by pg_net redirects: this is disclosed as a scoped replay artifact, not a claim that pg_net itself rejects redirects. Worker/preview/Vault/database credentials never enter that queue. Worker outward relay fetch explicitly rejects301/302/303/307/308.

PASS (live metadata only): anon/authenticated have no vault USAGE/decrypted SELECT; existing service_role has both; Vault contains0secrets. No secret value read. No existing Edge Functions. Available pg_cron1.6.4,pg_net0.20.4,http1.6 are not installed. Additional upstream http1.6 review atd0ca28df6121f10cd3868744d219904c7923c5be found unconditional redirect-following for non-HEAD calls; its allowed curl options do not expose FOLLOWLOCATION/MAXREDIRS. Direct credential-bearing database HTTP is rejected.

BLOCKED before activation: production-quality fixed-name Vault issuer/least-privilege grants, deployed authenticated wrapper, verified existing allowance, pg_net ACL/cron delivery and queue behavior, actual hosted TLS, common worker-source exclusion compatible with the existing GitHub workflow, live admission/debit/evidence correlation and hosted rollback. SQL mode exclusion alone cannot constrain the current legacy GitHub workflow, which does not read this new private control. No activation approval is requested until these prerequisites are qualified. Architecture, test commands and exact gaps are in qualification/scheduler/README.md.

## B: Universal Intelligence

Implemented a universal historical account discovery correction: finalized token-balance metadata now resolves lookup-table account indices as well as static accounts. A historical account that has since closed can become a bounded retrieval target even when current owner inventory is empty. Missing/conflicting owner/mint/program metadata, duplicate balance records, invalid amounts and failed receipts cannot establish the association. Persisted association is past ownership only, never present ownership, beneficial control, sale classification or complete history. No token-specific branch or scoring/coverage change.

PASS:36focused history/auditor checks, including8new cases and all6existing auditor tests. Full smoke regression initial4284/4284PASS before the6Vault tests were added; final build validation recorded separately in RESULTS.json. No live accuracy/recall or100-token completion is inferred from synthetic checks.

NOT VERIFIED: universal creator attribution across the100-case strata;183-labelled-case multi-leg recall; archival acquisition/disposition continuity; unknown closed-account discovery completeness; live cross-attribute agreement; independent blind100-token qualification; final physical Android acceptance; exact-runtime full-report10-second target. Prior shared-account and multi-leg engineering remains intact. This checkpoint does not relabel known replay cases as independent blind samples or replace prior failures.

## Cohort and accounting preservation

Read-only live snapshot2026-12-02T16:40:27.219527Z (22:10:27IST): original16 denominator retained;5distinct attempted,8cumulative attempts,10eligible, maximum provider debit7464 unchanged. Controlled run46878817593 and negative-auth46879300213 retained. No new actual provider calls were made by these workstreams. Alchemy710CU prior uncertain reservations and Helius1-credit residual remain unresolved; no adjustment/reset/refund. Sustained automatic execution, fairness, exact successor independent A-worker-B retrieval and saved-report immutability remain unqualified.

## Failed/limited engineering checks preserved

Local rootless apt installation was denied (no escalation attempted). First embedded PostgreSQL launch could not create a Unix socket in/tmp; isolated TCP-only loopback setup corrected this. A first client in a separate execution context saw ECONNREFUSED; starting/testing in the same isolated process corrected it. An intermediate expanded PostgreSQL test script had a duplicate local variable SyntaxError; corrected before final49checks. None was a hosted worker/provider attempt. Earlier controlled-run failures and accounting uncertainty remain in their original records.

Runtime binding remains7d416b9398255d23b4a34d76b7e69233cc4f017c /dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB. New discovery code is engineering-only and not deployed. Hosted acceptance of this code requires exact-source CI and an explicitly authorized successor preview/binding. Main cron/install/source and production remain untouched.


## Follow-up engineering after b67c03a

Expanded isolated PostgreSQL suite66/66PASS. Added fixed-name Vault issuer with a durable ISSUE_FAILED record if key lookup/enqueue fails; no raw credential headers. Added common-source boolean RPC and an opt-in worker-side gate checked after worker authentication and before provider admission. Active Supabase lease blocks a premature GitHub handover; wrong/missing lease identity cannot select the Supabase source.11new source-gate tests PASS. None is installed/enabled live.

Added an engineering-only manual isolated CI mode to the already registered historical workflow path, without editing any cron line or main. It checks out the exact engineering SHA, uses PostgreSQL17 fixtures, runs build/regression and the66checks, and receives no hosted/provider secrets. A manual CI run, if delivered, is not automatic worker evidence. GitHub push-run query for b67c03a remained empty; that is recorded separately from the schedule blocker and is not a proven common cause.
