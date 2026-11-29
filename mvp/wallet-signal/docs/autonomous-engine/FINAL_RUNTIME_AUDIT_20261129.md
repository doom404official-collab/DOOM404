# GLITCH autonomous runtime architecture audit — 29 November 2026

**Partially complete.** Static source generalization checks passed in the scope below. This document does not certify live discovery, independent holdout success, hosted persistence, physical Android acceptance, ten-second completion or production readiness.

## Source identity and exact scope

Prior deployed source: `ade5955d22f0d429c44995af3f8cdadcf02445b8`. This final source re-audit applies to the integrated working-tree inventory digest `ea6fb61d1dea7ae742b9fe0346636a113192670285ba26df219b42a11201247c` (SHA-256 of sorted `relative-path:content-sha256` lines joined by newline without a final newline). The final Git SHA is recorded in the release handover after this source freeze; exact-SHA CI and hosted evidence must match that source. The prior 232-file digest `372b321845e7bc49e13f0b48b5b44e86b43835aaa74b0790090de93b96272960` was independently reproduced from the deployed commit.

Entry points: every current `app/api/**/route.*` file (32 routes), plus `app/page.js`. Recursively followed literal relative `from`, side-effect `import` and literal `import(...)` paths, resolving `.js`, `.mjs`, `.jsx` and `.json`. The resulting closure contains **240 files**, enumerated below. Also inspected the normal investigation persistence migrations, including additive20261129030422_scanner_immutable_token_fact_evidence.sql,20261129030952_scanner_token_fact_proof_strengthening.sql and metadata-only20261129034443_scanner_provider_budget_window_metadata.sql, quota policy, serverless admission adapter, provider guard, and the isolated qualification CLI writer/append-only table contract. Dependencies' internal code, Vercel's deployed environment values and database contents are outside this static source certification.

## Token-specific dependency findings

No known regression-token mint literals or hardcoded transaction-signature literals were found in the audited runtime closure. The retained address constants were protocol program IDs, system/sysvar accounts, infrastructure identifiers, documented protocol sentinels/configuration, or base/quote assets. No token-name branch, fixture JSON import, preassembled token history import, or LLM investigation dependency was found in this closure. Tests and known-token replays are separate from normal mint-only investigation inputs.

`holderRecoveryGuard.mjs`, `holderActionsRecovery.mjs`, `holderRecoveryReadOnlyPreflight.mjs` and `holderPinnedRecovery.mjs` retain a historical mint/job allowlist outside this runtime closure. These are intentionally constrained offline recovery controls. Their presence is not evidence of a normal scanner dependency, and this audit does not remove or widen them. Retired reference endpoints are tested to return without accessing stores/providers.

Verified historical cache records may be reused by mint with provenance. Such reuse does not prove that an unfamiliar mint can be discovered cold. Independently reviewed Vault attribution is a permitted evidence source, not a substitute for cold-cache qualification.

## Normal evidence lifecycle

| Stage | Source behavior inspected | Certification boundary |
|---|---|---|
| Admission | Every API route is wrapped in durable admission; normal identity is bound to the intended Vercel project/integration branch and edge IP; production authorizations remain exact-SHA scoped. | Current deployment/environment and actual hosted quota behavior require live validation. |
| Provider requests | Guard requires admitted async context, charges successful debit before transport, combines caller/admission cancellation before debit/wait/dispatch, caps bounded investigation at18 logical reads and rejects late calls. At most six debit attempts wait only on an explicit one-second exhausted quota window; minute/hour/day windows ending in one second are not retried as bursts. | Configured endpoint health and consumption need live measurements. |
| Origin discovery | Primary ascending mint index, configured alternate, then bounded standard signature candidates; supported protocol roles require transaction-local verification. | Newest-first fallback is not oldest/lifetime history; unsupported creation mechanisms remain unresolved. |
| Minimal Meteora DBC creator origin | Classic-SPL initialize with the pinned16-role account layout, explicit creator/payer/mint signers, six protocol PDAs, transaction-local mint/pool/vault birth and153-byte EvtInitializePool self-CPI binding creator/config/pool/mint. Pinned official source3bde880003183cdbf8ce7fd9444cd04d43ca29d1 and recognized release IDL layout. | Only the original assigned on-chain creator role is proved. Token-2022 base initialization, arbitrary instruction versions, DBC trades, economic/off-chain identity, liquidity and release controls are not qualified. Known-reference replay and synthetic cases do not constitute final fresh/hosted qualification. |
| Token-account discovery | Current owner inventory, creation-account metadata, retained finalized ownership associations and a derived ATA retrieval candidate. | Derived ATA is explicitly not ownership proof. Arbitrary unknown closed non-ATA accounts are not comprehensively discoverable. |
| History retrieval | Mint/creator/target-bound opaque cursor, explicit pagination metadata, bounded continuation, decoder epoch replay and exhausted-window refresh. New compact page manifests distinguish retrieved receipt identities from rotating raw cache contents. | Same index's reported window end is not lifetime history; actual request/persistence traces must establish retrieval defects. Cache absence alone does not. |
| Independent issuance | Direct SPL/Token-2022 mintTo/mintToChecked facts are recovered from finalized origin candidates even where economic creator attribution is unresolved. Exact instruction identity, actual token program, observed authority signer roles and applicable destination balance boundaries are retained. | Missing historic balance metadata is explicitly instruction-only. Mint authority, allocation recipient and economic creator remain separate; program-CPI issuance and mixed destination movements remain unsupported. No risk or coverage points are added. |
| Decoding/classification | Protocol-aware trade/reward/receipt/burn/escrow producers; exact raw-unit ledger; instruction-key dedup; conflicting proof/class/amount variants are quarantined. | Supported layouts only. Signed-transfer correction authenticates reconstructed checked and plain outer Transfer messages, binds absent-mint classic transfers through exact balance metadata, validates source/destination/native boundaries and constrains up to two ATA setup instructions. An existing source setup must be idempotent; destination birth requires exact supported CPI/rent evidence. Its live cold/warm and unrelated-token acceptance remains a separate gate. |
| Provenance | Verified events with matching retained receipts carry mint, provider/method, signature/instruction identity, slot, timestamp, amount, decoder and attribution basis. Retained events lacking a current receipt are not labelled newly fetched. | Generic pipeline decoder-version fallback exists; producer-specific provenance is preferable where implemented. |
| Persistence | CAS lease finish stores bounded observation and invokes both the existing creator-event archive and additive issuance/recipient fact archive atomically; qualification trigger writes isolated run/SHA namespace records. Generic fact table grants select/insert only to service role; no update/delete grant. A stronger balance proof can append alongside earlier instruction-only evidence without replacing its provenance. Table RLS and service-only grants are defined in migrations. | Source definitions and isolated tests are not current hosted database verification. A failed size/lease/archival write fails the finish. |
| Warm reuse | Revalidates durable origin receipt, reuses bounded successful mint-matched receipts, preserves earlier verified events/associations and strictly bound material targets after original raw-receipt eviction. Reserves two reads for a retained material target, refreshes current controls and separately resumes downstream history. | The corrected runtime queries service-only mint/creator-bound immutable creator events after freshly establishing creator attribution. It separately restores creator-independent issuance transaction groups and original material target primitives. Exact text integers, provenance, current supported producer contracts, finite response sizes and conflict quarantine are checked before reuse. These source corrections require hosted verification; an archive write alone still does not prove restoration. Independent issuance facts and recipient-history events are now included in additive scanner_token_fact_evidence archival hooks; the separate creator.events archive contract is preserved. Both fact categories are also retained in bounded CAS observations. Archive write durability, retained observation reuse and automatic archive restore are distinct. |
| Public reporting | Raw transaction cache and creator pagination checkpoint are stripped. Risk scores remain evidence-gated and history-complete stays false for bounded scans. | Nested recipient-history private cursors/diagnostics and retrieval manifests are stripped; a nonmutating privacy regression passes. Collapsed issuance/material evidence renders through the existing investigation envelope. Saved reports are snapshots, not proof of refreshed dynamic state. |

