# Bounded GitHub qualification management — separate offline proposal

This proposal adds a narrow SQL administration path during a **fresh, disabled** scheduler setup. It is separate from both existing disabled installers; their files and hashes remain unchanged. There is no automatic fallback, hosted application, endpoint deployment, provider execution or activation authorization.

The installer requires an existing authenticated non-superuser session with CREATEROLE, ownership of the current database and authority to grant CREATE on public. Before changing roles, it captures that session's role OID/name and database OID/name/owner. The same facts are checked again before being stored in a private immutable row. On the separately verified target, the intended actor is postgres; a future authorization must name that exact actor and database identity. An input parameter cannot choose a different administrator.

The disposable installer role is removed before commit. The surviving owner remains NOLOGIN, NOINHERIT, NOSUPERUSER, NOCREATEROLE, NOCREATEDB, NOREPLICATION and NOBYPASSRLS, with zero role memberships and no temporary database/public CREATE grant. Setup uses a catalog-first search path with explicit pg_catalog references. Runtime functions retain an empty search path and explicitly qualify catalog relations, casts and local built-in data types, including protection against temporary catalog/type lookalikes.

## Rights and operations

Only the captured authenticated database session receives EXECUTE on these four SECURITY DEFINER functions. Every invocation rechecks SESSION_USER identity and current database ownership before locking control state. An inherited role, SET ROLE, renamed/recreated actor, different database identity or superuser session does not substitute for the captured actor. The ordinary installer receives no private-table access or owner membership.

| SQL function | Inputs | Bounded action |
|---|---|---|
| `public.scanner_github_qualification_provision_v1` | Raw policy text; expected SHA-256 | Validate and derive an immutable, disabled policy and lifecycle record |
| `public.scanner_github_qualification_enable_v1` | Policy UUID; exact policy hash; expected control revision | Enable that fresh policy once, using compare-and-set and existing-work exclusion |
| `public.scanner_github_qualification_disable_v1` | None | Disable new source/policy entries, advance the revision and retain disable tombstones |
| `public.scanner_github_qualification_status_v1` | None | Return bounded control, policy and in-flight/uncertainty metadata |

PUBLIC, anon, authenticated and service_role receive no management EXECUTE. The existing three worker boolean RPC grants remain unchanged. One additional service_role-only boolean RPC, `public.scanner_historical_scheduler_bind_github_admission_v1(uuid,text,uuid,uuid,uuid)`, binds policy UUID, run ID, worker UUID, worker-owner UUID and admission-lease UUID. The captured administrator, PUBLIC, anon and authenticated receive no EXECUTE on this binder. This grant permits only bounded metadata binding and provides no provider execution permission. These management functions are intended for the bound SQL session; an HTTP service_role/JWT role does not change PostgreSQL's SESSION_USER into the captured administrator. No function accepts arbitrary SQL, changes an owner or credential, dispatches a URL, creates an endpoint or extends provider limits.

## Exact policy binding

Provision accepts at most 4,096 UTF-8 bytes and recomputes SHA-256 over those exact bytes. It parses JSON before JSONB and rejects duplicate, missing or extra keys. All thirteen fields are required:

`schemaVersion`, `authorizationId`, `candidateSha`, `deploymentId`, `targetUrl`, `projectId`, `branch`, `mints`, `notBeforeUTC`, `expiresUTC`, `maxTicks`, `minimumIntervalSeconds`, `maxRequestsPerTick`.

Types and values are validated before policy columns are derived: schema 1; lowercase UUID and candidate SHA; protected preview URL shape; fixed scanner project and integration branch; one or two unique mint-format strings; one or two ticks; 300-second interval; eighteen requests per tick; and a positive window of at most thirty minutes. SQL accepts canonical UTC timestamps with optional millisecond precision. The window must remain inside the originally captured control expiry and the current control expiry. No management function extends either ceiling.

