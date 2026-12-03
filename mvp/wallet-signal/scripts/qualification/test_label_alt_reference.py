import hashlib
import importlib.util
import json
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('labels', pathlib.Path(__file__).with_name('label-alt-reference.py'))
labels = importlib.util.module_from_spec(spec)
spec.loader.exec_module(labels)
OWNER = '11111111111111111111111111111111'
MINT = 'So11111111111111111111111111111111111111112'
ACCOUNT = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'


def receipt(parsed=False):
    keys = [{'pubkey': OWNER, 'source': 'transaction'}, {'pubkey': ACCOUNT, 'source': 'lookupTable'}] if parsed else [OWNER]
    return {'slot': 5, 'transaction': {'signatures': ['receipt'], 'message': {'accountKeys': keys,
            'instructions': [{'programId': PROGRAM, 'parsed': {'type': 'closeAccount', 'info': {'account': ACCOUNT}}}]}},
            'meta': {'err': None, 'loadedAddresses': {'writable': [ACCOUNT], 'readonly': []},
                     'preTokenBalances': [{'accountIndex': 1, 'mint': MINT, 'owner': OWNER, 'programId': PROGRAM,
                                           'uiTokenAmount': {'amount': '12'}}], 'postTokenBalances': []}}


def capture(receipts):
    wire = json.dumps({'jsonrpc': '2.0', 'result': {'data': receipts, 'paginationToken': None}})
    return json.dumps({'kind': 'independent_reference_transport', 'items': [{'method': 'getTransactionsForAddress',
                       'rawRpcUtf8': wire, 'sha256': hashlib.sha256(wire.encode()).hexdigest()}]}).encode()


class Labels(unittest.TestCase):
    def test_canonical_memo_string_does_not_erase_balance_labels(self):
        case = receipt()
        case['transaction']['message']['instructions'].append({'programId': OWNER, 'parsed': 'canonical memo text'})
        labelled = labels.label_receipt(case)
        self.assertEqual(len(labelled['associations']), 1)
        self.assertEqual(labelled['closedAccounts'], [ACCOUNT])

    def test_signature_receipts_preserve_null_and_failed_denominators(self):
        failed = receipt()
        failed['meta']['err'] = {'InstructionError': [0, 'Custom']}
        items = []
        for result in [receipt(), None, failed]:
            wire = json.dumps({'result': result})
            items.append({'method': 'getTransaction', 'params': ['receipt'],
                          'rawRpcUtf8': wire, 'sha256': hashlib.sha256(wire.encode()).hexdigest()})
        result = labels.label_capture(json.dumps({'kind': 'independent_reference_transport', 'items': items}).encode())
        self.assertEqual(result['allReceiptCount'], 3)
        self.assertEqual(result['labelledReceiptCount'], 1)
        self.assertEqual([row['status'] for row in result['cases']], ['LABELLED', 'UNASSESSABLE', 'UNASSESSABLE'])

    def test_signature_request_mismatch_rejected(self):
        wire = json.dumps({'result': receipt()})
        item = {'method': 'getTransaction', 'params': ['wrong-signature'],
                'rawRpcUtf8': wire, 'sha256': hashlib.sha256(wire.encode()).hexdigest()}
        with self.assertRaisesRegex(ValueError, 'SIGNATURE'):
            labels.label_capture(json.dumps({'kind': 'independent_reference_transport', 'items': [item]}).encode())

    def test_parsed_and_raw_lookup_resolution_agree(self):
        raw, parsed = labels.label_receipt(receipt()), labels.label_receipt(receipt(True))
        self.assertEqual(raw, parsed)
        self.assertEqual(raw['associations'], [{'address': ACCOUNT, 'mint': MINT, 'owner': OWNER}])
        self.assertEqual(raw['closedAccounts'], [ACCOUNT])

    def test_conflict_duplicate_and_invalid_amount_reject_association(self):
        for mode in ['owner', 'duplicate', 'amount']:
            with self.subTest(mode=mode):
                case = receipt()
                balance = case['meta']['preTokenBalances'][0]
                if mode == 'owner':
                    case['meta']['postTokenBalances'] = [{**balance, 'owner': MINT}]
                elif mode == 'duplicate':
                    case['meta']['preTokenBalances'].append(dict(balance))
                else:
                    balance['uiTokenAmount']['amount'] = '18446744073709551616'
                self.assertEqual(labels.label_receipt(case)['associations'], [])

    def test_failed_receipt_preserved_in_denominator(self):
        bad = receipt()
        bad['meta']['err'] = {'InstructionError': [0, 'Custom']}
        result = labels.label_capture(capture([receipt(), bad]))
        self.assertEqual(result['allReceiptCount'], 2)
        self.assertEqual(result['labelledReceiptCount'], 1)
        self.assertEqual(result['cases'][1]['status'], 'UNASSESSABLE')

    def test_empty_provider_page_has_zero_accuracy_denominator(self):
        result = labels.label_capture(capture([]))
        self.assertEqual(result['allReceiptCount'], 0)
        self.assertFalse(result['live100TokenQualification'])

    def test_digest_mismatch_rejected(self):
        data = json.loads(capture([]))
        data['items'][0]['sha256'] = '0' * 64
        with self.assertRaisesRegex(ValueError, 'DIGEST'):
            labels.label_capture(json.dumps(data).encode())


if __name__ == '__main__':
    unittest.main()