## Subsequent failed candidate and bounded corrections

The prior frozen4c9e73de845b7bc7bce9b2cac67493d313c31ed3 fresh sample failed qualification. Seven classic plain transfers with existing-source/new-destination ATA setup were missed; separate initial Pump purchase boundary defects were also identified. Its protected hosted DCTY/ANSEM attempts were interrupted. None is relabelled as a successful final fresh or hosted run.

The new signed-transfer producer version2 covers the exact authenticated plain/checked transfer contracts. Pump routed producer version5 adds only a canonical mint-bound curve-v2 trailing PDA for recognized buy-v2 account layouts and a transaction-wide native-v3 shared buyback proof for distinct direct buyers. Each relevant leg must prove its typed event, exact token/quote amount, signer/PDA contract and actor native boundary; shared recipient/curve totals reconcile independently. Target ambiguity, extra target custody movements and unsupported combinations still fail closed. The specialized independent V1 proof path was not relaxed. These trade proofs consume finalized parsed protocol evidence; unlike the signed transfer producer, they do not claim a reconstructed wire-signature proof.

History decoder epoch19 and investigation revision19 invalidate prior assessed algorithm snapshots for replay without deleting verified facts or immutable target associations. Concentration transport has5000ms headroom within its unchanged9000ms route ceiling; the former2500ms local timer could expire during pacing and guard waits before getTokenSupply dispatch. New cancellation/window tests reproduce the old failure and reject late transport. The metadata-only SQL body preserves every quota, lock, lease, debit and privilege condition. Actual hosted end-to-end timing remains a separate acceptance gate.

Offline postscan tooling now keeps independently discovered origin/account pages separate from assertion-selected receipt capture. Only after every selected cold/warm snapshot exists does it union asserted creator-event signatures, reuse retained discovery receipts and fetch missing raw transactions from the existing Helius endpoint. It performs no event classification, imports no engine proof producer and supplies no references to scans. Eighteen logical reads,1MB serialized reference and96KB individual receipt caps are enforced; unavailable, failed, malformed, conflicting, budget-limited and oversized evidence stays explicitly unfetched. Complete raw receipt capture is not event precision or a lifetime claim. A conservative UTC-minute scheduler waits before admission when worst-case planned calls plus own tracked attempts exceed30; it holds no scan lease during that wait and shared database quotas remain authoritative for other traffic and actual dispatches.

## Important bounded-state limitations

- Issuance retention now bounds the serialized view to64KiB and retains whole transaction groups, preserving destination-balance reconciliation. The original256-fact projection measured317,478bytes; its oversized groups are now omitted with an explicit retention-bound diagnostic and historyComplete=false. The262,144-byte CAS ceiling is unchanged. Conflicting immutable signatures are now quarantined before byte/count retention decisions. The oversized128-fact group versus retained contradictory amount reproducer is covered by regression; no old conflicting assertion survives because its replacement group exceeds the view budget. Oversized unretained groups remain explicitly incomplete and are not claimed archived.
- Raw immutable receipts are deliberately capped at four receipts and96KB total, with24KB per receipt. The cache preserves origin plus recent eligible receipts. Its absence does not establish that the provider never returned a transaction.
- Decoder epoch changes reset assessed history cursors while preserving earlier verified events and historical account associations. This enables replay of instructions rejected under an older decoder even when their raw receipt was rotated out.
- `scanner_finish_investigation_v1` defines15-second expiry when `adaptiveCreator.paginationRemaining` is true and one-hour expiry otherwise. Known material-recipient budget deferral, unavailable downstream history and non-exhausted/missing-pagination outcomes participate in that signal. Before the existing claim, runtime CAS invalidation also expires exactly matched completed material-control snapshots at60seconds without deleting immutable facts or changing a running lease. Exhausted bounded address history still does not certify lifetime or subsequent-movement completeness.
- Primary-to-secondary fallback now restarts the target without the primary cursor, clears prior-index cursor hashes and resets page counts. Provider-specific pagination is not portable; no cross-index completeness equivalence is inferred.
- `current-creator` initially has a smaller single-provider origin path than the bounded investigation. Final hosted refresh must establish that deeper recovered attribution actually reaches the report.
- Independent holder recent-history requests run through Promise.allSettled for up to three preselected addresses; all charged operations drain before deterministic merge. A recoverable core-provider error keeps holder evidence unassessed while preserving independently obtained creator/material evidence in the core observation. Durable quota/deadline denial still aborts the admitted hosted request and may prevent committing that observation; it is not bypassed by the core catch. The original18-read ceiling and provider admission guard remain unchanged.
- Saved-report first-render measurement uses an atomic IndexedDB read/write claim outside progressive props; concurrent tabs and later reopens cannot each become a new live sample. The observed sample remains browser execution evidence, not physical Android or full hosted qualification.
- Page-level rejection reasons, unsupported decoder diagnostics and event provenance are bounded summaries. They are not a full raw transaction archive or a lifetime completeness certificate.
- No cache deletion, manual evidence seeding, authentication relaxation, provider-budget increase or production promotion was performed by this audit.

## Validation performed

Prior focused source re-audit: **230 passed,0 failed** across `independent-reference-collector.test.mjs`, `dbc-creator-origin.test.mjs`, `native-initial-purchase-boundary.test.mjs`, `provider-burst-deadline.test.mjs`, `provider-budget-window-metadata.test.mjs`, `creator-signed-transfer-boundary.test.mjs`, `scanner-security.test.mjs`, `scanner-release-gate.test.mjs`, `autonomous-generalization.test.mjs`, `investigation-cache-boundary.test.mjs`, `creator-event-provenance.test.mjs`, `material-retention-target.test.mjs`, `material-retention-worker.test.mjs`, `token-issuance-facts.test.mjs` and `completed-report.test.mjs`. These include unrelated-mint generalization, retired endpoint isolation, import-graph fixture exclusion, exact raw provenance, cache privacy including nested downstream cursors, revision invalidation, quota/deadline rejection, reviewed release gates, raw-cache eviction retention, source-target binding, parallel failure draining, creator-independent issuance atomic report-render claim behavior, strict classic/Token-2022 signed transfers, constrained native multi-buyer/genesis boundaries, DBC creator/payer/event/PDA separation, caller cancellation and unchanged quota-window accounting, and postcapture reference isolation/budgets. They do not replace the full integrated regression suite or hosted acceptance.

Reproduction:

```sh
node --test tests/independent-reference-collector.test.mjs tests/dbc-creator-origin.test.mjs tests/native-initial-purchase-boundary.test.mjs tests/provider-burst-deadline.test.mjs tests/provider-budget-window-metadata.test.mjs tests/creator-signed-transfer-boundary.test.mjs tests/scanner-security.test.mjs tests/scanner-release-gate.test.mjs tests/autonomous-generalization.test.mjs tests/investigation-cache-boundary.test.mjs tests/creator-event-provenance.test.mjs tests/material-retention-target.test.mjs tests/material-retention-worker.test.mjs tests/token-issuance-facts.test.mjs tests/completed-report.test.mjs
```

