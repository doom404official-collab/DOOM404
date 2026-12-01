/** Runtime-generated invocation records have an exact prefix. Program emitted
 * strings use 'Program log:' and are never invocation evidence. Keep the whole
 * invocation skeleton, not a handpicked success line. No provider labels. */
const INVOKE=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[([1-5])\]$/;
const SUCCESS=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$/;
const FAILED=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) failed:/;
const COMPUTE='ComputeBudget111111111111111111111111111111';
export function compactInvocationTrace(logs){return Array.isArray(logs)&&logs.length<=4096?logs.filter(s=>typeof s==='string'&&(INVOKE.test(s)||SUCCESS.test(s)||FAILED.test(s)||/log truncated/i.test(s))):[];}
export function verifiedCpiInvocationCoordinates(tx,flat){
 try{if(tx?.meta?.err!==null||!Array.isArray(tx.meta.logMessages)||tx.meta.logMessages.length>4096||tx.meta.logMessages.some(x=>typeof x!=='string'||/log truncated/i.test(x)))return new Set();
 const expected=flat.filter(p=>!(p.innerInstructionIndex===null&&p.ix.programId===COMPUTE)),stack=[],verified=new Set();let next=0;
 for(const line of tx.meta.logMessages){if(/^Program [1-9A-HJ-NP-Za-km-z]{32,44} (invoke|success|failed)/.test(line)&&!INVOKE.test(line)&&!SUCCESS.test(line))return new Set();if(FAILED.test(line))return new Set();let match=INVOKE.exec(line);if(match){const p=expected[next++],depth=Number(match[2]);if(!p||p.ix.programId!==match[1]||depth!==stack.length+1||depth!==(p.innerInstructionIndex===null?1:p.ix.stackHeight)||p.innerInstructionIndex!==null&&(!stack.length||stack[0].instructionIndex!==p.instructionIndex))return new Set();stack.push(p);continue;}match=SUCCESS.exec(line);if(match){const p=stack.pop();if(!p||p.ix.programId!==match[1])return new Set();if(p.innerInstructionIndex!==null)verified.add(p.instructionIndex+':'+p.innerInstructionIndex);}}
 return stack.length===0&&next===expected.length?verified:new Set();
 }catch{return new Set();}
}
