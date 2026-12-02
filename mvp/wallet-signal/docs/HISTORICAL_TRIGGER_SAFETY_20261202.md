# Historical trigger safety checkpoint — 2 December 2026

## Approved successor controlled qualification — 2 December 2026

Owner authorization exclusively named deployment `dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB`, commit `7d416b9398255d23b4a34d76b7e69233cc4f017c`, and required identity/CI verification before principal replacement. These steps are now complete. Application tree remains `2c16e40156c5afb633cc525931ab4f9f550d79c2`; integration CI `46844462731` remains PASS. No successor source change or production promotion occurred.

- Engineering workflow source `9fa86ae79ea389b1e2f651bc6d2a969770efda25` pins the approved successor. Its identity-only job has no worker token. Run `46847808044`, job143344485697 PASS: actual response headers matched commit, deployment, project and integration branch. All worker jobs skipped. Debit count7433 / maximum7434 remained unchanged from the preflight baseline. No provider debit from preflight.
- Atomic principal replacement updated exactly one engineering row, guarded against the old SHA/deployment, exact project/branch, enabled state and existing expiry. Only candidate_sha and run_id were updated. Principal5da69ec9-47e2-4337-b691-8621b9901aac now binds7d416b9 and `hosted:dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB`; expiry2026-12-30T00:00Z unchanged. No credential values selected or scopes expanded.
- One controlled worker tick run `46849235378`, job143349327437 PASS through existing GitHub secrets. Recurring variable remained0. It selected expected next mint `8i2ssMZBaS3HShu5hoDEV4tVLf5RGXeNJnK3LNTHTH9e`, claimed owner08aff1ad-154e-4aa5-8686-aec1054052bf, and finalized the lease. Scheduler moved from59J to8i; continuation attempt count1. Final observation09:16:03.847859Z; provider-scoped cursorVersion2, cyclefalse, providerChangedtrue, stalls1 and retrievalAdvancedfalse. Provider restart was not counted as pagination progress.
- Creator events0→2: LaunchLab PURCHASE amountRaw30206144899470, quote considerationRaw880000000, slot474878394; Streamflow EXTERNAL_TRANSFER_OUT amountRaw30206144899469, slot474880065. Both immutable rows persisted once. The latter is an escrow deposit, not a sale; beneficial control and release conditions remain unestablished. Historical source balance30206144899470→1 does not establish present holdings. No coverage or risk-score increase is asserted; current-wallet and continuous-history reconciliation remain incomplete.
- Purchase independently replayed from a retained real finalized receipt. The transfer's full instruction receipt had rotated out of the four-receipt cache. Existing admitted same-origin engineering reference transport retrieved exactly one finalized Helius getTransaction receipt, with no scanner evidence writes. Current Streamflow boundary verifier reproduced exact amount, source, destination and instruction identity; SHA256 `eb7d20cc6d5164cf7db2daddd652d538a6791dc5d428e3401cf19136c91af168`. Earlier replay harness errors/failures were preserved, including the absent cache receipt and narrow legacy verifier incompatibility. This is bounded receipt revalidation, not a global labelled accuracy denominator.
- Runtime logs, durable dispatch and rate records agree:10 logical calls/10 HTTP attempts under engineering admission lease `c341b44f-be53-4d3f-b666-7969c5e76243`, debit IDs7435–7444. Alchemy6 attempts reserve250 billing/throughput units; Helius4 indexed reads reserve40 billing credits and4 request-throughput units. Total290 conservative billing units and254 throughput units. Native Helius12525→12565, with indexed-method credits6460→6500, exactly confirms worker40-credit consumption. Native Alchemy remains5790 CU through09:35Z, no added reported billing; conservative reservations are retained and not equated to billed consumption.
- Separate diagnostic phase: Helius receipt download debit7445,1 logical call/1 credit; native Helius subsequently12566 confirms +1. One Alchemy getAccountInfo diagnostic debit7446,10 conservative units, returned `REFERENCE_PROVIDER_THROTTLED`, proving an upstream HTTP429 at that time. No automatic retry. This phase is not attributed to the worker. All failed/uncertain primary dispatch records remain; native per-dispatch status attribution and the prior cumulative Helius one-credit residual remain open.
- Current accounting: engineering Alchemy4400 conservative units/98 calls against provider-reported3690 CU above baseline2100. Difference710 corresponds to later failed/uncertain reservations, not a debit reset. Helius5449 units/1309 calls; current-phase billing delta41 verified, earlier cumulative residual1 retained. Provider subscriptions, capacities, reserves, scopes and spending settings unchanged.
- Integrity PASS: original2401 creator rows reproduce2d4b5a4d8726adf66b9821e82c0e662b; creator total2404 after three appended events across qualification. Account28/hashc5455ef6ea3aeb0474f89327d58aafdf; token facts268/hash0a259fc58b4de848753be2dcdbe2fa70; qualification observations651/hash35e82952e4d34896c357c6ff3561003a; references104/hashc8f40564d3c661c46017ff99ef2dd5c9; investigations123. Existing four migrations not reinstalled; installed verified-cursor selector correction retained.
- UI execution correction: earlier bounded-cohort dispatch had not submitted the form; the opener button was selected instead of the submit button. Current accepted preflight and controlled tick have explicit run IDs. No earlier nonexistent run is counted. A further successor rejection-only UI attempt has no confirmed run ID; previous qualified missing/incorrect credential401/zero-debit records remain preserved, and are not relabelled as fresh successor probes.
- New main-workflow-only successor retarget tree `7bba09dd7a4a0e14837b11d76aa229b21e7d7e96` was prepared only after owner successor approval, READY, successful CI and exact runtime verification. Auto-review accepted this preparation after those new facts; no rejected action was indirectly executed. Main remains61c698c. No main commit/ref change or Vercel build-setting change occurred. The original ignored-build command was freshly read back unchanged: `node scripts/vercel-ignore-unrelated.mjs`.
- Proposed safeguard skips only exact main tree7bba09dd7a4a0e14837b11d76aa229b21e7d7e96 and delegates the original command for every other tree/branch or failed git lookup. Four isolated predicate cases pass. Proposal is reviewable in `docs/proposals/historical-successor-main-guard.json` and the workflow `.yml.in`; applying it needs separate authorization because the earlier safeguard approval was exclusive to the old tree. No production application source, alias or protection change is proposed.
- Production freshly remains `dpl_G9W8KEBCAGEn8SUonu1pGEYwHkCF`, a24e141 application source, all three original aliases. Latest safe-stop read09:44:11Z: zero active leases, last debit7446, exactly one new continuation attempt in this successor phase. Recurring variable0. Primary Alchemy throttling/account restrictions require owner review; no billing/payment or capacity change was performed.

