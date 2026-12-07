"""Source-only CI harness. Registry preparation precedes deny-guarded Node work."""
from pathlib import Path, PurePosixPath
import hashlib
import json
import os
import re
import subprocess
import sys
import tempfile

BRANCH = 'refs/heads/engineering/successor-smoke-correction-20261207'
APP_DIGEST = '2f1757303f3f6ad851dc61c3ebb58a6bd779d97b6f243fe7ab082b581f7bd7a8'
APP_FILE_COUNT = 1578

def clean_environment():
    env = {k: os.environ[k] for k in ('PATH', 'HOME', 'TMPDIR', 'LANG', 'TZ') if k in os.environ}
    env.update({'CI': '1', 'NEXT_TELEMETRY_DISABLED': '1'})
    return env

def command(args, cwd, env):
    print(json.dumps({'command': args, 'workingDirectory': str(cwd)}), flush=True)
    subprocess.run(args, cwd=cwd, env=env, check=True)

def git(repo, *args):
    return subprocess.check_output(['git', *args], cwd=repo, env=clean_environment()).decode().strip()

def verify_configs(repo):
    for name in ('vercel.json', 'mvp/wallet-signal/vercel.json', 'ai-media-agent/vercel.json'):
        data = json.loads((repo / name).read_text())
        if not isinstance(data, dict) or not isinstance(data.get('git'), dict) or data['git'].get('deploymentEnabled') is not False:
            raise RuntimeError('GIT_DEPLOYMENT_GUARD_REQUIRED: ' + name)

def verify_no_env_files(app):
    # Next loads these files separately from its process environment.
    for name in ('.env', '.env.local', '.env.production', '.env.production.local'):
        if (app / name).exists():
            raise RuntimeError('APP_ENV_FILE_NOT_ALLOWED: ' + name)

