import fs from 'node:fs';
import {PublicKey} from '@solana/web3.js';
import {classifyHolderAllocations} from '../../lib/holderAllocationClassification.mjs';

/** Retained independently collected TOMO account and pool-owner bytes. Replays
 * test scheduling only; changing the envelope clock does not qualify live state. */
export function holderPoolFixture({observedAt}={}){
 const all=JSON.parse(fs.readFileSync(new URL('../../docs/intelligence-closure-live-raw.json',import.meta.url))),m=all.mintRows.find(r=>r.name==='TOMO'),s=all.sampleRows.find(r=>r.mint===m.mint),o=all.ownerRows.find(r=>r.mint===m.mint),parse=r=>JSON.parse(r.content[0].text),batch=parse(s.response),ownerBatch=parse(o.response),owners=new Map(o.pubkeys.map((w,i)=>[w,ownerBatch.value[i]]));
 const accounts=batch.value.slice(1).map((a,i)=>{const data=Buffer.from(a.data[0],'base64');return {pubkey:s.pubkeys[i+1],account:{...a,data:{parsed:{type:'account',info:{mint:new PublicKey(data.subarray(0,32)).toBase58(),owner:new PublicKey(data.subarray(32,64)).toBase58(),state:data[108]===2?'frozen':'initialized',tokenAmount:{amount:data.readBigUInt64LE(64).toString()}}}}}};});
 const mint=m.mint,supplyRaw=Buffer.from(batch.value[0].data[0],'base64').readBigUInt64LE(36).toString(),classification=classifyHolderAllocations({mint,supplyRaw,accounts,ownerAccounts:owners,mintInfo:parse(m.response).value.data.parsed.info}),at=observedAt||s.observedAt;
 const wallets=classification.wallets.slice().sort((a,b)=>BigInt(a.amountRaw)>BigInt(b.amountRaw)?-1:BigInt(a.amountRaw)<BigInt(b.amountRaw)?1:a.wallet.localeCompare(b.wallet)).slice(0,20),supply=BigInt(supplyRaw),total=wallets.reduce((n,w)=>n+BigInt(w.amountRaw),0n),largest=wallets.reduce((n,w)=>BigInt(w.amountRaw)>n?BigInt(w.amountRaw):n,0n);
 const sample={version:2,atomicSubset:true,rankingComplete:false,observedAt:at,supplyRaw,allocationClassification:classification,contextSlots:{mint:batch.context.slot,sampledAccounts:batch.context.slot,classifications:ownerBatch.context.slot},returnedAccounts:accounts.length,wallets,eligibleWallets:wallets.length,observedSharePct:Number(total*1000000n/supply)/10000,largestSharePct:Number(largest*1000000n/supply)/10000};
 const pool=classification.allocations.find(a=>a.infrastructureVerified&&a.protocol==='pump_amm');
 if(!pool)throw Error('RETAINED_POOL_FIXTURE_MISSING');
 return {mint,concentration:{mint,sampledWalletObservation:sample},now:Date.parse(at),pool};
}
// Additional synthetic valid-role envelopes test only request bounds; these are
// not independent mainnet protocol fixtures or evidence for runtime injection.
export function addSyntheticHolderPool(f,n){
 const program=new PublicKey('pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA'),creator=new PublicKey(Buffer.alloc(32,n)),quote=new PublicKey('So11111111111111111111111111111111111111112'),index=Buffer.alloc(2);index.writeUInt16LE(n);
 const pool=PublicKey.findProgramAddressSync([Buffer.from('pool'),index,creator.toBuffer(),new PublicKey(f.mint).toBuffer(),quote.toBuffer()],program)[0].toBase58(),tokenAccount=PublicKey.findProgramAddressSync([Buffer.from('fixture_vault'),new PublicKey(pool).toBuffer()],program)[0].toBase58(),row=structuredClone(f.pool);
 Object.assign(row,{tokenAccount,wallet:pool,amountRaw:'1'});Object.assign(row.controlEvidence,{tokenAccount,authority:pool});
 const sample=f.concentration.sampledWalletObservation,c=sample.allocationClassification;c.allocations.push(row);sample.returnedAccounts++;
 const a=c.accounting;a.uniqueObservedAccountRaw=(BigInt(a.uniqueObservedAccountRaw)+1n).toString();a.unobservedSupplyRaw=(BigInt(a.unobservedSupplyRaw)-1n).toString();a.infrastructureRaw=(BigInt(a.infrastructureRaw)+1n).toString();
 return row;
}
