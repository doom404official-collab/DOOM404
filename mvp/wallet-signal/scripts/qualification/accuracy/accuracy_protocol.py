"""Offline qualification input validation and comparison; no provider transport.

A valid input bundle never authorizes execution. Unknown truth, failed attempts,
exposed regressions and off-category outcomes remain visible in the result.
"""
import argparse
from collections import Counter
from datetime import datetime
import hashlib
import importlib.util
import json
import math
from pathlib import Path
import re

TARGETS = {'pump_fun': 20, 'raydium_launchlab': 15, 'meteora_dbc': 15,
           'other_launchpads': 10, 'direct_spl': 15, 'token_2022': 10,
           'older_tokens': 10, 'custom': 5}
PER_INITIAL = {'AlchemyCU': 9500, 'AlchemyTCU': 9500, 'HeliusCredits': 950}
SHA = re.compile(r'^[a-f0-9]{64}$')
EVENT_FIELDS = ('mint', 'slot', 'signature', 'instructionIndex', 'innerInstructionIndex', 'kind',
                'from', 'to', 'amountRaw', 'tokenProgram')


def canonical_hash(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'),
                                     ensure_ascii=False).encode()).hexdigest()


def timestamp(value):
    if not isinstance(value, str):
        raise ValueError('TIMESTAMP_REQUIRED')
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None:
        raise ValueError('TIMEZONE_REQUIRED')
    return parsed


def artifact_ok(artifact, directory):
    """Only exact local artifact bytes inside an explicitly selected directory."""
    try:
        if not SHA.fullmatch(artifact.get('sha256', '')) or not directory:
            return False
        base = Path(directory).resolve()
        file = (base / artifact['path']).resolve()
        return (file.is_relative_to(base) and file.is_file()
                and hashlib.sha256(file.read_bytes()).hexdigest() == artifact['sha256'])
    except (KeyError, OSError, TypeError):
        return False


def load_artifact_json(reference, directory):
    if not isinstance(reference, dict) or not artifact_ok(reference, directory):
        raise ValueError('LOCAL_ARTIFACT_BYTES_UNVERIFIED')
    document = json.loads((Path(directory) / reference['path']).read_text())
    if not isinstance(document, dict):
        raise ValueError('LOCAL_ARTIFACT_OBJECT_REQUIRED')
    return document


