"""Offline, engine-independent labels for historical token-account associations.

Consumes the frozen native wire capture. Keeps every returned receipt in the
denominator. Labels establish past association, never creator identity or sales.
"""
import hashlib
import json
import pathlib
import sys

PROGRAMS = {'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
            'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'}
ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'


def address(value):
    if not isinstance(value, str) or not 32 <= len(value) <= 44:
        return False
    number = 0
    try:
        for char in value:
            number = number * 58 + ALPHABET.index(char)
    except ValueError:
        return False
    return (len(value) - len(value.lstrip('1')) + (number.bit_length() + 7) // 8) == 32


def label_receipt(receipt):
    meta = receipt.get('meta') or {}
    message = (receipt.get('transaction') or {}).get('message') or {}
    signatures = (receipt.get('transaction') or {}).get('signatures') or []
    row = {'signature': signatures[0] if signatures else None,
           'slot': receipt.get('slot'), 'associations': [], 'closedAccounts': [],
           'lookupAccounts': [], 'queries': [], 'status': 'UNASSESSABLE'}
    if meta.get('err', 'missing') is not None or not row['signature'] or type(row['slot']) is not int or row['slot'] < 0:
        return row
    keys = message.get('accountKeys', message.get('staticAccountKeys', []))
    # jsonParsed keys already include lookup entries. Raw v0 keys do not.
    parsed = any(isinstance(key, dict) and key.get('source') == 'lookupTable' for key in keys)
    accounts = [key.get('pubkey') if isinstance(key, dict) else key for key in keys]
    lookup = [key.get('pubkey') for key in keys if isinstance(key, dict) and key.get('source') == 'lookupTable']
    if not parsed:
        loaded = meta.get('loadedAddresses') or {}
        lookup = loaded.get('writable', []) + loaded.get('readonly', [])
        accounts += lookup
    row['lookupAccounts'] = lookup
    if any(not address(key) for key in accounts) or len(set(accounts)) != len(accounts):
        return row
    grouped = {}
    for side in ['preTokenBalances', 'postTokenBalances']:
        for balance in meta.get(side, []):
            index = balance.get('accountIndex')
            if type(index) is not int or not 0 <= index < len(accounts):
                return row
            grouped.setdefault(accounts[index], []).append((side, balance))
    for account, balances in grouped.items():
        for _, balance in balances:
            query = {'mint': balance.get('mint'), 'owner': balance.get('owner')}
            if address(query['mint']) and address(query['owner']) and query not in row['queries']:
                row['queries'].append(query)
        identity = {(b.get('mint'), b.get('owner'), b.get('programId')) for _, b in balances}
        valid = len(identity) == 1 and len({side for side, _ in balances}) == len(balances)
        for _, balance in balances:
            amount = (balance.get('uiTokenAmount') or {}).get('amount')
            valid = valid and isinstance(amount, str) and amount.isascii() and amount.isdecimal() and str(int(amount)) == amount and int(amount) <= 2**64 - 1
        mint, owner, program = next(iter(identity))
        if valid and address(mint) and address(owner) and program in PROGRAMS:
            row['associations'].append({'address': account, 'mint': mint, 'owner': owner})
    instructions = list(message.get('instructions', []))
    for group in meta.get('innerInstructions', []):
        instructions += group.get('instructions', [])
    for instruction in instructions:
        parsed = instruction.get('parsed') or {}
        account = (parsed.get('info') or {}).get('account')
        if instruction.get('programId') in PROGRAMS and parsed.get('type') == 'closeAccount' and address(account):
            row['closedAccounts'].append(account)
    row['closedAccounts'] = sorted(set(row['closedAccounts']))
    row['status'] = 'LABELLED'
    return row


def label_capture(raw):
    capture = json.loads(raw)
    if capture.get('kind') != 'independent_reference_transport' or len(capture.get('items', [])) != 1:
        raise ValueError('REFERENCE_SCHEMA_MISMATCH')
    item = capture['items'][0]
    wire = item.get('rawRpcUtf8', '')
    if item.get('method') != 'getTransactionsForAddress' or hashlib.sha256(wire.encode()).hexdigest() != item.get('sha256'):
        raise ValueError('RAW_REFERENCE_DIGEST_MISMATCH')
    native = json.loads(wire)
    if native.get('error') or not isinstance((native.get('result') or {}).get('data'), list):
        raise ValueError('NATIVE_RECEIPT_PAGE_UNAVAILABLE')
    receipts = native['result']['data']
    cases = [label_receipt(receipt) for receipt in receipts]
    return {'kind': 'independent_historical_account_labels', 'captureSha256': hashlib.sha256(raw).hexdigest(),
            'scope': 'past token-account owner/mint association only', 'allReceiptCount': len(cases),
            'labelledReceiptCount': sum(case['status'] == 'LABELLED' for case in cases),
            'universalTokenDenominator': 100, 'live100TokenQualification': False,
            'cases': cases}


if __name__ == '__main__':
    source = pathlib.Path(sys.argv[1])
    result = label_capture(source.read_bytes())
    pathlib.Path(sys.argv[2]).write_text(json.dumps(result, indent=2) + '\n')
