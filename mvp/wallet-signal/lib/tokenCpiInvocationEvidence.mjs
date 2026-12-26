/** Runtime-generated invocation records have an exact prefix. Program emitted
 * strings use 'Program log:' and are never invocation evidence. Keep the whole
 * invocation skeleton, not a handpicked success line. No provider labels. */
const INVOKE=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[([1-5])\]$/;
const SUCCESS=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$/;
const FAILED=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) failed:/;
const COMPUTE='ComputeBudget111111111111111111111111111111';
export function compactInvocationTrace(logs){return Array.isArray(logs)&&logs.length<=4096?logs.filter(s=>typeof s==='string'&&(INVOKE.test(s)||SUCCESS.test(s)||FAILED.test(s)||/log truncated/i.test(s))):[];}
// Keep the original archive decoder strict about its historical log format.
// The origin projection also accepts complete explicit Compute Budget logs.
export function verifiedInvocationTree(tx,flat,allowLoggedCompute=true){
 try{
  const logs=tx?.meta?.logMessages;
  if(tx?.meta?.err!==null||!Array.isArray(logs)||logs.length>4096||
     logs.some(x=>typeof x!=='string'||/log truncated/i.test(x)))return null;
  const explicit=allowLoggedCompute&&logs.includes('Program '+COMPUTE+' invoke [1]');
  const expected=explicit?flat:flat.filter(p=>!(p.innerInstructionIndex===null&&p.ix.programId===COMPUTE));
  const parents=new Map(),stack=[];
  let next=0;
  for(const line of logs){
   const invoke=INVOKE.exec(line),success=SUCCESS.exec(line);
   if(FAILED.test(line)||(/^Program [1-9A-HJ-NP-Za-km-z]{32,44} (invoke|success|failed)/.test(line)&&!invoke&&!success))return null;
   if(invoke){
    const p=expected[next++],depth=Number(invoke[2]);
    if(!p||p.ix.programId!==invoke[1]||depth!==stack.length+1||
       depth!==(p.innerInstructionIndex===null?1:p.ix.stackHeight)||
       (p.innerInstructionIndex!==null&&stack[0]?.instructionIndex!==p.instructionIndex))return null;
    parents.set(p,stack.at(-1)??null);
    stack.push(p);
   }else if(success&&stack.pop()?.ix.programId!==success[1])return null;
  }
  return stack.length===0&&next===expected.length?parents:null;
 }catch{return null;}
}
export function verifiedCpiInvocationCoordinates(tx,flat){
 const tree=verifiedInvocationTree(tx,flat,false),verified=new Set();
 if(tree)for(const p of tree.keys())if(p.innerInstructionIndex!==null)verified.add(p.instructionIndex+':'+p.innerInstructionIndex);
 return verified;
}

/** A successful transaction establishes outer instruction success. Inner
 * instructions can have failed with an error caught by their caller; expose
 * them for protocol attribution only after the full invocation trace agrees.
 * Invalid/missing inner coordinates never create an attributable CPI. */
export function receiptInstructionsWithSuccessfulCpi(tx){
 try{
  if(tx?.meta?.err!==null)return [];
  const message=tx.transaction?.message,outer=message?.instructions||[],groups=tx.meta.innerInstructions||[];
  if(!Array.isArray(outer)||outer.length>128||!Array.isArray(groups))return [];
  const keys=(message.accountKeys||[]).map(key=>typeof key==='string'?key:key?.pubkey);
  const resolve=ix=>({...ix,programId:ix.programId??keys[ix.programIdIndex]});
  const normalized=outer.map(resolve),byParent=new Map();
  for(const group of groups){
   if(!Number.isSafeInteger(group.index)||group.index<0||group.index>=outer.length||byParent.has(group.index)||!Array.isArray(group.instructions)||group.instructions.length>1024)return normalized;
   byParent.set(group.index,group.instructions);
  }
  const flat=normalized.flatMap((ix,instructionIndex)=>[{ix,instructionIndex,innerInstructionIndex:null},...(byParent.get(instructionIndex)||[]).map((inner,innerInstructionIndex)=>({ix:resolve(inner),instructionIndex,innerInstructionIndex}))]);
  if(flat.length>1024)return normalized;
  const verified=verifiedCpiInvocationCoordinates(tx,flat);
  return flat.filter(p=>p.innerInstructionIndex===null||verified.has(p.instructionIndex+':'+p.innerInstructionIndex)).map(p=>p.ix);
 }catch{return [];}
}
