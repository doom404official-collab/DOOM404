import {createHash} from 'node:crypto';
import {compareReceipts} from './receiptSemantics.mjs';
import {inspectRecoveredReceipt} from './receiptRecovery.mjs';
import {assertGithubQualificationOperation} from './githubHistoricalQualification.mjs';
import {readInvestigationRpc} from './investigationRpcTransport.mjs';

const digest=s=>createHash('sha256').update(s).digest('hex');
// A separate immutable operation. The bound lease claims one ordered slice
// once. No use of, or mutation to, the ordinary investigation cursor.
export async function recoverReceiptBodies({qualification:q,lease,store,endpoints,signal,read=readInvestigationRpc}){
 if(!q?.cron||!q.receiptBodies||!lease||!new URL(endpoints.primary).hostname.endsWith('.alchemy.com')||
    !new URL(endpoints.secondary).hostname.endsWith('.helius-rpc.com'))throw Error('BODY_PROFILE');
 const mint=q.policy.mints[0],attempt=q.runId;
 const save=packet=>store.bodyOperation({attempt,lease,packet,signal});
 const targets=await save(null);
 if(!Array.isArray(targets)||!targets.length||targets.length>8||new Set(targets).size!==targets.length||
    targets.some(s=>typeof s!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(s)))throw Error('BODY_CLAIM');
 let id=0;
 for(const signature of targets){
  const values=[],packet={signature};
  for(const [provider,name] of [['primary','alchemy'],['secondary','helius']]){
   signal.throwIfAborted();
   const params=[signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:1}];
   assertGithubQualificationOperation(q,'getTransaction',params,name);
   let wire;
   const tx=await read({endpoint:endpoints[provider],provider,method:'getTransaction',params,id:++id,signal,
    captureResult:raw=>{wire=raw;}});
   if(!wire||JSON.stringify(JSON.parse(wire).result)!==JSON.stringify(tx))throw Error('BODY_CAPTURE');
   const evidence=inspectRecoveredReceipt(tx,{signature},mint,Date.now());
   packet[name]={wire,sha256:digest(wire),evidence};
   values.push(tx);
  }
  packet.semantic=values.every((_,i)=>packet[i?'helius':'alchemy'].evidence.status==='observed')?
   compareReceipts(...values):{version:1,outcome:'insufficient_evidence'};
  if(await save(packet)!==true)throw Error('BODY_SAVE');
 }
 return targets.length;
}
