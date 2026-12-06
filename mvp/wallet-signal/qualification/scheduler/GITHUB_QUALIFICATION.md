# Bounded qualification of the existing GitHub worker path

OFFLINE SOURCE ONLY. No deployment, principal rebinding, hosted SQL, scheduler
activation, workflow dispatch, provider request or Cron operation is authorized
by these files. The rejected Supabase endpoint is not deployed, recreated or
called. Its rejection remains binding. This mechanism uses the pre-existing
GitHub HTTPS invocation of `/api/token-investigation`, its existing worker token,
and the existing engineering admission/provider debit path.

The frozen 55a application lacks durable v2 worker integration. The reviewed
70816 source tree includes it; this package completes the bounded GitHub caller
and cohort integration. A separately qualified protected successor must contain
this source. A policy cannot be sealed until its actual commit, deployment and
URL exist. All such fields in the template and the workflow's literal policy
hash remain UNSET, so the new job fails before credentials or network use.

## Boundaries implemented

Both `SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED=1` and
`SCANNER_GITHUB_QUALIFICATION_ENABLED=1` are mandatory in the protected runtime
for this qualification. The runtime parses a separately reviewed policy, verifies
its exact current commit/deployment/project/branch/URL, a maximum 30-minute
window, one or two cohort members, 18 logical requests per tick, at least 300
seconds between entries, and one or two ticks. An absent/0 qualification flag
preserves the prior source behavior; it is not an accepted activation setting.

The durable entry RPC binds the exact policy hash, runtime identity and ordered
cohort hash. It consumes a unique `(policy, GitHub run ID)` before worker work.
Run attempt 2, duplicate labels, an exhausted policy, early/expired requests,
other scheduler sources and active/uncertain permits are rejected. A new run ID
cannot exceed the policy's total tick cap. The same control-row lock governs
source selection, worker entry and finalization. Existing per-token CAS claims,
continuation cooldowns/pass/stall/cycle ceilings and provider admission remain
authoritative. No failure refunds consumed authorization.

After existing scanner admission succeeds, the qualified path persists its
policy/run/held-worker to admission-lease UUID link before selecting any token
or calling a provider. Only the fixed metadata-binding RPC is available to that
private permit closure. False, missing or uncertain binding stops before work;
repeated local requests join the same result without retry. The managed schema
keeps the binding unique and immutable and exposes bounded administrator audit
metadata, so a failed/lost HTTP receipt does not lose the paid-operation link.
The UUID is attested by the admitted application context; actual ledger,
principal, runtime, debit and native-result reconciliation remains required.