## Final integrated source re-audit and retention correction

- The runtime closure now contains **240 files**, **32 API routes** and the homepage entry point. All literal relative imports resolve. No known regression/qualification mint literal, hardcoded transaction signature, fixture/docs/tooling import or LLM package import was introduced in that closure. The sole new quoted address constant relative to the prior audited closure is the official Jupiter Lock program; it is protocol configuration, not token-specific evidence.
- Signed-transfer contract v3 additionally authenticates up to two constrained third-party native outflows after the target token transfer by reconstructing the entire signed message and reconciling every account's native delta. It does not identify a tip service or economic purpose, and does not infer a purchase or sale from those outflows. Existing v2 contracts remain supported.
- Jupiter Lock support includes documented direct V2 create/claim proof and separately verified current account/control observations, as bounded in the concurrent-checkpoint section below. Escrow deposit and withdrawal remain separate classes. Historical flows alone do not establish current balances or controls; a fresh account snapshot and independently bound loader-header observation are required for their respective claims. Beneficial ownership, unrestricted selling ability and permanent locking remain unproved. The existing weights and numeric risk bands are unchanged.
- Archive reads are joined to caller and durable-admission cancellation, are limited to four seconds each and stream at most 196,608 bytes. Creator and issuance reads allow at most 512 rows; material target reads allow at most 64. Three archive reads can add up to twelve seconds of database wait; hosted measurement is required.
- Current producer contracts may restore verified facts without rotating raw receipts. Obsolete/generic producer rows remain rejecting instruction variants. An exact obsolete row may be superseded only by a currently supported proof reverified against an actually retrieved finalized receipt, or by the stricter exact immutable material-target proof; contradictory amount/class/account variants remain quarantined. Previously retained unarchived snapshots retain their existing trust boundary.
- A reproducible combined archive view exceeded the unchanged 262,144-byte CAS ceiling: separately permitted creator (196,297 bytes), issuance (195,882 bytes) and material (55,023 bytes) reads combined with a fresh DCTY recorded-receipt pass produced a 435,491-byte PostgreSQL jsonb-text observation on the merged revision18 source. The new final projection preserves all freshly recovered events/issuance, every rejected instruction group and raw receipts. After complete conflict checks it may omit only already archived event groups or whole archived issuance transactions. Freshly verified Jupiter current-control binding proofs are protected, and their current observations/header data survive projection only for an exactly unchanged immutable target and complete historical proof arrays. It preserves every fresh receipt-backed event and accepted issuance group entering the final projection, and recomputes dependent ledgers/accounting/historical escrow views and exposes an explicit incomplete retention diagnostic; the immutable archive remains unchanged. The reproducer now fits at 261,015 PostgreSQL jsonb-text bytes (249,070 compact bytes) while retaining every fresh event and all 26 fresh reward identities. It fails closed if protected new evidence still cannot fit. Authoritative validated full-proof archive keys (including proof strength, account/control fields, historical schedules, quote settlements and original provenance) also authorize omission when warm deduplication keeps an unmarked previous-snapshot event; differing amount/account/proof keys do not. Retained events whose raw receipt is absent have a prior-pass retrieval flag cleared while their original provider and observation time remain unchanged.
- The additive material-target migration defines service-only invoker functions and atomic runtime/isolated-qualification triggers on the existing RLS fact archive. It does not backfill unavailable historical primitives, relax provider budgets, alter existing CAS/quota functions or grant public access. Actual disposable-PostgreSQL CI and current hosted migration compatibility remain separate acceptance gates.
- Final local full regression: **2,945 passed, 0 failed, 0 skipped**, 28,703.169313 ms. Production build exited 0. Expanded focused security/calibration/material/archive/protocol run: **277 passed, 0 failed**, 6,278.487654 ms. Counts overlap; do not add focused counts to the total. The persistence validation script remained `SKIPPED_NOT_OPTED_IN` locally and is not a hosted-persistence certificate.
- Merged browser fixture verification passed128 saved-report/tab/viewport checks, staged progress/quota communication, and197 historical/current-control evidence checks with no errors or external calls. A stale history-only warning expectation was corrected to enforce the existing5%finding/20%prominence distinction; separate historical-only and current>=20%negative/positive scenarios were added. Details are recorded in the engineering checkpoint. Fixture timing is not hosted timing or physical Android acceptance. Exact-SHA security/regression CI and live autonomous qualification must be rerun against the published final candidate.

## Audited runtime file inventory

All paths below are relative to `mvp/wallet-signal/`:

