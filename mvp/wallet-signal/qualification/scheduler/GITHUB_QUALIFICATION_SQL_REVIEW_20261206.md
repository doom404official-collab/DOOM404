# Bounded GitHub qualification SQL

The new policy entry atomically joins the existing v2 worker permit to one reviewed GitHub qualification policy. It limits a policy to two ticks, at least 300 seconds apart, within a window of at most 30 minutes, and binds each tick to the exact runtime, deployment, policy hash, ordered cohort hash, GitHub run ID and run attempt 1. Policies contain one or two frozen mints. The install inserts no policies and enables no execution.

The public boolean RPC is:

`scanner_historical_scheduler_enter_github_qualification_v1(p_policy uuid, p_policy_sha256 text, p_run_id text, p_run_attempt integer, p_runtime_sha text, p_deployment text, p_worker_id uuid, p_worker_owner uuid, p_cohort_sha256 text)`

The last parameter independently binds the runtime's ordered cohort to the stored policy. Both sides hash UTF-8 `JSON.stringify(mints)` in the same order; PostgreSQL verifies the stored hash using built-in SHA-256 over `array_to_json(mints)`. No extension is required. The policy hash must bind the complete reviewed manifest, including its UUID, cohort and exact execution bounds. The private authorization row must be inserted only from separately reviewed exact authorization.

The entry locks the common control row before the policy row, then invokes existing `enter_worker('github', ...)`. Its invocation row and used tick counter commit with the permit. A reused `(policy, run_id)`, run attempt other than 1, reused permit UUID, active/uncertain work, wrong binding, expired window or early cadence returns false without consuming another tick. The final allowed entry disables the policy row immediately while its admitted permit finishes normally. Any downstream failure still consumes that invocation; existing v2 uncertain completion retains the permit and disables the common source. No automatic retry or refund exists.

Runtime worker authentication remains ahead of entry. Existing scanner admission, per-token shared claim, provider guard/debit and reserves must remain inside the admitted operation. The manifest's 18-request bound and provider method/parameter checks are enforced in runtime code; this SQL does not replace provider accounting. Selection must inspect only the frozen manifest mints and use existing continuation eligibility and CAS claims.

| SQL artifact | SHA-256 |
|---|---|
| github-qualification.sql | 6bb7c4b7304eff28d49e9b3bf1663040aa43f2dffde104270bbd344e98279711 |
| github-qualification-disabled-install.sql | d446233775486d4a9751e67d06fda77dc48dfd5291ab473f2a7f655ef622c338 |

The layered file requires an existing v2 installation owned by one reviewed NOLOGIN, NOINHERIT, NOSUPERUSER, NOBYPASSRLS, NOCREATEROLE, NOCREATEDB and NOREPLICATION role. It checks effective untrusted membership/ACL exposure and grants only the new public boolean RPC to existing service_role. Private schema, policies, invocation records and worker permits remain inaccessible to anon, authenticated and service_role directly.

The full disabled proposal preserves the original control/v2/RPC definitions and wraps them with collision checks, one transaction, short lock/statement limits, a fresh dedicated owner, effective ACL assertions and revocation of temporary ownership-transfer membership/CREATE grants. It asserts disabled source none, revision 1, no attempts, no permits and no authorization rows before commit. It creates no endpoint, relay ingress, secret, extension or Cron job and alters no existing principal, qualification ticket, provider ledger or production object.

The current full proposal explicitly rejects a non-superuser DDL actor. PostgreSQL 17 automatically grants a non-superuser CREATEROLE creator an ADMIN membership in the new role through the bootstrap superuser; the creator cannot remove that bootstrap grant. This conflicts with the proposal's strict zero-membership final assertion. The proposal therefore fails before creating anything under that actor. This is an installation limitation, not a request for elevated credentials or a reason to change platform permissions. An alternative narrowly reviewed existing-owner or native administrator-membership policy would require separate review and qualification. No existing qualification-only role was reused or expanded. [PostgreSQL 17 documents this role-creation behavior](https://www.postgresql.org/docs/17/role-attributes.html).

New focused qualification passed on local PostgreSQL 17.12:

- 59 policy-specific checks, including eight concurrent entrants, ninth-parameter cohort binding, limits, cadence, expiry, one-use run IDs, inherited ACL rejection and retained uncertainty.
- 47 atomic disabled-install checks, including hostile default ACLs, collision rollback, preservation of an existing qualification ticket, non-superuser rejection, exact owner/ACL/state and empty ledgers.

The original 4,433 regression, 74 ticket SQL, 48 source-gate and 19 shared-investigation results were preserved without rerun. Fixtures use synthetic policies and explicit local clock aging. They prove neither hosted compatibility nor a real automatic trigger/provider-evidence accumulation.

## Separate qualified non-superuser installation proposal

`github-qualification-disabled-install-nonsuperuser.sql`, SHA-256
`ecc8378df10cb71d62dbb964ff9f998fba9db326f745ab6ca90a7d4b510262f0`,
preserves the strict proposal and supplies a separately qualified installation
path for an already legitimate non-superuser CREATEROLE database owner with
public-schema CREATE grant authority. It creates a fresh disposable NOLOGIN
CREATEROLE installer, creates the final strict owner through it, and authors all
durable objects and ACLs directly as that final owner. Dropping the fresh empty
installer removes its incoming/outgoing bootstrap memberships by normal role
lifecycle. No bootstrap grantor is impersonated, catalog altered, existing role
expanded or final security assertion relaxed.

Eighty-five isolated PostgreSQL 17.12 checks passed through an actual LOGIN
NOSUPERUSER session. They cover strict final attributes, zero owner memberships,
absence of the temporary role, revoked temporary CREATE, preserved qualification
ticket, effective/default/inherited ACL rejection and complete rollback even
after the disposable role is dropped. The installing actor cannot SET ROLE,
ALTER the final owner or read its private tables after commit. The test harness
rejects pre-existing reserved roles before claiming fixture ownership and never
deletes those collision roles during cleanup.

The original strict installer remains byte-identical and still rejects a
non-superuser. There is no automatic fallback between proposals. The applicable
exact proposal, legitimate actor and current collision/permission conditions
must be reviewed before any separately authorized hosted installation. No hosted
DDL or permission change is performed by this qualification.

For a failed installation transaction, roll back the entire transaction. After a committed setup, a non-destructive rollback first disables the common source and any authorization policy, then drains or reconciles existing permits. Preserve the schema, policy use counts, invocations, permits, cursors, evidence and provider debits. Never delete records, reset counters or automatically enable another source. Any hosted install, owner provisioning, policy insertion, flag enablement, protected deployment, principal binding, provider execution, operational activation or production promotion still needs its exact authorization.
