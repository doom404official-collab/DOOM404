import test from 'node:test';import assert from 'node:assert/strict';
import {historicalJupiterLockAllocations as project} from '../lib/jupiterLockAllocationPresentation.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {traderFindings} from '../lib/traderRiskExplanations.mjs';
const mint='7'.repeat(32),creator='8'.repeat(32),escrow='9'.repeat(32);
const p={signature:'5'.repeat(88),instructionIndex:1,innerInstructionIndex:1,slot:100,timestamp:1795881600,amountRaw:'100000000000',recipientAtCreation:creator,schedule:{vestingStartTime:'100',cliffTime:'200',frequency:'10',cliffUnlockAmount:'0',amountPerPeriod:'100000000000',numberOfPeriod:'1',updateRecipientMode:3,cancelMode:2}};
const row={source:{repository:'jup-ag/lock-sdk',commit:'e8a407a08cdc8ba276150ce665e67b599bfa947e',path:'src/locker/idl.ts',idlVersion:'0.4.0'},version:1,mint,creator,protocol:'JupiterLock',escrow,tokenAccount:'A'.repeat(32),historicalDepositedRaw:p.amountRaw,observedWithdrawnRaw:p.amountRaw,creationProofs:[p],withdrawalProofs:[{...p,signature:'6'.repeat(88)}],currentBalanceRaw:null,remainingBalanceVerified:false,currentStateVerified:false};
const inv={mint,jupiterLockAllocations:[row]};
test('deposit plus full claim is one historical allocation, never a current holding',()=>{const r=project(inv,mint);assert.equal(r.length,1);assert.equal(r[0].currentBalanceRaw,null);assert.equal(r[0].remainingBalanceVerified,false);assert.equal(r[0].historicalDepositedRaw,p.amountRaw);assert.equal(r[0].observedWithdrawnRaw,p.amountRaw);assert.equal(r[0].currentSharePct,undefined);});
test('projection rejects cross-token, bad sums, duplicate proof and conflicting escrow rows',()=>{assert.deepEqual(project(inv,'B'.repeat(32)),[]);for(const edit of [{historicalDepositedRaw:'1'},{creationProofs:[p,p]},{currentBalanceRaw:'0'},{currentStateVerified:true}])assert.deepEqual(project({mint,jupiterLockAllocations:[{...row,...edit}]},mint),[]);assert.equal(project({mint,jupiterLockAllocations:[row,row]},mint).length,1);assert.deepEqual(project({mint,jupiterLockAllocations:[row,{...row,tokenAccount:'B'.repeat(32)}]},mint),[]);});
test('historical finding appears Overview and Creator without altering scores or coverage',()=>{const base={result:{mint},workerEvidence:{version:'1.1',mint,investigation:{mint}}};const a=practicalAssessmentV2(base),b=practicalAssessmentV2({...base,workerEvidence:{...base.workerEvidence,investigation:inv}});assert.equal(b.riskScore,a.riskScore);assert.equal(b.coveragePct,a.coveragePct);assert.deepEqual(b.weights,a.weights);for(const key of Object.keys(a.scores)){assert.equal(b.scores[key].riskScore,a.scores[key].riskScore);assert.equal(b.scores[key].coveragePct,a.scores[key].coveragePct);}for(const selected of [undefined,'creator_intelligence']){const f=traderFindings(b,selected).find(f=>f.id==='historical_jupiter_lock_allocations');assert.ok(f);assert.equal(f.contribution,0);assert.equal(f.unresolved,true);assert.equal(f.historicalAllocation,true);assert.equal(f.severity,'contextual');assert.equal(f.materialAllocation,false);}});
import {loadJSX} from './helpers/render-jsx.mjs';
import {createElement} from 'react';import {renderToStaticMarkup} from 'react-dom/server';
const Facts=loadJSX(new URL('../app/TokenHistoricalFacts.jsx',import.meta.url)).default;
const Panel=loadJSX(new URL('../app/PracticalAssessmentPanel.jsx',import.meta.url)).default;
test('actual evidence component keeps historical flows collapsed and current state unverified',()=>{const html=renderToStaticMarkup(createElement(Facts,{mint,investigation:inv}));assert.match(html,/<details class="g11-foot"><summary>Historical Jupiter Lock allocations \(1\)/);assert.doesNotMatch(html,/<details[^>]*open/);assert.match(html,/current state unverified/);assert.match(html,/not added together or netted into a current holding/);assert.match(html,/Creation evidence/);assert.doesNotMatch(html,/current exposure:|100%|permanently locked/);assert.equal(renderToStaticMarkup(createElement(Facts,{mint:'B'.repeat(32),investigation:inv})), '');});
test('actual Overview and Creator panels show contextual history without a high-risk warning',()=>{const assessment=practicalAssessmentV2({result:{mint},workerEvidence:{version:'1.1',mint,investigation:inv}});for(const selected of ['overall','creator_intelligence']){const html=renderToStaticMarkup(createElement(Panel,{assessment,selected}));assert.match(html,/Historical vesting — current state unverified/);assert.doesNotMatch(html,/Historical allocation unresolved|simple-high-status|simple-unresolved-status/);assert.match(html,/Current remaining balances, release controls and administrative state remain unverified/);assert.doesNotMatch(html,/CRITICAL RISK IDENTIFIED/);}});

