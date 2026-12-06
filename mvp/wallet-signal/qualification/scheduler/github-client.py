"""Inactive qualification client for the existing GitHub -> admitted worker path.

No retry, relay, provider credential, Supabase endpoint or Cron dependency.
The proposed workflow supplies a separately reviewed exact policy/hash and the
existing worker/preview credentials. Header labels are not GitHub OIDC proof.
"""
import base64
import hashlib
import json
import os
import re
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request

PROJECT = 'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'
BRANCH = 'integration/glitch-app-main-20261118'
REPOSITORY = 'doom404official-collab/DOOM404'
WORKFLOW = '.github/workflows/scanner-historical-continuation-trigger.yml'


class QualificationStop(Exception):
    pass


def run(env, opener=None, now=time.time):
    raw = env.get('QUALIFICATION_POLICY_JSON', '')
    digest = hashlib.sha256(raw.encode()).hexdigest()
    try:
        p = json.loads(raw)
        target = urllib.parse.urlsplit(p['targetUrl'])
        start = __import__('datetime').datetime.fromisoformat(p['notBeforeUTC'].replace('Z', '+00:00')).timestamp()
        end = __import__('datetime').datetime.fromisoformat(p['expiresUTC'].replace('Z', '+00:00')).timestamp()
        assert len(raw.encode()) <= 4096 and digest == env.get('EXPECTED_POLICY_SHA256')
        assert p['schemaVersion'] == 1 and p['projectId'] == PROJECT and p['branch'] == BRANCH
        assert re.fullmatch('[0-9a-f]{40}', p['candidateSha'])
        assert re.fullmatch('dpl_[A-Za-z0-9]{1,80}', p['deploymentId'])
        assert re.fullmatch('[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', p['authorizationId'])
        assert target.scheme == 'https' and re.fullmatch(r'doom404-wallet-signal-[a-z0-9]+-doom-404\.vercel\.app', target.hostname or '')
        assert target.path == '/api/token-investigation' and not any((target.query, target.fragment, target.username, target.password, target.port))
        assert isinstance(p['mints'], list) and 1 <= len(p['mints']) <= 2 and len(set(p['mints'])) == len(p['mints'])
        assert all(re.fullmatch('[1-9A-HJ-NP-Za-km-z]{32,44}', m) for m in p['mints'])
        assert start <= now() < end and 0 < end-start <= 1800
        assert type(p['maxTicks']) is int and p['maxTicks'] in (1, 2) and p['minimumIntervalSeconds'] == 300 and p['maxRequestsPerTick'] == 18
        assert env.get('GITHUB_REPOSITORY') == REPOSITORY and env.get('GITHUB_REF') == 'refs/heads/main'
        assert env.get('GITHUB_WORKFLOW_REF') == REPOSITORY + '/' + WORKFLOW + '@refs/heads/main'
        assert env.get('GITHUB_RUN_ATTEMPT') == '1' and re.fullmatch('[1-9][0-9]{0,19}', env.get('GITHUB_RUN_ID', ''))
        assert env.get('GITHUB_EVENT_NAME') in ('schedule', 'workflow_dispatch')
        assert p['maxTicks'] == (2 if env['GITHUB_EVENT_NAME'] == 'schedule' else 1)
    except Exception:
        raise QualificationStop('POLICY_OR_CALLER_NOT_AUTHORIZED') from None

    expected = {'X-Glitch-Commit': p['candidateSha'], 'X-Glitch-Deployment': p['deploymentId'],
                'X-Glitch-Project': PROJECT, 'X-Glitch-Branch': BRANCH}
    preview = env.get('PREVIEW_TOKEN', '')
    if not preview or any(c in preview for c in '\r\n'):
        raise QualificationStop('PREVIEW_AUTH_UNAVAILABLE')
    if opener is None:
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args):
                return None
        opener = urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=ssl.create_default_context()))

    deadline = time.monotonic() + 70
    receipt = {'policySha256': digest, 'authorizationId': p['authorizationId'],
               'runId': env['GITHUB_RUN_ID'], 'postAttempted': False}

    def request(method, headers, data=None):
        remaining = deadline-time.monotonic()
        if remaining <= 0:
            raise QualificationStop('DEADLINE_NO_RETRY')
        req = urllib.request.Request(p['targetUrl'], data=data, headers=headers, method=method)
        try:
            try:
                response = opener.open(req, timeout=min(55, remaining))
            except urllib.error.HTTPError as error:
                response = error
            with response:
                if 300 <= response.code < 400:
                    raise QualificationStop('REDIRECT_REJECTED')
                if any(response.headers.get(k) != v for k, v in expected.items()):
                    raise QualificationStop('RUNTIME_IDENTITY_MISMATCH')
                if 'application/json' not in response.headers.get('Content-Type', ''):
                    raise QualificationStop('INVALID_CONTENT_TYPE')
                raw_body = response.read(262145)
                if len(raw_body) > 262144:
                    raise QualificationStop('RESPONSE_LIMIT')
                body = json.loads(raw_body)
                if not isinstance(body, dict):
                    raise QualificationStop('INVALID_RESPONSE_SCHEMA')
                return response.code, body
        except QualificationStop:
            raise
        except Exception:
            raise QualificationStop('DISPATCH_UNCERTAIN_NO_RETRY' if receipt['postAttempted'] else 'PREFLIGHT_TRANSPORT_FAILURE') from None

    status, body = request('GET', {'x-vercel-protection-bypass': preview})
    if status != 400 or body.get('error') != 'INVALID_ADDRESS':
        raise QualificationStop('PREFLIGHT_FAILED')
    worker = env.get('WORKER_TOKEN', '')
    if len(worker.encode()) < 43 or any(c in worker for c in '\r\n'):
        raise QualificationStop('WORKER_AUTH_UNAVAILABLE')
    receipt['postAttempted'] = True
    status, body = request('POST', {'Content-Type': 'application/json', 'x-vercel-protection-bypass': preview,
                                  'x-glitch-historical-worker-token': worker, 'x-glitch-scheduler-source': 'github',
                                  'x-glitch-github-policy-sha256': digest, 'x-glitch-github-policy-base64': base64.b64encode(raw.encode('utf-8')).decode('ascii'),
                                  'x-glitch-github-run-id': env['GITHUB_RUN_ID'],
                                  'x-glitch-github-run-attempt': '1'}, b'{}')
    receipt['httpStatus'] = status
    if not isinstance(body.get('admissionLeaseId'), str) or not re.fullmatch('[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}', body['admissionLeaseId']):
        raise QualificationStop('ADMISSION_ACCOUNTING_LINK_MISSING_NO_RETRY')
    receipt['admissionLeaseId'] = body['admissionLeaseId']
    if status == 200 and body.get('status') == 'idle' and body.get('qualificationId') == p['authorizationId'] and body.get('policySha256') == digest and body.get('runId') == env['GITHUB_RUN_ID']:
        receipt['outcome'] = 'IDLE_NOT_RECOVERY'
    elif status in (200, 202) and body.get('status') == 'batch_returned' and body.get('batchHttpStatus') == status and body.get('qualificationId') == p['authorizationId'] and body.get('policySha256') == digest and body.get('runId') == env['GITHUB_RUN_ID'] and body.get('mint') in p['mints']:
        receipt.update(outcome='BATCH_RETURNED_UNRECONCILED')
    else:
        raise QualificationStop('WORKER_REFUSED_OR_UNEXPECTED_NO_RETRY')
    return receipt


if __name__ == '__main__':
    try:
        print(json.dumps(run(os.environ), sort_keys=True))
    except QualificationStop as error:
        # Fixed codes only. No body, credential or exception detail is emitted.
        print(json.dumps({'outcome': str(error), 'retryAllowed': False, 'runId': os.environ.get('GITHUB_RUN_ID') if re.fullmatch('[1-9][0-9]{0,19}', os.environ.get('GITHUB_RUN_ID', '')) else None}, sort_keys=True))
        raise SystemExit(1)