The existing authenticated caller carries the exact reviewed policy bytes in a
canonical base64 header. The runtime accepts at most 4,096 decoded bytes, rejects
invalid UTF-8/BOM/noncanonical encoding, and verifies the separate raw-byte hash.
Its actual deployment identity must match that policy; the immutable database
policy/hash remains execution authority. An unapproved caller policy is denied
before admission or provider work. No raw policy is required in Vercel runtime
environment variables: that would make the policy's own deployment ID depend on
an environment snapshot created before the ID was known. Existing flags and
credentials remain unchanged. The raw policy belongs in the separately reviewed
GitHub configuration secret `SCANNER_GITHUB_QUALIFICATION_POLICY`, so runner
environment logs do not publish the private cohort. The client validates the
returned mint internally but emits only allowlisted non-cohort receipt fields.
This source provisions no configuration secret. [Vercel environment updates apply to new
deployments](https://vercel.com/docs/environment-variables/managing-environment-variables).

GitHub run headers are audit labels authenticated by the existing worker token;
they are not GitHub OIDC attestation. The client additionally verifies repository,
default-branch workflow reference, event and run attempt. Database bounds remain
effective even if a holder of the existing worker token changes those labels.

The qualified worker selects only the private frozen cohort, without a global
fallback. It rechecks continuation eligibility after its second read and before
expiry/claim. Exhaustion, changed eligibility, a cycle or a stall is not reset.
The profile permits only the seven actual investigation RPC methods; indexed
full pages are capped at 12 results and signatures-only pages at 100. The same
existing provider guard prices and durably debits each request before transport.

The pre-admission source RPC uses the quota store's established native database
transport pattern, restricted here to the exact project and fixed control RPCs.
The prior default global fetch was intercepted by the provider guard before a
lease existed and could not enter the source gate. A focused test now exercises
this order with the real installed guard and proves provider IO remains blocked.

## Trigger and identity integration

The existing workflow contains an additional inactive bounded job. Its gate
requires `SCANNER_GITHUB_QUALIFICATION_TRIGGER_ENABLED=1`, while the old trigger
variable stays 0. All older jobs are excluded in this mode. The new job embeds
the reviewed Python client and exposes credentials to no checkout or third-party
action. TLS certificate verification, redirect rejection, exact preflight identity,
70-second total deadline, bounded JSON and one POST with no retry are retained.

A manual event requires a separately sealed one-tick policy and is not automatic
recovery evidence. A scheduled event requires a separately sealed two-tick
policy. The proposed bounded automatic window contains only two scheduled slots;
GitHub scheduling delay or cadence rejection can reduce completed passes and
must not cause replacement dispatches or a rerun. Broad recurring operation is
outside this proposal. The owner must disable the bounded trigger afterwards;
database consumption/expiry prevents additional qualified provider work meanwhile.

## Installation and acceptance dependencies

`github-qualification.sql` is a transactional layer for an already reviewed v2
owner/schema. `github-qualification-disabled-install.sql` is an exact disabled
full dependency proposal for an absent namespace. Both install no policy row,
credential, endpoint, extension or Cron job. The original full proposal requires
legitimate superuser DDL and fails before mutation otherwise; its exact bytes
and negative non-superuser qualification are preserved.

The separate `github-qualification-disabled-install-nonsuperuser.sql` proposal
supports a legitimately authorized non-superuser CREATEROLE database owner with
CREATE grant authority on public. A fresh disposable NOLOGIN installer creates
the final owner and is dropped before commit. PostgreSQL removes that disposable
role's memberships; the final strict NOLOGIN owner has zero incoming/outgoing
memberships and no remaining database/public CREATE. Durable objects and ACLs
are created directly by the final owner. No existing role is expanded, bootstrap
grantor impersonated, catalog edited or security assertion weakened. Eighty-five
isolated PostgreSQL checks passed using an actual non-superuser login, including
hostile defaults, inherited ACLs and complete early/late rollback. This is a
separate exact proposal, never an automatic fallback or hosted-install claim.

Before execution approval, independently review hosted collision/default/inherited
ACL metadata and exact owner provisioning, preserve affected-object snapshots,
qualify the disabled install and rollback, qualify the protected successor,
authorize its exact engineering principal binding, seal the policy in runtime,
database and workflow, and verify current prices/entitlements/reserves and private
cohort baseline. Each mutation requires its existing applicable authorization;
this offline package grants none.

This newer qualification profile requires the separately reviewed managed
installer containing `scanner_historical_scheduler_bind_github_admission_v1`.
Earlier strict/disabled-only installers remain qualified within their original
scope; they do not supply this binding RPC. A missing binding function fails
closed before provider work. No hosted installation is performed here.

The private proposal supplies source-derived method budgets and exact cohort
inputs; the public template intentionally contains none. Preserved initial full
report bounds (950 Helius credits and 9,500 Alchemy CU) are separate from this
18-request investigation profile and do not authorize either operation.

An HTTP success is not recovery. Acceptance must join each automatic run/policy
and durable worker permit to one admitted investigation, native responses,
provider debit/method accounting, persisted cursor/evidence and a later separate
user consuming that evidence. A second automatic pass must show supported
progress or truthful exhaustion/unavailability. Cursor movement alone never
proves economic evidence or increased accuracy/coverage.

Disable first, inventory existing runs, preserve all attempts/permits/debits and
evidence, then reconcile uncertain work. A 429/503 or other failed worker result
conservatively retains an uncertain permit and disables the source. No automatic
release, failed-tick retry, source substitution, authorization reuse or deletion
of evidence is supplied. The original 16-case history and failures remain intact.