### Current acceptance register

| Gate | Status |
| --- | --- |
| Exact successor runtime, branch, source and CI | PASS |
| Atomic engineering binding; unchanged expiry/scope | PASS |
| Controlled worker claim, finalization, new persisted economic evidence | PASS, bounded pass completed with gaps |
| Provider-scoped fallback cursor behavior | PASS hosted |
| Worker debit/rate/log totals and Helius native billing | PASS |
| Alchemy primary availability and individual failed-dispatch reconciliation | BLOCKED / NOT VERIFIED; upstream429 observed |
| Earlier rejection-only qualification and evidence integrity | PASS preserved; successor repeat has no confirmed new result |
| Recurring default-branch retarget | BLOCKED exact-tree safeguard authorization; variable0 |
| Actual scheduled event and full hosted cohort fairness | NOT VERIFIED |
| Cross-user sequence3→6→9 on prior runtime | PASS preserved; successor economic-event cross-user sequence NOT VERIFIED |
| Saved-report post-worker immutability, physical Android, full-report acceptance,100-token precision/recall | NOT VERIFIED freshly; prior interrupted full-report failure retained |

Production remains NO-GO. No unsupported scoring/coverage change or token-specific source correction was introduced. Private qualification artifacts retain full baselines, receipts, dispatch/debit/rate records and failed replay attempts.

## Durable successor qualification checkpoint — 2 December, 14:25 IST

