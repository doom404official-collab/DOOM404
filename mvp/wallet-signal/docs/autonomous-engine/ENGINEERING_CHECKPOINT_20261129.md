# Engineering verification checkpoint — 29 November 2026

Status: **Partially complete.** Engineering results below do not certify live intelligence accuracy, hosted persistence, hosted full-report timing, physical Android acceptance or production readiness.

## Verified deployed source

- Integration source SHA: `ade5955d22f0d429c44995af3f8cdadcf02445b8`.
- Exact-SHA integration CI: https://github.com/doom404official-collab/DOOM404/actions/runs/46223362839 .
- Regression job `141222812125`: **2,687 tests passed; 0 failed; 0 skipped**. Test duration 31,661.677005 ms. This is the complete reported regression count; the focused suite is overlapping coverage and must not be added to this total.
- Production build in that job completed successfully.
- Security job `141222811991`: **31 tests passed; 0 failed; 0 skipped**. These are included in the full regression suite, not additional unique tests.
- Isolated PostgreSQL checks passed: independent backends, duplicate admission rejection, final request-budget unit, provider-denial window accounting, atomic runtime persistence, exact raw amounts, idempotent archival, isolated qualification namespace, generic fact archive, creator-independent issuance, material-recipient movement archive, archive failure rollback, view-rotation archive retention and denied public access. This is isolated PostgreSQL evidence, not actual hosted Vault lifecycle verification.
- Browser CI passed **128 checks across eight viewports and five tabs**, including saved-report replay, with no errors or API calls in that fixture replay. Historical facts browser suite passed **165 checks** with no errors or external calls. These are browser fixture checks, not hosted discovery or physical Android acceptance.
- Progressive fixture browser timing was acknowledgement 32 ms, first evidence 148 ms, initial report 360 ms and bounded completion 3,713 ms. These fixture timings **must not be represented as hosted full-report measurements**.

## Local verification

Verified on Node.js `v24.22.3` after `npm ci --ignore-scripts --no-audit --no-fund`:

- Full regression: **2,687 passed; 0 failed; 0 cancelled; 0 skipped; 0 todo**, duration 26,544.835547 ms.
- `npm run build` exited 0. Next.js `15.5.28` compiled successfully in 14.6 s, generated four static pages and completed route/build-trace output.
- `validate:creator:evidence-persist` reported `SKIPPED_NOT_OPTED_IN`; no persistence acceptance is inferred from this step.
- Source modifications by the parallel persistence workstream appeared during local production compilation. Therefore the local build is a **working-tree build**, not an exact-SHA build certification. The deployed baseline's exact-SHA build certification above comes from CI.
- No repository `AGENTS.md` was found in the checked-out source or parent scratch directory.

## Next required verification

1. Integrate/review any persistence correction and freeze its final commit.
2. Run affected persistence/regression tests and exact-SHA CI/build on the integrated commit.
3. Independently review retained cold/warm qualification records and post-scan references from run `46223373029-1`; successful workflow execution does not establish reference precision/recall.
4. Complete authenticated hosted lifecycle and end-to-end timing qualification without bypass links or provider-budget changes.

Production was not promoted by these checks. No provider requests were initiated by this verification workstream.

## Integrated source verification after reusable corrections

The integrated runtime uses creator history decoder epoch 17 and investigation revision 17. Source inventory: **238 files**, **32 API routes** plus homepage. Digest: `14e0b08dd1d3e42a0efc21c30654d8909492d479edc9aef6d16dba2195a09f97`. Final source details and limitations replace the existing `FINAL_RUNTIME_AUDIT_20261129.md`; the exact inventory is `FINAL_RUNTIME_SOURCE_INVENTORY_20261129.json`.

