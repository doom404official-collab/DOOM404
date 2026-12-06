"""Carry forward a sealed initial-report proof after exact local source review.

No prices/capacities are fetched and no requests are constructed or dispatched.
Only byte-identical source or specifically reviewed, pinned source profiles pass.
"""
import argparse
import hashlib
import json
from pathlib import Path


REVIEWED_CURRENT_SHA256 = {
    'lib/creatorTokenHistoryV1.mjs': '01feb9c4cae2b618219899e23b0df87ee5258e48837c11e576e9ca7f78b3cfa3',
    'app/api/token-investigation/route.js': 'e5eee2c1bc46b81fef9fe923fb646840c34711f0081338881f942a8393cd8203'
}


INDEXED_DIAGNOSTIC_PROFILE = {
    'app/api/token-investigation/route.js': '43729a1800b66f5023d12a5c2b89295169206e35d516d3ad4ff8ea9cdbaf7bb4',
    'lib/scannerProviderGuard.mjs': 'ce793625b4d8e01def1e91bd455b6a4c3f33ac9bcdcab964dc1325b68769c651',
    'lib/investigationRpcTransport.mjs': '1bba12d62f9bba4691a4cadf530e33d75cc8d3f7fcb9cdeacf9c9290456ffffd',
    'lib/indexedRpcTrace.mjs': 'bd22eccbe1067f1b45ddee26c8aaf6f50e0175116244fe72a8ef76660685b63a',
    'lib/scannerTrace.mjs': 'e161fc154774238d2cb2e820004a01f66856af224ead97700b725ec5741772c2',
    'lib/boundedTokenInvestigation.mjs': 'd1d7c1dc4ac8f20a6825485aebc17290f0659193f4579c4a11eafb54ea0a0495',
    'lib/githubHistoricalQualification.mjs': 'b1c66cd7ab9f30e2b704868a58a8fb0f53e4bbbf3e414f28fb1e08eed6c206ed',
    'lib/historicalSchedulerSourceGate.mjs': 'aa7cbd38995a8cbf657ad116c2d021ebed7b801e4b8cf8f1a5cc0cf6a9f5abe2',
    'lib/historicalSchedulerWorkerPermit.mjs': '53c25ffdc68756dcff99223be6fdba8513180075463e9324b727225fc50f14bc'
}


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def reprove(prior, source, baseline_source=None):
    rows, blockers = [], []
    indexed_profile = all((source / name).is_file() and sha((source / name).read_bytes()) == digest
                          for name, digest in INDEXED_DIAGNOSTIC_PROFILE.items())
    for entry in prior['sourceEvidence']:
        path = source / entry['path']; current = path.read_bytes()
        row = {'path': entry['path'], 'priorSHA256': entry['sha256'], 'currentSHA256': sha(current)}
        if row['currentSHA256'] == row['priorSHA256']:
            row['review'] = 'BYTE_IDENTICAL_PRIOR_BOUND_PRESERVED'
        elif entry['path'] == 'lib/creatorTokenHistoryV1.mjs' and baseline_source:
            old = (baseline_source / entry['path']).read_bytes()
            marker = b'export function cacheCreatorTransactions('
            if sha(old) != entry['sha256'] or sha(current) != REVIEWED_CURRENT_SHA256[entry['path']] or old.split(marker)[0] != current.split(marker)[0]:
                row['review'] = 'UNREVIEWED_CHANGE'; blockers.append(entry['path'])
            else:
                row['review'] = 'ONLY_REVIEWED_LOCAL_CACHE_PROOF_PRESERVATION_CHANGED_NO_RPC_GRAPH_CHANGE'
        elif entry['path'] in ('app/api/token-investigation/route.js', 'lib/scannerProviderGuard.mjs') and indexed_profile:
            row['review'] = 'EXACT_REVIEWED_INDEXED_DIAGNOSTIC_PROFILE_ONE_TO_ONE_TRANSPORT_AND_UNCHANGED_ADMISSION_LIMITS'
            row['scopeNote'] = 'GET still permits18 provider calls; one helper fetch per call, no helper retry;3500ms/2000000byte bounds retained. Qualified GitHub POST narrows the existing graph and binds one fixed database metadata record; it remains excluded from the initial GET profile.'
        elif entry['path'] == 'app/api/token-investigation/route.js' and baseline_source:
            old = (baseline_source / entry['path']).read_bytes()
            marker = b'export async function POST(request)'
            normalized_old = old.replace(b"import {historicalSchedulerSourceAllowed}", b"import {withHistoricalSchedulerSource}", 1)
            if sha(old) != entry['sha256'] or sha(current) != REVIEWED_CURRENT_SHA256[entry['path']] or normalized_old.split(marker)[0] != current.split(marker)[0]:
                row['review'] = 'UNREVIEWED_CHANGE'; blockers.append(entry['path'])
            else:
                row['review'] = 'INITIAL_GET_AND_PROVIDER_LIMITS_IDENTICAL_POST_SCHEDULER_SOURCE_GATE_OUTSIDE_PROFILE'
                row['scopeNote'] = 'Initial full UI graph invokes GET run=1; operational scheduler POST remains excluded.'
        else:
            row['review'] = 'UNREVIEWED_CHANGE'; blockers.append(entry['path'])
        rows.append(row)
    if indexed_profile:
        seen = {row['path'] for row in rows}
        for path, digest in INDEXED_DIAGNOSTIC_PROFILE.items():
            if path not in seen:
                rows.append({'path': path, 'currentSHA256': digest,
                             'review': 'EXACT_REVIEWED_TRANSITIVE_HELPER_OR_LOCAL_ORCHESTRATION_NO_ADDED_PROVIDER_DISPATCH'})
    return {'kind': 'INITIAL_FULL_REPORT_BUDGET_SOURCE_REPROOF',
            'sourceBoundStatus': 'UNCHANGED_IO_GRAPH_WITH_REVIEWED_LOCAL_COMPUTATION_DIFFS' if not blockers else 'REPROOF_INCOMPLETE',
            'priorProofCanonicalSHA256': sha(json.dumps(prior, sort_keys=True, separators=(',', ':')).encode()),
            'perInitialReport': prior['perInitialReport'],
            'total100InitialReports': {'AlchemyCU': 950000, 'AlchemyTCU': 950000, 'HeliusCredits': 95000},
            'sourceEvidence': rows, 'unreviewedChanges': blockers,
            'allGuardedCallsConservativeMaximum': prior['allGuardedCallsConservativeMaximum'],
            'reviewedIndexedDiagnosticProfile': indexed_profile,
            'transportMapping': {'workerProviderCallMaximum':18,'networkFetchesPerRpcInvocation':1,'helperRetries':0,'requestTimeoutMs':3500,'responseByteMaximum':2000000,'qualifiedPostMetadataBindRPCs':1,'additionalInitialGetProviderCalls':0} if indexed_profile else None,
            'limits': ['Initial graph only: built-in conditional initial quote attempts already included.',
                       'Additional quotes, continuation/history work, warm scans and independent truth retrieval are separate scopes.',
                       'Method weights, source/runtime binding, entitlement, expiry, unused engineering allocation and reserves need separate fresh verification.',
                       'Cached historical capacity figures are not current execution authority.'],
            'newArithmeticOrObservedConsumptionUsedAsBound': False, 'providerRequests': 0,
            'authorizationConferred': False}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--prior', required=True); parser.add_argument('--source', required=True)
    parser.add_argument('--baseline-source'); parser.add_argument('--output', required=True)
    args = parser.parse_args()
    result = reprove(json.loads(Path(args.prior).read_text()), Path(args.source),
                     Path(args.baseline_source) if args.baseline_source else None)
    Path(args.output).write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({'status': result['sourceBoundStatus'], 'unreviewedChanges': result['unreviewedChanges']}))