- `app/EvidenceHUD.jsx`
- `app/GlitchV11Dashboard.jsx`
- `app/HolderBubbleMap.jsx`
- `app/PracticalAssessmentPanel.jsx`
- `app/TokenHistoricalFacts.jsx`
- `app/TokenIntelligenceHUD.jsx`
- `app/api/creator-evidence/route.js`
- `app/api/creator-holdings/route.js`
- `app/api/creator/route.js`
- `app/api/current-creator/route.js`
- `app/api/current-liquidity/route.js`
- `app/api/glitch/route.js`
- `app/api/history/route.js`
- `app/api/holder-assessment/route.js`
- `app/api/holder-evidence-tick/route.js`
- `app/api/holder-frozen-observation/route.js`
- `app/api/holder-network-merge-controlled/route.js`
- `app/api/holder-scan-recovery/route.js`
- `app/api/holder-scan-scheduler/route.js`
- `app/api/holder-scan-start/route.js`
- `app/api/holder-scan-status/route.js`
- `app/api/holder-scan-tick/route.js`
- `app/api/holder-scan-worker/route.js`
- `app/api/internal/holder-scan-smoke/route.js`
- `app/api/liquidity-archive-state-verify/route.js`
- `app/api/liquidity-historical-rpc-probe/route.js`
- `app/api/liquidity-transaction-evidence/route.js`
- `app/api/live-holder-connections/route.js`
- `app/api/lp-holder-evidence/route.js`
- `app/api/pool-account-evidence/route.js`
- `app/api/scoring-evidence/route.js`
- `app/api/token-concentration/route.js`
- `app/api/token-current/route.js`
- `app/api/token-extensions/route.js`
- `app/api/token-investigation/route.js`
- `app/api/token-liquidity/route.js`
- `app/api/transactions/route.js`
- `app/api/wallet/route.js`
- `app/page.js`
- `lib/alchemyExecutableQuotesV2.mjs`
- `lib/allocationControlEvidence.mjs`
- `lib/archiveTransaction.js`
- `lib/assessmentBounds.mjs`
- `lib/autonomousOriginFallback.mjs`
- `lib/boundedCreatorOriginV2.mjs`
- `lib/boundedTokenInvestigation.mjs`
- `lib/canonicalHolderObservation.mjs`
- `lib/completedReport.mjs`
- `lib/concentrationContext.mjs`
- `lib/creatorAcquisitionLedger.mjs`
- `lib/creatorArchiveRestore.mjs`
- `lib/creatorBehaviourV2.mjs`
- `lib/creatorDirectMovement.mjs`
- `lib/creatorEventProvenance.mjs`
- `lib/creatorEvidence.js`
- `lib/creatorHistoricalSellPath.mjs`
- `lib/creatorHistoricalSourceOwnership.mjs`
- `lib/creatorHistoryAccountingV1.mjs`
- `lib/creatorHoldings.js`
- `lib/creatorInitialAllocationEvidence.mjs`
- `lib/creatorInvestigationCheckpoint.mjs`
- `lib/creatorLaunchTransactionReconciliation.mjs`
- `lib/creatorLiquidityDisplayV11.mjs`
- `lib/creatorOriginResolver.js`
- `lib/creatorOutflowReconciliation.mjs`
- `lib/creatorReceiptReconciliation.mjs`
- `lib/creatorSellingEvidence.mjs`
- `lib/creatorSellingLedgerEvidence.mjs`
- `lib/creatorSignedBurnBoundary.mjs`
- `lib/creatorSignedBurnProofV2.mjs`
- `lib/creatorSignedTransferBoundary.mjs`
- `lib/creatorTokenHistoryV1.mjs`
- `lib/creatorVerifiedAcquisitionClassifier.mjs`
- `lib/creatorWalletObservation.mjs`
- `lib/currentLpObservation.mjs`
- `lib/currentPoolIdentity.mjs`
- `lib/currentPoolReserves.mjs`
- `lib/dashboardEvidenceBridge.mjs`
- `lib/dashboardEvidenceRead.mjs`
- `lib/dbcCreatorOrigin.mjs`
- `lib/dbcTradeBoundary.mjs`
- `lib/decisionSummary.js`
- `lib/directHolderTransfers.mjs`
- `lib/evidenceFreshnessV1.mjs`
- `lib/evidenceHudPresentation.mjs`
- `lib/externalHolderNetworkEvidence.mjs`
- `lib/frozenHolderSnapshot.mjs`
- `lib/glitchAttributeEnginesV11.mjs`
- `lib/glitchDashboardEvidenceV11.mjs`
- `lib/glitchRiskIndicators.js`
- `lib/glitchScoringV11.mjs`
- `lib/holderAllocationClassification.mjs`
- `lib/holderCandidateExpansion.mjs`
- `lib/holderCollectionLineage.mjs`
- `lib/holderConnectionGraph.mjs`
- `lib/holderEligibleViewPolicy.mjs`
- `lib/holderEvidenceBatch.mjs`
- `lib/holderEvidenceStore.mjs`
- `lib/holderFrozenObservation.mjs`
- `lib/holderHistoricalPreviewV11.mjs`
- `lib/holderHistoryCheckpoint.mjs`
- `lib/holderHistoryEngine.mjs`
- `lib/holderHistoryPagination.mjs`
- `lib/holderIntelligenceDisplayV11.mjs`
- `lib/holderJobStore.mjs`
- `lib/holderMapPresentation.mjs`
- `lib/holderNetworkCheckpoint.mjs`
- `lib/holderNetworkTransfers.mjs`
- `lib/holderRecoveryBudget.mjs`
- `lib/holderRelationshipsV2.mjs`
- `lib/holderRoundRobin.mjs`
- `lib/holderScanWorker.mjs`
- `lib/holderSetIdentity.mjs`
- `lib/holderTransactionError.mjs`
- `lib/holderTransferContext.mjs`
- `lib/holderWorkerExecution.mjs`
- `lib/intelligenceVault.mjs`
- `lib/jupiterLockAllocationControls.mjs`
- `lib/jupiterLockAllocationPresentation.mjs`
- `lib/jupiterLockCreatorMovement.mjs`
- `lib/launchLabCreatorOrigin.mjs`
- `lib/launchLabTradeBoundary.mjs`
- `lib/launchpadEvidence.js`
- `lib/liquidityAmbiguityDiagnostics.mjs`
- `lib/liquidityArchiveStateDecoder.mjs`
- `lib/liquidityCreatorFeeRoutingReview.mjs`
- `lib/liquidityCreatorUpdateEvidence.mjs`
- `lib/liquidityEvidenceCheckpoint.mjs`
- `lib/liquidityFeeRecipientAuthorization.mjs`
- `lib/liquidityFeeSettlementAssessment.mjs`
- `lib/liquidityFeeSettlementTransfers.mjs`
- `lib/liquidityFeeSweepAccounts.mjs`
- `lib/liquidityHistoricalDecoder.mjs`
- `lib/liquidityHistoricalFeeAuthorization.mjs`
- `lib/liquidityHistoricalRpcProbe.mjs`
- `lib/liquidityHistoricalStateRequirements.mjs`
- `lib/liquidityInstructionBytes.mjs`
- `lib/liquidityLpHolderEvidence.mjs`
- `lib/liquidityLpMintEvidence.mjs`
- `lib/liquidityLq09Reconciliation.mjs`
- `lib/liquidityParsedV1.mjs`
- `lib/liquidityPoolAuthority.mjs`
- `lib/liquidityReadController.mjs`
- `lib/liquidityRpcFailure.mjs`
- `lib/liquidityRpcVersionFallback.mjs`
- `lib/liquidityScoringProjection.mjs`
- `lib/liquiditySharingConfigEvidence.mjs`
- `lib/liquiditySwapDirection.mjs`
- `lib/liquidityTransactionEvidence.mjs`
- `lib/liquidityTransactionRelevance.mjs`
- `lib/liquidityTransactionSelection.mjs`
- `lib/liquidityVaultEvidence.mjs`
- `lib/liquidityVaultTransactionDeltas.mjs`
- `lib/liquidityVersionProbe.mjs`
- `lib/liquidityWorkerEvidenceGuards.mjs`
- `lib/materialAllocationPresentation.mjs`
- `lib/materialTargetArchive.mjs`
- `lib/materialTransferRecipient.mjs`
- `lib/mintAuthorityEvidence.mjs`
- `lib/mintBaseObservation.mjs`
- `lib/mintInitializationEvidence.js`
- `lib/nativeMultiBuyBoundary.mjs`
- `lib/nativeTradeLamports.mjs`
- `lib/poolEvidence.js`
- `lib/practicalScoringV2.mjs`
- `lib/prepareHolderScanSnapshot.mjs`
- `lib/providerUsage.mjs`
- `lib/publicHolderScanView.mjs`
- `lib/pumpAmmInstructionEvidence.mjs`
- `lib/pumpAmmParsedTransactionEvidence.mjs`
- `lib/pumpAmmPoolState.mjs`
- `lib/pumpAmmWithdrawalEvidence.mjs`
- `lib/pumpFunBondingCurveDerivation.mjs`
- `lib/pumpFunBuyInstruction.mjs`
- `lib/pumpFunBuyInstructionGroups.mjs`
- `lib/pumpFunCreation.mjs`
- `lib/pumpFunCreatorBuyPromotion.mjs`
- `lib/pumpFunCreatorBuyReceipt.mjs`
- `lib/pumpFunCreatorBuyReconciliation.mjs`
- `lib/pumpFunCreatorBuySettlement.mjs`
- `lib/pumpFunCreatorSettlement.mjs`
- `lib/pumpFunHistoricalPoolOwnership.mjs`
- `lib/pumpFunIndependentBuySettlement.mjs`
- `lib/pumpFunPoolTokenObservation.mjs`
- `lib/pumpFunSellCandidates.mjs`
- `lib/pumpFunSellInnerInstructionGroups.mjs`
- `lib/pumpFunSellInstruction.mjs`
- `lib/pumpFunSellInstructionLink.mjs`
- `lib/pumpFunSellTokenPath.mjs`
- `lib/pumpFunSellTokenTransfers.mjs`
- `lib/pumpFunSettlementEvidenceExtractor.mjs`
- `lib/pumpHolderRewardReceipt.mjs`
- `lib/pumpLaunchEvidence.js`
- `lib/pumpLegacyTradeLayout.mjs`
- `lib/pumpLiquidityAssessmentV2.mjs`
- `lib/pumpTradeEvent.mjs`
- `lib/quoteFailureEvidence.mjs`
- `lib/raydiumCpmmAssessmentV2.mjs`
- `lib/reconcileHolderSnapshot.mjs`
- `lib/reliableConnection.js`
- `lib/resolveCachedCreator.mjs`
- `lib/restoredArchiveProjection.mjs`
- `lib/riskCalibrationV1.mjs`
- `lib/riskMethodology.mjs`
- `lib/routedTokenTrade.mjs`
- `lib/scanPresentationState.mjs`
- `lib/scanReadScheduler.mjs`
- `lib/scanTiming.mjs`
- `lib/scannerAdmission.mjs`
- `lib/scannerProviderGuard.mjs`
- `lib/scannerQuotaStore.mjs`
- `lib/scannerRequestContext.mjs`
- `lib/scannerTrace.mjs`
- `lib/securityAssessmentV2.mjs`
- `lib/securityConfigurationV2.mjs`
- `lib/selectedHolderEvidenceJob.mjs`
- `lib/sharedCreatorOriginV1.mjs`
- `lib/solanaTokenBalanceAccountResolver.mjs`
- `lib/stagedTokenScan.mjs`
- `lib/stonkFunEvidence.js`
- `lib/streamflowAllocationControls.mjs`
- `lib/streamflowAllocationDiscovery.mjs`
- `lib/streamflowAllocationProjection.mjs`
- `lib/streamflowCreatorMovement.mjs`
- `lib/streamflowFundingBoundary.mjs`
- `lib/token2022BinaryMint.mjs`
- `lib/tokenAccountOwnership.js`
- `lib/tokenAssessmentV11.js`
- `lib/tokenControlsDisplayV11.mjs`
- `lib/tokenFactArchiveRestore.mjs`
- `lib/tokenInsights.js`
- `lib/tokenIntelligencePresentation.mjs`
- `lib/tokenInvestigationStore.mjs`
- `lib/tokenIssuanceFacts.mjs`
- `lib/tokenMintControls.mjs`
- `lib/tokenTransferFeeEvidence.mjs`
- `lib/top20NetworkScore.mjs`
- `lib/traderRiskExplanations.mjs`
- `lib/verifiedHolderConcentrationAssessment.mjs`
- `lib/verifiedHolderConnections.mjs`