- Full regression: **2,801 passed; 0 failed; 0 skipped**, duration **28,007.019915 ms**.
- Production build: **exit 0**, Next.js compiled in **5.5 s**, static page generation and build traces completed.
- Broader focused security, release gates, scoring calibration, material archival and dense-view tests: **98 passed; 0 failed; 0 skipped**, duration **5,581.714068 ms**. Counts overlap the complete suite.
- Approved overall weights remain 15% Security / 30% Holder / 35% Liquidity / 20% Creator. Existing numeric risk bands and critical override policies are preserved; calibration tests passed.
- Dense archive correction: a supported recorded DCTY pass plus three individually bounded immutable archive reads reproduced a **430,528-byte PostgreSQL jsonb-text** merged observation (411,178 compact transport bytes) above the unchanged **262,144-byte** CAS ceiling. The corrected view is **261,224 PostgreSQL jsonb-text bytes** (249,251 compact bytes), preserves every newly recovered event and all 26 fresh reward identities, retains rejected instruction variants, and omits only already archived event groups or entire archived issuance transactions after complete conflict checks. It recomputes ledgers/accounting and emits an explicit incomplete retention diagnostic. Immutable archives and fresh receipt evidence remain unchanged. If protected new evidence cannot fit, it fails closed.
- Nine new dense-view tests cover exact fresh-event preservation, conflict quarantine, whole-transaction issuance omission, input immutability, and refusal to drop fresh or unarchived evidence. All nine passed.
- Current runtime restoration uses service-only exact identity/provenance reads; obsolete proof supersession requires current reverified evidence. All archive database transport joins durable-admission cancellation. The additive original-material-target migration requires exact-SHA disposable PostgreSQL security CI before hosted application qualification; local source/build checks do not establish applied Vault compatibility.
- The source scan found zero unresolved literal relative imports, known qualification mint literals, fixture imports or LLM imports. Its sole new address/signature constant versus the reproduced prior audited closure is the official Jupiter Lock protocol program.
- Known-reference exact identity preservation is recorded in `KNOWN_REFERENCE_PRESERVATION_20261129.json`: DCTY 26/26, legacy 12/12, established 27 plus original 3 checked transfers 30/30, seven plain transfers 7/7 and two initial native purchases 2/2 in both cold and warm snapshots of run `46223373029-1` on `ade5955d…`. These are isolated-core regression checks and do not certify a fresh holdout or hosted reports.

No production promotion, provider-budget increase, production evidence deletion or qualification cache seeding was performed by these verification checks. Local persistence validation remains `SKIPPED_NOT_OPTED_IN`; hosted restoration and full-report timing remain independently required.

Browser fixture checks on the integrated production UI passed: **128 checks across all five tabs and eight widths**, saved-report reopening, staged progress/quota communication, and **165 historical-fact checks** with no errors or external calls. The configured Playwright binary was absent, so the existing working `/tmp/chromium` Chromium 158 binary was used. Fixture timing: acknowledgement 55 ms, first evidence 189 ms, initial report 446 ms and bounded fixture completion 3,417 ms. These measurements are not hosted full-report performance or physical Android acceptance.

The final size projection measures the SQL contract, `octet_length(jsonb::text)`, including separator spaces and expanded exponent notation. Compact JSON bytes cannot certify the database bound. Nine projection tests passed, and equality checks against actual PostgreSQL jsonb text were added to the exact-SHA disposable-database security suite; those database checks still require CI.

Warm-cache retention was independently reproduced with 94 unmarked previous-snapshot events matching newly validated immutable archive rows. The corrected projection uses exact validated archive semantic keys rather than relying on the winning duplicate object’s provenance marker, while protecting fresh receipt signatures and rejected variants. Nine projection tests passed; a separate new provenance regression clears a stale prior-pass `retrievedThisPass` flag after raw-cache eviction and preserves original provider/time.

Final independent review reproduced a stronger-proof loss edge in signature-only issuance omission: four stronger previous balance-backed allocation facts could be removed when only four weaker same-signature instruction-only facts were archived. Omission now requires complete canonical validated fact coverage for every fact in a transaction group; stronger or otherwise unarchived evidence remains protected. Creator archive keys likewise cover the full stable proof payload, including escrow schedules/recipient accounts and trade quote settlement evidence, excluding only per-pass retrieval/restoration markers. Persisted restoration markers alone never authorize omission. Nine projection tests passed; the independent persistence review passed 21 related tests with no remaining code-integrity objection.