def sealed_capture_errors(capture, case, freeze, protocol, directory):
    errors = []
    runtime = freeze.get('qualifiedExecutionRuntime')
    if (not isinstance(runtime, dict) or not re.fullmatch(r'[a-f0-9]{40}', runtime.get('candidate', ''))
            or not isinstance(runtime.get('deployment'), str) or not runtime['deployment']
            or capture.get('runtimeCandidate') != runtime['candidate']
            or capture.get('runtimeDeployment') != runtime['deployment']):
        errors.append('CAPTURE_RUNTIME_IDENTITY_NOT_QUALIFIED_PAIR')
    expected = {'caseId': case['caseId'], 'mint': case['mint'],
                'runtimeCandidate': capture.get('runtimeCandidate'), 'runtimeDeployment': capture.get('runtimeDeployment'),
                'protocolFreezeSHA256': canonical_hash(protocol), 'casesFreezeSHA256': freeze['casesSHA256']}
    try:
        report = load_artifact_json(capture.get('reportArtifact'), directory)
        if (report.get('kind') != 'SEALED_AUTONOMOUS_REPORT_V1'
                or any(report.get(key) != value or capture.get(key) != value for key, value in expected.items())):
            errors.append('SEALED_REPORT_CASE_MINT_SOURCE_FREEZE_BINDING_MISMATCH')
        report_body = report.get('report', {})
        report_mints = [value for value in (report_body.get('mint'), (report_body.get('result') or {}).get('mint')) if value is not None]
        if not report_mints or any(value != case['mint'] for value in report_mints):
            errors.append('SEALED_REPORT_OUTPUT_FOREIGN_OR_MISSING_MINT')
        if capture.get('status') == 'COMPLETED':
            predictions = load_artifact_json(capture.get('sealedPredictionsArtifact'), directory)
            digest = canonical_hash(capture.get('predictions'))
            if (predictions.get('kind') != 'SEALED_PREDICTIONS_V1'
                    or predictions.get('caseId') != case['caseId'] or predictions.get('mint') != case['mint']
                    or predictions.get('sourceReportSHA256') != capture['reportArtifact']['sha256']
                    or predictions.get('predictions') != capture.get('predictions')
                    or report.get('predictionsSHA256') != digest or capture.get('predictionsSHA256') != digest):
                errors.append('SEALED_PREDICTION_CONTENT_OR_REPORT_BINDING_MISMATCH')
        witness = load_artifact_json(capture.get('independentSealWitnessArtifact'), directory)
        if (witness.get('kind') != 'INDEPENDENT_CAPTURE_SEAL_WITNESS_V1'
                or any(witness.get(key) != value for key, value in expected.items())
                or witness.get('reportSHA256') != capture['reportArtifact']['sha256']
                or witness.get('outputSealedAt') != capture.get('outputSealedAt')
                or not witness.get('independentWitnessIdentity') or not witness.get('attestationMethod')):
            errors.append('INDEPENDENT_CAPTURE_SEAL_WITNESS_BINDING_INVALID')
        if capture.get('status') == 'COMPLETED' and witness.get('predictionsArtifactSHA256') != capture['sealedPredictionsArtifact']['sha256']:
            errors.append('INDEPENDENT_PREDICTION_SEAL_WITNESS_BINDING_INVALID')
        if timestamp(witness['protocolFreezeObservedAt']) > timestamp(capture['capturedAt']) or timestamp(witness['caseFreezeObservedAt']) > timestamp(capture['capturedAt']):
            errors.append('INDEPENDENT_FREEZE_WITNESS_POSTDATES_CAPTURE')
    except (KeyError, AttributeError, TypeError, ValueError, OSError):
        errors.append('SEALED_CAPTURE_OR_INDEPENDENT_WITNESS_UNVERIFIED')
    return errors


