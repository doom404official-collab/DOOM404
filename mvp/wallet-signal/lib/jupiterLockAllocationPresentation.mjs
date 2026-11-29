/** Public historical evidence projection only. Never derives current balances,
 * exposure percentages, creator identity or transferability from historic flows. */
const address=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
const raw=x=>typeof x==='string'&&x.length<=20&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const proof=p=>p&&typeof p.signature==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(p.signature)&&Number.isSafeInteger(p.instructionIndex)&&p.instructionIndex>=0&&Number.isSafeInteger(p.innerInstructionIndex)&&p.innerInstructionIndex>=0&&Number.isSafeInteger(p.slot)&&p.slot>=0&&Number.isSafeInteger(p.timestamp)&&p.timestamp>0&&raw(p.amountRaw);
export function historicalJupiterLockAllocations(investigation,mint,creator=null){
 if(!address(mint)||investigation?.mint!==mint||!Array.isArray(investigation.jupiterLockAllocations))return [];
 const seen=new Map(),conflicts=new Set();
 for(const r of investigation.jupiterLockAllocations){
  if(r?.version!==1||r.mint!==mint||r.protocol!=='JupiterLock'||r.source?.repository!=='jup-ag/lock-sdk'||r.source?.commit!=='e8a407a08cdc8ba276150ce665e67b599bfa947e'||r.source?.path!=='src/locker/idl.ts'||r.source?.idlVersion!=='0.4.0'||!address(r.creator)||creator&&r.creator!==creator||!address(r.escrow)||!address(r.tokenAccount)||r.currentBalanceRaw!==null||r.remainingBalanceVerified!==false||r.currentStateVerified!==false||!raw(r.historicalDepositedRaw)||!raw(r.observedWithdrawnRaw)||!Array.isArray(r.creationProofs)||!Array.isArray(r.withdrawalProofs)||!r.creationProofs.length||!r.creationProofs.every(proof)||!r.withdrawalProofs.every(proof))continue;
  const ids=new Set(),sum=ps=>ps.reduce((n,p)=>{const id=p.signature+':'+p.instructionIndex+':'+p.innerInstructionIndex;if(ids.has(id))throw Error('duplicate');ids.add(id);return n+BigInt(p.amountRaw);},0n);
  try{if(sum(r.creationProofs)!==BigInt(r.historicalDepositedRaw)||sum(r.withdrawalProofs)!==BigInt(r.observedWithdrawnRaw)||BigInt(r.historicalDepositedRaw)===0n)continue;}catch{continue;}
  const select=p=>({signature:p.signature,instructionIndex:p.instructionIndex,innerInstructionIndex:p.innerInstructionIndex,slot:p.slot,timestamp:p.timestamp,amountRaw:p.amountRaw,...(address(p.recipientAtCreation)?{recipientAtCreation:p.recipientAtCreation}:{}),...(p.schedule?{schedule:Object.fromEntries(['vestingStartTime','cliffTime','frequency','cliffUnlockAmount','amountPerPeriod','numberOfPeriod','updateRecipientMode','cancelMode'].filter(k=>raw(p.schedule[k])||Number.isInteger(p.schedule[k])&&p.schedule[k]>=0&&p.schedule[k]<=3).map(k=>[k,p.schedule[k]]))}:{})});
  const out={mint,creator:r.creator,escrow:r.escrow,tokenAccount:r.tokenAccount,historicalDepositedRaw:r.historicalDepositedRaw,observedWithdrawnRaw:r.observedWithdrawnRaw,creationProofs:r.creationProofs.map(select),withdrawalProofs:r.withdrawalProofs.map(select),currentBalanceRaw:null,remainingBalanceVerified:false,currentStateVerified:false,historyComplete:false};
  const prior=seen.get(r.escrow);if(prior&&JSON.stringify(prior)!==JSON.stringify(out)){conflicts.add(r.escrow);seen.delete(r.escrow);}else if(!conflicts.has(r.escrow))seen.set(r.escrow,out);
 }
 return [...seen.values()];
}