- Qualified correction source `7d416b9398255d23b4a34d76b7e69233cc4f017c`, exact tree `2c16e40156c5afb633cc525931ab4f9f550d79c2`; authorized integration branch fast-forwarded from3a8190b without touching main. Draft review PR85 preserves the engineering change set. Local4,243/4,243 regression checks and optimized build passed; no live evidence persistence opted in.
- Integration CI run `46844462731` PASS: security job143333071913 (35 security/release checks,22 focused continuation/auth/scheduler checks, PostgreSQL capacity and verified-cursor qualification); regression job143333072270 (4,243 tests, build and browser checks). Browser log reports128 saved-report/viewports checks,197 historical presentation checks,28 report-open checks and64 initial-failure checks. These are isolated presentation tests, not physical Android or hosted full-report acceptance.
- Necessary successor preview `dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB` is READY. Metadata confirms exact integration branch and7d416b9 source, project `prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e`, URL `https://doom404-wallet-signal-2rvq4a5qv-doom-404.vercel.app`. No authenticated request to this new protected runtime has been made; runtime headers are NOT VERIFIED. Existing principal remains bound to old3a8190b/dpl_9nQ8cLTAT3wbBLADUBaZfj7NrLUY; no expiry/scope/accounting changes.
- Automatic review rejected `github_create_tree` for the proposed main-workflow successor retarget while the preview was INITIALIZING and runtime identity unverified. No tree/commit/ref update or build-configuration mutation resulted. Readiness subsequently established; runtime preflight and conditional principal rebind require resolution of the latest exact-deployment access restriction. An owner authorization question for this exact successor was issued. No main retarget, new safeguard, secret retrieval, bypass or indirect retry was performed after rejection.
- Main remains `61c698c497abebe893d16b7561a921a06cca4c4c`; dedicated original target workflow remains installed. Original ignored-build command remains restored. Production metadata freshly confirms `dpl_G9W8KEBCAGEn8SUonu1pGEYwHkCF`, oldmain a24e141 source, and the same three scanner aliases. No production promotion.
- Safe stop: activation variable0 confirmed; zero active leases; last debit7434; scheduler unchanged after59J;11 eligible investigations. Original16 baseline, four original no-cursor investigations, current provider-switch cycle failure and all attempt/debit records preserved. No pending cohort run ID was observed; the uncertain single dispatch is not counted as execution.
- Native Helius account usage independently read through existing signed-in dashboard: Free plan,12525/1000000 credits, Nov8–Dec8 displayed cycle, autoscaling$0.00. Metrics per-request view unavailable on current free plan. Existing verified baseline7118 plus current durable usage5408 predicts12526 conservative units, one credit above native total. The later7 Helius calls/34 units remain unreconciled at native per-dispatch level; no debit adjustment is made. No subscription/paid upgrade or API key page accessed.
- Alchemy native total remains5790 through08:50Z: original80 successful requests and3690CU reconcile exactly against baseline2100. Later11 attempted Alchemy dispatches/450 conservative units remain separately uncertain/unconfirmed; no false reconciliation from HTTP-only success or ledger reset.
- Release NO-GO: hosted provider-scope fix, exact successor runtime, actual recurring event, full cohort fairness, worker economic-event recovery, saved-report post-recovery immutability, later failed-dispatch billing/throughput, broad100-token precision/recall, physical Android and full-report acceptance remain open. New interrupted hosted report remains a failure. Current work is gated by exact-successor authorization, not an entitlement to access unrelated previews.

## Provider-switch defect and safe stop — 2 December, approximately 14:08 IST

Recurring admission is back to `SCANNER_HISTORICAL_TRIGGER_ENABLED=0`, verified in authenticated GitHub settings after a newly exposed generic defect. No native scheduled event has yet been recorded. The bounded cohort option was submitted once from engineering source `156d67366ceccec69917eed00b70d0cf32b663d7`, but no new workflow run ID or scheduler movement was observed. It is NOT VERIFIED, not running/success by assertion. Do not blindly repeat an uncertain dispatch. Newly admitted cohort jobs require variable 1 and will now be ineligible.

A normal hosted full report for the original cohort mint 59J68geN6rWTM9csfPC4h23wV6g9hZ2kzubuvHBApump produced a preserved interrupted snapshot: report ID `b38c774f-868c-4700-8e22-71bd1e1547f0`, saved at 08:26:15.822Z; coverage15%, insufficient overall evidence; initial report6.15s and bounded pipeline8.64s. Holder and extended sample routes returned503; liquidity quote was rate limited. A single diagnostic Holder GET confirmed `provider_temporarily_unavailable`. This is a FAIL for completed full-report acceptance; timing alone is not a pass.

