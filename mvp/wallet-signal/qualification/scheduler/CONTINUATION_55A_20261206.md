# Offline scheduler continuation against qualified 55a

Application baseline remains 55a126112afdc46453839f96e52381505f2d1840, tree 908a9da2b5ed42a3b6e45987d097de23dfb6213c, deployment dpl_4nmAAqr4e73kcZLGXFACVhbFPKpL. No application runtime file, hosted setting, credential, endpoint or Cron job changed. Original RESULTS.json and historical failures remain intact.

relay.mjs and issuer.sql now agree on the qualified nhobtvzw8 preview, exact commit and deployment. Prior destination and prior identity are rejected before worker credential loading. Focused relay/Vault/hosted-handler/current-gate tests:55 passed. Aligned SQL issuer and ticket interoperability:74 checks passed on isolated PostgreSQL17.12,12 concurrent claimants, zero provider requests. These numbers describe bounded checks, not new product qualification denominators.

## Demonstrated source-gate defect and offline correction

The existing source-gate.sql boolean function is STABLE/read-only. After returning true it holds no durable worker ownership. Repeated requests with the same admitted relay ticket can pass that gate, and a later control change does not identify a GitHub invocation between gate evaluation and ordinary admission. Existing per-token claims remain useful but do not prove exclusive scheduling-source ownership across different tokens.

source-gate-v2.sql implements a durable worker permit under the same control-row lock used by relay claim/dispatch/finalization. A permit persists across transactions. Source selection is disabled-only, revision-CAS and refuses any active or uncertain worker/relay permit. Supabase ticket entry is one-use across completed worker invocations. Uncertain completion disables and retains ownership; expiration never automatically releases it. Worker finish does not clear uncertain outcomes. All tables remain RLS-enabled and revoked from PUBLIC; functions are private/invoker. No hosted grants are supplied or applied.

worker-source-permit.mjs supplies an isolated integration wrapper around the existing authenticated/admitted worker operation. It never calls providers itself. Entry/finalization have five-second deadlines. Exceptions, cancellation and non-success responses quarantine rather than release. Eleven focused wrapper checks passed. Isolated PostgreSQL v2 checks:29 passed, including12 concurrent entries ->one winner,12 concurrent revision switches ->one winner, stale ownership, repeated ticket entry, retained uncertainty, non-destructive disable and untrusted-role rejection.

**Integration remains a prerequisite:** this wrapper is not imported by the deployed route. The current application still uses the v1 boolean gate. Do not enable source control or operational scheduling on that basis. A reviewed adapter/public RPC boundary, exact route integration, candidate qualification and separate authorized deployment are required. No alternative scheduler or rejected endpoint is introduced.

## Disabled hosted preparation

Keep control.enabled=false/source=none, qualified endpoint absent, existing qualification control disabled and operational Cron absent. No secret provisioning occurs. Exact future migration must include reviewed private ownership, inherited/default ACL tests, existing-service-role least privilege, source-gate adapter, explicit rollback and precommit assertions. The v2 private functions alone are not a deployable hosted migration.

Before any authorized activation: written platform Support decision for qualification endpoint; exact source digest729013dabcbbf4ccf0c84883d2adab2a6bdf58c281f5926174c0092300ff3b33 with verify_jwt=true; existing authorized test identity/session; gateway JWT compatibility; reviewed credential lifecycle; source-gated runtime integration; hosted ticket/transport/admission/accounting tests; separately authorized pg_cron/pg_net installation; GitHub disabled and drained; source-switch CAS; operational relay identity; exact bounded provider budget and immediate disable. The owner will submit Support separately. No ticket or approval is claimed.

Rollback disables first, retains worker/relay permits, cursors, evidence and debits, and never automatically enables the other scheduler source. Reconcile uncertain operations explicitly before any source switch. Automatic trigger, two-pass progress, cross-user reuse and simultaneous user/worker/scheduler acceptance remain NOT VERIFIED until genuine authorized hosted execution. Preserve the original16-investigation denominator.