import {projectCreatorBehaviourV2} from '../lib/creatorBehaviourV2.mjs';
test('verified escrow destination resolves historical disposition while current escrow controls remain unverified',()=>{
 const now=Date.parse('2026-11-29T10:00:00Z');
 const event={mint,creator,signature:'2'.repeat(88),instructionIndex:1,innerInstructionIndex:0,timestamp:1795881600,amountRaw:p.amountRaw,independentlyVerified:true,instructionVerified:true};
 const purchase={...event,type:'PURCHASE',settlementVerified:true};
 const deposit={...event,signature:'3'.repeat(88),type:'ESCROW_DEPOSIT',escrow,escrowInstructionVerified:true};
 const assess=events=>{const behaviourV2=projectCreatorBehaviourV2({creatorVerifiedAcquisitionEvents:events},mint,creator);return practicalAssessmentV2({now,result:{mint,supplyRaw:'1000000000000'},currentCreator:{mint,version:2,creator,status:'verified_current_wallet',rawBalance:'0',observedAt:new Date(now).toISOString(),slot:2,attribution:{verified:true,verification:'transaction_local_protocol_creator'}},workerEvidence:{mint,version:'1.1',creator:{mint,attribution:{verified:true,verification:'transaction_local_protocol_creator',creator},behaviourV2},investigation:inv}});};
 const unknown=assess([purchase]),known=assess([purchase,deposit]);
 assert.ok(unknown.flags.some(f=>f.id==='creator_disposition_unresolved'));
 assert.equal(known.flags.some(f=>f.id==='creator_disposition_unresolved'),false);
 const contextual=known.flags.find(f=>f.id==='historical_jupiter_lock_allocations');assert.equal(contextual.severity,'contextual');assert.equal(contextual.unresolved,true);
 assert.equal(known.scores.creator_intelligence.metrics.protocolEscrowDepositedRaw,p.amountRaw);
 assert.equal(known.riskScore,unknown.riskScore);assert.equal(known.coveragePct,unknown.coveragePct);
 const withdrawal={...deposit,signature:'6'.repeat(88),type:'ESCROW_WITHDRAWAL'};
 assert.ok(assess([purchase,deposit,withdrawal]).flags.some(f=>f.id==='creator_disposition_unresolved'));
 const unverified=assess([purchase,{...deposit,escrowInstructionVerified:false}]);assert.ok(unverified.flags.some(f=>f.id==='creator_disposition_unresolved'));
 const partialExternal={...event,signature:'4'.repeat(88),type:'EXTERNAL_TRANSFER_OUT',amountRaw:'60000000000',transferMechanism:'vesting_escrow_deposit'};
 // Streamflow deposits are already external transfers; counting the aggregate
 // escrow subtotal twice would falsely explain this still-missing40%balance.
 assert.ok(assess([purchase,partialExternal]).flags.some(f=>f.id==='creator_disposition_unresolved'));
});
