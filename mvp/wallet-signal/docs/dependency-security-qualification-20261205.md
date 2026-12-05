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

## Audit residual — security gate remains open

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
Local installation with scripts disabled has no native binary and uses the
pure-JavaScript fallback. Neither observation establishes absence of every
reachable native path in a hosted build. No production exploitation claim or
security waiver is made; the advisory remains unresolved pending a reviewed
upstream fix or independently qualified compatible replacement.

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