## Concurrent source checkpoint integrated before final qualification

The integration branch advanced to `121e38f41ac5cb94666e1cfd215f2a8c82998273` while archive recovery source `dad0ddc3b658ca4b7c09d8c2a35660f580a949a7` was being frozen. Both source checkpoints are preserved. Their integrated candidate uses decoder epoch/investigation revision18 and requires new exact-SHA CI and a distinct unseen sample. No frozen121 run is relabelled as final integrated qualification.

Direct Meteora DBC trading is limited to the pinned classic-SPL 15-role exact-in swap, quote-denominated fees, no referral, three consistent self-CPI swap events, canonical pool/vault roles and exact token/native boundaries. Temporary WSOL creation/closure must reconcile. CPI routes, Token-2022, unsupported fee/version modes and additional token movements remain unsupported. The worker accepts a trade only when exactly one trade producer proves it; competing proofs remain ambiguous.

Jupiter Lock support covers direct V2 create/claim under the pinned SDK IDL0.4.0 commit `e8a407a08cdc8ba276150ce665e67b599bfa947e`, canonical escrow/ATA, exact transferChecked movement and self-CPI event, creation schedule and balance reconciliation. Deposits and withdrawals remain distinct ledger flows; a claim is not a sale. Historical creation/claim amounts are never substituted for current balances or added to exposure. Unsupported cancellation, recipient updates, transfer-hook remaining accounts and arbitrary variants fail closed.

Current Jupiter observations use up to two reads within the unchanged18-request investigation ceiling, with two reserved slots when recognized historical targets exist. At most three allocations share a finalized account snapshot; escrow/mint/token layouts, creation binding and supply denominator are verified separately from an optional sliced upgradeable-loader header. Failed refresh removes freshness claims rather than reusing stale balances. Public presentation accepts current observations for60seconds and keeps historical and current slots/timestamps separate. Observed recipient-update/cancel modes describe protocol rights; they do not establish beneficiary ownership, creator control over the recipient, transferability, bytecode equivalence, internal administrative behavior or permanent locking. The loader authority is a header-only observation. Raw `jupiterLockControlInputs` are retained privately and removed by the public observation projection.

All support statements above are source implementation boundaries; final integrated live and hosted acceptance remains separate. The signed ancillary-transfer producer preserves authenticated outgoing-only native companions with bounded distinct destinations and unresolved economic purpose. Incoming token/native combinations and native counterparty settlement remain unsupported. Historical-only Jupiter evidence stays contextual; current material warnings require freshly verified current evidence and existing thresholds, without numerical score or coverage changes.

Independent source review additionally read pinned official Meteora `event.rs`, `ix_swap.rs`, `process_swap.rs`, `swap_exact_in.rs`, `state/fee.rs`, `state/virtual_pool.rs` and `params/swap.rs`. The three event layouts and quote-fee/exact-in semantics match the supported decoder contract. The release0.1.6 IDL alone does not include EvtSwap3; the pinned source does. Thirty-four unrelated positive/negative DBC decoder tests passed; this is source/synthetic verification, not fresh live qualification. A curve-complete swap emitting an additional event remains outside the current exact-three-event producer scope.

## Revision19 historical event grammar correction

Latest integrated engineering checkpoint before this correction: `48a2bcf2ed250f5e3548ec3f5a4cb6b50a87d2a0`; original deployed/audit baselines above remain historical comparisons. Independent post-scan review of the earlier121 candidate found31/32 bounded reference events, so that sample remains failed qualification. The missed accessible event used a complete291-byte historical Pump cashback TradeEvent schema. Existing token/native settlement math already reconciled; the reusable event reader incorrectly required the newer buyback tail.

The correction accepts only the complete pinned historical cashback schema from official `pump-public-docs` commit `82dacacf15ca93dc0444ab38714f2226210a0a3d`, ending exactly after cashback with its documented buy/sell/buy_exact_sol_in names. A nonempty partial newer buyback tail still fails closed; the existing newer prefix contract and all actor/token/native/fee settlement checks are preserved. Routed producer v6 records which supported grammar was read; v5 archival proofs remain accepted under their prior verified settlement contract. Epoch/investigation revision19 expires earlier algorithm snapshots without deleting immutable facts.

Added coverage includes49 event-grammar tests and9 movement tests, with all previous tests preserved. The final local complete regression reports **2,945 passed,0 failed,0 skipped**; the expanded focused suite reports **277 passed,0 failed**. Recorded private replay and synthetic parser coverage are not autonomous live recovery or fresh qualification. The paused48 qualification sample has not been relabelled as acceptance, and the separately recorded untouched fresh selection must run only after the revision19 candidate is frozen. Exact-SHA CI and actual hosted/live qualification remain required. No UI source changed for this grammar correction; the existing merged325 browser checks and staged-progress acceptance remain applicable to the unchanged interface.

## Revision20 verified native cashback settlement correction

Independent post-scan review of frozen candidate `0606a721135d6386898db6ed0049d826b8c8ef31` identified two accessible supported native Pump sales omitted by the previous producer. Their typed positive cashback was credited to a canonical program accumulator rather than the actor wallet. The former direct-sale equation omitted that distinct debit and a subsequent guard rejected nonzero cashback. The successful earlier evidence and all frozen-run results remain preserved; this finding is not erased by a recorded replay.

