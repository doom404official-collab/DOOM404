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
REVIEWED = [{'program': CUSTOM, 'reviewed': True, 'sourceSha256': 'a' * 64,
             'creationMechanism': 'synthetic_test_registry', 'discriminatorBytes': [42, 0],
             'deployedProgramSourceMappingVerified': True}]


def base58(data):
    number, result = int.from_bytes(data, 'big'), ''
    while number:
        number, remainder = divmod(number, 58)
        result = frame.ALPHABET[remainder] + result
    return '1' * (len(data) - len(data.lstrip(b'\0'))) + result


def change(data, mutation):
    item = data['items'][0]
    native = json.loads(item['rawRpcUtf8'])
    mutation(native['result'])
    item['rawRpcUtf8'] = json.dumps(native)
    item['sha256'] = hashlib.sha256(item['rawRpcUtf8'].encode()).hexdigest()
    return data


def capture(program=CLASSIC, cpi=False, failed=False):
    instructions = [{'programId': frame.SYSTEM, 'parsed': {'type': 'createAccount',
                     'info': {'newAccount': MINT, 'owner': program, 'space': 82}}},
                    {'programId': program, 'parsed': {'type': 'initializeMint2', 'info': {'mint': MINT}}}]
    transaction = {'slot': 1, 'transaction': {'signatures': ['synthetic'],
                    'message': {'instructions': instructions}}, 'meta': {'err': {} if failed else None}}
    if cpi:
        for ix in instructions:
            ix['stackHeight'] = 2
        transaction['transaction']['message']['instructions'] = [{'programId': CUSTOM, 'data': base58(bytes([42, 0, 7]))}]
        transaction['meta']['innerInstructions'] = [{'index': 0, 'instructions': instructions}]
        transaction['meta']['logMessages'] = [f'Program {CUSTOM} invoke [1]',
             f'Program {frame.SYSTEM} invoke [2]', f'Program {frame.SYSTEM} success',
             f'Program {program} invoke [2]', f'Program {program} success', f'Program {CUSTOM} success']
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
        result = frame.frame_leads(capture(cpi=True), reviewed_custom_programs=REVIEWED)
        self.assertEqual(result['candidates'][0]['candidateStratum'], 'custom')
        self.assertFalse(result['candidates'][0]['primaryOriginVerified'])

    def test_reviewed_program_identity_cannot_substitute_for_creation_discriminator(self):
        for value in [base58(bytes([43, 0, 7])), None, '0invalid']:
            data = change(capture(cpi=True), lambda tx: tx['transaction']['message']['instructions'][0].update(data=value))
            self.assertEqual(frame.frame_leads(data, reviewed_custom_programs=REVIEWED)['candidates'], [])

    def test_source_review_without_deployed_mapping_or_discriminator_is_not_admitted(self):
        for field in ['deployedProgramSourceMappingVerified', 'discriminatorBytes']:
            source = dict(REVIEWED[0])
            source.pop(field)
            result = frame.frame_leads(capture(cpi=True), reviewed_custom_programs=[source])
            self.assertEqual(result['candidates'], [])

    def test_successful_outer_receipt_does_not_prove_caught_failed_inner_invocation(self):
        def fail(tx):
            tx['meta']['logMessages'][4] = f'Program {CLASSIC} failed: custom program error: 0x1'
        data = change(capture(cpi=True), fail)
        result = frame.frame_leads(data, reviewed_custom_programs=REVIEWED)
        self.assertEqual(result['candidates'], [])
        self.assertEqual(result['receiptDenominator'], 1)

    def test_missing_truncated_partial_spoofed_or_misaligned_trace_fails_closed(self):
        for logs in [None, [], ['Log truncated'], [f'Program log: Program {CLASSIC} success'],
                     [f'Program {CUSTOM} invoke [1]', f'Program {CUSTOM} success']]:
            data = change(capture(cpi=True), lambda tx: tx['meta'].update(logMessages=logs))
            self.assertEqual(frame.frame_leads(data, reviewed_custom_programs=REVIEWED)['candidates'], [])

    def test_duplicate_inner_groups_and_nested_unknown_wrapper_fail_closed(self):
        data = change(capture(cpi=True), lambda tx: tx['meta']['innerInstructions'].append(tx['meta']['innerInstructions'][0]))
        self.assertEqual(frame.frame_leads(data, reviewed_custom_programs=REVIEWED)['candidates'], [])
        data = change(capture(cpi=True), lambda tx: tx['meta']['innerInstructions'][0]['instructions'][0].update(stackHeight=3))
        self.assertEqual(frame.frame_leads(data, reviewed_custom_programs=REVIEWED)['candidates'], [])

    def test_valid_custom_birth_keeps_metadata_only_and_preserves_exclusions(self):
        result = frame.frame_leads(capture(cpi=True), reviewed_custom_programs=REVIEWED)
        self.assertEqual(result['leadExtractorVersion'], 2)
        self.assertFalse(result['candidates'][0]['primaryOriginVerified'])
        self.assertFalse(result['candidates'][0]['creatorAttributionEstablished'])
        self.assertEqual(frame.frame_leads(capture(cpi=True), [MINT], REVIEWED)['candidates'], [])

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