## Merged concurrent checkpoint — revision18 final source

Merged source checkpoints `dad0ddc3b658ca4b7c09d8c2a35660f580a949a7` and `121e38f41ac5cb94666e1cfd215f2a8c82998273` are preserved. The integrated runtime uses decoder epoch/investigation revision18. Its current source inventory is **240 files / 32 API routes**, digest `a0927fef087c7e434113fa64741de43d55fca2495171711355354e4e785f5e8a`. The exact inventory file is replaced in place.

Full regression: **2,886 passed, 0 failed, 0 skipped**, duration **29,701.038983 ms**. Focused security/risk/cache/archive/DBC/Jupiter tests: **200 passed, 0 failed**, duration **6,281.243244 ms**. Production build exited0, compile8.5s. Actual PostgreSQL migration, privilege, atomicity and JSONB-byte-estimator checks remain required in exact-SHA CI.

The new direct DBC producer was independently reviewed against pinned official source and passed34 synthetic boundary tests. Jupiter controls are accepted only through separately verified current accounts/header observations. Dense projection now protects their binding proofs and preserves dynamic controls only when the complete immutable target/proof identity remains unchanged. Ten projection tests passed, including unchanged-target current-control retention, changed-target rejection and refusal to remove fresh protected controls. The final dense recorded-receipt reproducer measures435,491 PostgreSQL JSONB-text bytes before projection and261,015 after projection (249,070 compact JSON bytes); all31 fresh events including26 rewards remain retained. Only already archived complete proof-covered facts may be omitted; no fresh evidence or stronger unarchived proof may be removed.

Browser verification of the merged UI is recorded below after completion. These checks do not establish hosted full-report performance, live intelligence accuracy or physical Android acceptance.

Merged revision18 production-browser verification completed. The existing saved-report suite passed **128 checks across all five tabs and eight viewport widths**, with zero errors/API requests. Staged progressive/quota communication passed. The updated historical-fact suite passed **197 checks**, zero errors/API/external requests: the prior 165 checks are preserved, with 32 additional current >=20% prominence and historical-only negative scenarios across eight widths and two relevant tabs. A stale test expectation was corrected: a verified current 6% allocation remains an evidence finding but does not meet the existing 20% near-score prominence threshold; a separate verified >=20% fixture must show the prominent unresolved-allocation warning, while historical flows alone must not. No runtime acceptance condition, numerical score or coverage policy was weakened. These are deterministic browser fixtures, not hosted investigation or physical Android acceptance.

## Revision19 reusable historical grammar closure

The successor to integrated source `48a2bcf2ed250f5e3548ec3f5a4cb6b50a87d2a0` uses history decoder epoch/investigation revision19 and routed trade producer v6. The completed121 fresh sample remains **failed (31/32 bounded references)**. Its missed complete291-byte official historical cashback event required a strict versioned grammar correction; the native/token settlement equation was already correct and was not relaxed. Nonempty partial newer tails and unsupported historical instruction names remain rejected. The separate selected fresh ten-token set has not been used as tuning evidence; the release checkpoint records a paused successor run before captures and requires a new frozen candidate.

Final local full regression: **2,945 passed,0 failed,0 skipped**, **28,703.169313 ms**. Expanded focused security/calibration/archive/protocol tests: **277 passed,0 failed**, **6,278.487654 ms**. Production build **exited0**, compile **9.0s**. Twenty-four revision/cache/replay/Streamflow tests separately passed, preserving immutable state for prior revisions17/18 and leaving future revision20 untouched. Counts overlap, and no focused count is added to the complete regression count.

Current runtime closure: **240 files,32 API routes**; source inventory digest `10af760a231f3b33a514abc08fdbb4fc254127a68ab6be70b0609f84afe2b815`. No unresolved relative imports, known qualification mint literals, fixture imports or LLM imports were found. The exact inventory JSON is replaced in place. No UI source changed; prior325 merged tab/viewport/historical browser checks plus staged progress remain valid for the unchanged interface. Actual PostgreSQL migration/privilege/atomicity/JSONB checks still require final exact-SHA security CI; live cold/warm generalization and hosted persistence/performance remain independent acceptance gates.

