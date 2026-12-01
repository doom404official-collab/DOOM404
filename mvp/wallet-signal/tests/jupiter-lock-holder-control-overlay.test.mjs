import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {loadJSX} from './helpers/render-jsx.mjs';
import {JUPITER_LOCK_PROGRAM,JUPITER_LOCK_SOURCE} from '../lib/jupiterLockCreatorMovement.mjs';
import {verifyJupiterLockCurrentAllocation} from '../lib/jupiterLockAllocationControls.mjs';
import {classifyHolderAllocations} from '../lib/holderAllocationClassification.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const key=s=>new PublicKey(createHash('sha256').update(s).digest()).toBase58(),pk=s=>new PublicKey(s).toBuffer();
const Panel=loadJSX(new URL('../app/PracticalAssessmentPanel.jsx',import.meta.url)).default;
// Synthetic same-bank IDL contracts prove overlay binding, not live qualification.
function fixture(){
 const mint=key('overlay-mint'),creator=key('overlay-creator'),base=key('overlay-base'),recipient=key('overlay-recipient'),now=Date.parse('2026-11-30T13:00:00Z'),at=new Date(now).toISOString();
 const [escrow,bump]=PublicKey.findProgramAddressSync([Buffer.from('escrow'),pk(base)],new PublicKey(JUPITER_LOCK_PROGRAM)),tokenAccount=PublicKey.findProgramAddressSync([escrow.toBuffer(),pk(TOKEN),pk(mint)],new PublicKey(ATA))[0].toBase58();
 const schedule={vestingStartTime:'1796040000',cliffTime:'1796126400',frequency:'60',cliffUnlockAmount:'100',amountPerPeriod:'50',numberOfPeriod:'2',updateRecipientMode:3,cancelMode:2};
 const target={version:1,protocol:'JupiterLock',source:JUPITER_LOCK_SOURCE,mint,creator,escrow:escrow.toBase58(),tokenAccount,tokenProgram:TOKEN,decimals:6,historicalDepositedRaw:'200',observedWithdrawnRaw:'0',creationProofs:[{signature:'5'.repeat(88),instructionIndex:1,innerInstructionIndex:1,slot:50,timestamp:Math.floor(now/1000)-1000,amountRaw:'200',base,recipientAtCreation:recipient,schedule}],withdrawalProofs:[],limitations:[]};
 const b=Buffer.alloc(296),t=Buffer.alloc(165),m=Buffer.alloc(82),account=(owner,bytes)=>({owner,executable:false,space:bytes.length,data:[bytes.toString('base64'),'base64']});
 createHash('sha256').update('account:VestingEscrow').digest().subarray(0,8).copy(b);pk(recipient).copy(b,8);pk(mint).copy(b,40);pk(creator).copy(b,72);pk(base).copy(b,104);b[136]=bump;b[137]=schedule.updateRecipientMode;b[138]=schedule.cancelMode;
 ['cliffTime','frequency','cliffUnlockAmount','amountPerPeriod','numberOfPeriod'].forEach((n,j)=>b.writeBigUInt64LE(BigInt(schedule[n]),144+j*8));b.writeBigUInt64LE(BigInt(schedule.vestingStartTime),192);
 pk(mint).copy(t,0);escrow.toBuffer().copy(t,32);t.writeBigUInt64LE(200n,64);t[108]=1;m.writeBigUInt64LE(1000n,36);m[44]=6;m[45]=1;
 const currentObservation=verifyJupiterLockCurrentAllocation({target,escrowAccount:account(JUPITER_LOCK_PROGRAM,b),tokenAccount:account(TOKEN,t),mintAccount:account(TOKEN,m),slot:100,observedAt:at,now});assert.ok(currentObservation);
 const jupiter={...target,currentObservation,currentBalanceRaw:'200',currentStateVerified:true,remainingBalanceVerified:true};
 const classification=classifyHolderAllocations({mint,supplyRaw:'1000',accounts:[{pubkey:tokenAccount,account:{owner:TOKEN,executable:false,data:{parsed:{type:'account',info:{mint,owner:escrow.toBase58(),state:'initialized',tokenAmount:{amount:'200',decimals:6}}}}}}],ownerAccounts:new Map([[escrow.toBase58(),account(JUPITER_LOCK_PROGRAM,b)]])});
 const input={now,result:{mint,tokenProgram:'spl-token'},concentration:{mint,sampledWalletObservation:{version:2,atomicSubset:true,observedAt:at,supplyRaw:'1000',contextSlots:{mint:100,sampledAccounts:100},wallets:[],eligibleWallets:0,observedSharePct:0,largestSharePct:0,rankingComplete:false,allocationClassification:classification}},workerEvidence:{version:'1.1',mint,investigation:{mint,jupiterLockAllocations:[jupiter]}}};
 return {input,jupiter,classification,row:classification.allocations[0],mint,at,now};
}
const allocation=a=>a.scores.holder_intelligence.metrics.allocationClassification?.allocations?.[0];
const render=a=>renderToStaticMarkup(createElement(Panel,{assessment:a,selected:'holder_intelligence',decimals:6}));

