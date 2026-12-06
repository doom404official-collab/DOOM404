"""Consistency checks for supplied finite denominator and adjudication witnesses.

These checks do not authenticate a provider, witness or human interpretation.
They reject missing bytes, open pagination and labels outside supplied receipts.
"""
import hashlib
import json
from datetime import datetime


def _canonical(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False).encode()).hexdigest()


def _capture(reference, load):
    document = load(reference.get('artifact'))
    if document.get('kind') != 'independent_reference_transport' or document.get('network') != 'solana-mainnet':
        raise ValueError('NATIVE_REFERENCE_TRANSPORT_REQUIRED')
    index = reference.get('itemIndex')
    if type(index) is not int or not 0 <= index < len(document.get('items', [])):
        raise ValueError('NATIVE_REFERENCE_ITEM_REQUIRED')
    item = document['items'][index]
    raw = item.get('rawRpcUtf8')
    if not isinstance(raw, str) or hashlib.sha256(raw.encode()).hexdigest() != item.get('sha256'):
        raise ValueError('NATIVE_REFERENCE_BYTES_MISMATCH')
    native = json.loads(raw)
    if native.get('error') or 'result' not in native:
        raise ValueError('NATIVE_REFERENCE_UNAVAILABLE')
    start = datetime.fromisoformat(reference['requestStartedAt'].replace('Z', '+00:00'))
    end = datetime.fromisoformat(reference['responseCompletedAt'].replace('Z', '+00:00'))
    if start.tzinfo is None or end.tzinfo is None or start > end:
        raise ValueError('REFERENCE_CAPTURE_TIME_ORDER_INVALID')
    provenance = {key: reference[key] for key in ('itemIndex', 'requestStartedAt', 'responseCompletedAt')}
    provenance.update(artifactSHA256=reference['artifact']['sha256'], nativeSHA256=item['sha256'])
    return item, native['result'], (start, end), provenance


def _instruction(transaction, outer_index, inner_index):
    message = transaction['transaction']['message']
    outer = message.get('instructions') or message.get('compiledInstructions') or []
    if type(outer_index) is not int or not 0 <= outer_index < len(outer):
        raise ValueError('LABEL_INSTRUCTION_OUTSIDE_RECEIPT')
    if inner_index is None:
        return outer[outer_index]
    groups = [group for group in transaction['meta'].get('innerInstructions', []) if group.get('index') == outer_index]
    if len(groups) != 1 or type(inner_index) is not int or not 0 <= inner_index < len(groups[0].get('instructions', [])):
        raise ValueError('LABEL_INSTRUCTION_OUTSIDE_RECEIPT')
    return groups[0]['instructions'][inner_index]


