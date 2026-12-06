import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('accuracy', Path(__file__).with_name('accuracy_protocol.py'))
a = importlib.util.module_from_spec(spec); spec.loader.exec_module(a)


def fixture():
    cases = [{'caseId': str(i), 'mint': 'test-metadata-' + str(i),
              'plannedCategory': category, 'originalMetadataMember': True,
              'blindClaim': False, 'exposureStatus': 'UNKNOWN', 'intendedUse': 'UNQUALIFIED_METADATA'}
             for i, category in enumerate(['pump_fun'] * 20 + ['raydium_launchlab'] * 15
                                          + ['meteora_dbc'] * 15 + ['other_launchpads'] * 10 + ['older_tokens'] * 10)]
    exclusions = {'excludedIdentifiers': ['previously-exposed']}
    proof = {'sourceBoundStatus': 'UNCHANGED_IO_GRAPH_WITH_REVIEWED_LOCAL_COMPUTATION_DIFFS', 'perInitialReport': a.PER_INITIAL}
    protocol = {'categoryTargets': a.TARGETS, 'plannedCases': 100, 'perInitialReport': a.PER_INITIAL,
                'total100InitialReports': {'AlchemyCU': 950000, 'AlchemyTCU': 950000, 'HeliusCredits': 95000},
                'sourceBudgetProofCanonicalSHA256': a.canonical_hash(proof),
                'exclusionUnionCanonicalSHA256': a.canonical_hash(exclusions),
                'original70IdentitySHA256': a.canonical_hash([{'mint': case['mint'], 'plannedCategory': case['plannedCategory']} for case in cases]),
                'separateScopes': {'independentTruth': {'includedInThisPackage': False}, 'continuations': {'includedInThisPackage': False}, 'additionalQuotes': {'includedInThisPackage': False}}}
    freeze = {'cases': cases, 'casesSHA256': a.canonical_hash(cases), 'sourceLineageComplete': False, 'qualifiedExecutionRuntime': None}
    return protocol, freeze, proof, exclusions


def validate(protocol, freeze, proof, exclusions, **kwargs):
    return a.validate(protocol, freeze, proof, exclusions=exclusions, **kwargs)


def event(index, amount='7'):
    return {'mint': 'synthetic-mint', 'slot': 1, 'receiptSHA256': 'c' * 64, 'signature': 'same-transaction', 'instructionIndex': 1, 'innerInstructionIndex': index,
            'kind': 'sale', 'from': 'creator-token-account', 'to': 'pool-vault', 'amountRaw': amount, 'tokenProgram': 'canonical-token-program'}


def label():
    return {'caseId': 'one', 'adjudicatedCategory': 'direct_spl',
            'origin': {'status': 'VERIFIED', 'primaryMechanism': 'direct_token_program',
                       'tokenProgramStatus': 'VERIFIED', 'tokenProgram': 'canonical-token-program',
                       'creatorRoleTruthComplete': True, 'roles': []},
            'eventScope': {'completeness': 'COMPLETE', 'scopeSHA256': 'a' * 64}, 'events': [event(0), event(1)]}


def scoring_freeze():
    return {'cases': [{'caseId': 'one', 'plannedCategory': 'direct_spl', 'exposureStatus': 'UNKNOWN'}]}