The raw hash, runtime/deployment binding, ordered cohort hash, mints, window and maximum tick count come from that single validated manifest. There are no independent arguments that could pair a one-tick manifest hash with a two-tick database row. Mint-format validation is not origin/accuracy qualification; cohort selection and exact execution authorization remain separate review inputs. The raw manifest must be sealed after the actual protected runtime/deployment identity is known. This SQL does not require a policy environment variable in the application.

## Lifecycle and stopping

Provision never enables a policy. Enable requires the exact current revision, a currently valid window, a disabled common control row, no other enabled policy, no active/uncertain permits, and no relay-attempt records. This is an independent GitHub-only proposal: any relay attempt is outside its qualified path and blocks new provision/enable, including completed records with uncertain dispatch results. Management never deletes or reconciles that history.

Once activated or disabled, a policy cannot be enabled again, even if it used no ticks. Critical policy fields, raw manifest, original timestamps and used counters cannot be replaced or reset through these functions. Four exact ALWAYS triggers enforce actor binding, lifecycle, policy identity/counters and immutable invocation/admission identity. Unknown grants, disabled/conditional replacement triggers and unsafe inherited privileges fail installation before commit.

Disable is available with pending or uncertain work. It turns off new entry, preserves the selected source and all permits, attempts, counts and records, and marks every existing policy disabled without replacing an earlier tombstone. An already admitted bounded pass may finish; disable is not an instantaneous network-abort claim. Status reports in-flight and uncertain work, includes a blocking-relay count and limits its policy metadata list to twenty entries with an explicit truncation flag. It also returns at most twenty invocation records joining policy/run/worker UUIDs to their admission-lease UUID and worker terminal state, with total/bound/unbound counts and a separate truncation flag. It omits raw policy text, mint addresses, target URLs and worker-owner tokens.

A new policy after a stop needs a fresh UUID and separately reviewed manifest. Unknown or uncertain prior work remains a blocker; no automatic retry, counter refund, source handoff or authorization rollover is implemented.

## Durable admission accounting

After the separate admission service confirms a lease, and before candidate selection or provider work, the worker must call `scanner_historical_scheduler_bind_github_admission_v1` with its private held-permit context. Only strict boolean true permits the worker to continue. A rejected, missing or uncertain bind response must stop before provider work; it does not authorize a new admission request or refund/reuse a consumed authorization.

The binder verifies the exact approved policy/run/worker invocation and currently held GitHub permit owner, ADMITTED outcome, incomplete state and unexpired permit. It serializes with worker entry/finish/disable, records the first lease UUID and binding time atomically, and rejects replacement or reuse of that UUID by another invocation. The same binding may return true while its permit remains held; it never changes the original time. Finishing the permit retains the immutable audit link. Disabled control does not revoke an already admitted bounded pass, so the binder retains that same drain behavior.

No cross-schema read or foreign key is added to an admission ledger. The UUID is metadata from the separately confirmed admission response, not an independently verified proof of admission. Unbound invocations remain visible for reconciliation. A committed binding survives a lost HTTP response; cancellation or rollback before commit leaves the invocation unbound and provider work must stop. The SQL qualifier proves those transaction and identity properties; source-side stop-before-provider checks are qualified separately.

## Qualification boundary

The current standalone qualification passes 176 focused PostgreSQL 17.12 checks. The standalone qualifier runs only against an isolated loopback PostgreSQL fixture (`127.0.0.1`, port 55449 or 55479, database postgres). It authenticates the installer through a separate non-superuser login. Synthetic local fixtures exercise ownership drift, hostile search paths, temporary-catalog shadowing, inherited callers, exact raw-policy derivation, concurrent enable, immutable records, pending/uncertain work, stop-with-drain behavior, canceled/rolled-back binding, concurrent unique lease binding, immutable accounting links, and same-binding replay after a lost response. The management API itself never clears those records.

The initial install remains disabled, source none, with no policies, permits, invocations or provider requests. Passing local qualification does not authorize hosted role provisioning, new SQL rights, policy insertion, activation, principal binding, deployment or production promotion. Supabase execution-channel/role-hook compatibility and effective hosted privileges require exact future review. Existing endpoint rejections and prior V3 authorization boundaries remain binding.
