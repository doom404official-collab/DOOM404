import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {inspectRoutedTokenTrade,inspectRoutedTokenTrades} from '../lib/routedTokenTrade.mjs';
import {decodeInstructionBytes} from '../lib/liquidityInstructionBytes.mjs';
import {deduplicateCreatorEvents} from '../lib/creatorHistoryAccountingV1.mjs';
const input=()=>{const transaction=JSON.parse(fs.readFileSync(new URL('../docs/forensic-ri76-90/dcty-history-3.json',import.meta.url))).response.result;return {mint:'9hjBLBrc7WZW2H8UQvBAvG5WiTZotXUv2Bdcn4f4pump',creator:'HCJLK3C1Mgke9Kxkz9fCZTebzuubPdmz8gx94gppkYXP',signature:transaction.transaction.signatures[0],transaction};};
// Synthetic split: one supported economic leg and a separate movement.
function split(){const i=input(),before=inspectRoutedTokenTrade(i).event;assert.ok(before);const g=i.transaction.meta.innerInstructions.find(g=>g.index===before.instructionIndex),move=g.instructions[before.innerInstructionIndex],p=move.parsed.info;const amount=BigInt(p.tokenAmount.amount),first=amount/2n;
 const protocol=g.instructions.slice(0,before.innerInstructionIndex).findLast(ix=>ix.programId==='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA');const bytes=decodeInstructionBytes(protocol.data);bytes.writeBigUInt64LE(first,8);protocol.data=bytes;
 p.tokenAmount.amount=first.toString();const second=structuredClone(move);second.parsed.info.tokenAmount.amount=(amount-first).toString();second.stackHeight=2;g.instructions.push(second);return {i,expected:first.toString(),g,second};}
test('split custody reconciles without calling extra transfer a sale',()=>{const {i,expected}=split(),r=inspectRoutedTokenTrade(i);assert.equal(r.event?.amountRaw,expected);assert.equal(r.event.custodyReconciliation.movementCount,2);assert.equal(r.event.targetBoundaryNetRaw,'-660146971');const all=inspectRoutedTokenTrades(i);assert.equal(all.events.length,1);assert.equal(all.events[0].amountRaw,expected);assert.equal(deduplicateCreatorEvents([...all.events,...all.events]).length,1);});
for(const [name,mutate]of [
 ['unreconciled remainder',({second})=>second.parsed.info.tokenAmount.amount='1'],
 ['wrong mint remainder',({second})=>second.parsed.info.mint='So11111111111111111111111111111111111111112'],
 ['missing destination identity',({second})=>second.parsed.info.destination='11111111111111111111111111111111'],
 ['unsigned actor',({i})=>i.transaction.transaction.message.accountKeys.find(k=>k.pubkey===i.creator).signer=false],
 ['duplicate instruction',({g,second})=>g.instructions.push(structuredClone(second))],
 ['authority mutation',({g,second})=>g.instructions.push({programId:second.programId,parsed:{type:'setAuthority',info:{account:second.parsed.info.source,newAuthority:'11111111111111111111111111111111',authorityType:'accountOwner'}},stackHeight:2})],
 ['unparsed custody mutation',({g,second})=>g.instructions.push({programId:second.programId,accounts:[second.parsed.info.source],data:'1',stackHeight:2})],
 ['account identity conflict',({i})=>i.transaction.meta.postTokenBalances.find(b=>b.mint===i.mint&&b.owner===i.creator).owner='11111111111111111111111111111111']
])test('multi-leg custody rejects '+name,()=>{const s=split();mutate(s);assert.equal(inspectRoutedTokenTrade(s.i).event,null);assert.equal(inspectRoutedTokenTrades(s.i).events.length,0);});