During that report, failed primary indexed history restarted the address on the secondary index. The inner history collector correctly treated its cursor as provider specific, but outer `progressiveContinuation` hashed only address+opaque cursor. Repeating a string used by the other index incorrectly set cycle=true. This is a universal provider-scope defect, not a token-specific economic/scoring correction. The old cycle record remains unchanged and blocked; no attempt count, evidence or debit is reset to reopen it.

Prepared correction versions cursor fingerprints with primary/secondary index identity, preserves legacy fingerprints separately, carries all cumulative counts and sticky cycle failures, retains conservative same-index legacy cycle detection at first upgrade, and does not label provider restarts as retrieval progress. Scoped same-provider repeats still stop immediately. Legacy cross-provider history cannot retrospectively be fully assigned to an index from one-way digests; no historical cycle flag is automatically cleared. Focused continuation/scheduler/authentication/admission suite:22 passed. Broader CI and hosted successor qualification remain pending.

Post-reconciliation failed-report attempts are a distinct accounting phase: IDs7417–7434 include11 Alchemy logical attempts /450 conservative billing units and7 Helius attempts /34 units. Logs distinguish16 RPC HTTP attempts plus1 quote for the report and one diagnostic RPC. Alchemy native usage still5790 CU through08:32Z, so these later failed/uncertain attempts are NOT provider-confirmed billing. All debits retained. The earlier80 successful requests /3690 CU reconciliation remains valid only for its original phase.

Browser CI inspection encountered `net::ERR_HTTP2_PROTOCOL_ERROR`. Reporting the resulting internal browser error page was refused by URL policy because its protocol was not http/https. That refused observation is not protected-preview access. No raw browser, alternate surface or indirect browser workaround was used to inspect the refused page. Supported connector operations remain available. Earlier Auto-review main-commit and build-setting rejections remain separately documented below.

Production remains unchanged and NO-GO. A newly qualified application source is required before recurrence is reactivated. Current deployed source remains3a8190b, containing the old cursor scope. No successor is claimed qualified.

## Controlled cohort qualification preparation — 13:53 IST

The native scheduled event has not appeared despite installed default-branch cron, workflow enabled state and activation variable 1. No cron success is claimed. GitHub documentation permits schedule delays/dropped jobs; this is not an established root cause. A reversible workflow disable/re-enable was observed in hosted GitHub UI with no active database leases. This qualifies the trigger stop control, not a full hosted application rollback.

An engineering-only manual dispatch option now prepares exactly twelve autonomous worker ticks, five minutes apart, within a 65-minute job deadline. Each tick reuses the original exact-target/runtime preflight, no-redirect handling, 70-second request bound, fixed outcome classification and no retry. The same workflow concurrency group prevents overlap with native scheduled runs. Any failed tick exits the whole job. Recurring variable must be 1 at dispatch. Cancel the active GitHub run to stop future ticks in this bounded job; setting variable 0 prevents new jobs but does not cancel an already running job. No indefinite runner or new service is introduced. Native cron acceptance remains separate.

Local qualification passed six mocked scenarios: twelve successful batch ticks; twelve idle ticks; immediate stop on first 503; immediate stop on first 401; wrong runtime rejected before POST; wrong target rejected before any request. Eleven sleep intervals occur only for successful twelve-tick runs. No provider requests were made by these mocks. YAML and all embedded Python scripts parse.

Provider native request-log pagination independently confirms exactly 80 responses, all HTTP 200; maximum response time 323 ms. Method counts: getTransaction31, indexed history16, owner accounts5, signatures12, account batches11, largest accounts5. These exactly match durable dispatch accounting. The original 2,401 creator evidence rows reproduce baseline fingerprint `2d4b5a4d8726adf66b9821e82c0e662b`; one verified purchase was appended, bringing the total to 2,402. Other frozen evidence fingerprints remain unchanged. No append is attributed to worker economic recovery: the new purchase was recovered by Client A.