def validate(protocol, freeze, proof, capacity=None, captures=(), labels=(), artifacts_dir=None, exclusions=None):
    errors, blockers = [], []
    if protocol.get('categoryTargets') != TARGETS or protocol.get('plannedCases') != 100:
        errors.append('FROZEN_CATEGORY_TARGETS_CHANGED')
    if protocol.get('perInitialReport') != PER_INITIAL or proof.get('perInitialReport') != PER_INITIAL:
        errors.append('SOURCE_PROVEN_INITIAL_BOUND_CHANGED')
    if protocol.get('total100InitialReports') != {'AlchemyCU': 950000, 'AlchemyTCU': 950000, 'HeliusCredits': 95000}:
        errors.append('INITIAL_TOTAL_CHANGED')
    if proof.get('sourceBoundStatus') != 'UNCHANGED_IO_GRAPH_WITH_REVIEWED_LOCAL_COMPUTATION_DIFFS':
        blockers.append('EXACT_SOURCE_BUDGET_REPROOF_REQUIRED')
    if protocol.get('sourceBudgetProofCanonicalSHA256') != canonical_hash(proof):
        errors.append('SOURCE_BUDGET_PROOF_FREEZE_MISMATCH')
    if freeze.get('casesSHA256') != canonical_hash(freeze.get('cases', [])):
        errors.append('CASE_FREEZE_HASH_MISMATCH')
    cases = freeze.get('cases', [])
    ids = [case.get('caseId') for case in cases]
    mints = [case.get('mint') for case in cases]
    if len(ids) != len(set(ids)) or len(mints) != len(set(mints)):
        errors.append('DUPLICATE_CASE_OR_MINT')
    if exclusions is None:
        blockers.append('FROZEN_EXCLUSION_UNION_REQUIRED')
        excluded_identifiers = set()
    else:
        excluded_identifiers = set(exclusions.get('excludedIdentifiers', []))
        if protocol.get('exclusionUnionCanonicalSHA256') != canonical_hash(exclusions):
            errors.append('FROZEN_EXCLUSION_UNION_MISMATCH')
    counts = Counter(case.get('plannedCategory') for case in cases)
    shortfalls = {key: max(0, amount - counts[key]) for key, amount in TARGETS.items()}
    if any(key not in TARGETS for key in counts) or any(counts[key] > amount for key, amount in TARGETS.items()):
        errors.append('CATEGORY_OVERFILL_OR_UNKNOWN_CATEGORY')
    if any(shortfalls.values()):
        blockers.append('COHORT_INCOMPLETE')
    original70 = [{'mint': case.get('mint'), 'plannedCategory': case.get('plannedCategory')} for case in cases if case.get('originalMetadataMember')]
    if len(original70) != 70 or canonical_hash(original70) != protocol.get('original70IdentitySHA256'):
        errors.append('ORIGINAL70_IDENTITY_OR_ORDER_CHANGED')
    for case in cases:
        if not case.get('originalMetadataMember') and case.get('mint') in excluded_identifiers:
            errors.append('NEW_SELECTION_PREVIOUS_EXPOSURE_EXCLUDED')
        if case.get('exposureStatus') == 'INDEPENDENCE_ESTABLISHED' and not artifact_ok(case.get('exposureAuditArtifact', {}), artifacts_dir):
            errors.append('CASE_INDEPENDENCE_AUDIT_ARTIFACT_UNVERIFIED')
        if case.get('blindClaim') or case.get('intendedUse') == 'INDEPENDENT_QUALIFICATION':
            if case.get('synthetic') or case.get('exposureStatus') != 'INDEPENDENCE_ESTABLISHED':
                errors.append('EXPOSED_OR_UNKNOWN_CASE_CANNOT_CLAIM_BLIND')
        if case.get('primaryOriginVerified') is True and not case.get('sealedEligibilityArtifact'):
            errors.append('METADATA_IDENTITY_IS_NOT_PRIMARY_ORIGIN_PROOF')
    if any(case.get('exposureStatus') != 'INDEPENDENCE_ESTABLISHED' for case in cases):
        blockers.append('CASE_INDEPENDENCE_NOT_ESTABLISHED')
    if not freeze.get('sourceLineageComplete'):
        blockers.append('HISTORICAL_SOURCE_LINEAGE_GAP')
    if any(not case.get('truthScopeDefinitionSHA256') for case in cases):
        blockers.append('PREDECLARED_TRUTH_SCOPE_DEFINITIONS_INCOMPLETE')
    qualified_runtime = freeze.get('qualifiedExecutionRuntime')
    if not qualified_runtime:
        blockers.append('QUALIFIED_PROTOCOL_RUNTIME_NOT_FROZEN')
    elif (not isinstance(qualified_runtime, dict) or not re.fullmatch(r'[a-f0-9]{40}', qualified_runtime.get('candidate', ''))
          or not isinstance(qualified_runtime.get('deployment'), str) or not qualified_runtime['deployment']):
        errors.append('QUALIFIED_RUNTIME_EXACT_PAIR_INVALID')
    scopes = protocol.get('separateScopes', {})
    for scope in ('independentTruth', 'continuations', 'additionalQuotes'):
        specification = scopes.get(scope, {})
        if specification.get('includedInThisPackage'):
            budget = specification.get('budget')
            if not isinstance(budget, dict) or any(type(budget.get(key)) is not int or budget[key] < 0 for key in PER_INITIAL):
                errors.append('SEPARATE_SCOPE_BUDGET_UNDEFINED:' + scope)
        elif scope == 'independentTruth':
            blockers.append('INDEPENDENT_TRUTH_SCOPE_AND_BUDGET_UNDEFINED')
    if capacity is None or capacity.get('status') != 'FRESH_SEPARATELY_VERIFIED':
        blockers.append('FRESH_PROVIDER_CAPACITY_AND_AUTHORITY_REQUIRED')
    else:
        for currency, bound in PER_INITIAL.items():
            extra = sum((scope.get('budget') or {}).get(currency, 0) for scope in scopes.values()
                        if scope.get('includedInThisPackage') and type((scope.get('budget') or {}).get(currency, 0)) is int)
            required = protocol['plannedCases'] * bound + extra
            available = capacity.get('engineeringAvailableAfterOutstandingCommitments', {}).get(currency)
            if type(available) is not int or required > available:
                errors.append('ENGINEERING_BUDGET_EXCEEDS_AVAILABLE:' + currency)
        if capacity.get('productionReservesIntact') is not True:
            errors.append('PRODUCTION_RESERVE_NOT_PRESERVED')
        for key in ('operationalWindowVerified', 'principalBindingVerified', 'noActiveOrUncertainWork',
                    'consumedAuthorizationsExcluded', 'exactNewAuthorizationPresent'):
            if capacity.get(key) is not True:
                blockers.append('FUTURE_EXECUTION_PREREQUISITE_MISSING:' + key)
    if captures or labels:
        try:
            from jsonschema import Draft202012Validator, FormatChecker
            schema = json.loads(Path(__file__).with_name('evidence.schema.json').read_text())
            Draft202012Validator.check_schema(schema)
            validator = Draft202012Validator(schema, format_checker=FormatChecker())
            if any(list(validator.iter_errors(record)) for record in [*captures, *labels]):
                errors.append('EVIDENCE_JSON_SCHEMA_INVALID')
        except (ImportError, OSError, ValueError):
            errors.append('LOCAL_EVIDENCE_SCHEMA_VALIDATOR_UNAVAILABLE')
    captures_by_id, labels_by_id = {}, {}
    for collection, destination, kind in ((captures, captures_by_id, 'CAPTURE'), (labels, labels_by_id, 'TRUTH')):
        for record in collection:
            case_id = record.get('caseId')
            if case_id not in ids or case_id in destination:
                errors.append('UNKNOWN_OR_DUPLICATE_' + kind + '_CASE')
            destination[case_id] = record
            if record.get('recordType') == 'TEMPLATE' or record.get('synthetic'):
                errors.append('TEMPLATE_OR_SYNTHETIC_IS_NOT_QUALIFICATION_EVIDENCE')
    for case_id, capture in captures_by_id.items():
        if capture.get('status') not in ('COMPLETED', 'FAILED', 'AMBIGUOUS', 'UNATTEMPTED'):
            errors.append('CAPTURE_STATUS_REQUIRED')
        if capture.get('status') in ('COMPLETED', 'FAILED', 'AMBIGUOUS'):
            if not artifact_ok(capture.get('reportArtifact', {}), artifacts_dir):
                errors.append('SEALED_SCANNER_OUTPUT_ARTIFACT_UNVERIFIED')
            if not artifact_ok(capture.get('executionControlsAuditArtifact', {}), artifacts_dir):
                errors.append('AUTONOMY_AND_SOURCE_CONTROL_AUDIT_UNVERIFIED')
            try:
                if timestamp(capture['capturedAt']) > timestamp(capture['outputSealedAt']):
                    errors.append('OUTPUT_SEAL_PRECEDES_CAPTURE')
                case = next(case for case in cases if case['caseId'] == case_id)
                if timestamp(case['truthScopeSealedAt']) > timestamp(capture['capturedAt']):
                    errors.append('TRUTH_SCOPE_NOT_FROZEN_BEFORE_CAPTURE')
            except (KeyError, ValueError, TypeError, StopIteration):
                errors.append('CAPTURE_AND_SCOPE_FREEZE_ORDER_UNVERIFIED')
            if capture.get('status') == 'COMPLETED':
                if not isinstance(capture.get('predictions'), dict) or capture.get('predictionsSHA256') != canonical_hash(capture.get('predictions')):
                    errors.append('SEALED_PREDICTIONS_REQUIRED')
                if not artifact_ok(capture.get('sealedPredictionsArtifact', {}), artifacts_dir):
                    errors.append('SEALED_PREDICTION_EXTRACTION_ARTIFACT_UNVERIFIED')
            case_record = next((case for case in cases if case['caseId'] == case_id), {})
            if case_record:
                errors.extend(sealed_capture_errors(capture, case_record, freeze, protocol, artifacts_dir))
            label = labels_by_id.get(case_id)
            if label:
                try:
                    if timestamp(capture['outputSealedAt']) >= timestamp(label['truthFirstDisclosedAt']):
                        errors.append('AUTONOMOUS_OUTPUT_NOT_SEALED_BEFORE_TRUTH')
                except (KeyError, ValueError, TypeError):
                    errors.append('CAPTURE_TRUTH_ORDER_UNVERIFIED')
    case_index = {case['caseId']: case for case in cases}
    for label in labels_by_id.values():
        declared_scope = case_index.get(label.get('caseId'), {}).get('truthScopeDefinitionSHA256')
        scope = label.get('eventScope', {})
        if scope.get('completeness') == 'COMPLETE':
            if not declared_scope or declared_scope != scope.get('scopeSHA256'):
                errors.append('COMPLETE_EVENT_TRUTH_SCOPE_NOT_PREDECLARED')
            definition = scope.get('definitionArtifact', {})
            if not artifact_ok(definition, artifacts_dir) or definition.get('sha256') != declared_scope:
                errors.append('COMPLETE_EVENT_SCOPE_DEFINITION_ARTIFACT_UNVERIFIED')
            else:
                try:
                    raw_definition = json.loads((Path(artifacts_dir) / definition['path']).read_text())
                    if any(raw_definition.get(field) != scope.get(field) for field in ('fromSlot', 'throughSlot', 'accountSetSHA256', 'supportedEventKinds')):
                        errors.append('EVENT_SCOPE_CHANGED_AFTER_FREEZE')
                    if raw_definition.get('mint') != case_index[label['caseId']]['mint']:
                        errors.append('EVENT_SCOPE_FOREIGN_MINT')
                except (KeyError, ValueError, TypeError, OSError):
                    errors.append('EVENT_SCOPE_DEFINITION_INVALID')
        if label.get('mint') != case_index.get(label.get('caseId'), {}).get('mint'):
            errors.append('TRUTH_LABEL_FOREIGN_OR_MISSING_MINT')
        try:
            semantic = load_artifact_json(label.get('semanticAdjudicationArtifact'), artifacts_dir)
            facts = {key: label.get(key) for key in ('caseId', 'mint', 'adjudicatedCategory', 'origin', 'eventScope', 'events')}
            if (semantic.get('kind') != 'INDEPENDENT_SEMANTIC_ADJUDICATION_V1'
                    or semantic.get('caseId') != label.get('caseId') or semantic.get('mint') != label.get('mint')
                    or semantic.get('adjudicatedFactsSHA256') != canonical_hash(facts)
                    or not semantic.get('adjudicatorIdentity') or not semantic.get('method')
                    or semantic.get('independentOfScanner') is not True):
                errors.append('INDEPENDENT_SEMANTIC_ADJUDICATION_WITNESS_INVALID')
        except (ValueError, OSError, TypeError, KeyError):
            errors.append('INDEPENDENT_SEMANTIC_ADJUDICATION_WITNESS_UNVERIFIED')
        if scope.get('completeness') == 'COMPLETE':
            spec = importlib.util.spec_from_file_location('finite_scope_evidence', Path(__file__).with_name('finite_scope_evidence.py'))
            finite = importlib.util.module_from_spec(spec); spec.loader.exec_module(finite)
            errors.extend(finite.verify(label, case_index.get(label.get('caseId'), {}), lambda ref: load_artifact_json(ref, artifacts_dir)))
        evidence = label.get('evidenceArtifacts', [])
        if not evidence or not all(artifact_ok(item, artifacts_dir) for item in evidence):
            errors.append('INDEPENDENT_TRUTH_ARTIFACT_UNVERIFIED')
        if label.get('independentlyAdjudicated') is not True:
            errors.append('INDEPENDENT_ADJUDICATION_REQUIRED')
        for collection in (label.get('events', []), captures_by_id.get(label.get('caseId'), {}).get('predictions', {}).get('events', [])):
            try:
                keys = [event_key(event) for event in collection]
                if len(keys) != len(set(keys)):
                    errors.append('DUPLICATE_ECONOMIC_LEG')
            except (KeyError, TypeError, ValueError):
                errors.append('ECONOMIC_LEG_SCHEMA_INVALID')
        for roles in (label.get('origin', {}).get('roles', []), captures_by_id.get(label.get('caseId'), {}).get('predictions', {}).get('origin', {}).get('roles', [])):
            try:
                keys = [role_key(role) for role in roles]
                if len(keys) != len(set(keys)):
                    errors.append('DUPLICATE_CREATOR_ROLE')
            except (KeyError, TypeError, ValueError):
                errors.append('CREATOR_ROLE_SCHEMA_INVALID')
        origin = label.get('origin', {})
        if origin.get('status') == 'VERIFIED' and (not isinstance(origin.get('primaryMechanism'), str) or not origin['primaryMechanism'] or origin['primaryMechanism'] == 'unknown'):
            errors.append('VERIFIED_PRIMARY_MECHANISM_MISSING_OR_UNKNOWN')
    if len(captures_by_id) < len(cases):
        blockers.append('AUTONOMOUS_CAPTURES_INCOMPLETE')
    if len(labels_by_id) < len(cases):
        blockers.append('INDEPENDENT_LABELS_INCOMPLETE')
    return {'kind': 'OFFLINE_ACCURACY_PREFLIGHT', 'inputStructureValid': not errors,
            'offlinePreflightStatus': 'BLOCKED' if errors or blockers else 'OFFLINE_INPUTS_COMPLETE_AUTHORIZATION_STILL_REQUIRED',
            'errors': sorted(set(errors)), 'blockers': sorted(set(blockers)),
            'metadataCases': len(cases), 'categoryCounts': dict(counts), 'categoryShortfalls': shortfalls,
            'captureRecords': len(captures_by_id), 'truthRecords': len(labels_by_id),
            'authorizationConferred': False, 'providerCalls': 0,
            'assuranceLimit': 'Local supplied-byte,identity,scope and chronology consistency only. Witness authenticity,genuine first disclosure,human semantic truth and beneficial control are not independently certified by this tool.'}


