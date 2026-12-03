"""Frozen two-program signature sample through existing engineering admission only."""
import hashlib
import json
import os
import pathlib
import re
import signal
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

TARGET = 'https://doom404-wallet-signal-2rvq4a5qv-doom-404.vercel.app/api/token-investigation'
PROGRAMS = ('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb')
EXPECTED = {'X-Glitch-Commit': '7d416b9398255d23b4a34d76b7e69233cc4f017c', 'X-Glitch-Deployment': 'dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB', 'X-Glitch-Project': 'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e', 'X-Glitch-Branch': 'integration/glitch-app-main-20261118'}
MAX_BYTES = 4_000_000
POLICY = {'version': 1, 'kind': 'prespecified_signature_component_sample', 'target': TARGET, 'runtime': EXPECTED, 'programOrder': PROGRAMS, 'signaturePageLimitPerProgram': 3, 'selection': 'Every returned entry in program/page order; retain duplicate provenance, fetch each unique signature once. No success, version, ALT or closure filtering; no replacement.', 'binding': 'Duplicate signature entries must agree on slot and error; each nonnull receipt must match frozen signature, slot and error. Preserve responses and reject disagreements without retry or replacement.', 'maxReferenceHttpRequests': 2, 'maxProviderOperations': 8, 'maxResponseBytes': MAX_BYTES, 'deadlineSeconds': 95, 'retries': 0, 'classificationPerformed': False, 'scannerEvidenceWrites': False, 'denominatorRole': 'Component receipt sample, not blind 100-token qualification. Failed/null/missing receipts remain in the frozen selection.'}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def main():
    out = pathlib.Path('qualification-alt-reference')
    out.mkdir(exist_ok=True)
    if any(out.iterdir()):
        raise SystemExit('OUTPUT_EXISTS_NO_OVERWRITE')
    def save(name, obj):
        (out / name).write_text(json.dumps(obj, indent=2) + '\n')
    # This policy is durable before credential checks or any network operation.
    save('selection-policy.json', POLICY)
    status = {'kind': 'fresh_signature_reference_capture', 'automaticExecutionEvidence': False, 'classificationPerformed': False, 'scannerEvidenceWrites': False, 'referenceAttempts': 0, 'providerOperationsRequestedUpperBound': 0, 'providerConsumptionReconciled': False, 'sourceCommit': os.getenv('GITHUB_SHA'), 'runId': os.getenv('GITHUB_RUN_ID')}
    def fail(code):
        status['outcome'] = code
        signal.setitimer(signal.ITIMER_REAL, 0)
        save('capture-status.json', status)
        raise SystemExit(code)
    preview = os.getenv('PREVIEW_TOKEN', '')
    if not preview or any(c in preview for c in '\r\n'):
        fail('CREDENTIAL_CONFIGURATION')
    signal.signal(signal.SIGALRM, lambda *_: fail('DEADLINE'))
    signal.setitimer(signal.ITIMER_REAL, 95)
    opener = urllib.request.build_opener(NoRedirect())
    deadline = time.monotonic() + 95
    def call(url, name=None):
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            fail('DEADLINE')
        try:
            response = opener.open(urllib.request.Request(url, headers={'x-vercel-protection-bypass': preview, 'sec-fetch-site': 'same-origin'}), timeout=min(40, remaining))
        except urllib.error.HTTPError as error:
            response = error
        except SystemExit:
            raise
        except Exception:
            fail('TRANSPORT_UNCERTAIN_NO_RETRY')
        with response as r:
            if 300 <= r.code < 400:
                fail('REDIRECT_REJECTED')
            if any(r.headers.get(k) != v for k, v in EXPECTED.items()):
                fail('RUNTIME_IDENTITY_MISMATCH')
            raw = r.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES or preview.encode() in raw:
                fail('UNSAFE_OR_OVERSIZE_RESPONSE')
            if name:
                # Preserve bounded, credential-free failure bodies as well as successes.
                (out / name).write_bytes(raw)
                status[name] = {'httpStatus': r.code, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
                save('capture-status.json', status)
            content_type = r.headers.get('content-type', '')
            if 'application/json' not in content_type and not (name and r.code == 200 and content_type == 'application/octet-stream'):
                fail('INVALID_CONTENT_TYPE')
            if name and r.code == 200 and r.headers.get('x-glitch-reference-sha256') != hashlib.sha256(raw).hexdigest():
                fail('REFERENCE_TRANSPORT_DIGEST_MISMATCH')
            try:
                body = json.loads(raw)
            except Exception:
                fail('INVALID_JSON')
            if not isinstance(body, dict):
                fail('INVALID_JSON_SCHEMA')
            return r.code, body
    code, preflight = call(TARGET)
    if code != 400 or preflight.get('error') != 'INVALID_ADDRESS':
        fail('PREFLIGHT_FAILED')
    def reference(operations, name):
        status['referenceAttempts'] += 1
        status['providerOperationsRequestedUpperBound'] += len(operations)
        save('capture-status.json', status)
        query = urllib.parse.urlencode({'mint': PROGRAMS[0], 'reference': 'download-v1', 'operations': json.dumps(operations, separators=(',', ':'))})
        code, body = call(TARGET + '?' + query, name)
        if code != 200:
            fail('REFERENCE_HTTP_FAILURE_NO_RETRY')
        items = body.get('items')
        if body.get('kind') != 'independent_reference_transport' or body.get('sourceSha') != EXPECTED['X-Glitch-Commit'] or body.get('deploymentId') != EXPECTED['X-Glitch-Deployment'] or not isinstance(items, list) or len(items) != len(operations):
            fail('REFERENCE_SCHEMA_MISMATCH')
        results = []
        for item, op in zip(items, operations):
            wire = item.get('rawRpcUtf8')
            if item.get('method') != op['method'] or item.get('params') != op['params'] or item.get('provider') != 'alchemy' or not isinstance(wire, str) or hashlib.sha256(wire.encode()).hexdigest() != item.get('sha256'):
                fail('RAW_REFERENCE_BINDING_OR_DIGEST_MISMATCH')
            try:
                rpc = json.loads(wire)
            except Exception:
                fail('RAW_REFERENCE_INVALID_JSON')
            if not isinstance(rpc, dict) or rpc.get('jsonrpc') != '2.0' or 'result' not in rpc or rpc.get('error'):
                fail('RAW_REFERENCE_RPC_FAILURE')
            results.append(rpc['result'])
        return results
    operations = [{'provider': 'alchemy', 'method': 'getSignaturesForAddress', 'params': [program, {'commitment': 'finalized', 'limit': 3}]} for program in PROGRAMS]
    pages = reference(operations, 'signature-pages.json')
    entries, signatures, bindings = [], [], {}
    for program, page in zip(PROGRAMS, pages):
        if not isinstance(page, list) or len(page) > 3:
            fail('INVALID_SIGNATURE_PAGE')
        for index, row in enumerate(page):
            if not isinstance(row, dict) or not isinstance(row.get('signature'), str) or not re.fullmatch(r'[1-9A-HJ-NP-Za-km-z]{64,88}', row['signature']) or not isinstance(row.get('slot'), int) or isinstance(row['slot'], bool) or row['slot'] < 0 or 'err' not in row:
                fail('INVALID_SIGNATURE_PAGE')
            sig = row['signature']
            binding = {'slot': row['slot'], 'err': row['err']}
            if sig in bindings and bindings[sig] != binding:
                save('signature-binding-conflict.json', {'signature': sig, 'first': bindings[sig], 'conflicting': binding, 'program': program, 'pageIndex': index})
                fail('CONFLICTING_SIGNATURE_PAGE_BINDING')
            bindings[sig] = binding
            entries.append({'program': program, 'pageIndex': index, 'row': row, 'receiptIndex': signatures.index(sig) if sig in signatures else len(signatures)})
            if sig not in signatures:
                signatures.append(sig)
    selection = {'policySha256': hashlib.sha256((out / 'selection-policy.json').read_bytes()).hexdigest(), 'pageCaptureSha256': status['signature-pages.json']['sha256'], 'entries': entries, 'uniqueSignatures': signatures, 'entryCount': len(entries), 'uniqueReceiptCount': len(signatures), 'selectionFrozenBeforeReceiptRequest': True}
    save('frozen-selection.json', selection)
    status.update(signatureEntries=len(entries), uniqueSignatures=len(signatures))
    if signatures:
        operations = [{'provider': 'alchemy', 'method': 'getTransaction', 'params': [sig, {'encoding': 'jsonParsed', 'commitment': 'finalized', 'maxSupportedTransactionVersion': 1}]} for sig in signatures]
        receipts = reference(operations, 'native-receipts.json')
        inventory = []
        for sig, receipt in zip(signatures, receipts):
            if receipt is not None and (not isinstance(receipt, dict) or not isinstance(receipt.get('transaction'), dict) or not isinstance(receipt['transaction'].get('signatures'), list) or not receipt['transaction']['signatures'] or receipt['transaction']['signatures'][0] != sig or not isinstance(receipt.get('slot'), int) or isinstance(receipt['slot'], bool) or receipt['slot'] < 0 or not isinstance(receipt.get('meta'), dict) or 'err' not in receipt['meta']):
                fail('RECEIPT_SIGNATURE_BINDING_FAILURE')
            if receipt is not None and (receipt['slot'] != bindings[sig]['slot'] or receipt['meta']['err'] != bindings[sig]['err']):
                fail('RECEIPT_PAGE_BINDING_FAILURE')
            inventory.append({'signature': sig, 'available': receipt is not None, 'transactionError': receipt['meta']['err'] if receipt is not None else None})
        save('receipt-inventory.json', inventory)
        status['outcome'] = 'CAPTURED_UNCLASSIFIED'
    else:
        status['outcome'] = 'EMPTY_SIGNATURE_SAMPLE_NO_REPLACEMENT'
    signal.setitimer(signal.ITIMER_REAL, 0)
    save('capture-status.json', status)
    print(json.dumps(status))

if __name__ == '__main__':
    main()