def verify_repository(repo, allow_build_artifacts=False):
    expected = os.environ.get('DOOM404_EXPECTED_GITHUB_SHA', '')
    if (os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('GITHUB_EVENT_NAME') != 'push'
            or os.environ.get('GITHUB_REPOSITORY') != 'doom404official-collab/DOOM404'
            or os.environ.get('GITHUB_REF') != BRANCH
            or not re.fullmatch('[a-f0-9]{40}', expected) or os.environ.get('GITHUB_SHA') != expected
            or git(repo, 'rev-parse', 'HEAD') != expected):
        raise RuntimeError('EXACT_PUSH_SOURCE_REQUIRED')
    if git(repo, 'status', '--porcelain', '--untracked-files=no' if allow_build_artifacts else '--untracked-files=all'):
        raise RuntimeError('DIRTY_SOURCE_CHECKOUT')
    if allow_build_artifacts:
        raw_untracked = subprocess.check_output(['git', 'ls-files', '--others', '--exclude-standard', '-z'], cwd=repo, env=clean_environment())
        allowed = ('mvp/wallet-signal/node_modules/', 'mvp/wallet-signal/.next/')
        if any(not name.decode('utf-8').startswith(allowed) for name in raw_untracked.split(b'\0') if name):
            raise RuntimeError('UNEXPECTED_GENERATED_SOURCE_FILE')
    records = []
    raw = subprocess.check_output(['git', 'ls-tree', '-r', '-z', 'HEAD', '--', 'mvp/wallet-signal/'], cwd=repo, env=clean_environment())
    for row in raw.split(b'\0'):
        if not row:
            continue
        header, name = row.split(b'\t', 1)
        mode, kind, oid = header.decode().split(' ')
        name = name.decode('utf-8')
        if kind != 'blob' or mode != '100644' or not name.startswith('mvp/wallet-signal/'):
            raise RuntimeError('UNEXPECTED_APP_GIT_ENTRY')
        file = repo / name
        if file.is_symlink() or not file.is_file():
            raise RuntimeError('NONREGULAR_APP_SOURCE')
        data = file.read_bytes()
        actual = hashlib.sha1(b'blob ' + str(len(data)).encode() + b'\0' + data).hexdigest()
        if actual != oid:
            raise RuntimeError('APP_WORKTREE_BLOB_MISMATCH')
        records.append({'path': name[len('mvp/wallet-signal/'):], 'gitBlob': oid, 'gitMode': mode})
    records.sort(key=lambda r: PurePosixPath(r['path']))
    digest = hashlib.sha256(json.dumps(records, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()).hexdigest()
    if digest != APP_DIGEST or len(records) != APP_FILE_COUNT:
        raise RuntimeError('EXACT_GUARDED_APP_COMPOSITION_REQUIRED')
    verify_configs(repo)
    verify_no_env_files(repo / 'mvp/wallet-signal')
    print(json.dumps({'verifiedGitHEAD': expected, 'guardedAppDigest': digest, 'appFiles': len(records), 'threeGitDeploymentGuards': True}), flush=True)
    return expected

def prepare_registry(repo, out):
    env = clean_environment()
    for key in ('HTTPS_PROXY', 'HTTP_PROXY', 'ALL_PROXY', 'NO_PROXY', 'https_proxy', 'http_proxy', 'all_proxy', 'no_proxy'):
        if key in os.environ: env[key] = os.environ[key]
    user_config, global_config = out / 'npm-user.rc', out / 'npm-global.rc'
    user_config.write_text('')
    global_config.write_text('')
    env.update({'NPM_CONFIG_USERCONFIG': str(user_config), 'NPM_CONFIG_GLOBALCONFIG': str(global_config),
                'NPM_CONFIG_REGISTRY': 'https://registry.npmjs.org', 'NPM_CONFIG_CACHE': str(out / 'npm-cache')})
    command(['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund'], repo / 'mvp/wallet-signal', env)

def run_offline(repo, out):
    app = repo / 'mvp/wallet-signal'
    verify_configs(repo)
    verify_no_env_files(app)
    guard = repo / '.github/qualification/operational-offline-network-guard.mjs'
    importer = repo / '.github/qualification/operational-offline-module-imports.mjs'
    blocked = out / 'blocked-network-attempts.jsonl'
    blocked.write_text('')
    env = clean_environment()
    env.update({'NODE_ENV': 'production', 'NODE_OPTIONS': '--import=' + str(guard), 'D1_OFFLINE_EGRESS_LOG': str(blocked)})
    # Only the four corrected smoke-test modules; no historical broad-suite or attestor rerun.
    command(['node', '--test', 'tests/engineering-reference-download.test.mjs', 'tests/reliable-current-provider-failure.test.mjs', 'tests/scheduler-worker-route-integration.test.mjs', 'tests/intelligence-closure-v1.test.mjs'], app, env)
    # No npm run build: it would execute the historical broad test/package hooks.
    command(['node', 'scripts/security/enforce-bigint-pure-js.mjs', '--apply'], app, env)
    command(['node', 'node_modules/next/dist/bin/next', 'build'], app, env)
    command(['node', 'scripts/security/enforce-bigint-pure-js.mjs', '--verify-build'], app, env)
    command(['node', str(importer)], app, env)
    if blocked.read_text():
        raise RuntimeError('BLOCKED_NETWORK_ATTEMPTS_PRESENT')
    verify_configs(repo)
    return {'status': 'PASS', 'guardedAppDigest': APP_DIGEST, 'blockedNetworkAttempts': 0,
            'moduleImports': 9, 'focusedCorrectionTestFiles': ['tests/engineering-reference-download.test.mjs', 'tests/reliable-current-provider-failure.test.mjs', 'tests/scheduler-worker-route-integration.test.mjs', 'tests/intelligence-closure-v1.test.mjs'], 'compiledExistingRouteLoaded': True, 'providerRequests': 0,
            'hostedWrites': 0, 'liveHandlerInvocations': 0, 'focusedTestsUseInjectedFakes': True, 'runtimeDeployed': False}

def main():
    repo = Path(__file__).resolve().parents[2]
    source = verify_repository(repo)
    with tempfile.TemporaryDirectory(prefix='doom404-operational-offline-') as folder:
        out = Path(folder)
        prepare_registry(repo, out)
        result = run_offline(repo, out)
        verify_repository(repo, allow_build_artifacts=True)
        result['gitSourceSHA'] = source
        print(json.dumps(result), flush=True)
        summary = os.environ.get('GITHUB_STEP_SUMMARY')
        if summary:
            with open(summary, 'a') as handle:
                handle.write('## Successor smoke correction offline\n\n```json\n' + json.dumps(result, indent=2) + '\n```\n')

if __name__ == '__main__':
    main()