## Revision20 verified native cashback settlement correction

Independent post-scan review of frozen candidate `0606a721135d6386898db6ed0049d826b8c8ef31` identified two accessible supported native Pump sales omitted by the previous producer. Their typed positive cashback was credited to a canonical program accumulator rather than the actor wallet. The former direct-sale equation omitted that distinct debit and a subsequent guard rejected nonzero cashback. The successful earlier evidence and all frozen-run results remain preserved; this finding is not erased by a recorded replay.

Routed producer v7 accepts positive cashback only for the supported legacy native SELL with the canonical accumulator at its exact original instruction role14, a unique actual account occurrence, and an independently derived PDA. Its exact lamport residual is measured after explicit System flows. The actor equation deducts only that verified credit; the curve equation reconciles actor payout, credit and independently verified fee recipients. Unsupported roles, ambiguous events, unexplained balances and explicit-payout bypasses remain rejected. Deferred credit is recorded separately from spendable quote, without asserting economic ownership or withdrawal availability. The current archive restoration contract validates the v7 optional cashback metadata and preserves prior v5/v6 proofs.

Decoder epoch/investigation revision20 invalidates completed prior algorithm snapshots through the existing exact CAS, retaining immutable facts, while future revision21 remains untouched. Final local full regression: **2,964 passed,0 failed,0 skipped**, **28,191.728591 ms**; production build **exited0**, compile **8.1s**. Separate security checks: **31 passed,0 failed**; revision/history checks24 passed, archive/cache/projection checks32 passed. Focused counts overlap the full suite and are not added to it. Synthetic positive/negative coverage includes exact-role binding, wrong-role aliasing, separately funded accumulator balances, unknown residuals and zero-cashback preservation.

Current source closure: **240 files /32 API routes**, inventory digest `ea6fb61d1dea7ae742b9fe0346636a113192670285ba26df219b42a11201247c`. No known qualification mint literals, fixture imports, LLM imports or unresolved relative imports were found. The sole baseline-new quoted address is the previously reviewed Jupiter protocol program. No UI, scoring, provider ceiling, admission or production configuration changed. Existing325 deterministic browser checks apply to unchanged UI; exact-SHA CI must rerun after publication. Recorded replay is not autonomous recovery; targeted mint-only cold/warm recovery and a genuinely fresh broader holdout remain separate acceptance gates. No private receipt or signature was added to this source audit.

## Execution recovery — revision24, 29 November 2026

Recovered the previous working tree on integration baseline `3ffc1d789e883975542f3ebaeef09934a308c651`, including both previously untracked regression files. Remote integration and checkpoint heads remain `3ffc1d7` and `da83cee` at recovery. No newer remote source was overwritten.

A fresh `npm run build` completed with **3,281 tests passed, zero failed, zero skipped**, followed by a successful production build. This reproduces the recovered revision24 final-build log. Exact committed-SHA CI, PostgreSQL and protected successor deployment remain separate gates.

Reviewed corrections preserve compact legacy assertions as quarantined discovery hints until exact fresh receipt binding, retain bounded private supersession diagnostics without displacing accepted evidence, and advance the decoder/cache epoch to24. The saved-report tab opens during user activation and consumes identity-only post-commit notifications with local polling fallback. Approved design, numerical weights and critical overrides remain unchanged. Protocol support documentation explicitly retains independent qualification limits.

Original fresh revision23 capture index independently rehashed:40records,40unique report IDs,zero hash mismatches. Original20cold plus19warm terminal renders and one interrupted warm18 remain unchanged. Eleven manually archived copies independently pass mint/revision/metadata/hash/embedded-observation checks; further manual writes remain stopped. Their associated16creator rows are qualification-namespaced; runtime readers require runtime namespace. This does not retroactively authorize the rejected operation or certify independent intelligence.

