"""Offline creation-architecture leads for the missing qualification frames.

No network or scanner imports. These are candidate leads, not primary mechanism
labels: top-level SPL initialization alone cannot exclude an unknown launchpad.
"""
import hashlib
import json
import pathlib
import re
import sys

PROGRAMS = {'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA': 'direct_spl',
            'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb': 'token_2022'}
SYSTEM = '11111111111111111111111111111111'
ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'


def address(value):
    if not isinstance(value, str) or not 32 <= len(value) <= 44:
        return False
    try:
        number = 0
        for char in value:
            number = number * 58 + ALPHABET.index(char)
        return len(value) - len(value.lstrip('1')) + (number.bit_length() + 7) // 8 == 32
    except ValueError:
        return False


def frame_leads(capture, exclusions=(), reviewed_custom_programs=()):
    if capture.get('kind') != 'independent_reference_transport':
        raise ValueError('REFERENCE_SCHEMA')
    excluded = set(exclusions)
    reviewed = {row['program']: row for row in reviewed_custom_programs
                if row.get('reviewed') is True and row.get('creationMechanism')
                and address(row['program']) and re.fullmatch('[0-9a-f]{64}', row.get('sourceSha256', ''))}
    candidates, observations, all_mints = [], [], set()
    for ordinal, item in enumerate(capture.get('items', [])):
        if item.get('method') != 'getTransaction':
            raise ValueError('RECEIPT_METHOD_REQUIRED')
        wire = item['rawRpcUtf8']
        if hashlib.sha256(wire.encode()).hexdigest() != item.get('sha256'):
            raise ValueError('RAW_DIGEST')
        native = json.loads(wire)
        transaction = native.get('result')
        observation = {'ordinal': ordinal, 'status': 'NO_ELIGIBLE_CREATION_LEAD', 'candidateCount': 0}
        observations.append(observation)
        if native.get('error') or transaction is None:
            observation['status'] = 'REFERENCE_UNAVAILABLE'
            continue
        if transaction.get('meta', {}).get('err') is not None:
            observation['status'] = 'FAILED_RECEIPT'
            continue
        signatures = transaction.get('transaction', {}).get('signatures', [])
        if not signatures or signatures[0] != item.get('params', [None])[0]:
            raise ValueError('SIGNATURE_IDENTITY')
        message = transaction['transaction']['message']
        outer = message.get('instructions', [])
        groups = [(None, outer)] + [(group.get('index'), group.get('instructions', []))
                                   for group in transaction['meta'].get('innerInstructions', [])]
        for parent, instructions in groups:
            for index, instruction in enumerate(instructions):
                parsed = instruction.get('parsed') or {}
                info = parsed.get('info') or {}
                program = instruction.get('programId')
                if program not in PROGRAMS or parsed.get('type') not in ['initializeMint', 'initializeMint2']:
                    continue
                mint = info.get('mint')
                if not address(mint) or mint in excluded:
                    continue
                births = [ix for ix in instructions[:index]
                          if ix.get('programId') == SYSTEM
                          and (ix.get('parsed') or {}).get('type') == 'createAccount'
                          and ((ix.get('parsed') or {}).get('info') or {}).get('newAccount') == mint
                          and ((ix.get('parsed') or {}).get('info') or {}).get('owner') == program
                          and type(((ix.get('parsed') or {}).get('info') or {}).get('space')) is int
                          and ((ix.get('parsed') or {}).get('info') or {}).get('space') >= 82]
                if len(births) != 1:
                    continue
                if parent is None:
                    architecture, stratum, mechanism = 'top_level_mint_initialization', PROGRAMS[program], None
                else:
                    if type(parent) is not int or not 0 <= parent < len(outer):
                        continue
                    source = reviewed.get(outer[parent].get('programId'))
                    # Only direct child CPI; nested unknown wrappers are unresolved.
                    if not source or instruction.get('stackHeight') != 2 or births[0].get('stackHeight') != 2:
                        continue
                    architecture, stratum, mechanism = 'reviewed_custom_program_cpi', 'custom', source['creationMechanism']
                duplicate = mint in all_mints
                all_mints.add(mint)
                candidates.append({'mint': mint, 'signature': signatures[0], 'slot': transaction.get('slot'),
                                   'candidateStratum': stratum, 'architecture': architecture,
                                   'reviewedMechanism': mechanism, 'tokenProgram': program,
                                   'rawReceiptSha256': item['sha256'], 'duplicateMintLead': duplicate,
                                   'primaryOriginVerified': False, 'creatorAttributionEstablished': False})
                observation['candidateCount'] += 1
        if observation['candidateCount']:
            observation['status'] = 'CANDIDATE_LEADS_ONLY'
    return {'kind': 'offline_primary_origin_frame_leads', 'status': 'NOT_FROZEN_NOT_QUALIFIED',
            'receiptDenominator': len(observations), 'uniqueCandidateMints': len(all_mints),
            'primaryMechanismQualified': False, 'networkRequests': 0,
            'requiredAdjudication': 'Independently establish primary mechanism, age precedence, launchpad exclusion and source provenance before assigning categorical qualification labels. Preserve off-category and duplicate outcomes; no automatic replacement.',
            'observations': observations, 'candidates': candidates}


if __name__ == '__main__':
    capture = json.loads(pathlib.Path(sys.argv[1]).read_text())
    policy = json.loads(pathlib.Path(sys.argv[2]).read_text())
    result = frame_leads(capture, policy['excludedMints'], policy.get('reviewedCustomPrograms', []))
    pathlib.Path(sys.argv[3]).write_text(json.dumps(result, indent=2) + '\n')