Alchemy displays an unpaid-invoice warning that on-demand usage may be blocked after included allocation exhaustion. Current calls succeeded within existing allocation. No payment, provider setting or spending commitment was changed; future paid continuity is not certified by the current billing reconciliation.

## Hosted milestone — 2 December 2026, 13:43 IST

- Independent client sequence PASS for shared continuation: browser Client A reached 3 history pages; worker run `46836943913` advanced to 6 without a token scan; independent GitHub runner Client B run `46837352511` resumed the exact persisted worker cursor and reached 9. Distinct trusted client admission identities verified. One verified purchase remained unique in all three observations. Worker added no economic event; no coverage or risk increase is certified. Browser-local saved report immutability and cross-device saved report synchronization remain NOT VERIFIED.
- Five admitted batches total 80 Alchemy logical calls, 80 HTTP transport requests, 3,690 durable billing units and 3,690 catalog throughput units; zero Helius calls. Provider-native December total 5,790 CU minus frozen baseline 2,100 CU equals 3,690 CU. Freshness through 08:12 UTC. Per-method native units exactly match durable debits: multiple accounts 220; signatures 480; owner token accounts 50; largest accounts 100; transactions 1,240; indexed history 1,600. Earlier differences were preserved and subsequently cleared as provider reporting updated. This verifies billing CU; native per-dispatch throughput metering remains separately unverified.
- GitHub variable `SCANNER_HISTORICAL_TRIGGER_ENABLED` set to `1` through authenticated settings UI after successful manual recovery and independently verified cross-client sequence. Five-minute workflow remains pinned to exact authorized protected runtime. At 08:13 UTC no scheduled run was yet listed, scheduler remained after 59J68geN6rWTM9csfPC4h23wV6g9hZ2kzubuvHBApump, and no new debits appeared. Automatic execution and full cohort fairness remain NOT VERIFIED, not PASS from activation alone.
- Existing rejection-only run `46834789663` and all failed/no-progress records retained. No secret values retrieved. Original production identity, aliases and restored ignore command remain as recorded below.
- Corrected eligibility is 12 of original 16. Original cohort preserved; four absent-cursor records are not declared recovered. Full-report performance, saved-report immutability, new worker economic evidence, complete cohort rotation and broader Universal Engine acceptance remain open. Production remains NO-GO.

Earlier dated snapshots below are preserved as historical evidence; this milestone supersedes conflicting status labels.

## Latest qualified execution state (supersedes earlier status snapshots below)

