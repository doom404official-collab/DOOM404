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
  const capture = JSON.parse(raw), items = capture.items;
  if(!Array.isArray(items)||!items.length||items.length>6) throw Error('REFERENCE_SCHEMA_MISMATCH');
  const methods=new Set(items.map(item=>item.method));
  if(methods.size!==1||(!methods.has('getTransaction')&&!methods.has('getTransactionsForAddress'))||(methods.has('getTransactionsForAddress')&&items.length!==1))throw Error('REFERENCE_METHOD_MISMATCH');
  const receipts=[];
  for(const item of items){
    if(hash(item.rawRpcUtf8)!==item.sha256)throw Error('RAW_DIGEST_MISMATCH');
    const native=JSON.parse(item.rawRpcUtf8);
    if(native.error||!Object.hasOwn(native,'result'))throw Error('NATIVE_RECEIPT_PAGE_UNAVAILABLE');
    if(item.method==='getTransactionsForAddress'){
      if(!Array.isArray(native.result?.data))throw Error('NATIVE_RECEIPT_PAGE_UNAVAILABLE');
      receipts.push(...native.result.data);
    }else{
      if(native.result!==null&&native.result?.transaction?.signatures?.[0]!==item.params?.[0])throw Error('REQUEST_RECEIPT_SIGNATURE_MISMATCH');
      receipts.push(native.result);
    }
  }
  if(!Array.isArray(receipts) || receipts.length !== labels.allReceiptCount || receipts.length !== labels.cases.length)
    throw Error('RECEIPT_DENOMINATOR_MISMATCH');
  let tp=0, fp=0, fn=0, labelled=0, lookupLabels=0, closedLookupLabels=0;
  const components={lookup:{tp:0,fp:0,fn:0},closedLookup:{tp:0,fp:0,fn:0}};
  let failedReceiptProbePairs=0,failedReceiptUnexpectedAssociations=0;
  const cases = receipts.map((receipt, index) => {
    const label = labels.cases[index];
    if((receipt?.transaction?.signatures?.[0]??null) !== label.signature || (receipt?.slot??null) !== label.slot)
      throw Error('RECEIPT_LABEL_IDENTITY_MISMATCH');
    if(label.status !== 'LABELLED') {
      // A failed canonical receipt must never create historical associations.
      // Probe all observed owner/mint pairs; retain it outside positive recall.
      if(receipt?.meta?.err){
        const queries=new Map();
        for(const balance of [...(receipt.meta.preTokenBalances||[]),...(receipt.meta.postTokenBalances||[])])
          if(typeof balance.owner==='string'&&typeof balance.mint==='string')queries.set(balance.owner+':'+balance.mint,{owner:balance.owner,mint:balance.mint});
        for(const query of queries.values()){
          failedReceiptProbePairs++;
          failedReceiptUnexpectedAssociations+=discoverHistoricalTokenAccounts({transaction:receipt,mint:query.mint,creator:query.owner}).length;
        }
      }
      return {index, status:'UNASSESSABLE'};
    }
    labelled++;
    const expected = new Set(label.associations.map(key)), actual = new Set();
    for(const query of label.queries)
      for(const result of discoverHistoricalTokenAccounts({transaction:receipt,mint:query.mint,creator:query.owner}))
        actual.add(key(result));
    const missing = [...expected].filter(x=>!actual.has(x)), unexpected = [...actual].filter(x=>!expected.has(x));
    tp += [...expected].filter(x=>actual.has(x)).length; fp += unexpected.length; fn += missing.length;
    for(const [name,eligible]of [['lookup',address=>label.lookupAccounts.includes(address)],['closedLookup',address=>label.lookupAccounts.includes(address)&&label.closedAccounts.includes(address)]]){
      const truth=new Set([...expected].filter(x=>eligible(x.split(':')[0]))),found=new Set([...actual].filter(x=>eligible(x.split(':')[0])));
      components[name].tp += [...truth].filter(x=>found.has(x)).length;
      components[name].fp += [...found].filter(x=>!truth.has(x)).length;
      components[name].fn += [...truth].filter(x=>!found.has(x)).length;
    }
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
    componentMetrics:Object.fromEntries(Object.entries(components).map(([name,c])=>[name,{...c,referenceDenominator:c.tp+c.fn,precision:c.tp+c.fp?c.tp/(c.tp+c.fp):null,recall:c.tp+c.fn?c.tp/(c.tp+c.fn):null}])),
    failedReceiptRejection:{observedOwnerMintPairsProbed:failedReceiptProbePairs,unexpectedAssociations:failedReceiptUnexpectedAssociations},
    status:!receipts.length?'NO_RECEIPTS':fp||fn||failedReceiptUnexpectedAssociations?'FAIL':labelled<receipts.length?'INCOMPLETE':'COMPONENT_MATCH',cases};
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result = replayAltReference(fs.readFileSync(process.argv[2]), JSON.parse(fs.readFileSync(process.argv[3])));
  console.log(JSON.stringify(result,null,2));
  if(result.status!=='COMPONENT_MATCH') process.exitCode=1;
}
