# Historical trigger safety checkpoint — 2 December 2026

Production release remains NO-GO. No production promotion is authorized.

## Independently observed baseline

- Integration and progressive engineering branch heads both remain `3a8190bcf74d786ea9f3456132017e8cb1051372`, tree `fa0c715af4ce79201d76966fe60117d00b0950bd`. No newer checkpoint was present on either branch at inspection.
- Default branch `main` remains `a24e1411d0e3749b6e1029ff98855d72c1a68078`, tree `022cc141487c7aa741da2248f4ad0e0fec3e2d0b`.
- Vercel project metadata reports preview `dpl_9nQ8cLTAT3wbBLADUBaZfj7NrLUY` READY. Runtime response headers have not been freshly verified in this checkpoint.
- Latest listed production deployment is `dpl_G9W8KEBCAGEn8SUonu1pGEYwHkCF`, source `a24e1411d0e3749b6e1029ff98855d72c1a68078`, URL `doom404-wallet-signal-eini44jxp-doom-404.vercel.app`.
- Browser project settings show production branch `main`, automatic production domain assignment enabled, primary domain `doom404-wallet-signal.vercel.app`.
- Git integration is connected to `doom404official-collab/DOOM404`. Production deployment sources allow Git; CLI, REST API, deploy hooks, v0 and Marketplace integrations are disabled.
- Root directory is `mvp/wallet-signal`. Include files outside root and skip unaffected deployments are enabled.
- Current project ignore command is `node scripts/vercel-ignore-unrelated.mjs`. That script is absent from main. Do not assume this command prevents a workflow-only production build.
- Production override dialog explicitly says its old settings apply to the current deployment only; project values apply on the next deployment. The old production command skipped workflow-only commits. It is not an active guarantee for a new main commit.
- Integration source Vercel configuration disables automatic deployments for the integration branch. It does not protect main.

## Trigger review and prepared correction

Original trigger accepted any matching preview hostname, disabled manual dispatch along with schedules, discarded response content, and treated 503 as a successful deferral.

Prepared workflow pins exact URL, commit, deployment, project and branch; performs a missing-mint GET identity preflight before sending the worker credential; rejects redirects; uses existing secrets only; does not checkout code; permits one explicit manual qualification tick only while the recurring variable is `0`; retains concurrency serialization, bounded execution and no retries. Authentication failures, 429 and 503 fail the workflow with distinct fixed outcomes. No raw response bodies or secrets are printed.

`batch_returned` is explicitly labelled recovery not yet verified. The current POST endpoint does not identify its selected mint, claim or evidence delta. Database observations and provider debit records are required before any recovery acceptance or recurring activation.

Validation: YAML and embedded Python parse passed. Twelve isolated scenarios passed: idle; returned batch; pending batch; 401; 403; disabled/503; capacity/429; unexpected 200; redirect; mismatched batch status; wrong configured target; wrong runtime. No network requests or provider consumption occurred in these tests. These are local checks, not hosted qualification or CI certification.

## Status register

| Requirement | Status | Evidence / next action |
| --- | --- | --- |
| Latest authorized source verification | PASS | Both branch heads and trees matched baseline |
| Actual Vercel configuration inspection | PASS | Browser settings and connector metadata inspected |
| Safe workflow-only installation on main | BLOCKED | Current ignore command depends on missing script; establish a fail-safe rule first, without changing production aliases or protections |
| Trigger hardening | PASS locally | Prepared correction; hosted/default-branch installation pending |
| GitHub secret/variable metadata | PASS | Signed-in browser confirms both existing secret names; trigger enabled is `0`; target URL matches exact authorized preview. Secret values were not retrieved. |
| Manual authenticated tick | NOT VERIFIED | No tick executed |
| Recurring execution | NOT VERIFIED | No activation performed |
| Refreshed 16-investigation cohort and baseline | PASS | Live selector returned 16; full observations and capacity baseline captured in private JSON artifacts before any worker tick |
| Hosted auth, shared evidence, fairness and provider reconciliation | NOT VERIFIED | No new hosted acceptance evidence |
| Database integrity | PASS | All six row counts and sorted-row MD5 fingerprints exactly match the supplied baseline, 3,575 records |
| Universal qualification and release gates | NOT VERIFIED freshly | Existing failures and cancellations remain unchanged; no broader gate closure claimed |

## Continuation

