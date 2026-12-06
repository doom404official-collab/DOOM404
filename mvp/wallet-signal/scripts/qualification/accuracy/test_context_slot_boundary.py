"""New prospective finalized-bank boundary consistency cases; synthetic/local only."""
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('sealing_fixture', Path(__file__).with_name('test_accuracy_sealing.py'))
fixture = importlib.util.module_from_spec(spec); spec.loader.exec_module(fixture)
f, a = fixture.f, fixture.a


def prospective(store):
    label, case, witness = fixture.finite(store)
    case['evaluationEpochId'] = 'synthetic-prospective-context-epoch'
    label['eventScope']['scopeSHA256'] = 'e' * 64
    witness['scopeSHA256'] = label['eventScope']['scopeSHA256']
    selection, _ = store.rpc('selection.json', 'getTokenLargestAccounts',
                            [case['mint'], {'commitment': 'finalized'}],
                            {'context': {'slot': 109}, 'value': [{'address': fixture.ACCOUNT, 'amount': '7'}]})
    selection.update(requestStartedAt='2026-12-06T08:50:00Z', responseCompletedAt='2026-12-06T08:51:00Z')
    boundary, _ = store.rpc('mint-boundary.json', 'getAccountInfo',
                           [case['mint'], {'encoding': 'jsonParsed', 'commitment': 'finalized'}],
                           {'context': {'slot': 110}, 'value': {'owner': fixture.TOKEN}})
    boundary.update(requestStartedAt='2026-12-06T09:00:00Z', responseCompletedAt='2026-12-06T09:01:00Z')
    witness.update(finalizedBoundaryCapture=boundary, accountSelectionCapture=selection,
                   contextSlotBoundaryPolicy={'kind': 'MINT_CONTEXT_SLOT_PROSPECTIVE_V1',
                    'evaluationEpochId': case['evaluationEpochId'], 'caseId': case['caseId'],
                    'mint': case['mint'], 'scopeSHA256': label['eventScope']['scopeSHA256']})
    label['finiteScopeWitnessArtifact'] = store.save('context-witness.json', witness)
    inventory = {}; f.verify(label, case, store.load, inventory_out=inventory)
    adjudication = store.load(witness['semanticAdjudicationArtifact'])
    facts = {key: label.get(key) for key in ('caseId', 'mint', 'adjudicatedCategory', 'origin', 'eventScope', 'events')}
    adjudication.update(adjudicatedFactsSHA256=a.canonical_hash(facts), referenceInventorySHA256=inventory['sha256'])
    reference = store.save('context-adjudication.json', adjudication)
    witness['semanticAdjudicationArtifact'] = reference; label['semanticAdjudicationArtifact'] = reference
    label['finiteScopeWitnessArtifact'] = store.save('context-witness.json', witness)
    return label, case, witness


def check(store, label, case, witness):
    label['finiteScopeWitnessArtifact'] = store.save('changed-context-witness.json', witness)
    return f.verify(label, case, store.load)


def change_capture(store, reference, name, change):
    document = store.load(reference['artifact']); item = document['items'][reference['itemIndex']]
    native = json.loads(item['rawRpcUtf8']); change(item, native)
    import hashlib
    item['rawRpcUtf8'] = json.dumps(native); item['sha256'] = hashlib.sha256(item['rawRpcUtf8'].encode()).hexdigest()
    reference['artifact'] = store.save(name, document)