def dimension(predicted, truth):
    predictions, positives = set(predicted), set(truth)
    return {'TP': len(predictions & positives), 'FP': len(predictions - positives), 'FN': len(positives - predictions)}


def rate(counts):
    tp, fp, fn = (counts[key] for key in ('TP', 'FP', 'FN'))
    return {**counts, 'predictionDenominator': tp + fp, 'truthPositiveDenominator': tp + fn,
            'precision': tp / (tp + fp) if tp + fp else None,
            'recall': tp / (tp + fn) if tp + fn else None}


def lower_binomial(successes, trials, alpha=0.05):
    """Exact one-sided Clopper-Pearson lower bound, independent case units only."""
    if not trials or not successes:
        return 0.0 if trials else None
    if successes == trials:
        return alpha ** (1 / trials)
    def tail(probability):
        terms = [math.lgamma(trials + 1) - math.lgamma(i + 1) - math.lgamma(trials - i + 1)
                 + i * math.log(probability) + (trials - i) * math.log1p(-probability)
                 for i in range(successes, trials + 1)]
        maximum = max(terms)
        return math.exp(maximum) * sum(math.exp(value - maximum) for value in terms)
    low, high = 0.0, 1.0
    for _ in range(80):
        middle = (low + high) / 2
        if tail(middle) < alpha:
            low = middle
        else:
            high = middle
    return (low + high) / 2


