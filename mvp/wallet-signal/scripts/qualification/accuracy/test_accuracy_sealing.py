"""Synthetic local consistency counterexamples; no live qualification samples."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


def module(name, filename):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).with_name(filename))
    value = importlib.util.module_from_spec(spec); spec.loader.exec_module(value); return value


a = module('accuracy', 'accuracy_protocol.py')
f = module('finite', 'finite_scope_evidence.py')
MINT = '98kfF7rmsg1QDUEoCqNE7g7M1FdrTt92TEp2CLzypump'
ACCOUNT = 'So11111111111111111111111111111111111111112'
DESTINATION = '11111111111111111111111111111111'
TOKEN = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'


class Store:
    def __init__(self, directory):
        self.directory = Path(directory)
    def save(self, name, value):
        path = self.directory / name; path.write_text(json.dumps(value, sort_keys=True))
        return {'path': name, 'sha256': hashlib.sha256(path.read_bytes()).hexdigest()}
    def load(self, reference):
        return a.load_artifact_json(reference, self.directory)
    def rpc(self, name, method, params, result):
        raw = json.dumps({'jsonrpc': '2.0', 'id': 1, 'result': result})
        item = {'method': method, 'params': params, 'rawRpcUtf8': raw, 'sha256': hashlib.sha256(raw.encode()).hexdigest()}
        artifact = self.save(name, {'kind': 'independent_reference_transport', 'network': 'solana-mainnet', 'items': [item]})
        hour = '09' if method == 'getEpochInfo' else '10' if method == 'getSignaturesForAddress' else '11'
        return {'artifact': artifact, 'itemIndex': 0, 'requestStartedAt': f'2026-12-06T{hour}:00:00Z', 'responseCompletedAt': f'2026-12-06T{hour}:01:00Z'}, item['sha256']


def sealed(store):
    case = {'caseId': 'synthetic-case', 'mint': MINT}
    freeze = {'casesSHA256': a.canonical_hash([case]), 'qualifiedExecutionRuntime': {'candidate': 'a' * 40, 'deployment': 'dpl_synthetic'}}
    protocol = {'kind': 'synthetic-local-test'}
    binding = {'caseId': case['caseId'], 'mint': MINT, 'runtimeCandidate': 'a' * 40, 'runtimeDeployment': 'dpl_synthetic',
               'protocolFreezeSHA256': a.canonical_hash(protocol), 'casesFreezeSHA256': freeze['casesSHA256']}
    predictions = {'origin': {'status': 'UNASSESSED'}, 'events': []}
    report = store.save('report.json', {'kind': 'SEALED_AUTONOMOUS_REPORT_V1', **binding,
                                      'predictionsSHA256': a.canonical_hash(predictions), 'report': {'mint': MINT}})
    prediction_ref = store.save('predictions.json', {'kind': 'SEALED_PREDICTIONS_V1', 'caseId': case['caseId'], 'mint': MINT,
                              'sourceReportSHA256': report['sha256'], 'predictions': predictions})
    witness = store.save('seal.json', {'kind': 'INDEPENDENT_CAPTURE_SEAL_WITNESS_V1', **binding,
                         'reportSHA256': report['sha256'], 'predictionsArtifactSHA256': prediction_ref['sha256'],
                         'outputSealedAt': '2026-12-06T10:01:00Z', 'protocolFreezeObservedAt': '2026-12-06T09:00:00Z',
                         'caseFreezeObservedAt': '2026-12-06T09:00:00Z', 'independentWitnessIdentity': 'synthetic-reviewer',
                         'attestationMethod': 'Synthetic local fixture only'})
    capture = {**binding, 'status': 'COMPLETED', 'capturedAt': '2026-12-06T10:00:00Z', 'outputSealedAt': '2026-12-06T10:01:00Z',
               'reportArtifact': report, 'sealedPredictionsArtifact': prediction_ref, 'predictions': predictions,
               'predictionsSHA256': a.canonical_hash(predictions), 'independentSealWitnessArtifact': witness}
    return capture, case, freeze, protocol


def finite(store):
    case = {'caseId': 'synthetic-case', 'mint': MINT}
    accounts = store.save('accounts.json', {'kind': 'FROZEN_EXPLICIT_ACCOUNT_SET_V1', 'network': 'solana-mainnet', 'mint': MINT, 'accounts': [ACCOUNT]})
    scope = {'scopeSHA256': 'd' * 64, 'fromSlot': 100, 'throughSlot': 110, 'accountSetSHA256': accounts['sha256'],
             'supportedEventKinds': ['sale'], 'completeness': 'COMPLETE'}
    boundary, _ = store.rpc('boundary.json', 'getEpochInfo', [{'commitment': 'finalized'}], {'absoluteSlot': 120})
    rows = [{'signature': 'synthetic-success', 'slot': 105, 'err': None}, {'signature': 'synthetic-older', 'slot': 99, 'err': None}]
    page, _ = store.rpc('page.json', 'getSignaturesForAddress', [ACCOUNT, {'limit': 100, 'commitment': 'finalized'}], rows)
    tx = {'version': 'legacy', 'slot': 105, 'transaction': {'signatures': ['synthetic-success'], 'message': {
        'accountKeys': [{'pubkey': ACCOUNT}, {'pubkey': DESTINATION}, {'pubkey': TOKEN}, {'pubkey': MINT}],
        'instructions': [{'programId': TOKEN, 'parsed': {'type': 'transferChecked', 'info': {
            'mint': MINT, 'source': ACCOUNT, 'destination': DESTINATION, 'tokenAmount': {'amount': '7'}}}}]}},
        'meta': {'err': None, 'innerInstructions': [], 'preBalances': [0,0,0,0], 'postBalances': [0,0,0,0], 'logMessages': [], 'preTokenBalances': [{'accountIndex': 0, 'mint': MINT, 'programId': TOKEN}], 'postTokenBalances': []}}
    receipt, digest = store.rpc('receipt.json', 'getTransaction', ['synthetic-success', {'commitment': 'finalized', 'encoding': 'jsonParsed'}], tx)
    event = {'mint': MINT, 'slot': 105, 'receiptSHA256': digest, 'signature': 'synthetic-success', 'instructionIndex': 0,
             'innerInstructionIndex': None, 'kind': 'sale', 'from': ACCOUNT, 'to': DESTINATION, 'amountRaw': '7', 'tokenProgram': TOKEN}
    label = {'caseId': case['caseId'], 'mint': MINT, 'adjudicatedCategory': 'direct_spl', 'origin': {'status': 'UNKNOWN'}, 'eventScope': scope, 'events': [event]}
    facts = {key: label.get(key) for key in ('caseId', 'mint', 'adjudicatedCategory', 'origin', 'eventScope', 'events')}
    adjudication = store.save('adjudication.json', {'kind': 'INDEPENDENT_SEMANTIC_ADJUDICATION_V1', 'caseId': case['caseId'], 'mint': MINT,
                              'adjudicatedFactsSHA256': a.canonical_hash(facts), 'adjudicatorIdentity': 'synthetic-reviewer',
                              'method': 'Synthetic local fixture; sale meaning not automatically established', 'independentOfScanner': True})
    label['semanticAdjudicationArtifact'] = adjudication
    witness = {'kind': 'INDEPENDENT_FINITE_SCOPE_WITNESS_V1', 'caseId': case['caseId'], 'mint': MINT, 'scopeSHA256': scope['scopeSHA256'],
               'accountSetArtifact': accounts, 'finalizedBoundaryCapture': boundary, 'accountHistories': [{'account': ACCOUNT, 'pages': [page]}],
               'receipts': [{'signature': 'synthetic-success', 'capture': receipt}], 'semanticAdjudicationArtifact': adjudication}
    label['finiteScopeWitnessArtifact'] = store.save('witness.json', witness)
    inventory = {}; f.verify(label, case, store.load, inventory_out=inventory)
    content = store.load(adjudication); content['referenceInventorySHA256'] = inventory['sha256']
    adjudication = store.save('adjudication.json', content); label['semanticAdjudicationArtifact'] = adjudication
    witness['semanticAdjudicationArtifact'] = adjudication
    label['finiteScopeWitnessArtifact'] = store.save('witness.json', witness)
    return label, case, witness


class Sealing(unittest.TestCase):
    def test_consistent_supplied_seal_graph_is_usable_without_claiming_authenticity(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); capture, case, freeze, protocol = sealed(store)
            self.assertEqual(a.sealed_capture_errors(capture, case, freeze, protocol, directory), [])

    def test_inline_predictions_cannot_be_changed_after_seal_by_rehashing_inline_value(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); capture, case, freeze, protocol = sealed(store)
            capture['predictions']['origin'] = {'status': 'VERIFIED', 'primaryMechanism': 'fabricated'}
            capture['predictionsSHA256'] = a.canonical_hash(capture['predictions'])
            self.assertIn('SEALED_PREDICTION_CONTENT_OR_REPORT_BINDING_MISMATCH', a.sealed_capture_errors(capture, case, freeze, protocol, directory))

    def test_foreign_report_case_and_mint_are_rejected_even_with_valid_file_hash(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); capture, case, freeze, protocol = sealed(store)
            report = store.load(capture['reportArtifact']); report.update(caseId='foreign', mint=ACCOUNT); report['report']['mint'] = ACCOUNT
            capture['reportArtifact'] = store.save('foreign.json', report)
            errors = a.sealed_capture_errors(capture, case, freeze, protocol, directory)
            self.assertIn('SEALED_REPORT_CASE_MINT_SOURCE_FREEZE_BINDING_MISMATCH', errors)
            self.assertIn('SEALED_REPORT_OUTPUT_FOREIGN_OR_MISSING_MINT', errors)

    def test_wrong_candidate_or_deployment_never_matches_truthy_runtime_object(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); capture, case, freeze, protocol = sealed(store)
            capture['runtimeCandidate'] = 'b' * 40
            self.assertIn('CAPTURE_RUNTIME_IDENTITY_NOT_QUALIFIED_PAIR', a.sealed_capture_errors(capture, case, freeze, protocol, directory))
            capture['runtimeCandidate'] = 'a' * 40; capture['runtimeDeployment'] = 'dpl_wrong'
            self.assertIn('CAPTURE_RUNTIME_IDENTITY_NOT_QUALIFIED_PAIR', a.sealed_capture_errors(capture, case, freeze, protocol, directory))

    def test_complete_finite_supplied_history_and_native_leg_membership_can_validate(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, _ = finite(store)
            self.assertEqual(f.verify(label, case, store.load), [])

    def test_complete_boolean_cannot_replace_missing_account_set_bytes(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, witness = finite(store)
            (Path(directory) / witness['accountSetArtifact']['path']).unlink()
            self.assertTrue(f.verify(label, case, store.load))

    def test_short_page_with_cursor_still_above_lower_bound_is_not_exhausted(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, witness = finite(store)
            page, _ = store.rpc('open-page.json', 'getSignaturesForAddress', [ACCOUNT, {'limit': 100, 'commitment': 'finalized'}], [{'signature': 'synthetic-success', 'slot': 105, 'err': None}])
            witness['accountHistories'][0]['pages'] = [page]; label['finiteScopeWitnessArtifact'] = store.save('open-witness.json', witness)
            self.assertIn('FINITE_ACCOUNT_HISTORY_NOT_EXHAUSTED', f.verify(label, case, store.load))

    def test_missing_successful_reference_receipt_blocks_denominator_completeness(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, witness = finite(store)
            witness['receipts'] = []; label['finiteScopeWitnessArtifact'] = store.save('missing-witness.json', witness)
            self.assertIn('FINITE_SUCCESSFUL_RECEIPT_MISSING', f.verify(label, case, store.load))

    def test_truncated_receipts_cannot_certify_no_omitted_multi_leg_events(self):
        for field in ['meta', 'message', 'innerInstructions', 'preTokenBalances', 'postTokenBalances']:
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                store = Store(directory); label, case, witness = finite(store)
                raw_capture = store.load(witness['receipts'][0]['capture']['artifact'])
                transaction = json.loads(raw_capture['items'][0]['rawRpcUtf8'])['result']
                if field == 'meta': transaction.pop('meta')
                elif field == 'message': transaction['transaction'].pop('message')
                else: transaction['meta'].pop(field)
                reference, _ = store.rpc('truncated.json', 'getTransaction', ['synthetic-success', {'commitment': 'finalized', 'encoding': 'jsonParsed'}], transaction)
                witness['receipts'][0]['capture'] = reference
                label['finiteScopeWitnessArtifact'] = store.save('truncated-witness.json', witness)
                self.assertIn('FULL_SUCCESSFUL_REFERENCE_CONTEXT_INCOMPLETE', f.verify(label, case, store.load))

    def test_history_pages_cannot_predate_the_finalized_upper_boundary(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, witness = finite(store)
            witness['accountHistories'][0]['pages'][0].update(requestStartedAt='2026-12-06T08:00:00Z', responseCompletedAt='2026-12-06T08:01:00Z')
            label['finiteScopeWitnessArtifact'] = store.save('early-witness.json', witness)
            self.assertIn('ACCOUNT_HISTORY_PRECEDES_FINALIZED_BOUNDARY_OR_PRIOR_PAGE', f.verify(label, case, store.load))

    def test_semantic_adjudicator_must_review_exact_reference_inventory(self):
        with tempfile.TemporaryDirectory() as directory:
            store = Store(directory); label, case, witness = finite(store)
            adjudication = store.load(witness['semanticAdjudicationArtifact']); adjudication['referenceInventorySHA256'] = 'f' * 64
            witness['semanticAdjudicationArtifact'] = store.save('other-inventory.json', adjudication)
            label['finiteScopeWitnessArtifact'] = store.save('other-witness.json', witness)
            self.assertIn('INDEPENDENT_SEMANTIC_ADJUDICATION_WITNESS_INVALID', f.verify(label, case, store.load))

    def test_independent_rpc_response_provenance_is_not_cross_source_event_identity(self):
        left = {'mint': MINT, 'slot': 105, 'receiptSHA256': 'a' * 64, 'signature': 'same-signature',
                'instructionIndex': 1, 'innerInstructionIndex': 0, 'kind': 'sale', 'from': ACCOUNT,
                'to': DESTINATION, 'amountRaw': '7', 'tokenProgram': TOKEN}
        right = {**left, 'receiptSHA256': 'b' * 64}
        self.assertEqual(a.event_key(left), a.event_key(right))

    def test_foreign_receipt_digest_mint_slot_or_coordinates_cannot_enter_truth_labels(self):
        for field, value, reason in [('receiptSHA256', 'a' * 64, 'EVENT_REFERENCE_RECEIPT_HASH_MISMATCH'),
                                     ('mint', ACCOUNT, 'EVENT_FOREIGN_MINT'),
                                     ('slot', 99, 'EVENT_SLOT_OUTSIDE_FROZEN_RANGE'),
                                     ('instructionIndex', 99, 'LABEL_INSTRUCTION_OUTSIDE_RECEIPT')]:
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                store = Store(directory); label, case, _ = finite(store); label['events'][0][field] = value
                self.assertIn(reason, f.verify(label, case, store.load))


if __name__ == '__main__':
    unittest.main()