1. GitHub browser authentication and configuration metadata verification completed without exposing credentials.
2. Establish a safe default-branch installation method. Do not rely on the old production override or the missing main script. Inspect other repository-linked production projects as well before a main push.
3. Install only the dedicated workflow on main once safety is proven; preserve production identities before and after.
4. Verify metadata; refresh and durably capture cohort/evidence/debit baselines before the manual tick.
5. Run one manual qualification tick with recurrence disabled; independently reconcile database evidence and actual provider dispatches. Do not infer successful recovery from HTTP status.
6. Enable recurrence only after manual qualification succeeds; then qualify fairness and independent clients.

No credentials were retrieved, printed, rotated or regenerated. No production configuration, alias, principal, provider policy, billing record, reserve, scoring criterion or evidence table was changed.


## Subsequent read-only verification

- GitHub browser authentication succeeded. Both worker secret names exist; the activation variable remains `0`; exact preview endpoint variable is correct. Values of secrets were not accessed.
- All six evidence-table counts and fingerprints exactly match the owner's integrity baseline. The query uses `md5(string_agg(md5(to_jsonb(row)::text), '' order by md5(to_jsonb(row)::text)))`.
- All four relevant live claim/selector functions exist, and both new tables are present. Their installation is not recorded under the four supplied version numbers in `supabase_migrations.schema_migrations`; this does not justify reinstalling them. The user reports installation in one direct transaction.
- The engineering principal remains enabled, bound to qualified commit `3a8190bcf74d786ea9f3456132017e8cb1051372` and deployment `dpl_9nQ8cLTAT3wbBLADUBaZfj7NrLUY`, expires 2026-12-30T00:00Z (30 December 05:30 IST). No credential hash was selected.
- Refreshed eligible cohort contains 16 investigations. Private baseline artifacts: `HISTORICAL_COHORT_BASELINE_20261202.json` (full observations) and `HISTORICAL_CAPACITY_BASELINE_20261202.json`. Scheduler cursor table has no rows; no scheduler tick is evidenced by that table at capture time.
- Durable debit baseline: 7,335 rows, max ID 7,336, 7,335 logical calls, 238,664 billing units and 226,587 throughput units. Alchemy: 6,038 calls / 233,290 units. Helius: 1,297 calls / 5,374 units. This is internal accounting, not current provider-confirmed usage.
- Alchemy's only configured billing window ended and expired 2026-12-01T00:00Z (1 December 05:30 IST). Helius's operational validity remains through 2026-12-07T00:00Z. Provider renewal verification is a live blocker, not provider subscription exhaustion.
- Browser GET of the exact protected `/api/token-investigation` endpoint without a mint returned `INVALID_ADDRESS`, consistent with rejection before admission. Fresh runtime response headers and authenticated worker POST remain unverified.
- The same repository connects three Vercel projects. Main site `doom404` retains a workflow-only ignored-build rule; its listed production identity is `dpl_2kdezWG9MjHDM2j5LJeu5q2bUoGp`. Media project production settings now track main, while its latest listed production deployment is `dpl_DxE7wqWc8CbWCwAgjYT2weowEAid` from feature branch source `a87568e0ba757f66504fd3319206235d59f7202b`; its configured `ai-media-agent` root does not exist on inspected main. Do not assume scanner-only inspection is sufficient for a main push.

## Approval boundary

Automatic approval review rejected creating the workflow-only main commit because safe production isolation was unresolved. It separately rejected changing the scanner project's ignored-build command as a production configuration change requiring separate authorization. Neither action succeeded. No workaround or indirect retry was performed.

A specific owner decision is pending for an additive scanner build guard: on main, skip only exact proposed workflow-only tree `d785bfbc931181e0d814a22ab3524e55c1125a3b`; otherwise run the unchanged existing command. No production aliases, deployments, authentication controls or app source would change. The prepared command has not been applied. Recheck main before any eventual installation; changes to the workflow or base require a new exact-tree guard.

Alchemy dashboard is signed out in the browser. Existing-account sign-in is needed to inspect the renewed billing period, spend cap, usage and rate policies. No new subscription or quota increase is authorized.

Remaining worker outcomes are BLOCKED (safe default-branch installation, Alchemy renewal verification) or NOT VERIFIED (manual/authenticated ticks, recurring execution, fairness, cross-user recovery, actual provider usage reconciliation). No hosted recovery acceptance or release gate closure is claimed.
