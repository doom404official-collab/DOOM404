import hashlib
import importlib.util
import json
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('frame', pathlib.Path(__file__).with_name('origin-frame-leads.py'))
frame = importlib.util.module_from_spec(spec)
spec.loader.exec_module(frame)
MINT = 'So11111111111111111111111111111111111111112'
CLASSIC = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
T22 = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'
CUSTOM = '11111111111111111111111111111111'  # Synthetic registry identity only.


def capture(program=CLASSIC, cpi=False, failed=False):
    instructions = [{'programId': frame.SYSTEM, 'parsed': {'type': 'createAccount',
                     'info': {'newAccount': MINT, 'owner': program, 'space': 82}}},
                    {'programId': program, 'parsed': {'type': 'initializeMint2', 'info': {'mint': MINT}}}]
    transaction = {'slot': 1, 'transaction': {'signatures': ['synthetic'],
                    'message': {'instructions': instructions}}, 'meta': {'err': {} if failed else None}}
    if cpi:
        for ix in instructions:
            ix['stackHeight'] = 2
        transaction['transaction']['message']['instructions'] = [{'programId': CUSTOM}]
        transaction['meta']['innerInstructions'] = [{'index': 0, 'instructions': instructions}]
    wire = json.dumps({'result': transaction})
    return {'kind': 'independent_reference_transport', 'items': [{'method': 'getTransaction',
            'params': ['synthetic'], 'rawRpcUtf8': wire, 'sha256': hashlib.sha256(wire.encode()).hexdigest()}]}


class Frame(unittest.TestCase):
    def test_formats_are_candidate_architectures_never_primary_origin_proof(self):
        for program, target in [(CLASSIC, 'direct_spl'), (T22, 'token_2022')]:
            result = frame.frame_leads(capture(program))
            self.assertEqual(result['candidates'][0]['candidateStratum'], target)
            self.assertFalse(result['primaryMechanismQualified'])
            self.assertFalse(result['candidates'][0]['creatorAttributionEstablished'])

    def test_unknown_custom_program_cannot_fill_custom_quota(self):
        result = frame.frame_leads(capture(cpi=True))
        self.assertEqual(result['candidates'], [])
        reviewed = [{'program': CUSTOM, 'reviewed': True, 'sourceSha256': 'a' * 64,
                     'creationMechanism': 'synthetic_test_registry'}]
        result = frame.frame_leads(capture(cpi=True), reviewed_custom_programs=reviewed)
        self.assertEqual(result['candidates'][0]['candidateStratum'], 'custom')
        self.assertFalse(result['candidates'][0]['primaryOriginVerified'])

    def test_excluded_and_failed_receipts_stay_in_denominator(self):
        self.assertEqual(frame.frame_leads(capture(), [MINT])['receiptDenominator'], 1)
        self.assertEqual(frame.frame_leads(capture(), [MINT])['candidates'], [])
        result = frame.frame_leads(capture(failed=True))
        self.assertEqual(result['receiptDenominator'], 1)
        self.assertEqual(result['observations'][0]['status'], 'FAILED_RECEIPT')

    def test_raw_digest_mismatch_fails_closed(self):
        data = capture()
        data['items'][0]['rawRpcUtf8'] += ' '
        with self.assertRaisesRegex(ValueError, 'DIGEST'):
            frame.frame_leads(data)


if __name__ == '__main__':
    unittest.main()