class Accuracy(unittest.TestCase):
    def test_actual_preparation_shape_remains_blocked_without_false_accuracy(self):
        p, f, proof, exclusions = fixture(); result = validate(p, f, proof, exclusions)
        self.assertTrue(result['inputStructureValid']); self.assertEqual(result['metadataCases'], 70)
        self.assertEqual(result['categoryShortfalls']['direct_spl'], 15)
        self.assertEqual(result['offlinePreflightStatus'], 'BLOCKED'); self.assertFalse(result['authorizationConferred'])

    def test_original_identity_cannot_be_swapped_even_after_case_hash_recomputed(self):
        p, f, proof, exclusions = fixture(); f['cases'][0]['mint'] = 'replacement'
        f['casesSHA256'] = a.canonical_hash(f['cases'])
        self.assertIn('ORIGINAL70_IDENTITY_OR_ORDER_CHANGED', validate(p, f, proof, exclusions)['errors'])

    def test_unknown_or_exposed_regression_cannot_be_claimed_blind(self):
        p, f, proof, exclusions = fixture(); f['cases'][0].update(blindClaim=True, exposureStatus='KNOWN_REGRESSION')
        f['casesSHA256'] = a.canonical_hash(f['cases'])
        self.assertIn('EXPOSED_OR_UNKNOWN_CASE_CANNOT_CLAIM_BLIND', validate(p, f, proof, exclusions)['errors'])

    def test_new_cohort_member_cannot_reuse_frozen_exposure_exclusion(self):
        p, f, proof, exclusions = fixture(); f['cases'].append({'caseId': 'new', 'mint': 'previously-exposed', 'plannedCategory': 'direct_spl'})
        f['casesSHA256'] = a.canonical_hash(f['cases'])
        self.assertIn('NEW_SELECTION_PREVIOUS_EXPOSURE_EXCLUDED', validate(p, f, proof, exclusions)['errors'])

    def test_old_blanket_helius_budget_cannot_replace_source_bound(self):
        p, f, proof, exclusions = fixture(); p['perInitialReport'] = {**a.PER_INITIAL, 'HeliusCredits': 9500}
        self.assertIn('SOURCE_PROVEN_INITIAL_BOUND_CHANGED', validate(p, f, proof, exclusions)['errors'])

    def test_fresh_capacity_below_initial_scope_or_reserve_change_fails_closed(self):
        p, f, proof, exclusions = fixture()
        capacity = {'status': 'FRESH_SEPARATELY_VERIFIED', 'engineeringAvailableAfterOutstandingCommitments': {'AlchemyCU': 949999, 'AlchemyTCU': 950000, 'HeliusCredits': 95000}, 'productionReservesIntact': False}
        result = validate(p, f, proof, exclusions, capacity=capacity)
        self.assertIn('ENGINEERING_BUDGET_EXCEEDS_AVAILABLE:AlchemyCU', result['errors'])
        self.assertIn('PRODUCTION_RESERVE_NOT_PRESERVED', result['errors'])

    def test_undefined_truth_cost_cannot_be_included_for_free(self):
        p, f, proof, exclusions = fixture(); p['separateScopes']['independentTruth'] = {'includedInThisPackage': True, 'budget': None}
        self.assertIn('SEPARATE_SCOPE_BUDGET_UNDEFINED:independentTruth', validate(p, f, proof, exclusions)['errors'])

    def test_zero_denominators_are_unknown_not_perfect(self):
        result = a.compare(scoring_freeze(), [], [])
        self.assertIsNone(result['metrics']['primaryMechanism']['precision'])
        self.assertIsNone(result['metrics']['economicLeg']['recall'])
        self.assertEqual(result['unattemptedCases'], 1); self.assertEqual(result['status'], 'UNQUALIFIED')

    def test_failed_scan_retains_known_origin_and_multiple_economic_false_negatives(self):
        result = a.compare(scoring_freeze(), [{'caseId': 'one', 'status': 'FAILED'}], [label()])
        self.assertEqual(result['metrics']['primaryMechanism']['FN'], 1)
        self.assertEqual(result['metrics']['economicLeg']['FN'], 2)
        self.assertEqual(result['failedOrAmbiguousAttempts'], 1)

    def test_wrong_classification_is_false_positive_and_false_negative(self):
        capture = {'caseId': 'one', 'status': 'COMPLETED', 'predictions': {'origin': {'status': 'VERIFIED', 'primaryMechanism': 'pump_fun'}}}
        result = a.compare(scoring_freeze(), [capture], [label()])['metrics']['primaryMechanism']
        self.assertEqual((result['TP'], result['FP'], result['FN']), (0, 1, 1))

    def test_distinct_sale_legs_and_exact_raw_amount_are_not_collapsed_by_signature(self):
        capture = {'caseId': 'one', 'status': 'COMPLETED', 'predictions': {'eventScope': {'scopeSHA256': 'a' * 64}, 'events': [event(0), event(1, '8')]}}
        result = a.compare(scoring_freeze(), [capture], [label()])['metrics']['economicLeg']
        self.assertEqual((result['TP'], result['FP'], result['FN']), (1, 1, 1))

    def test_incomplete_truth_does_not_turn_predictions_into_measured_false_positives(self):
        truth = label(); truth['eventScope']['completeness'] = 'PARTIAL'
        capture = {'caseId': 'one', 'status': 'COMPLETED', 'predictions': {'events': [event(0)]}}
        result = a.compare(scoring_freeze(), [capture], [truth])
        self.assertEqual(result['metrics']['economicLeg']['FP'], 0)
        self.assertIsNone(result['metrics']['economicLeg']['precision'])
        self.assertEqual(result['claimsWithUnresolvedTruth'], 1)

    def test_full_report_timing_not_first_evidence_or_pipeline_decides10seconds(self):
        capture = {'caseId': 'one', 'status': 'COMPLETED', 'firstEvidenceElapsedMs': 1, 'pipelineElapsedMs': 9000, 'firstFullReportElapsedMs': 11535}
        self.assertEqual(a.compare(scoring_freeze(), [capture], [])['reportsOver10sOrTimingUnavailable'], 1)

    def test_artifacts_outside_explicit_evidence_directory_are_rejected(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp); outside = base / 'private.json'; outside.write_text('{}')
            selected = base / 'artifacts'; selected.mkdir()
            self.assertFalse(a.artifact_ok({'path': '../private.json', 'sha256': hashlib.sha256(outside.read_bytes()).hexdigest()}, selected))

    def test_truth_disclosed_before_autonomous_output_seal_is_rejected(self):
        p, f, proof, exclusions = fixture()
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp)
            def store(name, value):
                path = directory / name; path.write_text(json.dumps(value))
                return {'path': name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
            scope = {'mint': f['cases'][0]['mint'], 'fromSlot': 1, 'throughSlot': 2,
                     'accountSetSHA256': 'b' * 64, 'supportedEventKinds': ['sale']}
            definition = store('scope.json', scope)
            f['cases'][0].update(truthScopeDefinitionSHA256=definition['sha256'], truthScopeSealedAt='2026-12-06T10:00:00Z')
            f['casesSHA256'] = a.canonical_hash(f['cases'])
            prediction = {'origin': {'status': 'UNASSESSED', 'primaryMechanism': None,
                                     'tokenProgramStatus': 'UNASSESSED', 'tokenProgram': None, 'roles': []},
                          'eventScope': {'scopeSHA256': definition['sha256']}, 'events': []}
            capture = {'recordType': 'AUTONOMOUS_CAPTURE', 'caseId': '0', 'status': 'COMPLETED',
                       'capturedAt': '2026-12-06T10:30:00Z', 'outputSealedAt': '2026-12-06T11:00:00Z',
                       'runtimeCandidate': 'a' * 40, 'runtimeDeployment': 'synthetic-fixture',
                       'reportArtifact': store('report.json', {'synthetic': 'output artifact'}),
                       'sealedPredictionsArtifact': store('predictions.json', prediction), 'predictionsSHA256': a.canonical_hash(prediction),
                       'executionControlsAuditArtifact': store('audit.json', {'synthetic': 'control audit'}),
                       'autonomous': True, 'manualAnalyticalIntervention': False, 'tokenSpecificHardcoding': False,
                       'firstFullReportElapsedMs': 9000, 'predictions': prediction}
            truth = {'recordType': 'TRUTH_LABEL', 'caseId': '0', 'adjudicatedCategory': 'pump_fun',
                     'independentlyAdjudicated': True, 'truthFirstDisclosedAt': '2026-12-06T10:59:00Z',
                     'evidenceArtifacts': [store('reference.json', {'synthetic': 'independent reference'})],
                     'origin': {'status': 'UNKNOWN', 'primaryMechanism': None, 'tokenProgramStatus': 'UNKNOWN',
                                'tokenProgram': None, 'creatorRoleTruthComplete': False, 'roles': []},
                     'eventScope': {**{key: value for key, value in scope.items() if key != 'mint'},
                                    'scopeSHA256': definition['sha256'], 'definitionArtifact': definition,
                                    'completeness': 'COMPLETE', 'historyLifetimeComplete': False}, 'events': []}
            result = validate(p, f, proof, exclusions, captures=[capture], labels=[truth], artifacts_dir=temp)
            self.assertIn('AUTONOMOUS_OUTPUT_NOT_SEALED_BEFORE_TRUTH', result['errors'])
            # This earlier chronology fixture intentionally lacks the new independent
            # seal/finite witness packet and is not a qualification record.
            self.assertIn('EVIDENCE_JSON_SCHEMA_INVALID', result['errors'])
            truth['truthFirstDisclosedAt'] = '2026-12-06T11:01:00Z'; truth['eventScope']['fromSlot'] = 2
            result = validate(p, f, proof, exclusions, captures=[capture], labels=[truth], artifacts_dir=temp)
            self.assertIn('EVENT_SCOPE_CHANGED_AFTER_FREEZE', result['errors'])

    def test_modified_cache_function_cannot_be_automatically_whitelisted_by_its_name(self):
        spec = importlib.util.spec_from_file_location('budget', Path(__file__).with_name('reprove_initial_budget.py'))
        budget = importlib.util.module_from_spec(spec); spec.loader.exec_module(budget)
        with tempfile.TemporaryDirectory() as temp:
            base, current = Path(temp) / 'baseline', Path(temp) / 'current'
            for directory in [base, current]:
                (directory / 'lib').mkdir(parents=True)
            old = b'const safe=1;\nexport function cacheCreatorTransactions(){}'
            (base / 'lib/creatorTokenHistoryV1.mjs').write_bytes(old)
            (current / 'lib/creatorTokenHistoryV1.mjs').write_bytes(old + b'fetch(provider)')
            prior = {'sourceEvidence': [{'path': 'lib/creatorTokenHistoryV1.mjs', 'sha256': hashlib.sha256(old).hexdigest()}],
                     'perInitialReport': a.PER_INITIAL, 'allGuardedCallsConservativeMaximum': 95}
            result = budget.reprove(prior, current, base)
            self.assertEqual(result['sourceBoundStatus'], 'REPROOF_INCOMPLETE')

    def test_zero_negative_fractional_and_overflow_amounts_cannot_inflate_economic_legs(self):
        for amount in ['0', '-1', '0.1', '07', '18446744073709551616']:
            with self.assertRaises(ValueError):
                a.event_key(event(0, amount))

    def test_indexed_budget_profile_rejects_any_unreviewed_transitive_helper_byte(self):
        spec = importlib.util.spec_from_file_location('budget', Path(__file__).with_name('reprove_initial_budget.py'))
        budget = importlib.util.module_from_spec(spec); spec.loader.exec_module(budget)
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp); names = ['app/api/token-investigation/route.js', 'lib/scannerProviderGuard.mjs', 'lib/indexedRpcTrace.mjs']
            reviewed = {}
            for name in names:
                path = source / name; path.parent.mkdir(parents=True, exist_ok=True); path.write_text('synthetic reviewed ' + name)
                reviewed[name] = hashlib.sha256(path.read_bytes()).hexdigest()
            budget.INDEXED_DIAGNOSTIC_PROFILE = reviewed
            prior = {'sourceEvidence': [{'path': name, 'sha256': 'a' * 64} for name in names[:2]],
                     'perInitialReport': a.PER_INITIAL, 'allGuardedCallsConservativeMaximum': 95}
            self.assertEqual(budget.reprove(prior, source)['sourceBoundStatus'], 'UNCHANGED_IO_GRAPH_WITH_REVIEWED_LOCAL_COMPUTATION_DIFFS')
            (source / names[-1]).write_text('synthetic unreviewed extra operation')
            self.assertEqual(budget.reprove(prior, source)['sourceBoundStatus'], 'REPROOF_INCOMPLETE')

    def test100_perfect_trials_cannot_support99_population_precision(self):
        self.assertAlmostEqual(a.lower_binomial(100, 100), 0.9704869503929601)
        self.assertLess(a.lower_binomial(100, 100), 0.99)
        self.assertGreater(a.lower_binomial(299, 299), 0.99)


if __name__ == '__main__':
    unittest.main()