def event_key(event):
    if not isinstance(event, dict) or any(key not in event for key in EVENT_FIELDS) or not SHA.fullmatch(event.get('receiptSHA256', '')):
        raise ValueError('EVENT_COORDINATES_AND_EXACT_QUANTITY_REQUIRED')
    if (type(event['instructionIndex']) is not int or event['instructionIndex'] < 0
            or event['innerInstructionIndex'] is not None and (type(event['innerInstructionIndex']) is not int or event['innerInstructionIndex'] < 0)
            or not isinstance(event['amountRaw'], str) or not re.fullmatch(r'[1-9][0-9]*', event['amountRaw'])
            or int(event['amountRaw']) > 18446744073709551615):
        raise ValueError('INVALID_EVENT_COORDINATES_OR_RAW_QUANTITY')
    return json.dumps([event[key] for key in EVENT_FIELDS], separators=(',', ':'))


def role_key(role):
    fields = ('role', 'address', 'programId', 'claimScope', 'signature', 'instructionIndex', 'innerInstructionIndex')
    if not isinstance(role, dict) or any(field not in role for field in fields):
        raise ValueError('EXACT_ROLE_AND_EVIDENCE_COORDINATES_REQUIRED')
    return json.dumps([role[field] for field in fields], separators=(',', ':'))


