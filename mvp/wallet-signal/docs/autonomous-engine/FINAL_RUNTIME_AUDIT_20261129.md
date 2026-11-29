# GLITCH autonomous runtime architecture audit — 29 November 2026

**Partially complete.** Static source generalization checks passed in the scope below. This document does not certify live discovery, independent holdout success, hosted persistence, physical Android acceptance, ten-second completion or production readiness.

## Source identity and exact scope

Baseline Git HEAD: `5328d3374312a1eb33c755cb470e49bea5f30cb2`. The inspected working tree contains engineering changes under review; a final integrated SHA must rerun affected checks. Source inventory digest at this audit: `6dc4f424b84734748f15d8b29f2768624458ba721ae878f08aa2134c2f36d8b7` (SHA-256 of sorted `relative-path:content-sha256` lines).

Entry points: every current `app/api/**/route.*` file (32 routes), plus `app/page.js`. Recursively followed literal relative `from`, side-effect `import` and literal `import(...)` paths, resolving `.js`, `.mjs`, `.jsx` and `.json`. The resulting closure contains **228 files**, enumerated below. Also inspected the normal investigation persistence migrations, quota policy, serverless admission adapter, provider guard, and the isolated qualification CLI writer/append-only table contract. Dependencies' internal code, Vercel's deployed environment values and database contents are outside this static source certification.

## Token-specific dependency findings

No known regression-token mint literals or hardcoded transaction-signature literals were found in the audited runtime closure. The retained address constants were protocol program IDs, system/sysvar accounts, infrastructure identifiers, documented protocol sentinels/configuration, or base/quote assets. No token-name branch, fixture JSON import, preassembled token history import, or LLM investigation dependency was found in this closure. Tests and known-token replays are separate from normal mint-only investigation inputs.

`holderRecoveryGuard.mjs`, `holderActionsRecovery.mjs`, `holderRecoveryReadOnlyPreflight.mjs` and `holderPinnedRecovery.mjs` retain a historical mint/job allowlist outside this runtime closure. These are intentionally constrained offline recovery controls. Their presence is not evidence of a normal scanner dependency, and this audit does not remove or widen them. Retired reference endpoints are tested to return without accessing stores/providers.

Verified historical cache records may be reused by mint with provenance. Such reuse does not prove that an unfamiliar mint can be discovered cold. Independently reviewed Vault attribution is a permitted evidence source, not a substitute for cold-cache qualification.

## Normal evidence lifecycle

| Stage | Source behavior inspected | Certification boundary |
|---|---|---|
| Admission | Every API route is wrapped in durable admission; normal identity is bound to the intended Vercel project/integration branch and edge IP; production authorizations remain exact-SHA scoped. | Current deployment/environment and actual hosted quota behavior require live validation. |
| Provider requests | Guard requires admitted async context, charges successful debit before transport, combines cancellation signals, caps bounded investigation at18 logical reads and rejects late calls. | Configured endpoint health and consumption need live measurements. |
| Origin discovery | Primary ascending mint index, configured alternate, then bounded standard signature candidates; supported protocol roles require transaction-local verification. | Newest-first fallback is not oldest/lifetime history; unsupported creation mechanisms remain unresolved. |
| Token-account discovery | Current owner inventory, creation-account metadata, retained finalized ownership associations and a derived ATA retrieval candidate. | Derived ATA is explicitly not ownership proof. Arbitrary unknown closed non-ATA accounts are not comprehensively discoverable. |
| History retrieval | Mint/creator/target-bound opaque cursor, explicit pagination metadata, bounded continuation, decoder epoch replay and exhausted-window refresh. New compact page manifests distinguish retrieved receipt identities from rotating raw cache contents. | Same index's reported window end is not lifetime history; actual request/persistence traces must establish retrieval defects. Cache absence alone does not. |
| Decoding/classification | Protocol-aware trade/reward/receipt/burn/escrow producers; exact raw-unit ledger; instruction-key dedup; conflicting proof/class/amount variants are quarantined. | Supported layouts only. Signed-transfer correction authenticates the reconstructed full transaction message, validates exact source/destination and native balance boundaries, and constrains ATA creation CPI. Its live cold/warm and unrelated-token acceptance remains a separate gate. |
| Provenance | Verified events with matching retained receipts carry mint, provider/method, signature/instruction identity, slot, timestamp, amount, decoder and attribution basis. Retained events lacking a current receipt are not labelled newly fetched. | Generic pipeline decoder-version fallback exists; producer-specific provenance is preferable where implemented. |
| Persistence | CAS lease finish stores bounded observation and invokes append-only creator-event retention atomically; qualification writes isolated namespace records. Table RLS and service-only grants are defined in migrations. | Source definitions and isolated tests are not current hosted database verification. A failed size/lease/archival write fails the finish. |
| Warm reuse | Revalidates durable origin receipt, reuses bounded successful mint-matched receipts, preserves earlier verified events/associations and refreshes current balance/control observations. | The normal runtime does not currently restore creator events by querying the append-only archive; it reuses the retained observation. Archive write durability and automatic restore capability are distinct. |
| Public reporting | Raw transaction cache and creator pagination checkpoint are stripped. Risk scores remain evidence-gated and history-complete stays false for bounded scans. | Nested recipient-history private cursors/diagnostics and retrieval manifests are stripped; a nonmutating privacy regression passes. Saved reports are snapshots, not proof of refreshed dynamic state. |

