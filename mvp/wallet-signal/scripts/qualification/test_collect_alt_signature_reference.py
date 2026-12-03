import hashlib
import importlib.util
import json
import os
import pathlib
import tempfile
import unittest
import urllib.parse
from unittest.mock import patch

SCRIPT = pathlib.Path(__file__).with_name('collect-alt-signature-reference.py')
spec = importlib.util.spec_from_file_location('signature_capture', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
SIGS = ['2' * 88, '3' * 88, '4' * 88, '5' * 88, '6' * 88, '7' * 88]

class Response:
    def __init__(self, code, raw, headers):
        self.code, self.raw, self.headers = code, raw, headers
    def __enter__(self): return self
    def __exit__(self, *args): pass
    def read(self, n): return self.raw[:n]

class Capture(unittest.TestCase):
    def execute(self, mode='normal'):
        calls = []
        def request(req, timeout):
            calls.append(req)
            self.assertLessEqual(timeout, 40)
            self.assertTrue(pathlib.Path('qualification-alt-reference/selection-policy.json').exists())
            headers = {**module.EXPECTED, 'content-type': 'application/json'}
            if len(calls) == 1:
                if mode == 'identity': headers['X-Glitch-Commit'] = 'wrong'
                return Response(400, b'{"error":"INVALID_ADDRESS"}', headers)
            ops = json.loads(urllib.parse.parse_qs(urllib.parse.urlsplit(req.full_url).query)['operations'][0])
            if len(calls) == 2:
                self.assertEqual([x['params'][0] for x in ops], list(module.PROGRAMS))
                self.assertTrue(all(x['params'][1]['limit'] == 3 for x in ops))
                def row(sig):
                    return {'signature': sig, 'slot': SIGS.index(sig) + 1, 'err': {'InstructionError': [0, 'err']} if sig == SIGS[1] else None}
                pages = [[], []] if mode == 'empty' else [[row(s) for s in SIGS[:3]], [row(s) for s in (SIGS[3:] if mode == 'six' else [SIGS[0], SIGS[3]])]]
                if mode == 'duplicate-conflict': pages[1][0]['slot'] += 1
                if mode == 'duplicate-error': pages[1][0]['err'] = {'InstructionError': [0, 'conflict']}
                results = pages
            else:
                frozen = json.loads(pathlib.Path('qualification-alt-reference/frozen-selection.json').read_text())
                self.assertEqual([x['params'][0] for x in ops], frozen['uniqueSignatures'])
                self.assertLessEqual(len(ops), 6)
                if mode == 'stage2fail': return Response(503, b'{"error":"REFERENCE_PROVIDER_THROTTLED"}', headers)
                results = [None if i == 0 else {'slot': SIGS.index(op['params'][0]) + 1, 'transaction': {'signatures': [op['params'][0]]}, 'meta': {'err': {'InstructionError': [0, 'err']} if i == 1 else None}} for i, op in enumerate(ops)]
                if mode == 'receipt-slot': results[1]['slot'] += 1
                if mode == 'receipt-error': results[1]['meta']['err'] = None
            items = []
            for op, result in zip(ops, results):
                wire = json.dumps({'jsonrpc': '2.0', 'result': result})
                items.append({**op, 'rawRpcUtf8': wire, 'sha256': hashlib.sha256(wire.encode()).hexdigest()})
            raw = json.dumps({'kind': 'independent_reference_transport', 'sourceSha': module.EXPECTED['X-Glitch-Commit'], 'deploymentId': module.EXPECTED['X-Glitch-Deployment'], 'items': items}).encode()
            headers.update({'content-type': 'application/octet-stream', 'x-glitch-reference-sha256': hashlib.sha256(raw).hexdigest()})
            if mode == 'digest': headers['x-glitch-reference-sha256'] = 'wrong'
            if mode == 'redirect': return Response(307, b'', headers)
            return Response(200, raw, headers)
        with tempfile.TemporaryDirectory() as folder:
            prior = os.getcwd()
            os.chdir(folder)
            try:
                with patch.dict(os.environ, {'PREVIEW_TOKEN': 'synthetic-preview-token'}), patch('urllib.request.build_opener') as opener:
                    opener.return_value.open.side_effect = request
                    try: module.main()
                    except SystemExit: pass
                files = {p.name: p.read_bytes() for p in pathlib.Path('qualification-alt-reference').iterdir()}
            finally:
                os.chdir(prior)
        return calls, {name: json.loads(raw) for name, raw in files.items()}
    def test_frozen_order_duplicate_provenance_null_and_failed_receipts(self):
        calls, files = self.execute()
        self.assertEqual(len(calls), 3)
        selected = files['frozen-selection.json']
        self.assertEqual(selected['entryCount'], 5)
        self.assertEqual(selected['uniqueSignatures'], SIGS[:4])
        self.assertEqual(selected['entries'][3]['receiptIndex'], 0)
        self.assertFalse(files['receipt-inventory.json'][0]['available'])
        self.assertIsNotNone(files['receipt-inventory.json'][1]['transactionError'])
        self.assertEqual(files['capture-status.json']['providerOperationsRequestedUpperBound'], 6)
        self.assertTrue(all(r.get_method() == 'GET' for r in calls))
        self.assertNotIn('synthetic-preview-token', json.dumps(files))
    def test_maximum_two_pages_plus_six_receipts(self):
        calls, files = self.execute('six')
        self.assertEqual(len(calls), 3)
        self.assertEqual(files['capture-status.json']['providerOperationsRequestedUpperBound'], 8)
        self.assertEqual(files['frozen-selection.json']['uniqueReceiptCount'], 6)
    def test_empty_pages_retained_without_replacement_or_receipt_call(self):
        calls, files = self.execute('empty')
        self.assertEqual(len(calls), 2)
        self.assertEqual(files['capture-status.json']['outcome'], 'EMPTY_SIGNATURE_SAMPLE_NO_REPLACEMENT')
        self.assertIn('signature-pages.json', files)
        self.assertNotIn('native-receipts.json', files)
    def test_identity_failure_prevents_any_provider_reference_request(self):
        calls, files = self.execute('identity')
        self.assertEqual(len(calls), 1)
        self.assertEqual(files['capture-status.json']['outcome'], 'RUNTIME_IDENTITY_MISMATCH')
    def test_bad_digest_preserved_but_never_used_for_selection(self):
        calls, files = self.execute('digest')
        self.assertEqual(len(calls), 2)
        self.assertEqual(files['capture-status.json']['outcome'], 'REFERENCE_TRANSPORT_DIGEST_MISMATCH')
        self.assertIn('signature-pages.json', files)
        self.assertNotIn('frozen-selection.json', files)
    def test_partial_failure_preserves_denominator_and_failure_without_retry(self):
        calls, files = self.execute('stage2fail')
        self.assertEqual(len(calls), 3)
        self.assertEqual(files['capture-status.json']['outcome'], 'REFERENCE_HTTP_FAILURE_NO_RETRY')
        self.assertEqual(files['frozen-selection.json']['uniqueReceiptCount'], 4)
        self.assertIn('native-receipts.json', files)
        self.assertNotIn('receipt-inventory.json', files)
    def test_redirect_stops_before_selection(self):
        calls, files = self.execute('redirect')
        self.assertEqual(len(calls), 2)
        self.assertEqual(files['capture-status.json']['outcome'], 'REDIRECT_REJECTED')
        self.assertNotIn('frozen-selection.json', files)
    def test_conflicting_duplicate_page_binding_retained_before_receipt_request(self):
        for mode in ['duplicate-conflict', 'duplicate-error']:
            calls, files = self.execute(mode)
            self.assertEqual(len(calls), 2)
            self.assertEqual(files['capture-status.json']['outcome'], 'CONFLICTING_SIGNATURE_PAGE_BINDING')
            self.assertIn('signature-pages.json', files)
            self.assertIn('signature-binding-conflict.json', files)
            self.assertNotIn('native-receipts.json', files)
    def test_receipt_slot_or_error_disagreement_retains_frozen_denominator(self):
        for mode in ['receipt-slot', 'receipt-error']:
            calls, files = self.execute(mode)
            self.assertEqual(len(calls), 3)
            self.assertEqual(files['capture-status.json']['outcome'], 'RECEIPT_PAGE_BINDING_FAILURE')
            self.assertIn('native-receipts.json', files)
            self.assertEqual(files['frozen-selection.json']['uniqueReceiptCount'], 4)
            self.assertNotIn('receipt-inventory.json', files)
    def test_published_policy_matches_policy_frozen_before_capture(self):
        policy = json.loads(SCRIPT.with_name('collect-alt-signature-policy.json').read_text())
        self.assertEqual(json.loads(json.dumps(module.POLICY)), policy)
    def test_redirect_handler_never_constructs_forwarded_request(self):
        self.assertIsNone(module.NoRedirect().redirect_request(None, None, 307, '', {}, 'https://alternate.invalid'))

if __name__ == '__main__': unittest.main()
