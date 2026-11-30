#!/usr/bin/env python3
"""Offline operational renewal planner. No network, credentials or DB mutation.

Input is reviewed nonsecret metadata on stdin. Output is an advisory plan only.
Provider windows remain independent fail-closed gates even when service identity
authorization lasts longer. This helper neither performs nor schedules renewal.
"""
import datetime as dt
import json
import sys


def instant(value):
    parsed = dt.datetime.fromisoformat(value.replace('Z', '+00:00'))
    if parsed.tzinfo is None:
        raise ValueError('Timezone-aware timestamps required')
    return parsed.astimezone(dt.timezone.utc)


def units(value):
    if not isinstance(value, str) or not value.isdecimal():
        raise ValueError('Billing units must be exact nonnegative decimal strings')
    return int(value)


def plan(data):
    now = instant(data['observedAt'])
    authorization = data['serviceAuthorization']
    target = instant(authorization['proposedExpiresAt'])
    if not authorization.get('reviewedForExistingIdentity'):
        raise ValueError('Existing identity renewal must be explicitly reviewed')
    if not now < target <= now + dt.timedelta(days=90):
        raise ValueError('Reviewed service authorization must be finite, at most90days')
    if authorization['expectedScope'] != authorization['proposedScope']:
        raise ValueError('Scope expansion is not a routine renewal')
    scope = authorization['expectedScope']
    if not all(scope.get(k) for k in ('projectId', 'branch')):
        raise ValueError('Project/branch scope required')
    if scope['lane'] == 'engineering' and not all(scope.get(k) for k in ('candidateSha', 'runId')):
        raise ValueError('Engineering must retain exact candidate/run binding')
    if scope['lane'] not in ('production', 'engineering'):
        raise ValueError('Unknown lane')
    windows = []
    for provider in data['providers']:
        current = provider['currentWindow']
        proposed = provider['proposedWindow']
        evidence = provider['nativeEvidence']
        if not evidence.get('verified') or not evidence.get('sourceReference'):
            raise ValueError('Verified native evidence reference required')
        if not instant(evidence['observedAt']) <= now:
            raise ValueError('Future telemetry cannot authorize renewal')
        start, end = instant(proposed['startsAt']), instant(proposed['endsAt'])
        valid = instant(proposed['validUntil'])
        if not start <= now < valid <= end:
            raise ValueError('Provider window must cover observation and valid horizon')
        for key in ('productionReservedUnits', 'engineeringMaxUnits'):
            if current[key] != proposed[key]:
                raise ValueError('Renewal cannot change production reserves or engineering allocations')
        if provider['mode'] in ('same_period', 'verified_envelope_extension'):
            for key in ('id', 'startsAt', 'endsAt', 'totalUnits', 'baselineUsedUnits',
                        'productionReservedUnits', 'engineeringMaxUnits'):
                if key == 'endsAt' and provider['mode'] == 'verified_envelope_extension':
                    continue
                if current[key] != proposed[key]:
                    raise ValueError('Same-period renewal cannot change dates,allowance,baseline or allocations')
            if provider['mode'] == 'verified_envelope_extension':
                if not provider.get('existingWindowWasTemporaryEnvelope'):
                    raise ValueError('Actual billing boundary cannot be extended as a temporary envelope')
                if not evidence.get('sameNativeCycleVerified'):
                    raise ValueError('Authenticated same-native-cycle evidence required')
                conservative_end = instant(evidence['nativeCycleConservativeEnd'])
                if not instant(current['endsAt']) < end <= conservative_end:
                    raise ValueError('Envelope extension must stay within independently proven native cycle')
                if not evidence.get('nativeCycleEvidenceReference'):
                    raise ValueError('Cycle provenance must be recorded')
            if units(evidence['usedUnits']) < units(current['baselineUsedUnits']):
                raise ValueError('Native usage below original baseline requires separate period investigation')
        elif provider['mode'] == 'new_period':
            if not provider.get('existingRecurringPlanReviewed'):
                raise ValueError('Future recurring-plan entitlement cannot be assumed')
            if not evidence.get('actualNewPeriodVerified'):
                raise ValueError('New period boundaries and actual usage must be observed')
            if provider['expectedApprovedPlan'] != provider['observedPlan']:
                raise ValueError('Plan,spending-cap or paid-commitment change requires review')
            if proposed['id'] == current['id'] or start < instant(current['endsAt']):
                raise ValueError('New period needs distinct nonoverlapping window; old window preserved')
            if proposed['totalUnits'] != evidence['verifiedAllowanceUnits']:
                raise ValueError('Allowance must come from actual verified new-period evidence')
            if proposed['baselineUsedUnits'] != evidence['usedUnits']:
                raise ValueError('New baseline is actual observed usage, never an assumed zero')
            if not provider.get('preObservationGuardChargesReconciled'):
                raise ValueError('New-period guard charges must be reconciled without double counting')
        else:
            raise ValueError('Unknown renewal mode')
        if provider['mode'] in ('same_period', 'verified_envelope_extension'):
            native = units(evidence['usedUnits'])
            tracked = units(provider['trackedUnitsAtAlignedObservation'])
            baseline = units(current['baselineUsedUnits'])
            external_cover = units(provider['approvedExternalConsumptionReservationUnits'])
            if native < baseline + tracked:
                raise ValueError('Unaligned or lagging telemetry cannot certify reconciliation')
            if native - baseline - tracked > external_cover:
                raise ValueError('Unexplained external consumption exceeds approved cover')
        total = units(proposed['totalUnits'])
        committed = sum(units(proposed[key]) for key in
                        ('baselineUsedUnits', 'productionReservedUnits', 'engineeringMaxUnits'))
        if committed > total:
            raise ValueError('Verified allowance cannot cover existing allocations')
        windows.append({'provider': provider['provider'], 'mode': provider['mode'],
                        'windowId': proposed['id'], 'validUntil': proposed['validUntil'],
                        'newPeriodZeroAssumed': False, 'oldUsagePreserved': True})
    if not windows:
        raise ValueError('Required provider policy review cannot be omitted')
    required = data['requiredProviders']
    provided = [p['provider'] for p in data['providers']]
    if len(set(required)) != len(required) or len(set(provided)) != len(provided) or sorted(required) != sorted(provided):
        raise ValueError('Every existing required provider must remain covered exactly once')
    return {'status': 'ADVISORY_PLAN_ONLY', 'databaseMutations': False,
            'serviceAuthorizationExpiresAt': authorization['proposedExpiresAt'],
            'identityScopeUnchanged': True, 'credentialReadOrRotation': False,
            'serviceExpiryDoesNotExtendProviderEntitlement': True,
            'providerWindows': windows, 'billingLedgersReset': False,
            'scheduledOrUnattendedExecutionImplemented': False}


if __name__ == '__main__':
    try:
        print(json.dumps(plan(json.load(sys.stdin)), indent=2))
    except (KeyError, TypeError, ValueError) as error:
        print(json.dumps({'status': 'REVIEW_REQUIRED', 'reason': str(error)}))
        sys.exit(2)