def compare(freeze, captures, labels):
    """Formal denominators use independently complete, frozen scopes only.

    Missing/failed outputs are empty predictions and retain all known false
    negatives. Incomplete truth stays in case totals and blocks qualification.
    """
    by_capture = {record['caseId']: record for record in captures}
    by_label = {record['caseId']: record for record in labels}
    totals = {key: Counter(TP=0, FP=0, FN=0) for key in ('primaryMechanism', 'tokenProgram', 'creatorRole', 'economicLeg')}
    per_case, unresolved_truth_claims, unsupported, failures, complete_reports, slow_reports = [], 0, 0, 0, 0, 0
    for case in freeze['cases']:
        case_id = case['caseId']; capture = by_capture.get(case_id, {'status': 'UNATTEMPTED'})
        label = by_label.get(case_id, {}); prediction = capture.get('predictions', {}) if capture.get('status') == 'COMPLETED' else {}
        result = {'caseId': case_id, 'plannedCategory': case['plannedCategory'], 'captureStatus': capture.get('status'),
                  'independenceEstablished': case.get('exposureStatus') == 'INDEPENDENCE_ESTABLISHED',
                  'adjudicatedCategory': label.get('adjudicatedCategory'), 'dimensions': {}}
        if capture.get('status') in ('FAILED', 'AMBIGUOUS'):
            failures += 1
        if capture.get('status') == 'COMPLETED':
            complete_reports += 1
            elapsed = capture.get('firstFullReportElapsedMs')
            if type(elapsed) not in (int, float) or elapsed > 10000:
                slow_reports += 1
        origin = label.get('origin', {}); guessed = prediction.get('origin', {})
        if origin.get('status') == 'VERIFIED' and isinstance(origin.get('primaryMechanism'), str) and origin['primaryMechanism'] not in ('', 'unknown'):
            result['dimensions']['primaryMechanism'] = dimension(
                [guessed.get('primaryMechanism')] if guessed.get('status') == 'VERIFIED' else [], [origin['primaryMechanism']])
        elif guessed.get('status') == 'VERIFIED':
            unresolved_truth_claims += 1
        if origin.get('tokenProgramStatus') == 'VERIFIED' and origin.get('tokenProgram'):
            result['dimensions']['tokenProgram'] = dimension([guessed['tokenProgram']] if guessed.get('tokenProgramStatus') == 'VERIFIED' else [], [origin['tokenProgram']])
        if origin.get('creatorRoleTruthComplete') is True:
            result['dimensions']['creatorRole'] = dimension(map(role_key, guessed.get('roles', [])), map(role_key, origin.get('roles', [])))
            unsupported += result['dimensions']['creatorRole']['FP']
        elif guessed.get('roles'):
            unresolved_truth_claims += len(guessed['roles'])
        truth_scope = label.get('eventScope', {}); prediction_scope = prediction.get('eventScope', {})
        if truth_scope.get('completeness') == 'COMPLETE' and truth_scope.get('scopeSHA256') and (capture.get('status') != 'COMPLETED' or truth_scope.get('scopeSHA256') == prediction_scope.get('scopeSHA256')):
            result['dimensions']['economicLeg'] = dimension(map(event_key, prediction.get('events', [])), map(event_key, label.get('events', [])))
        elif prediction.get('events'):
            unresolved_truth_claims += len(prediction['events'])
        for name, counts in result['dimensions'].items():
            totals[name].update(counts)
        result['truthDimensionsComplete'] = len(result['dimensions']) == 4
        per_case.append(result)
    metrics = {key: rate(counts) for key, counts in totals.items()}
    complete_cases = sum(case['truthDimensionsComplete'] for case in per_case)
    independent = sum(case['independenceEstablished'] for case in per_case)
    for name in ('primaryMechanism', 'creatorRole'):
        value = metrics[name]
        # Creator roles/events within a token are correlated: no role-count CI.
        value['oneSided95LowerPrecision'] = lower_binomial(value['TP'], value['predictionDenominator']) if name == 'primaryMechanism' and independent == len(per_case) else None
    target_metrics = {name: {'empiricalPrecisionAtLeast99pct': value['precision'] is not None and value['precision'] >= 0.99,
                            'empiricalRecallAtLeast95pct': value['recall'] is not None and value['recall'] >= 0.95}
                      for name, value in metrics.items()}
    controls = {'autonomousCompletedCases': sum(record.get('status') == 'COMPLETED' and record.get('autonomous') is True for record in captures),
                'manualAnalyticalInterventionCases': sum(record.get('manualAnalyticalIntervention') is not False for record in captures),
                'tokenSpecificHardcodingCases': sum(record.get('tokenSpecificHardcoding') is not False for record in captures)}
    per_category = {}
    for category in TARGETS:
        selected = [case for case in per_case if case['plannedCategory'] == category]
        grouped = {}
        for dimension_name in totals:
            summed = Counter(TP=0, FP=0, FN=0)
            for case in selected:
                summed.update(case['dimensions'].get(dimension_name, {}))
            grouped[dimension_name] = rate(summed)
        per_category[category] = {'metadataCases': len(selected), 'target': TARGETS[category],
                                  'completeTruthCases': sum(case['truthDimensionsComplete'] for case in selected), 'metrics': grouped}
    adjudicated_counts = Counter(case['adjudicatedCategory'] for case in per_case if case['adjudicatedCategory'] in TARGETS)
    return {'kind': 'OFFLINE_INDEPENDENT_ACCURACY_COMPARISON', 'metadataCases': len(per_case),
            'plannedCases': 100, 'independentCases': independent, 'completeTruthCases': complete_cases,
            'failedOrAmbiguousAttempts': failures, 'unattemptedCases': sum(case['captureStatus'] == 'UNATTEMPTED' for case in per_case),
            'completeReports': complete_reports, 'reportsOver10sOrTimingUnavailable': slow_reports,
            'unsupportedAttributedRoles': unsupported, 'claimsWithUnresolvedTruth': unresolved_truth_claims,
            'metrics': metrics, 'perPlannedCategory': per_category, 'adjudicatedCategoryCounts': dict(adjudicated_counts),
            'adjudicatedCategoryShortfalls': {key: max(0, target - adjudicated_counts[key]) for key, target in TARGETS.items()},
            'empiricalTargetAssessment': target_metrics, 'executionControls': controls, 'perCase': per_case,
            'status': 'UNQUALIFIED' if len(per_case) != 100 or complete_cases != 100 or independent != 100 or failures or unresolved_truth_claims else 'DESCRIPTIVE_RESULTS_REQUIRE_TARGET_AND_SCOPE_REVIEW',
            'population99PrecisionEstablished': False,
            'statisticalLimitation': '100/100 independent correct classifications have a one-sided95% lower bound about97.05%, not99%. Event/role counts within tokens are clustered, not independent token trials.',
            'authorizationConferred': False, 'providerCalls': 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['preflight', 'compare'])
    for name in ('protocol', 'freeze', 'source-proof', 'capacity', 'captures', 'labels', 'exclusions'):
        parser.add_argument('--' + name, required=name in ('protocol', 'freeze', 'source-proof'))
    parser.add_argument('--artifacts-dir')
    args = parser.parse_args()
    read = lambda path, default: json.loads(Path(path).read_text()) if path else default
    protocol, freeze, proof = (read(getattr(args, name), {}) for name in ('protocol', 'freeze', 'source_proof'))
    captures, labels = read(args.captures, []), read(args.labels, [])
    preflight = validate(protocol, freeze, proof, read(args.capacity, None), captures, labels, args.artifacts_dir, read(args.exclusions, None))
    result = {'preflight': preflight}
    if args.action == 'compare':
        # Structural/exposure/evidence violations never become a scored pass.
        result['comparison'] = compare(freeze, captures, labels) if not preflight['errors'] else {'status': 'INVALID_INPUTS_NOT_SCORED'}
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