## Important bounded-state limitations

- Raw immutable receipts are deliberately capped at four receipts and96KB total, with24KB per receipt. The cache preserves origin plus recent eligible receipts. Its absence does not establish that the provider never returned a transaction.
- Decoder epoch changes reset assessed history cursors while preserving earlier verified events and historical account associations. This enables replay of instructions rejected under an older decoder even when their raw receipt was rotated out.
- `scanner_finish_investigation_v1` defines15-second expiry when `adaptiveCreator.paginationRemaining` is true and one-hour expiry otherwise. Known material-recipient budget deferral, unavailable downstream history and non-exhausted/missing-pagination outcomes now participate in that signal. Exhausted bounded address history still does not certify lifetime or subsequent-movement completeness.
- Primary-to-secondary fallback now restarts the target without the primary cursor, clears prior-index cursor hashes and resets page counts. Provider-specific pagination is not portable; no cross-index completeness equivalence is inferred.
- `current-creator` initially has a smaller single-provider origin path than the bounded investigation. Final hosted refresh must establish that deeper recovered attribution actually reaches the report.
- Page-level rejection reasons, unsupported decoder diagnostics and event provenance are bounded summaries. They are not a full raw transaction archive or a lifetime completeness certificate.
- No cache deletion, manual evidence seeding, authentication relaxation, provider-budget increase or production promotion was performed by this audit.

## Validation performed

Local source tests: **69 passed,0 failed** across `investigation-cache-boundary.test.mjs`, `autonomous-generalization.test.mjs`, `scanner-security.test.mjs`, `scanner-release-gate.test.mjs` and `creator-event-provenance.test.mjs`. These include unrelated-mint generalization, retired endpoint isolation, import-graph fixture exclusion, exact raw provenance, cache privacy including nested downstream cursors, revision invalidation, quota/deadline rejection and reviewed release gates. They do not replace the full integrated regression suite or hosted acceptance.

Reproduction:

```sh
node --test tests/investigation-cache-boundary.test.mjs tests/autonomous-generalization.test.mjs tests/scanner-security.test.mjs tests/scanner-release-gate.test.mjs tests/creator-event-provenance.test.mjs
```

## Audited runtime file inventory

All paths below are relative to `mvp/wallet-signal/`:

- `app/EvidenceHUD.jsx`
- `app/GlitchV11Dashboard.jsx`
- `app/HolderBubbleMap.jsx`
- `app/PracticalAssessmentPanel.jsx`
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
- `lib/materialTransferRecipient.mjs`
- `lib/mintAuthorityEvidence.mjs`
- `lib/mintBaseObservation.mjs`
- `lib/mintInitializationEvidence.js`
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
- `lib/tokenInsights.js`
- `lib/tokenIntelligencePresentation.mjs`
- `lib/tokenInvestigationStore.mjs`
- `lib/tokenMintControls.mjs`
- `lib/tokenTransferFeeEvidence.mjs`
- `lib/top20NetworkScore.mjs`
- `lib/traderRiskExplanations.mjs`
- `lib/verifiedHolderConcentrationAssessment.mjs`
- `lib/verifiedHolderConnections.mjs`
