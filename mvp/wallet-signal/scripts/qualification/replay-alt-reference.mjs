// Offline component comparison. Independent labels must be frozen first.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {discoverHistoricalTokenAccounts} from '../../lib/historicalAccountDiscovery.mjs';
const hash = raw => createHash('sha256').update(raw).digest('hex');
const key = row => [row.address, row.mint, row.owner].join(':');

export function replayAltReference(raw, labels) {
  if(labels.kind !== 'independent_historical_account_labels' || hash(raw) !== labels.captureSha256)
    throw Error('LABEL_CAPTURE_IDENTITY_MISMATCH');
  const capture = JSON.parse(raw), item = capture.items?.[0];
  if(capture.items.length !== 1 || hash(item.rawRpcUtf8) !== item.sha256) throw Error('RAW_DIGEST_MISMATCH');
  const receipts = JSON.parse(item.rawRpcUtf8).result?.data;
  if(!Array.isArray(receipts) || receipts.length !== labels.allReceiptCount || receipts.length !== labels.cases.length)
    throw Error('RECEIPT_DENOMINATOR_MISMATCH');
  let tp=0, fp=0, fn=0, labelled=0, lookupLabels=0, closedLookupLabels=0;
  const cases = receipts.map((receipt, index) => {
    const label = labels.cases[index];
    if(receipt.transaction?.signatures?.[0] !== label.signature || receipt.slot !== label.slot)
      throw Error('RECEIPT_LABEL_IDENTITY_MISMATCH');
    if(label.status !== 'LABELLED') return {index, status:'UNASSESSABLE'};
    labelled++;
    const expected = new Set(label.associations.map(key)), actual = new Set();
    for(const query of label.queries)
      for(const result of discoverHistoricalTokenAccounts({transaction:receipt,mint:query.mint,creator:query.owner}))
        actual.add(key(result));
    const missing = [...expected].filter(x=>!actual.has(x)), unexpected = [...actual].filter(x=>!expected.has(x));
    tp += [...expected].filter(x=>actual.has(x)).length; fp += unexpected.length; fn += missing.length;
    lookupLabels += label.associations.filter(x=>label.lookupAccounts.includes(x.address)).length;
    closedLookupLabels += label.associations.filter(x=>label.lookupAccounts.includes(x.address)&&label.closedAccounts.includes(x.address)).length;
    return {index, signature:label.signature, expected:expected.size, detected:actual.size, missing, unexpected};
  });
  return {kind:'offline_independent_account_association_replay', releaseReady:false,
    scope:'past owner/mint associations for observed token-balance owner/mint query pairs',
    receiptCount:receipts.length, labelledReceiptCount:labelled, unassessableReceiptCount:receipts.length-labelled,
    lookupAssociationDenominator:lookupLabels, closedLookupAssociationDenominator:closedLookupLabels,
    eventClassificationPerformed:false, live100TokenQualification:false,
    counts:{tp,fp,fn}, precision:tp+fp?tp/(tp+fp):null, recall:tp+fn?tp/(tp+fn):null,
    status:!receipts.length?'NO_RECEIPTS':fp||fn?'FAIL':labelled<receipts.length?'INCOMPLETE':'COMPONENT_MATCH',cases};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result = replayAltReference(fs.readFileSync(process.argv[2]), JSON.parse(fs.readFileSync(process.argv[3])));
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='COMPONENT_MATCH') process.exitCode=1;
}
