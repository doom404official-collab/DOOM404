# Isolated dependency security qualification — 5 December 2026

Source baseline: `51150f0cc10ea2740872e5d3d9558107230e9bba`.
Candidate branch: `engineering/dependency-security-20261205`.
This work does not modify deployed configuration, provider controls, scoring,
intelligence scope, scheduler state or production. Hosted/browser qualification
of this successor remains pending its exact-source workflow.

## Dependency changes

| Dependency | Baseline | Candidate | Reason |
| --- | --- | --- | --- |
| Next.js | 15.5.28 | 15.5.29 | Upstream patch for three November advisories |
| ws through Jayson | 7.5.13 | 7.5.14 | Patch automatic-pong memory exhaustion |
| ws through rpc-websockets | 8.22.0 | 8.23.1 | Patched compatible 8.x release |
| Jayson through web3.js | 4.3.0 | 5.1.0 | Remove vulnerable uuid and stream-json dependencies |
| TOML through Anchor | 3.0.0 | 5.0.1 | Patch recursion, prototype pollution and CPU exhaustion advisories |

Next stays on major 15. Both ws updates preserve their existing major versions.
Jayson and TOML use explicit, parent-scoped overrides; these are transitive major
updates requiring compatibility qualification. Solana web3.js, Pump and Raydium
SDK versions remain unchanged. New transitives require Node >=20; the candidate
is qualified locally on Node 24.22.3 and its CI uses Node 24.

The documented Jayson 5 transport change requires delimiter-framed TCP/TLS
messages. The application uses web3.js's standalone HTTP/browser client and
rpc-websockets, not Jayson TCP/TLS. Focused tests exercise web3 HTTP result/error
handling, distinct generated request IDs, both websocket majors' ping/message
behavior, Anchor-style TOML Buffer configuration and prototype-write rejection.

## Local evidence

- Clean `npm ci --ignore-scripts --no-audit --no-fund`: PASS.
- Existing complete regression run: 4,361 passed, zero failures.
- Four additional dependency compatibility/security tests: PASS, zero failures.
  Added after the full regression glob expanded; exact-source CI will include
  all 4,365 in its full run.
- Optimized production build on Next 15.5.29: PASS.
- Creator evidence persistence diagnostic: `SKIPPED_NOT_OPTED_IN` locally; no
  hosted persistence qualification inferred from the successful build.
- Browser suites and isolated PostgreSQL suites: not executed locally for this
  dependency successor; retained in its dedicated exact-source CI workflow.

Raw before/after audits, npm tree, install/build/test logs and package tarballs
are retained privately, with no secrets supplied or live provider calls made.

## Audit residual and narrow native-path mitigation

The npm audit package-entry count decreases from **16 (8 high, 8 moderate)** to
**5 high, zero moderate**. This does not mean 11 distinct underlying exploits
were fixed: npm includes propagated vulnerable dependency entries.

All five remaining entries derive from the single unpatched
`bigint-buffer <=1.1.5` native `toBigIntLE` buffer-overflow advisory:

- bigint-buffer;
- @solana/buffer-layout-utils;
- @solana/spl-token;
- @pump-fun/pump-swap-sdk;
- @raydium-io/raydium-sdk-v2.

The latest checked upstream buffer-layout-utils 0.3.0 and spl-token 0.4.15 still
retain this dependency. Upstream lists no patched bigint-buffer version. This
candidate does not suppress the audit or downgrade/remove the SDKs to obtain a
clean result.

Reachability inspection: no direct bigint-buffer imports occur in application
code. Its immediate layout wrapper reads fixed-size 8/16/24/32-byte blobs.
The successor now reproducibly replaces the installed Node entry with the exact
upstream pure-JavaScript fallback, as detailed below. Source observations alone
do not qualify a hosted build. No production exploitation claim, audit waiver or
zero-vulnerability claim is made; upstream package findings remain visible.

Anchor's TOML parser is used by its workspace loader for local Anchor.toml;
no application workspace/parser calls were found. web3's Jayson import uses the
standalone browser client, avoiding Jayson stream-parsing transport. No app
Edge-runtime routes or next/image imports were found. These are bounded source
observations, not grounds to omit the available security updates.

## Primary sources checked

