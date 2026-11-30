// Offline supplemental audit. No network, runtime writes or evidence injection.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {normalizeWireReceipt} from './review-android-creator-wire.mjs';
import {inspectRoutedTokenTrade} from '../lib/routedTokenTrade.mjs';
const [directory,mint,creator,account,opening,closing,output]=process.argv.slice(2);
if(!output)throw Error('directory mint creator account openingRaw closingRaw output required');
const rows=[];
for(const name of fs.readdirSync(directory).filter(n=>n.endsWith('.json'))){
 const bytes=fs.readFileSync(path.join(directory,name));let tx=JSON.parse(bytes);tx=tx.result??tx;
 if(!tx||tx.meta?.err!==null)throw Error('Non-successful receipt');
 const normalized=normalizeWireReceipt(tx),signature=normalized.transaction.signatures[0];
 if(signature!==name.slice(0,-5))throw Error('Signature mismatch');
 const keys=normalized.transaction.message.accountKeys.map(k=>k.pubkey),index=keys.indexOf(account);
 if(index<0)throw Error('Account not in receipt');
 const balance=side=>{const b=tx.meta[side].filter(b=>b.accountIndex===index);if(b.length!==1||b[0].mint!==mint||b[0].owner!==creator||!/^(0|[1-9][0-9]*)$/.test(b[0].uiTokenAmount.amount))throw Error('Unbound account balance');return BigInt(b[0].uiTokenAmount.amount);};
 const before=balance('preTokenBalances'),after=balance('postTokenBalances'),delta=after-before;
 const proof=delta!==0n?inspectRoutedTokenTrade({mint,creator,signature,transaction:normalized}):null;
 if(delta!==0n&&(!proof.event||proof.event.type!=='VERIFIED_SALE'||BigInt(proof.event.amountRaw)!==-delta||proof.event.sourceTokenAccount!==account))throw Error('Unclassified movement');
 rows.push({signature,slot:tx.slot,beforeRaw:String(before),afterRaw:String(after),deltaRaw:String(delta),sha256:createHash('sha256').update(bytes).digest('hex'),proof});
}
const changes=rows.filter(r=>r.deltaRaw!=='0'),chain=[];let balance=BigInt(opening);
while(balance!==BigInt(closing)){const candidates=changes.filter(r=>BigInt(r.beforeRaw)===balance&&!chain.includes(r));if(candidates.length!==1)throw Error('Continuity missing or ambiguous');const r=candidates[0];chain.push(r);balance=BigInt(r.afterRaw);}
if(chain.length!==changes.length)throw Error('Disconnected changes');
const report={mint,creator,account,successfulReceipts:rows.length,zeroDeltaReceipts:rows.length-changes.length,verifiedSales:chain.length,openingRaw:opening,closingRaw:closing,netReductionRaw:String(BigInt(opening)-BigInt(closing)),verifiedSaleRaw:String(chain.reduce((n,r)=>n+BigInt(r.proof.event.amountRaw),0n)),verifiedConsiderationLamports:String(chain.reduce((n,r)=>n+BigInt(r.proof.event.quoteAmountRaw),0n)),accountWindowContinuityVerified:true,lifetimeHistoryComplete:false,runtimeEvidenceWritten:false,chain,rows};
fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({successfulReceipts:rows.length,zeroDeltaReceipts:report.zeroDeltaReceipts,verifiedSales:chain.length,netReductionRaw:report.netReductionRaw,verifiedSaleRaw:report.verifiedSaleRaw,verifiedConsiderationLamports:report.verifiedConsiderationLamports}));