test('verified Jupiter controls bind a distinct escrow authority and ATA without changing concentration, points or coverage',()=>{
 const f=fixture(),before=JSON.stringify(f.input),baseline=practicalAssessmentV2({...f.input,workerEvidence:undefined}),a=practicalAssessmentV2(f.input),r=allocation(a);
 assert.notEqual(r.wallet,r.tokenAccount);assert.equal(r.classification,'protocol_controlled_escrow');assert.equal(r.protocol,'JupiterLock');assert.equal(r.economicRoleVerified,true);assert.equal(r.releaseConditionsVerified,true);assert.equal(r.beneficialOwnershipVerified,false);assert.equal(r.amountRaw,'200');assert.equal(r.unclassifiedAmountRaw,'200');assert.equal(r.restrictedAmountRaw,undefined);assert.equal(r.eligible,false);assert.equal(r.infrastructureVerified,false);assert.equal(r.controlEvidence.withdrawalAvailabilityVerified,false);assert.equal(r.controlEvidence.permanentLockVerified,false);
 for(const k of Object.keys(a.scores)){assert.equal(a.scores[k].riskScore,baseline.scores[k].riskScore);assert.equal(a.scores[k].coveragePct,baseline.scores[k].coveragePct);}assert.equal(a.riskScore,baseline.riskScore);assert.equal(a.coveragePct,baseline.coveragePct);assert.deepEqual(a.weights,baseline.weights);assert.equal(a.scores.holder_intelligence.metrics.top20Pct,baseline.scores.holder_intelligence.metrics.top20Pct);assert.equal(a.scores.holder_intelligence.metrics.allocationClassification.unclassifiedSharePct,20);assert.equal(JSON.stringify(f.input),before);
 const html=render(a);assert.match(html,/Jupiter Lock escrow/);assert.match(html,/Cancellation rights: recipient/);assert.match(html,/Recipient-update rights: escrow creator and recipient/);assert.match(html,/do not establish current withdrawal availability, beneficial ownership or permanent locking/);assert.doesNotMatch(html,/Current local cancellation, transfer, top-up, pause and rate-change flags are disabled/);
});

for(const [name,change]of [
 ['foreign mint',f=>f.jupiter.currentObservation.mint=key('wrongmint')],
 ['different ATA',f=>f.row.tokenAccount=key('wrongata')],
 ['same-account authority confusion',f=>f.row.wallet=f.row.tokenAccount],
 ['wrong authority program',f=>f.row.authorityProgram=TOKEN],
 ['different current raw balance',f=>f.row.amountRaw='199'],
 ['different supply denominator',f=>f.input.concentration.sampledWalletObservation.allocationClassification.supplyRaw='1001'],
 ['foreign protocol identity',f=>f.row.protocol='raydium_cpmm'],
 ['out-of-scope current slot',f=>f.jupiter.currentObservation.slot=251],
 ['holder observation before escrow creation',f=>{f.input.concentration.sampledWalletObservation.contextSlots={mint:49,sampledAccounts:49};}],
 ['stale controls',f=>f.jupiter.currentObservation.observedAt=new Date(f.now-60001).toISOString()],
 ['future controls',f=>f.jupiter.currentObservation.observedAt=new Date(f.now+1).toISOString()],
 ['stale holder observation',f=>f.input.concentration.sampledWalletObservation.observedAt=new Date(f.now-60001).toISOString()],
 ['conflicting escrow facts',f=>f.input.workerEvidence.investigation.jupiterLockAllocations.push({...structuredClone(f.jupiter),tokenAccount:key('conflictingata')})],
 ['noncanonical escrow base',f=>f.jupiter.currentObservation.base=key('wrongbase')],
 ['altered creation schedule',f=>f.jupiter.currentObservation.frequency='61'],
])test('Jupiter overlay fails closed for '+name,()=>{const f=fixture();change(f);const a=practicalAssessmentV2(f.input);assert.notEqual(allocation(a)?.classification,'protocol_controlled_escrow');assert.doesNotMatch(render(a),/Jupiter Lock escrow:/);});

test('bounded observation slots remain distinct and saved JSON restoration retains original controls without new claims',()=>{
 const f=fixture();f.jupiter.currentObservation.slot=250;const a=practicalAssessmentV2(f.input);assert.equal(allocation(a).controlEvidence.evidenceSlot,250);assert.equal(allocation(a).controlEvidence.holderSnapshotSlot,100);
 const restored=practicalAssessmentV2(JSON.parse(JSON.stringify(f.input)));assert.deepEqual(allocation(restored),allocation(a));assert.equal(render(restored),render(a));const saved=JSON.parse(JSON.stringify(a));assert.equal(render(saved),render(a));
});