Live database capacity mode is active and configuration ready. Provider-aware allocation, isolated lanes and protected reserves replace legacy aggregate RPC caps; hourly HTTP abuse limits remain. Original warm18 reports application RATE_LIMIT on final reads, and recorded counters reached360client requests/hour. Detailed request-level historical attribution remains pending. Provider policy and principal expiry before launch-day completion is an open release gate.

Next: publish this recovered source, verify exact-SHA security/PostgreSQL/regression/browser CI, bind the resulting protected deployment through the reviewed engineering admission path, perform separately recorded warm18 retry with headroom, complete independent20token evidence comparison and actual hosted lifecycle measurements. No production promotion or archive write is authorized by this checkpoint.

## Hosted saved-assessment consistency correction

Exact source `9ffc4d2e47c2bfa3efd8a82349b476c59e6d0a88` passed GitHub run46274325360:3,281 regression tests,31security checks,actual PostgreSQL suites including151capacity assertions,production build and349browser checks. Protected preview identity was independently verified and engineering admission scoped to its exactSHA/deployment without extending credentials or touching production.

Actual hosted affected-sample revision24 refresh/warm full renders measured9,669ms and4,888ms,with first-render acknowledgements34/37ms,initial renders3,187/1,526ms and first mint evidence2,970/1,380ms. These are not function cold-start or20token qualification. A separate known creator case took12,620ms and fails the10second target;trace records3,000ms mint evidence,8,200ms bounded history starting at3,000ms,and1,340ms final readback. Original revision23 retry11,403ms remains failed for performance. No slow or interrupted result was replaced.

The hosted saved report later lost displayed coverage/critical findings because the dashboard's live expiry clock recalculated a historical saved assessment. The correction anchors saved calculations to committed IndexedDB updatedAt/createdAt metadata,ignores any supplied snapshot timestamp in props,retains all existing evidence freshness rules at that saved time,and labels the saved historical assessment explicitly. Direct live dashboards retain their timers and visibility refresh. Missing/invalid/future saved timestamps do not gain an anchor. No provider request is introduced on reopen.

Local full regression now3,283passed,0failed,0skipped;production build completed. New checks cover row-metadata provenance and saved-clock timer isolation while preserving live expiry tests. The browser suite additionally advances a saved report by24hours,reopens it,and compares complete assessment text with zero additional provider calls. Final exact-SHA CI and hosted successor verification must be recorded separately.

Fresh-cohort captures remain immutable. Independent retained-receipt token-boundary review corroborated34of42assertions;8assertions lack complete retained receipts. All20independent newest15signature pages were complete,but38of40subsequent receipt responses were truncated and rejected in full. Creator role review is incomplete;global precision and recall remain unestablished. Qualification integrity read-only checks confirm11original copies,16qualification creator rows and0qualification fact rows,with exact source hashes/embedded observations. No archive writes,raw capture uploads,manual seeding or deletion were performed during recovery.

## Final blocker resolution: complete-response reference file transport

The recovered connector response explicitly terminates with an8000character truncation marker;incomplete JSON was rejected,not blockchain evidence. A server-side file transport now collects complete finalized RPC responses with streaming byte/deadline limits and exact raw UTF8 hashes. It preserves unsafe-integer lexemes rather than round-tripping them through JavaScript numbers. The existing token-investigation route exposes this operation only in the exact provider-accounted engineering preview and same-origin download form;normal production returns404. It accepts bounded public RPC lookup parameters,not observations or classification assertions. Existing admission/debit,concurrency,production-reserve and cost protections apply. No schema migration or qualification/archive insert path was added.

The local transport tests cover large receipts,stream cancellation,truncated JSON,envelope/signature binding,lossless integers,unknown operation/URL rejection,provider throttling,production denial and artifact identity. Full exact-SHA CI and complete-file hosted download/independent review remain required. All original40outcomes remain immutable. The owner's new preservation mandate was fulfilled through a private29capture backup file with matching source hashes;the rejected Vault insert was neither retried nor replaced by an alternate Vault write. Backup files are not scanner input or qualification truth.