- [Next SVG optimizer advisory](https://github.com/advisories/GHSA-7qx7-33qx-rqx2)
- [Next Edge-cookie advisory](https://github.com/vercel/next.js/security/advisories/GHSA-f3mh-rxg3-f5g2)
- [Next response-framing advisory](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385)
- [ws upstream advisory and patched versions](https://github.com/advisories/GHSA-37g9-w4hg-h9qr)
- [Jayson upstream changelog](https://github.com/tedeh/jayson#changelog-only-notable-milestoneschanges)
- [TOML patched 5.0.1 advisory](https://github.com/advisories/GHSA-9j65-hcg3-gc64)
- [Unpatched bigint-buffer advisory](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg)

npm registry metadata and installed package sources were inspected separately.
No zero-vulnerability, commercial launch or production readiness claim is made.


## Hash-bound pure-JavaScript mitigation successor

The preceding Next/ws/Jayson/TOML checkpoint is preserved separately as published
source `a20a1d720aa49b35df2e8a54273ff517714e8c2e`. This successor additionally
prevents bigint-buffer's public API from loading its vulnerable native converter.
It uses upstream bigint-buffer 1.1.5's own browser implementation byte-for-byte;
no package version, ABI, SDK selection or audit result is rewritten.

The npm tarball SHA-512 was independently matched against the existing lockfile.
Both installed entry points were then matched against the pristine tarball:

| Upstream file | SHA-256 |
| --- | --- |
| Original Node entry | `6882e3d44987bbb7c47580928fd5e3be126bdae26a448f8a31228cf879a85210` |
| Pure-JavaScript browser entry | `52233e36e5a854477a3f43f255e68474a9e4e46f51107d53320ad38ee5dff47c` |

The enforcement script checks the pinned package/lock identity, package metadata
hash, both entry hashes, installed copies and actual consumer resolution. It
refuses unexpected versions, modified source, duplicate/optional nested packages
and symlinks. Apply writes the verified upstream fallback atomically; repeated
apply is idempotent. Runtime verification never silently repairs unexpected bytes.

`postinstall` and `prebuild` apply the correction. The isolated CI explicitly
applies and verifies it after `npm ci --ignore-scripts`, before running tests.
Apply also invalidates only Next's generated webpack cache because same-version
node_modules snapshots can otherwise retain the original native loader. An
initial full build hit this cache problem, and final artifact verification rejected
it; that failed build remains preserved separately.

`prestart` verifies both installed bytes and the emitted server JavaScript/traces,
rejecting known native loader code and traced bigint native artifacts. The build
also runs this final artifact check. Invoking framework binaries directly bypasses
npm lifecycle hooks; release qualification must use the documented verified build
and exact-source runtime, not assume every invocation has run these hooks.

Sixteen new tests exercise the native-loader trap, exact four-export ABI, empty and
unaligned buffers, 33/65-byte and 4-KiB inputs, endian conversion, real Solana
8/16/24/32-byte integer layouts, unexpected hashes/versions/copies, idempotence,
stale native bundles and external native trace rejection. An actual pre-mitigation
local Next build was rejected by the new artifact verifier; that deliberate
negative result is preserved.

This is an engineering mitigation of the native-loading path in the qualified
local build. It does not remove the five upstream npm audit findings or establish
that the protected deployment is mitigated. Exact-source CI, browser qualification,
protected build/runtime identity and hosted validation remain separate gates.

The emitted artifact record includes the Next build ID, scanned JavaScript/trace
counts and a SHA-256 manifest over those files. Named converter exports may be
inlined or tree-shaken; zero named exports is reported as zero, not treated as
proof of removed functionality. Any externally traced bigint Node entry must
still match the verified upstream pure-JavaScript hash.


Final local mitigation successor verification:

- All 4,381 regression tests passed, zero failed (4,365 dependency checkpoint
  tests plus 16 new mitigation tests).
- Full `npm run build`, including prebuild patch enforcement and final compiled
  artifact verification: PASS on Next 15.5.29.
- Supported `npm run prestart` fail-closed verifier: PASS on the resulting build.
- Emitted artifact inspection: 95 server JavaScript files, 37 traces, zero native
  loader signatures and zero external bigint entries. No named converter export
  remains after compiler optimization; this count is reported without an ABI or
  feature-removal claim.
- Upstream npm audit remains five high package entries; no finding suppressed.
- Two intermediate build failures remain preserved: stale native dependency cache
  correctly rejected, followed by an overly strict named-export presence check.
  Both were corrected without altering SDK APIs or upstream source hashes.
- This record does not qualify any protected/production runtime or physical device.

The local application root is trusted. Before deleting generated webpack cache,
the enforcer also rejects symlinked `.next` or `.next/cache` parents, preventing
that bounded cleanup from following substituted paths outside the project. A
negative test confirms the external sentinel remains untouched for both parents.

Build verification rejects symlinked output/server roots before reading an
external tree and checks canonical containment on every recursive directory.
The negative fixture covers both `.next` and `.next/server` substitutions.