Routed producer v7 accepts positive cashback only for the supported legacy native SELL with the canonical accumulator at its exact original instruction role14, a unique actual account occurrence, and an independently derived PDA. Its exact lamport residual is measured after explicit System flows. The actor equation deducts only that verified credit; the curve equation reconciles actor payout, credit and independently verified fee recipients. Unsupported roles, ambiguous events, unexplained balances and explicit-payout bypasses remain rejected. Deferred credit is recorded separately from spendable quote, without asserting economic ownership or withdrawal availability. The current archive restoration contract validates the v7 optional cashback metadata and preserves prior v5/v6 proofs.

Decoder epoch/investigation revision20 invalidates completed prior algorithm snapshots through the existing exact CAS, retaining immutable facts, while future revision21 remains untouched. Final local full regression: **2,964 passed,0 failed,0 skipped**, **28,191.728591 ms**; production build **exited0**, compile **8.1s**. Separate security checks: **31 passed,0 failed**; revision/history checks24 passed, archive/cache/projection checks32 passed. Focused counts overlap the full suite and are not added to it. Synthetic positive/negative coverage includes exact-role binding, wrong-role aliasing, separately funded accumulator balances, unknown residuals and zero-cashback preservation.

Current source closure: **240 files /32 API routes**, inventory digest `ea6fb61d1dea7ae742b9fe0346636a113192670285ba26df219b42a11201247c`. No known qualification mint literals, fixture imports, LLM imports or unresolved relative imports were found. The sole baseline-new quoted address is the previously reviewed Jupiter protocol program. No UI, scoring, provider ceiling, admission or production configuration changed. Existing325 deterministic browser checks apply to unchanged UI; exact-SHA CI must rerun after publication. Recorded replay is not autonomous recovery; targeted mint-only cold/warm recovery and a genuinely fresh broader holdout remain separate acceptance gates. No private receipt or signature was added to this source audit.


## Provider-aware capacity source stage (not activated live)

The current working-tree import closure contains **241 files / 32 API routes**, digest `ed43057690067aa367a146ec02b48020a77a51afe5567308507416de341a86ef`. Every literal relative import resolves. The added `lib/scannerCapacityRequest.mjs` classifies actual bounded transport bodies and configured HTTPS endpoints; caller-supplied pricing, lane and account labels do not establish authorization. Request-object bodies are read through bounded clones. Provider-aware admission must retain durable identity, charging, leases, deadlines, cancellation and cross-instance enforcement.

The additive migration `20261129073933_scanner_provider_capacity_allocations.sql` has reviewed SHA-256 `0792f6a4bd6d279953f4e53b7dbdb8827525a17c56f7004591b83434206d11a8`. Source-stage validation reports 3,035 full regression tests and a successful production build; actual isolated PostgreSQL validation reports 133 assertions. Independent final source security review passed, including 102 focused JavaScript/security checks (overlapping the full suite). Exact final SHA and CI remain pending at this audit update. No live activation, configured reserve, migration application, provider-tier throughput or new hosted qualification follows from these results.

Historical 6,000 global/Alchemy and 1,000 Helius request ceilings are application SQL admission caps, not provider account entitlements. The verified Alchemy snapshot through 29 November 07:32 UTC reports 721,510 month-to-date compute units and $0.38 used of $10 for November 1–December 1 ($9.62 remaining). Production $8, engineering $1 and $0.62 buffer remain a proposal, not configured allocations. Helius credits/tier and actual account throughput remain unverified. Owner authorization for reviewed migration work is granted, but live changes remain gated on usable backup/recovery verification and all mandatory safety checks. Prior exact-SHA known-core, fresh-holdout failures, hosted and performance limitations retain their original source lineage.

## Sliding-rate correction checkpoint

The still-unapplied capacity migration now enforces actual trailing time windows rather than fixed epoch buckets. Private, canonical dispatch/group receipts retain rate history across financial-window boundaries, configured duration changes and transport/logical counting changes. Indexed bounded pruning removes only rate receipts older than every supported rolling duration; billing, audit, alerts and blockchain evidence remain intact. This permits separately reserved production and engineering access to low-throughput method families without a boundary burst or disabling supported investigations.

Reviewed migration SHA-256: `dab590ffc5bdfec2fa2e5ba3849069d35ae13383ff7ab62391e2963958cfd941`. Local full regression: **3,040 passed**; actual isolated PostgreSQL capacity suite: **151 assertions passed**, preserving previous checks. Existing admission and immutable-persistence PostgreSQL suites also passed. Exact successor SHA CI must run after publication. Runtime closure remains **241 files / 32 API routes**, digest `ed43057690067aa367a146ec02b48020a77a51afe5567308507416de341a86ef`; no normal runtime decoder or scoring change was introduced.

Owner-supplied account screenshots now establish current plan allowances and displayed throughput. Backup availability was confirmed using the owner's screenshot and target-project confirmation; this is not a performed restore test. The separately authorized material-target archive migration was applied and bounded post-DDL checks passed. The capacity migration remains uninstalled and inactive at this source checkpoint. Protected hosted qualification, archive restoration/reuse and end-to-end performance remain separate outstanding gates. Operational account values and private evidence are excluded from this source supplement.


## Hosted admission correction source stage — candidate pending

Prior frozen source `ee114a68d91b43e8919f8914ecf5acb66b5b20e8` is retained with its live attempt outcomes. Normal protected authentication and provider-aware activation succeeded. A known-token hosted attempt persisted bounded metadata/current-creator/history completion but the overall scan remained interrupted: valid DAS named parameters were rejected as `INVALID_RPC_OPERATION`, and an existing configured Alchemy quote REST path was rejected as `PROVIDER_NOT_CONFIGURED`. These are demonstrated runtime defects, not a successful full hosted qualification. The prespecified fresh cohort remains unused.

The working correction allows plain named JSON-RPC parameters while retaining structured getTransactionsForAddress array metadata. Quote GET admission is limited to the exact configured provider root and derived quote path, validated mint/unsigned integer/slippage values and the four permitted query keys. Taker/build/execute and unknown paths or fields remain rejected. Quote consumption uses its separately priced method and metrics; it is not silently treated as a blockchain JSON-RPC call. The source change is confined to `lib/scannerCapacityRequest.mjs` and `lib/scannerProviderGuard.mjs`.

Current literal-import closure: **241 files / 32 API routes**, digest `e3765376a5dfbcc89617d45f928b62118d1f6d2f9785659ab69df2ebb110000b`;no unresolved imports or added/removed closure paths. Security-targeted validation reports176passes including61newcases. Full local regression passed **3,101 tests, zero failures and zero skipped**, in28,374.647902ms. Exact-SHA CI, successor deployment and affected live replay remain pending at this audit update. The installed capacity schema hash is unchanged. Official quote pricing verification and prepared configuration-row tests are separate from activation:the new row remains unapplied pending independent review. No token-specific reference inputs,provider credentials,private evidence or account identifiers are added to this audit.


## Corrective audit: opaque snapshot exception and dynamic freshness clock

The earlier232/241-file audits had a material false negative:normal-runtime scoring recognized an opaque known snapshot/holder-set/slot tuple even without a token mint literal. Those historical claims of no token-specific scoring dependency were too broad. The current scoring/adaptation correction removes that exception;canonical retained observations remain observation-only unless a generic independently validated score-eligible proof exists. Constrained offline recovery allowlists remain unchanged. This correction does not retroactively qualify prior static audits or live cohorts.