class ContextSlotBoundary(unittest.TestCase):
    def test_new_epoch_accepts_exact_finalized_mint_bank_ceiling(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            self.assertEqual(check(store, label, case, witness), [])

    def test_foreign_mint_query_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            change_capture(store, witness['finalizedBoundaryCapture'], 'foreign.json', lambda item, native: item['params'].__setitem__(0, fixture.ACCOUNT))
            self.assertIn('FINALIZED_MINT_CONTEXT_BOUNDARY_INVALID', check(store, label, case, witness))

    def test_missing_native_context_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            change_capture(store, witness['finalizedBoundaryCapture'], 'missing.json', lambda item, native: native['result'].pop('context'))
            self.assertIn('FINALIZED_MINT_CONTEXT_BOUNDARY_INVALID', check(store, label, case, witness))

    def test_nonfinalized_query_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            change_capture(store, witness['finalizedBoundaryCapture'], 'confirmed.json', lambda item, native: item['params'][1].__setitem__('commitment', 'confirmed'))
            self.assertIn('FINALIZED_MINT_CONTEXT_BOUNDARY_INVALID', check(store, label, case, witness))

    def test_boundary_behind_largest_observation_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            change_capture(store, witness['accountSelectionCapture'], 'newer-selection.json', lambda item, native: native['result']['context'].__setitem__('slot', 111))
            self.assertIn('CONTEXT_BOUNDARY_PRECEDES_ACCOUNT_SELECTION', check(store, label, case, witness))

    def test_selection_response_after_boundary_request_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            witness['accountSelectionCapture']['responseCompletedAt'] = '2026-12-06T09:00:01Z'
            self.assertIn('CONTEXT_BOUNDARY_PRECEDES_ACCOUNT_SELECTION', check(store, label, case, witness))

    def test_original_case_without_new_epoch_is_not_implicitly_upgraded(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store); case.pop('evaluationEpochId')
            self.assertIn('PROSPECTIVE_CONTEXT_BOUNDARY_POLICY_UNBOUND', check(store, label, case, witness))

    def test_case_mint_scope_and_epoch_policy_bindings_are_required(self):
        for field in ('caseId', 'mint', 'scopeSHA256', 'evaluationEpochId'):
            with self.subTest(field=field), tempfile.TemporaryDirectory() as directory:
                store = fixture.Store(directory); label, case, witness = prospective(store)
                witness['contextSlotBoundaryPolicy'][field] = 'foreign'
                self.assertIn('PROSPECTIVE_CONTEXT_BOUNDARY_POLICY_UNBOUND', check(store, label, case, witness))

    def test_actual_context_slot_must_equal_frozen_upper(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            change_capture(store, witness['finalizedBoundaryCapture'], 'other-upper.json', lambda item, native: native['result']['context'].__setitem__('slot', 112))
            self.assertIn('FINALIZED_MINT_CONTEXT_BOUNDARY_INVALID', check(store, label, case, witness))

    def test_account_selection_requires_same_mint_and_finalized_native_shape(self):
        for mode in ('mint', 'commitment', 'context'):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as directory:
                store = fixture.Store(directory); label, case, witness = prospective(store)
                def change(item, native):
                    if mode == 'mint': item['params'][0] = fixture.ACCOUNT
                    elif mode == 'commitment': item['params'][1]['commitment'] = 'confirmed'
                    else: native['result'].pop('context')
                change_capture(store, witness['accountSelectionCapture'], 'bad-selection.json', change)
                self.assertIn('CONTEXT_BOUNDARY_ACCOUNT_SELECTION_INVALID', check(store, label, case, witness))

    def test_history_before_new_boundary_still_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            witness['accountHistories'][0]['pages'][0].update(requestStartedAt='2026-12-06T08:00:00Z', responseCompletedAt='2026-12-06T08:01:00Z')
            self.assertIn('ACCOUNT_HISTORY_PRECEDES_FINALIZED_BOUNDARY_OR_PRIOR_PAGE', check(store, label, case, witness))

    def test_selection_inventory_changes_require_new_adjudication(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            witness['accountSelectionCapture']['requestStartedAt'] = '2026-12-06T08:49:00Z'
            self.assertIn('INDEPENDENT_SEMANTIC_ADJUDICATION_WITNESS_INVALID', check(store, label, case, witness))

    def test_native_bytes_must_match_the_selected_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            store = fixture.Store(directory); label, case, witness = prospective(store)
            path = Path(directory) / witness['finalizedBoundaryCapture']['artifact']['path']; path.write_text('{}')
            self.assertIn('LOCAL_ARTIFACT_BYTES_UNVERIFIED', check(store, label, case, witness))


if __name__ == '__main__':
    unittest.main()
