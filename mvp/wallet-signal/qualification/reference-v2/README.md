# Isolated V2 offline qualification

This directory is outside the retail execution path. It has no live provider
transport and makes no claims of hosted admission, provider entitlement, blind
accuracy, account layout verification, creator identity or scoring coverage.

`prepareFrozenFrame` accepts only four independently hash-verified original
operation files. It handles their actual one-operation-array format and retains
the exact file digest. `prepareFrame` remains a synthetic fixture helper: a
caller-provided matching hash establishes integrity only, not approved lineage.
Prepared frames are deeply frozen and branded; forged/cloned frame objects fail.

`replayPages` preserves exact raw UTF-8 strings, validates request/filter/cursor,
owner and declared size bindings, rejects duplicate accounts and repeated cursors,
and records each observation slot. Zero-length slices cannot establish actual
account layout or mint validity. Exhaustion never establishes a consistent
historical snapshot or qualifies selection.

`continuation.mjs` stores private local artifacts with 0600 files and 0700
folders, fsync and atomic replacement. An exclusive per-frame filesystem lock
coordinates clients sharing one trusted local filesystem. The private root must
already exist as a real directory (not a symbolic link), with its creation
durability established by the operator. Immutable attempt
markers precede any admission attempt; continuation derives its request from
persisted verified pages, never caller-provided cursor state. Two attempts and
40 planned CU/TCU are cumulative, including unsuccessful attempts. A denied,
failed, invalid, pending or ambiguous attempt prevents continuation and retries.
Crash locks are never reclaimed automatically. This is not a distributed hosted
reservation service; hosted use remains unimplemented and unauthorized.

`admission.mjs` is a no-network probe of the actual engineering quota store,
request classifier and provider guard. Fixture quota responses are simulated.
`postgres.mjs` separately exercises real capacity SQL in disposable PostgreSQL17
only; its local synthetic 20/20 registration is not provider verification or a
hosted registration. CI also runs existing security/PostgreSQL, full build and
five browser suites. No provider secrets are supplied.

`reservation.sql` and `reservation-postgres.mjs` add a disposable database proof
of immutable original frame/filter mapping, engineering principal and lease
checks, atomic reservation plus the existing debit in one transaction, unique
frame/page/debit constraints, concurrent clients, persisted response hashes,
cursor continuation, failed/ambiguous no-retry and serialized disable. Their
functions and tables exist only in the local CI fixture namespace. The generic
completion fixture accepts caller bytes to test validation; it does not prove
provider provenance and MUST NOT be exposed or installed as a hosted endpoint.
A hosted successor must capture bytes inside the admitted server transport.

`transport-postgres.mjs` connects the actual provider guard's sole debit call to
SQL reservation plus the existing capacity debit in one committed transaction.
An independent observer checks persistence before immutable local fixture
transport. Bounded raw capture precedes native parsing, so HTTP200 RPC failure
bytes are preserved. Success, ambiguous delivery and oversized-stream cancellation
are exercised with ambient network fetch forbidden. This is an executable offline
integration proof, not a live adapter or authorized hosted endpoint.

`proposed-method-registration.sql` is reviewable minimum configuration only.
The capacity proof executes it against renamed disposable tables; it has never
been applied to hosted infrastructure and is not an activation request.

The original five failed operations and 100 CU accounting remain unchanged.
Successor artifacts must use separate lineage and must never rewrite originals.

## Remaining hosted prerequisites

- Current account entitlement and explicit throughput weight confirmation.
- Authorized minimum method registration after exact offline CI qualification.
- Hosted atomic reference-attempt reservation and dispatch integration review.
- Exact owner approval for the bounded live test: at most two requests, 40 CU,
  32 accounts/page, 64 KiB/page, no retry.
- Preserve the original scheduler endpoint review rejection; obtain the permitted
  exact approval before revisiting that endpoint. No alternate deployment bypass.

No production promotion or scheduler activation is authorized.

## Disabled controlled transport candidate

`server-transport.mjs` extends only the existing engineering reference endpoint;
normal scanner observations/scoring are unchanged. `reference=form-v2` provides
fixed same-origin download forms. `reference=download-v2` accepts no operations,
frame hash, cursor, raw bytes or URL. Page2 additionally requires explicit
`continuation=1`; no loop/reload advances automatically. Absent deployment flag
`GLITCH_REFERENCE_V2_ENABLED=1` returns404. Production identities cannot enable it.

The private hosted engineering quota store supplies plan/reserve/complete through
its existing credential-bound quota transport. Production stores gain no methods.
The transport requires the already-owned installed provider guard (no native or
arbitrary provider fetch, and no nested guard/double debit). Its sole debit calls
an atomic request-matching reservation plus the existing provider debit. Native
bytes are captured inside that path, hashed independently by PostgreSQL and kept
as bytea (including invalid UTF8 and bounded incomplete prefixes). Unknown delivery
or persistence is never automatically retried. Provider capture has a25-second
bound, leaving time for the existing finite control/finalization RPCs.

`proposed-hosted-reservations.sql` is NOT installed/authorized. It creates a private
namespace with one exact original Token2022 frame2 and a permanent total2-call/
40-CU bound, disabled with expiry negative-infinity by default. Enabling SQL,
changing the deployment flag, registering the provider method and rebinding a
qualified successor each require their applicable exact owner authorization.
No activation SQL, scheduler endpoint, credentials or paid allocations are changed.

`server-transport-postgres.mjs` qualifies the actual hosted-shaped store/admission/
owned-guard chain against renamed disposable PostgreSQL fixtures. It uses immutable
local responses only. Unit tests cover route/input/CSP boundaries; the proof never
establishes provider response compatibility, a historical snapshot, mint validity,
creator identity, scoring coverage or blind accuracy. Original five failures remain
separate and cannot be retried or rewritten by this successor.

The same-origin header is a browser CSRF boundary, not authentication. Hosted
activation also requires independently verified existing Vercel preview access
protection and existing engineering principal binding; neither is created or
weakened by this change. No share/session bypass token is embedded in either form.