A separate live/reopened report discrepancy was reproduced:typed scoring expires current balances/holders/liquidity/quotes/pool inventory/allocation controls after60seconds and mint authorities/extensions after300seconds,while the mounted dashboard scheduled only five observations at one hour. Reopened scores could therefore recompute as expired while an untouched live view retained stale current scores;this does not itself establish evidence loss. The dashboard now captures one render time for adapter and practical assessment,uses a pure typed-deadline scheduler,rerenders at the earliest inclusive expiry plus one millisecond,and refreshes on visibility. Existing legacy display-only one-hour boundaries remain. Invalid/future observations and immutable history do not create dynamic timers. No provider refresh,automatic saved-report RPC,TTL relaxation,score-weight change or UI redesign was added.

Focused helper,mounted-effect,freshness,practical-scoring,bridge and UI-render validation:34passed,0failed. Current working closure **242files/32routes**, digest `3c70a89a3392bba6608b29f271ad22545387d3c821d058499c9d8cd256af9b83`;literal imports resolve. Added runtime path:`lib/dashboardEvidenceDeadline.mjs`. This is a working-tree source checkpoint;full regression,final exact-SHA CI and affected live/reopened expiry acceptance must follow final integration. Prior DCTY9.012-second eligible warm full-render sample and ANSEM11.61-second bounded completion retain original1e905source lineage;no cold/P95/fresh-generalization certificate follows.


### Integrated working-source freeze audit update

After stable archive/canonical/pacing integration and UI timestamp compatibility correction,the current closure is **242files/32routes**, digest `7df3708a2a421e4055934227dff1d6688b93a719ae5c48049d417a73fa94487e`. The deadline helper accepts finite `Date.parse` timestamps consistent with typed scoring,including valid PostgREST offsets and microseconds;the legacy liquidity account observation retains its preexisting stricter parser. Jupiter current-account and upgrade-header timestamps schedule independent60-second deadlines. Focused UI/freshness/helper/bridge/render tests:36passed,0failed. Archive-focused139passes are separate overlapping evidence;full regression,production build,exact-SHA CI and hosted replay remain pending and must be recorded against the final published source. The earlier working digest is superseded by this inventory. No private token/account/transaction evidence is included.


### Final integrated runtime source freeze (pre-CI)

The frozen working-source closure was recursively recomputed after all archive,pacing,canonical and UI clock corrections:**242files/32routes**, digest `ca8790c2c98f65c5516fff6bf85cb8e562a7a7e254180e2726f07e4074b0b41f`;literal relative imports resolve. Archive revision21 preserves old immutable proof objects verbatim with explicit nonfresh diagnostic provenance;noncurrent observations remain quarantined without archival promotion. Bounded restoration uses two queued reads,material-target priority and a15-second CAS window. Archive-focused141passes and independent118-check ACK are overlapping validation,not a full-suite count. Independent pacing35,canonical23 and UI36 checks passed. Full regression,production build,final published SHA and exact-SHA CI are pending;live acceptance remains tied to original1e905until successor replay. The static audit false-negative finding for opaque snapshot scoring exceptions remains explicit above. No private evidence is included.


### Revision22 stable source contracts — successor pre-CI audit

Current frozen source closure remains**242files/32routes**, digest `92d5f7b15f3af0022f64c2a1037a84280d4fcdbeabd6e53898e0e3771aa13590`, independently recomputed from the current runtime inventory. Revision/decoder epoch22 retains future23 rejection. Existing classic SPL/Token-2022 MintTo and MintToChecked creator-direct receipt proofs now use stable producer contracts binding observed authority signer,destination owner,and exact raw balance delta. These proofs do not establish cryptographic signature verification or economic ownership. Existing supported Token-2022 create_v2 exact-SOL initial purchase events likewise use a stable wrapper contract. This corrects cold-to-warm event loss without a generic trust whitelist or protocol breadth expansion. Focused204passes and independent81-check ACK are overlapping evidence;new source live qualification remains pending and fresh holdout untouched.

Previous5f3dd38 candidate CI passed security/PostgreSQL,unit3146 and build but failed browser qualification because a fixture expected critical concentration from the removed opaque canonical-only exception. The browser fixture was corrected to supply a valid generic atomic sample with exact raw values;all eight viewport-width assertions remain. Test-only focused50passed. This does not convert the earlier CI failure into a pass. Successor full local regression/build,publication,exact-SHA CI,protected identity binding and affected live cold/warm validation are still pending at this audit checkpoint. No private mint,transaction,Vault or provider-account evidence is included.


### Revision23 frozen-source audit — live warm failure retained

Recursive runtime closure now**243files/32routes**, digest `9962aec8534bde0aaacdcd5fc5d1d9e35e4e241b5a6ffe021b2db192dd68a87f`;all literal relative imports resolve. Added recipient-history archive restoration is source-only and requires no new migration. It conflict-checks the complete bounded512-row result before projecting a96-row view,prioritizes fresh proofs,and does not advance a cursor when more than96novel proofs cannot fit. Missing opaque cursors restart normal retrieval rather than invent continuation. Recorded private comparison reports35/35validated recipient events;this is offline evidence,not successor live recovery.

A qualified full v7 launch proof is retained with its nested v1 physical receipt identity;numeric/account conflicts remain quarantined. Historical material-target provenance survives a missing current-supply observation without manufacturing current balances or percentages. Revision/epoch23 and safe phase codes distinguish retained history from current measurements. Cross-bundle provider-guard ownership correction addresses a demonstrated pacing false negative while preserving actual debit/rate policy;38targeted checks passed. Archive102focused and independent104-check ACK overlap the complete suite.

Prior a2c1a146 hosted ANSEM warm run reached a terminal UI label but failed consistency:holder snapshot failure removed material-target presentation,and producer-alias dedup quarantined a valid purchase. Its fast render is not successful performance acceptance. Revision23 full regression/build,exact-SHA CI,published preview,approved identity binding and affected hosted cold/warm consistency remain pending. The untouched20-token holdout and five-report write hold remain. No private accounts,receipts,signatures,provider billing or credentials are included.


### Execution recovery and saved-assessment source audit

Reviewed source `9cb304907f83a5fc69c1ddba10abe1c1f9d3a2d5`,GitHub CI46275951526,protected deployment `dpl_EckUsgTBib1mXdcDLiVfRrXvLWms`. Exact-SHA regression3,283passed/0failed/0skipped,31security tests (overlap),actualPostgreSQL suites including151capacity assertions,production build and353browser checks passed. No production promotion or migration was applied during recovery.

Runtime inventory was recomputed over243files/32routes;0unresolved literal relative imports and0known qualification mint literal matches. The replacement inventory explicitly defines its per-file SHA256 digest method; its digest must not be compared as if generated by the prior unspecified method. New saved-assessment logic uses committed row metadata for a labelled historical assessment clock. Live expiry timers/visibility behavior and typed evidence freshness policies remain unchanged. Day-later saved-report browser replay passed in notification and polling fallback modes with zero new provider calls.

Original40capture hashes and identities remain preserved. Independent retained-receipt token-boundary corroboration covers34of42assertions;8lack complete receipts.20independent signature pages completed;38of40receipt responses were truncated and rejected in full. No global precision/recall or fully qualified20token candidate claim is made. Original warm18HTTP429 persists;execution-window client-minute counter reached60while hourlycounter remained below360. Missing original response/request timestamp prevents definitive request-level correlation. Known12.620s and11.403s full-report failures remain open.