- Default-branch dedicated workflow installed at `61c698c497abebe893d16b7561a921a06cca4c4c`, exact tree `d785bfbc931181e0d814a22ab3524e55c1125a3b`. Independent compare confirmed exactly one added workflow, no application changes.
- Owner specifically authorized the exact-tree build guard. Browser readback and four isolated predicate tests verified it before the main update. Scanner deployment attempt `dpl_GecjY5Hr7DNVcqsN9eqrBgNhDde2` was CANCELED. Original project command `node scripts/vercel-ignore-unrelated.mjs` was restored and verified in the browser.
- Production remains `dpl_G9W8KEBCAGEn8SUonu1pGEYwHkCF` at old main application source `a24e1411d0e3749b6e1029ff98855d72c1a68078`, with all three original scanner aliases still attached. No production promotion, credential or access-protection change occurred.
- Hosted runtime remains explicitly pinned to integration commit `3a8190bcf74d786ea9f3456132017e8cb1051372`, deployment `dpl_9nQ8cLTAT3wbBLADUBaZfj7NrLUY`. Other engineering previews created by Git integration have not been used for protected execution or principal rebinding.
- Alchemy authenticated native dashboard verified December UTC cycle, January 1 reset, 2,100 CU pre-tick baseline, unchanged $10 cap and 10,000 CU/s. New internal window `de7b3d33-a397-414e-b240-972d7a43cd7d` copies existing lower total/reserves/engineering/method/rate limits exactly, valid only through existing principal expiry December 30 00:00Z. Old window and all historical accounting preserved. First insertion failed for missing explicit ID and rolled back; corrected transaction committed 12 method rows and one rate row.
- Manual tick run `46833399972` succeeded on exact runtime: one finalized investigation, 13 Alchemy logical calls / 13 HTTP requests, 550 catalog billing/throughput units, engineering lease `5c58e45e-08a9-4114-b759-83c358f91b89`. Independent native provider logs confirm all 13 method dispatches returned 200. No Helius dispatch. No new economic events; do not certify recovery from this run.
- That tick exposed SQL eligibility accepting null/exhausted cursors. New migration `20261202073444_scanner_require_verified_pending_cursor.sql` corrects only selection, not evidence or legacy claims. Commit `6e8324c503e66b6d3b7c36a1bc6b1a5330226d3b`, tree `d411e0d3db4af966126ee24dcf7f9298a8abedf2`, CI `46834177514` (#133) passed security/PostgreSQL and full regression. New isolated tests cover nine invalid checkpoint shapes, a valid pending cursor, fairness, restricted access and immutable evidence preservation. The new migration was installed after CI passed; none of the prior four migrations was reinstalled.
- Corrected live selector returns 12 verified pending cursor investigations from original 16. Four exhausted/no-cursor records remain preserved for separate origin/closed-account investigation; they have not been deleted or declared complete.
- Rejection-only run `46834789663`, engineering source `fe128e56efcd2cdee73f27d35ede4453945f652f`, passed: missing credential 401; incorrect credential 401. Its worker tick job was skipped. Database debit count stayed 7,348 / max ID 7,349; zero subsequent debits, no new continuation attempt, and scheduler cursor unchanged. No real worker credential was needed for the rejection-only job.
- Corrected selector manual tick `46835528996` succeeded, selected the expected next mint, completed/finalized its lease and recorded 18 Alchemy logical calls / 18 HTTP requests / 850 units. Decoder epoch replay retained the same terminal cursor and zero economic events, recording one stall. Do not equate replay or timestamps with new economic evidence.
- Native billing reconciliation remains NOT VERIFIED: after first tick dashboard total was 2,340 CU, delta 240 against conservative catalog debit 550. Native request logs match all dispatches; published current method prices match configured catalog. Reporting lag or another billing distinction remains unresolved. No debit was deleted/refunded/reset to force agreement.
- Cross-user sequence remains NOT VERIFIED. Browser Client A read an expired cohort observation and correctly received `cached_observation_expired`; this is not evidence of successful shared-intelligence retrieval. Finished investigation freshness is only 15 seconds in current hosted database. Qualification must use ordinary admitted refresh where necessary, without claiming browser-local saved-report sync.
- Frozen qualification observations remain 651 records, original fingerprint `35e82952e4d34896c357c6ff3561003a` unchanged after hosted worker tests.

### Access review provenance

Available tool log shows two earlier Auto-review rejections: creation of the workflow-only main commit before the build safeguard was established, and modification of the project ignore command before separate owner authorization. Both were subsequently authorized specifically, completed, and the original build configuration restored. No protected-preview access rejection is present in this execution log. Both the authentic worker tick and rejection-only probes succeeded through intended GitHub Actions credentials against the exact authorized preview. Do not invent a rejected preview operation or use unrelated protected deployments.

### Remaining acceptance gates

| Gate | Status |
| --- | --- |
| Default-branch install / restored build configuration / production identity | PASS |
| Correct credential / exact runtime / admitted bounded tick and finalization | PASS |
| Missing and incorrect credentials / zero provider debit | PASS |
| Disabled flags and capacity/lane protections | PASS isolated; hosted disruptive configuration tests intentionally not run |
| Corrected SQL eligibility and scheduler isolated fairness | PASS |
| New economic evidence, hosted fairness across cohort, automatic schedule | NOT VERIFIED; recurrence remains `0` |
| Actual provider-confirmed billing / throughput reconciliation | NOT VERIFIED; delta preserved |
| Independent client shared-evidence sequence and saved-report immutability | NOT VERIFIED |
| Universal 100-token / broader precision-recall / Android / performance gates | NOT VERIFIED freshly; no closure claimed |

Engineering-only workflow now supports independent client reads on the ordinary admitted GET path, optionally using `run=1` for expired observations. This job has no worker credential, cannot change capacity lane, pins exact runtime identity, rejects redirects, and cannot run concurrently with the worker workflow group. It is not installed on main and does not alter the recurring schedule.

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
