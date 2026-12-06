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
COMPUTE = 'ComputeBudget111111111111111111111111111111'
INVOKE = re.compile(r'^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[([1-5])\]$')
SUCCESS = re.compile(r'^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$')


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


def custom_discriminator_matches(instruction, source):
    """A program identity alone cannot establish its reviewed creation path."""
    discriminator = source.get('discriminatorBytes')
    data = instruction.get('data')
    if (not isinstance(discriminator, list) or not 1 <= len(discriminator) <= 64
            or any(type(value) is not int or not 0 <= value <= 255 for value in discriminator)
            or not isinstance(data, str) or not 1 <= len(data) <= 8192):
        return False
    try:
        number = 0
        for char in data:
            number = number * 58 + ALPHABET.index(char)
        raw = b'\0' * (len(data) - len(data.lstrip('1')))
        raw += number.to_bytes((number.bit_length() + 7) // 8, 'big')
        return raw.startswith(bytes(discriminator))
    except ValueError:
        return False


def successful_cpi_coordinates(transaction):
    """Require the complete runtime invocation skeleton, not program log text.

    Keep the same conservative boundary as tokenCpiInvocationEvidence.mjs:
    missing/truncated/failed/misaligned traces provide no CPI proof. A successful
    outer transaction may contain a caught failed inner invocation.
    """
    meta = transaction.get('meta') or {}
    logs = meta.get('logMessages')
    outer = transaction.get('transaction', {}).get('message', {}).get('instructions')
    groups = meta.get('innerInstructions', [])
    if (meta.get('err') is not None or not isinstance(logs, list) or len(logs) > 4096
            or not isinstance(outer, list) or not isinstance(groups, list)
            or any(not isinstance(line, str) or re.search('log truncated', line, re.I) for line in logs)):
        return set()
    by_parent = {}
    for group in groups:
        parent = group.get('index')
        instructions = group.get('instructions')
        if (type(parent) is not int or not 0 <= parent < len(outer)
                or parent in by_parent or not isinstance(instructions, list)):
            return set()
        by_parent[parent] = instructions
    expected = []
    for index, instruction in enumerate(outer):
        if instruction.get('programId') != COMPUTE:
            expected.append((index, None, instruction))
        expected.extend((index, inner, instruction)
                        for inner, instruction in enumerate(by_parent.get(index, [])))
    if len(expected) > 1024:
        return set()
    stack, verified, next_index = [], set(), 0
    for line in logs:
        invoke, success = INVOKE.fullmatch(line), SUCCESS.fullmatch(line)
        if re.match(r'^Program [1-9A-HJ-NP-Za-km-z]{32,44} (invoke|success|failed)', line) and not (invoke or success):
            return set()
        if invoke:
            if next_index >= len(expected):
                return set()
            parent, inner, instruction = expected[next_index]
            next_index += 1
            depth = int(invoke[2])
            if (instruction.get('programId') != invoke[1] or depth != len(stack) + 1
                    or depth != (1 if inner is None else instruction.get('stackHeight'))
                    or inner is not None and (not stack or stack[0][0] != parent)):
                return set()
            stack.append((parent, inner, instruction))
        elif success:
            if not stack:
                return set()
            parent, inner, instruction = stack.pop()
            if instruction.get('programId') != success[1]:
                return set()
            if inner is not None:
                verified.add((parent, inner))
    return verified if not stack and next_index == len(expected) else set()


def frame_leads(capture, exclusions=(), reviewed_custom_programs=()):
    if capture.get('kind') != 'independent_reference_transport':
        raise ValueError('REFERENCE_SCHEMA')
    excluded = set(exclusions)
    reviewed = {row['program']: row for row in reviewed_custom_programs
                if row.get('reviewed') is True and row.get('creationMechanism')
                and row.get('deployedProgramSourceMappingVerified') is True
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
        cpi_verified = successful_cpi_coordinates(transaction)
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
                births = [(birth_index, ix) for birth_index, ix in enumerate(instructions[:index])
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
                    if (not source or not custom_discriminator_matches(outer[parent], source)
                            or instruction.get('stackHeight') != 2 or births[0][1].get('stackHeight') != 2
                            or (parent, index) not in cpi_verified
                            or (parent, births[0][0]) not in cpi_verified):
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
    return {'kind': 'offline_primary_origin_frame_leads', 'leadExtractorVersion': 2,
            'status': 'NOT_FROZEN_NOT_QUALIFIED',
            'receiptDenominator': len(observations), 'uniqueCandidateMints': len(all_mints),
            'primaryMechanismQualified': False, 'networkRequests': 0,
            'requiredAdjudication': 'Independently establish primary mechanism, age precedence, launchpad exclusion and source provenance before assigning categorical qualification labels. Preserve off-category and duplicate outcomes; no automatic replacement.',
            'observations': observations, 'candidates': candidates}


if __name__ == '__main__':
    capture = json.loads(pathlib.Path(sys.argv[1]).read_text())
    policy = json.loads(pathlib.Path(sys.argv[2]).read_text())
    result = frame_leads(capture, policy['excludedMints'], policy.get('reviewedCustomPrograms', []))
    pathlib.Path(sys.argv[3]).write_text(json.dumps(result, indent=2) + '\n')