def verify(label, case, load, *, inventory_out=None):
    errors = []
    try:
        scope = label['eventScope']; witness = load(label.get('finiteScopeWitnessArtifact'))
        for key, expected in [('kind', 'INDEPENDENT_FINITE_SCOPE_WITNESS_V1'), ('caseId', case['caseId']),
                              ('mint', case['mint']), ('scopeSHA256', scope['scopeSHA256'])]:
            if witness.get(key) != expected:
                raise ValueError('FINITE_SCOPE_WITNESS_BINDING_MISMATCH')
        account_reference = witness.get('accountSetArtifact')
        accounts_document = load(account_reference)
        if (account_reference.get('sha256') != scope.get('accountSetSHA256')
                or accounts_document.get('kind') != 'FROZEN_EXPLICIT_ACCOUNT_SET_V1'
                or accounts_document.get('mint') != case['mint']
                or accounts_document.get('network') != 'solana-mainnet'):
            raise ValueError('FINITE_ACCOUNT_SET_BYTES_UNVERIFIED')
        accounts = accounts_document.get('accounts', [])
        if not isinstance(accounts, list) or not accounts or len(accounts) != len(set(accounts)) or any(not isinstance(value, str) for value in accounts):
            raise ValueError('FINITE_ACCOUNT_SET_INVALID')
        lower, upper = scope.get('fromSlot'), scope.get('throughSlot')
        if type(lower) is not int or type(upper) is not int or not 0 <= lower <= upper:
            raise ValueError('FINITE_SLOT_RANGE_INVALID')
        boundary_item, boundary, boundary_time, boundary_inventory = _capture(witness.get('finalizedBoundaryCapture', {}), load)
        context_boundary_inventory = None
        if boundary_item.get('method') == 'getAccountInfo':
            # Opt-in prospective epoch only: this is a finalized bank ceiling,
            # never an atomic account snapshot or a historical balance proof.
            policy = witness.get('contextSlotBoundaryPolicy', {})
            epoch = case.get('evaluationEpochId')
            if (not isinstance(epoch, str) or not epoch
                    or policy.get('kind') != 'MINT_CONTEXT_SLOT_PROSPECTIVE_V1'
                    or policy.get('evaluationEpochId') != epoch
                    or policy.get('caseId') != case['caseId'] or policy.get('mint') != case['mint']
                    or policy.get('scopeSHA256') != scope['scopeSHA256']):
                raise ValueError('PROSPECTIVE_CONTEXT_BOUNDARY_POLICY_UNBOUND')
            if (boundary_item.get('params') != [case['mint'], {'encoding': 'jsonParsed', 'commitment': 'finalized'}]
                    or not isinstance(boundary, dict) or not isinstance(boundary.get('context'), dict)
                    or type(boundary['context'].get('slot')) is not int or boundary['context']['slot'] != upper
                    or 'value' not in boundary or boundary['value'] is not None and not isinstance(boundary['value'], dict)):
                raise ValueError('FINALIZED_MINT_CONTEXT_BOUNDARY_INVALID')
            selection_item, selection, selection_time, selection_inventory = _capture(witness.get('accountSelectionCapture', {}), load)
            if (selection_item.get('method') != 'getTokenLargestAccounts'
                    or selection_item.get('params') != [case['mint'], {'commitment': 'finalized'}]
                    or not isinstance(selection, dict) or not isinstance(selection.get('context'), dict)
                    or type(selection['context'].get('slot')) is not int or selection['context']['slot'] < 0
                    or not isinstance(selection.get('value'), list)):
                raise ValueError('CONTEXT_BOUNDARY_ACCOUNT_SELECTION_INVALID')
            if selection_time[1] > boundary_time[0] or selection['context']['slot'] > upper:
                raise ValueError('CONTEXT_BOUNDARY_PRECEDES_ACCOUNT_SELECTION')
            context_boundary_inventory = {'policy': policy, 'accountSelection': selection_inventory}
        elif (boundary_item.get('method') != 'getEpochInfo'
                or boundary_item.get('params', [{}])[0].get('commitment') != 'finalized'
                or not isinstance(boundary, dict) or type(boundary.get('absoluteSlot')) is not int or boundary['absoluteSlot'] < upper):
            raise ValueError('FINALIZED_UPPER_BOUND_NOT_ESTABLISHED')
        histories = witness.get('accountHistories', [])
        if len(histories) != len(accounts) or {history.get('account') for history in histories} != set(accounts):
            raise ValueError('FINITE_ACCOUNT_HISTORY_MISSING_OR_DUPLICATE')
        needed, membership = {}, {account: set() for account in accounts}
        history_inventory, receipt_inventory = [], []
        for history in histories:
            account, pages = history['account'], history.get('pages', [])
            if not pages:
                raise ValueError('FINITE_ACCOUNT_HISTORY_NOT_EXHAUSTED')
            cursor, seen, previous_slot, closed = None, set(), None, False
            prior_response = boundary_time[1]
            page_inventory = []
            for page in pages:
                if closed:
                    raise ValueError('UNDECLARED_PAGE_AFTER_LOWER_BOUND')
                item, rows, capture_time, page_provenance = _capture(page, load); params = item.get('params', [])
                if capture_time[0] < prior_response:
                    raise ValueError('ACCOUNT_HISTORY_PRECEDES_FINALIZED_BOUNDARY_OR_PRIOR_PAGE')
                prior_response = capture_time[1]; page_inventory.append(page_provenance)
                options = params[1] if len(params) == 2 else {}
                if (item.get('method') != 'getSignaturesForAddress' or not params or params[0] != account
                        or options.get('commitment') != 'finalized' or 'until' in options
                        or options.get('before') != cursor or type(options.get('limit')) is not int
                        or not 1 <= options['limit'] <= 1000 or not isinstance(rows, list) or len(rows) > options['limit']):
                    raise ValueError('FINITE_HISTORY_REQUEST_OR_CURSOR_MISMATCH')
                for row in rows:
                    signature, slot = row.get('signature'), row.get('slot')
                    if (not isinstance(signature, str) or not signature or signature in seen or type(slot) is not int
                            or slot < 0 or previous_slot is not None and slot > previous_slot or 'err' not in row):
                        raise ValueError('FINITE_HISTORY_ROWS_INVALID')
                    seen.add(signature); previous_slot = slot
                    if lower <= slot <= upper:
                        membership[account].add(signature)
                        if row['err'] is None:
                            if signature in needed and needed[signature] != slot:
                                raise ValueError('REFERENCE_SIGNATURE_SLOT_CONFLICT')
                            needed[signature] = slot
                cursor = rows[-1]['signature'] if rows else cursor
                # Strictly older, not equal: unseen entries can share fromSlot.
                closed = not rows or rows[-1]['slot'] < lower
            if not closed:
                raise ValueError('FINITE_ACCOUNT_HISTORY_NOT_EXHAUSTED')
            history_inventory.append({'account': account, 'pages': page_inventory})
        receipts = {}
        for reference in witness.get('receipts', []):
            item, transaction, _, receipt_provenance = _capture(reference['capture'], load)
            signature = reference.get('signature'); params = item.get('params', [])
            if (signature in receipts or item.get('method') != 'getTransaction' or len(params) != 2
                    or params[0] != signature or params[1].get('commitment') != 'finalized'
                    or params[1].get('encoding') != 'jsonParsed' or not isinstance(transaction, dict)
                    or transaction.get('transaction', {}).get('signatures', [None])[0] != signature):
                raise ValueError('REFERENCE_RECEIPT_BINDING_INVALID')
            meta = transaction.get('meta'); message = transaction.get('transaction', {}).get('message')
            if (not isinstance(meta, dict) or 'err' not in meta or meta['err'] is not None
                    or transaction.get('version') not in ('legacy', 0, 1) or not isinstance(message, dict)
                    or not isinstance(message.get('accountKeys'), list) or not message['accountKeys']
                    or not isinstance(message.get('instructions'), list)
                    or any(not isinstance(meta.get(field), list) for field in
                           ('innerInstructions', 'preBalances', 'postBalances', 'preTokenBalances', 'postTokenBalances', 'logMessages'))
                    or len(meta['preBalances']) != len(message['accountKeys']) or len(meta['postBalances']) != len(message['accountKeys'])
                    or any(not isinstance(line, str) or 'log truncated' in line.lower() for line in meta['logMessages'])):
                raise ValueError('FULL_SUCCESSFUL_REFERENCE_CONTEXT_INCOMPLETE')
            receipts[signature] = (transaction, item['sha256'])
            receipt_inventory.append({'signature': signature, 'slot': transaction.get('slot'), 'capture': receipt_provenance})
        if not set(needed).issubset(receipts):
            raise ValueError('FINITE_SUCCESSFUL_RECEIPT_MISSING')
        for signature, slot in needed.items():
            if receipts[signature][0].get('slot') != slot:
                raise ValueError('REFERENCE_RECEIPT_SLOT_MISMATCH')
        for event in label.get('events', []):
            signature = event.get('signature')
            if signature not in needed:
                raise ValueError('EVENT_OUTSIDE_ENUMERATED_SCOPE')
            transaction, digest = receipts[signature]
            if event.get('mint') != case['mint']:
                raise ValueError('EVENT_FOREIGN_MINT')
            if event.get('receiptSHA256') != digest:
                raise ValueError('EVENT_REFERENCE_RECEIPT_HASH_MISMATCH')
            if event.get('slot') != transaction['slot'] or not lower <= event['slot'] <= upper:
                raise ValueError('EVENT_SLOT_OUTSIDE_FROZEN_RANGE')
            scoped_accounts = {event.get('from'), event.get('to')} & set(accounts)
            if not scoped_accounts or any(signature not in membership[account] for account in scoped_accounts):
                raise ValueError('EVENT_ACCOUNT_OUTSIDE_ENUMERATED_MEMBERSHIP')
            instruction = _instruction(transaction, event.get('instructionIndex'), event.get('innerInstructionIndex'))
            if event.get('tokenProgram') not in ('TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb') or instruction.get('programId') != event.get('tokenProgram'):
                raise ValueError('EVENT_TOKEN_PROGRAM_COORDINATE_MISMATCH')
            info = (instruction.get('parsed') or {}).get('info') or {}
            if info.get('mint') is not None and info['mint'] != case['mint']:
                raise ValueError('EVENT_NATIVE_MINT_MISMATCH')
            message = transaction['transaction']['message']
            keys = [key if isinstance(key, str) else key.get('pubkey') for key in message.get('accountKeys', [])]
            balances = transaction['meta'].get('preTokenBalances', []) + transaction['meta'].get('postTokenBalances', [])
            for account in scoped_accounts:
                if not any(type(balance.get('accountIndex')) is int and 0 <= balance['accountIndex'] < len(keys)
                           and keys[balance['accountIndex']] == account and balance.get('mint') == case['mint']
                           and balance.get('programId', event['tokenProgram']) == event['tokenProgram'] for balance in balances):
                    raise ValueError('EVENT_FINITE_ACCOUNT_NATIVE_MINT_BINDING_UNVERIFIED')
            native_amount = info.get('amount', (info.get('tokenAmount') or {}).get('amount'))
            if native_amount != event.get('amountRaw'):
                raise ValueError('EVENT_NATIVE_QUANTITY_UNVERIFIED')
            parsed_type = (instruction.get('parsed') or {}).get('type')
            if parsed_type in ('transfer', 'transferChecked'):
                if info.get('source') != event.get('from') or info.get('destination') != event.get('to'):
                    raise ValueError('EVENT_NATIVE_ACCOUNT_MISMATCH')
            elif parsed_type in ('mintTo', 'mintToChecked'):
                if event.get('from') is not None or info.get('account', info.get('destination')) != event.get('to'):
                    raise ValueError('EVENT_NATIVE_ACCOUNT_MISMATCH')
            elif parsed_type in ('burn', 'burnChecked'):
                if info.get('account') != event.get('from') or event.get('to') is not None:
                    raise ValueError('EVENT_NATIVE_ACCOUNT_MISMATCH')
            else:
                raise ValueError('EVENT_NATIVE_TOKEN_LEG_UNSUPPORTED')
        inventory = {'accountSetSHA256': account_reference['sha256'], 'boundary': boundary_inventory,
                     'histories': sorted(history_inventory, key=lambda value: value['account']),
                     'receipts': sorted(receipt_inventory, key=lambda value: value['signature']),
                     'requiredSuccessfulSignatures': sorted(needed.items())}
        if context_boundary_inventory is not None:
            inventory['prospectiveMintContextBoundary'] = context_boundary_inventory
        inventory_digest = _canonical(inventory)
        if inventory_out is not None:
            inventory_out.update(inventory=inventory, sha256=inventory_digest)
        adjudication = load(witness.get('semanticAdjudicationArtifact'))
        facts = {key: label.get(key) for key in ('caseId', 'mint', 'adjudicatedCategory', 'origin', 'eventScope', 'events')}
        if (adjudication.get('kind') != 'INDEPENDENT_SEMANTIC_ADJUDICATION_V1'
                or adjudication.get('caseId') != case['caseId'] or adjudication.get('mint') != case['mint']
                or adjudication.get('adjudicatedFactsSHA256') != _canonical(facts)
                or adjudication.get('referenceInventorySHA256') != inventory_digest
                or not adjudication.get('adjudicatorIdentity') or not adjudication.get('method')
                or adjudication.get('independentOfScanner') is not True):
            raise ValueError('INDEPENDENT_SEMANTIC_ADJUDICATION_WITNESS_INVALID')
    except (KeyError, IndexError, TypeError, AttributeError, ValueError) as error:
        reason = str(error)
        errors.append(reason if reason.isupper() and '_' in reason else 'FINITE_SCOPE_WITNESS_INVALID')
    return errors