Read-only archive audit matched11copies' exact capture hashes,embedded observations and mint/phase/source bindings;16qualification creator rows/0qualification fact rows remain isolated from runtime readers. Prior rejection remains effective;no further manual capture inserts,raw uploads,alternate writes or deletion occurred. Provider-aware accounting and scoped engineering binding were verified active;provider telemetry renewal and launch-day credential/policy continuity remain required. Basket original-eight records remain unavailable. Full hosted lifecycle,independent intelligence,performance and physical Android acceptance remain separate release gates.

Hosted saved-assessment replay on the exact protected source passed after305,603ms of natural aging:all five tabs retained captured risk/coverage/critical findings,and the full overview text was identical after reload. Provider debit accounting was unchanged. This does not certify the uncompleted20token independent qualification or erase recorded slow cases.


## Final blocker resolution — source15f22d6

{
  "source": "15f22d6d18889a7785acd402e0659520a7fd6751",
  "ci": {
    "runId": 46284149885,
    "url": "https://github.com/doom404official-collab/DOOM404/actions/runs/46284149885",
    "security": "PASSED",
    "regression": "PASSED",
    "localRegressionTests": 3342,
    "failed": 0,
    "skipped": 0,
    "securityTests": 31,
    "capacityPostgresAssertions": 151,
    "localBrowserChecks": 353,
    "countsOverlap": true,
    "regressionTests": 3342,
    "browserChecks": 353,
    "productionBuild": "PASSED",
    "postgres": "PASSED",
    "unrelatedRepositoryStatus": "AI media Vercel deployment failed separately; it is not a scanner required check. Both scanner required jobs passed."
  },
  "engineeringPackages": [
    {
      "source": "164a83622c9e23647bd95d01b33603e8f3e0deb1",
      "change": "Authenticated bounded full-response reference downloads; no Vault evidence writes."
    },
    {
      "source": "eba689eb2846d6da7a7f4b4eec7f91d70bf51acb",
      "change": "Authenticated holder-reward launch creator role; independent archive reads parallel; post-commit dashboard projection."
    },
    {
      "source": "798afd542681b73075b6581d7de8657717eb7d3c",
      "change": "Exact transparent fetch wrapper recognition with guarded conservative fallback."
    },
    {
      "source": "15f22d6d18889a7785acd402e0659520a7fd6751",
      "change": "Native default-account-state accountState field support; preserve independently verified controls alongside unknown extensions."
    }
  ],
  "runtimeInventoryFiles": 245,
  "runtimeRoutes": 32,
  "independentBoundaries": {
    "assertedRolesCorroborated": 12,
    "assignedRoleConflicts": 0,
    "originalOmissions": 2,
    "creatorRoleIndependentlyEstablished": 14,
    "initializerOnlyUnresolved": 6,
    "precisionWithinEstablishedRoleBoundary": "12/12",
    "recallWithinEstablishedRoleBoundary": "12/14",
    "scope": "Only transaction-local launch wallet role; neither human identity nor beneficial ownership. Not global scanner accuracy."
  },
  "retention": {
    "uniqueOriginalEvents": 21,
    "retainedExactlyOnce": 21,
    "missing": 0,
    "duplicates": 0,
    "readOnlyLiveDbCheckedAt": "2026-11-29T17:46:40.862057+00:00"
  },
  "performance": {
    "before": "Original PAID12.620s; another original-source11.403s. IntermediateebaUSAID10.232s retained.",
    "implemented": [
      "Issuance archive read overlaps independent origin work. Creator and material archive reads overlap after attribution.",
      "Fresh committed investigation projection avoids one redundant final HTTP admission/read and DB investigation-row reread.",
      "Merge ordering, immutable persistence, provider budgets and investigation depth preserved."
    ],
    "residual": "Conservative provider pacing remains in actual hosted Next.js wrapped-fetch paths despite local transparent-wrapper tests. It was not bypassed.",
    "newInterruption": {
      "reportId": "56fb939b-2d79-4504-a8b0-8480bba626de",
      "codes": [
        "QUOTA_STORE_UNAVAILABLE HTTP503",
        "CONCURRENT_LIMIT HTTP429"
      ],
      "timeoutMs": 2502,
      "originalRetained": true,
      "retry": "402a0fba-e5fb-4e3d-9c2a-31e024b36512"
    },
    "interpretation": "Completed bounded full renders are measured separately from first evidence and initial report. Interrupted attempts have no full-report time and are not passes. Function cold-start not established by first-pass label."
  },
  "archive": {
    "copies": 11,
    "sourceHashesMatched": 11,
    "embeddedObservationsMatched": 11,
    "mintPhaseCandidateBindingsMatched": 11,
    "qualificationCreatorRows": 16,
    "qualificationFactRows": 0,
    "runtimeReaderNamespace": "runtime only",
    "productionContaminationDemonstrated": false,
    "originalManualInsertAuthorization": "NOT VERIFIED; prior approval rejection remains in force",
    "newManualArchiveWrites": 0,
    "recordsDeletedOrAltered": 0,
    "rawCapturesUploaded": true,
    "independence": "Postscan copied output is not independent blockchain truth. No copy counts as a new qualification result.",
    "uploadScope": "Owner-authorized private file backup only; zero new manual Vault qualification/runtime writes.",
    "rawBackup": {
      "libraryFileId": "libfile_fde3_f-a58d4daf3fd08191b4ee285ac0abec42_bf70ebf964a081919069550adbc976b6",
      "version": 0,
      "files": 29,
      "sha256": "8ec8ffbf1121c472653deb4b3d1301c5b711e88499d0a2f79e3840e2f72b44a1",
      "bytes": 231652,
      "purpose": "Private recovery backup, not new independent qualification evidence or runtime restoration"
    }
  },
  "remaining": [
    "Obtain fresh native Helius subscription,usage,reset and billing-period telemetry; renew existing engineering policy/principal before30November08:31UTC/2:01PMIST within verified remaining capacity and unchanged paid commitments.",
    "Complete unresolved independent holder/liquidity/control evidence boundaries and fresh holdouts; preserve original40results and new interruptions.",
    "Complete remaining latest-source warm replays within retained HTTP admission headroom; do not replace failed attempts.",
    "Recover Basket original eight-account source if owner retains it; otherwise retain the historical limitation.",
    "Physical Android acceptance of exact protected candidate,then separate explicit owner production-promotion authorization."
  ]
}


### Final hosted replay and independent comparison checkpoint

Source15f22d6unchanged. All20knownmintwarmreplayscompleted afterretainedHTTPwindowreopened;43totalattempts,42completedfullrenders3.984–8.794seconds,1interruption preservedwithseparateretry. Original40qualificationattempts untouched.14/14independentlyestablishedlaunchrolesmatchruntime;all21uniqueoriginaleventsretainedonceafterwarmcompletion. All20near-currentsecuritycontrolprojectionmatchesverified. Fournewlyrecoveredcreatortrades independentlycorroboratedfromcompleteversion1receipts fortokenandconsiderationboundaries;initialsupplementalversion0inputfailurepreserved. No newglobalaccuracyorlifetimecompletenessclaim.

Alchemy18:02UTC813600CU,$0.43ofunchanged$10cap,$9.57remaining. FreshnativeHeliustelemetryandpolicy/principalrenewalbefore30November08:31UTC remainblocked;no automaticreauthenticationaftercancel. Broaderindependenthistoricalholder/liquidity/controlscope,freshholdouts,BasketoriginaleightandphysicalAndroidacceptanceremainunresolved. Requiredexact-sourceCI3342/31overlap/PostgreSQL151/build/browser353unchanged. All30gatesretain15PASSED,2FAILED,3BLOCKED,10NOT VERIFIED. Productionunpromoted.
