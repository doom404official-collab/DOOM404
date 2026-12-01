// Actual production UI with deterministic presentation fixtures only. This does
// not establish live blockchain facts, hosted performance or Android acceptance.
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {Keypair} from '@solana/web3.js';
import {replay} from './fixtures/ui-assessment-replay.mjs';
import {practicalAssessmentV2} from '../lib/practicalScoringV2.mjs';
import {inspectTokenIssuanceFacts,projectTokenIssuanceEvidence} from '../lib/tokenIssuanceFacts.mjs';
const require=createRequire(import.meta.url),{chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=process.env.SCANNER_TEST_URL||'http://127.0.0.1:3102',out=process.env.UI_ARTIFACT_DIR||'/tmp/doom-token-historical-facts';fs.mkdirSync(out,{recursive:true});
const server=process.env.SCANNER_TEST_URL?null:spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','3102','-H','127.0.0.1'],{stdio:['ignore','pipe','pipe']});
if(server)await new Promise((resolve,reject)=>{let log='';const timer=setTimeout(()=>reject(Error('Test server startup timed out')),10000);server.stdout.on('data',x=>{log+=x;if(log.includes('Ready in')){clearTimeout(timer);resolve();}});server.on('exit',code=>reject(Error('Test server exited '+code)));});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']}),context=await browser.newContext(),page=await context.newPage(),errors=[],apiRequests=[],external=[],rows=[];
page.on('pageerror',e=>errors.push(e.message));await context.route('**/*',route=>{const url=route.request().url();if(url.startsWith(root+'/api/')){apiRequests.push(url.split('?')[0]);return route.abort();}if(!url.startsWith(root)){external.push(url);return route.abort();}return route.continue();});
const address=n=>Keypair.fromSeed(new Uint8Array(32).fill(n)).publicKey.toBase58(),issuer=address(41),recipient=address(42),destination=address(43),currentAuthority=address(44),TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
function fixture(creatorUnresolved=false){
 const full=replay(),mint=full.result.mint;full.liquidity=full.reportedLiquidity;full.result.decimals=6;
 full.investigationProgress={stage:'bounded_complete',historyComplete:false};
 if(creatorUnresolved){full.creatorEvidence={mint,status:'attribution_inconclusive'};full.currentCreator=null;full.workerEvidence.creator={mint,status:'attribution_inconclusive'};}
 const facts=[false,true].flatMap((missing,index)=>{
  const sig='synthetic-presentation-issuance-'+index,amount='650000000000000',dest=index?address(45):destination;
  const tx={version:'legacy',slot:474107049+index,blockTime:1795900000,transaction:{signatures:[sig],message:{accountKeys:[{pubkey:issuer,signer:true,writable:true},{pubkey:mint,signer:false,writable:true},{pubkey:dest,signer:false,writable:true}],instructions:[{programId:TOKEN,parsed:{type:'mintToChecked',info:{mint,account:dest,mintAuthority:issuer,tokenAmount:{amount,decimals:6}}}}]}},meta:{err:null,innerInstructions:[],preTokenBalances:missing?[]:[{accountIndex:2,mint,owner:recipient,programId:TOKEN,uiTokenAmount:{amount:'0',decimals:6}}],postTokenBalances:missing?[]:[{accountIndex:2,mint,owner:recipient,programId:TOKEN,uiTokenAmount:{amount,decimals:6}}]}};
  return inspectTokenIssuanceFacts({mint,signature:sig,transaction:tx}).facts;
 });
 const evidence=projectTokenIssuanceEvidence({schemaVersion:1,mint,facts},mint);assert.equal(evidence.facts.length,2);assert.equal(evidence.creatorIdentityInferred,false);
 const investigation={mint,tokenIssuanceEvidence:evidence,materialTransferInvestigations:[{mint,signature:'synthetic-presentation-material-transfer',instructionIndex:1,innerInstructionIndex:null,slot:474107050,amountRaw:'650000000000000',classification:'verified_external_transfer',status:'current_recipient_observed',saleEstablished:false,recipientCreatorControlEstablished:false,destinationTokenAccount:destination,recipientAuthorityAtTransfer:recipient,currentObservation:{amountRaw:'492300000000000',observedAt:'2026-11-29T02:30:00.000Z',authority:currentAuthority},recipientHistory:{events:[{amountRaw:'1000000'},{amountRaw:'2000000'}],historyComplete:false},allocationOverlapEvidence:{transfersToSampledLargest:[{amountRaw:'2000000'}]},historyLimitation:'The bounded downstream window does not establish lifetime activity, beneficial ownership or release conditions.'}]};
 const source={repository:'jup-ag/lock-sdk',commit:'e8a407a08cdc8ba276150ce665e67b599bfa947e',path:'src/locker/idl.ts',idlVersion:'0.4.0'},fundingCreator=practicalAssessmentV2(full).scores.creator_intelligence.metrics.creator||issuer;
 const schedule={vestingStartTime:'1795800000',cliffTime:'1795900000',frequency:'86400',cliffUnlockAmount:'0',amountPerPeriod:'100000000000000',numberOfPeriod:'1',updateRecipientMode:3,cancelMode:2};
 investigation.jupiterLockAllocations=[null,'0','60000000000000'].map((amount,index)=>{const escrow=address(60+index),tokenAccount=address(70+index),proof={signature:String(index+2).repeat(88),instructionIndex:1,innerInstructionIndex:1,slot:474107049,timestamp:1795800000,amountRaw:'100000000000000',recipientAtCreation:recipient,schedule},r={version:1,mint,creator:fundingCreator,protocol:'JupiterLock',escrow,tokenAccount,historicalDepositedRaw:proof.amountRaw,observedWithdrawnRaw:index===1?proof.amountRaw:'0',creationProofs:[proof],withdrawalProofs:index===1?[{...proof,signature:'6'.repeat(88)}]:[],currentBalanceRaw:amount,currentStateVerified:amount!==null,remainingBalanceVerified:amount!==null,source};if(amount!==null)r.currentObservation={...schedule,mint,creator:fundingCreator,escrow,tokenAccount,escrowCreator:fundingCreator,base:address(80+index),slot:474107051,observedAt:new Date().toISOString(),amountRaw:amount,supplyRaw:'1000000000000000',recipient,totalClaimedRaw:index===1?proof.amountRaw:'0',cancelledAt:'0',tokenProgram:TOKEN,state:'initialized',delegate:null,closeAuthority:null,currentAccountStateVerified:true,remainingBalanceVerified:true,transferabilityVerified:false,beneficialOwnershipEstablished:false,permanentLockVerified:false,source};return r;});
 const enriched=structuredClone(full);enriched.workerEvidence.investigation=investigation;
 const base=practicalAssessmentV2(full),after=practicalAssessmentV2(enriched);assert.equal(base.riskScore,after.riskScore);assert.equal(base.coveragePct,after.coveragePct);
 for(const key of Object.keys(base.scores)){assert.equal(after.scores[key].riskScore,base.scores[key].riskScore);assert.equal(after.scores[key].coveragePct,base.scores[key].coveragePct);}
 if(creatorUnresolved){assert.notEqual(after.scores.creator_intelligence.metrics.creator,issuer);assert.notEqual(after.scores.creator_intelligence.metrics.creator,recipient);}
 return {base:full,enriched};
}
async function put(props){props=structuredClone(props);for(const row of props.workerEvidence?.investigation?.jupiterLockAllocations||[])if(row.currentObservation)row.currentObservation.observedAt=new Date().toISOString();const id=crypto.randomUUID();await page.evaluate(async({id,props})=>{await new Promise((resolve,reject)=>{const r=indexedDB.open('glitch-completed-reports',1);r.onupgradeneeded=()=>r.result.createObjectStore('reports');r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,tx=db.transaction('reports','readwrite');tx.objectStore('reports').put({version:1,createdAt:Date.now(),mint:props.result.mint,props},id);tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};});},{id,props});await page.goto(root+'/?report='+id);await page.locator('.ti-report').waitFor();}
const tabs=['Overview','Token Security','Holder Intelligence','Liquidity & Safety','Creator Intelligence'];
async function gauges(){return page.evaluate(()=>({risk:document.querySelector('[data-gauge=risk]')?.getAttribute('data-value')??null,coverage:document.querySelector('[data-gauge=coverage]')?.getAttribute('data-value')??null}));}
async function noOverflow(width,tab,scenario){const dimensions=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));assert.ok(dimensions.scroll<=width+1,JSON.stringify({width,tab,scenario,...dimensions}));rows.push({width,tab,scenario,...dimensions});}
let passed=false;
try{
 await page.goto(root);
 for(const unresolved of [false,true]){
  const f=fixture(unresolved);
  for(const width of [320,337,360,390,449,768,1024,1440]){
   await page.setViewportSize({width,height:900});await put(f.base);const baseline={};for(const tab of tabs){await page.getByRole('button',{name:tab,exact:true}).click();baseline[tab]=await gauges();}
   await put(f.enriched);
   for(const tab of tabs){
    await page.getByRole('button',{name:tab,exact:true}).click();assert.deepEqual(await gauges(),baseline[tab],`score/coverage changed: ${width} ${tab}`);
    const supporting=page.locator('details.ti-evidence'),issuance=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Token issuance evidence \(2\)$/})}),material=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Material transfer investigation \(1\)$/})});
    const vesting=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Historical Jupiter Lock allocations \(3\)$/})});assert.equal(await vesting.count(),1);
    assert.equal(await issuance.count(),1);assert.equal(await material.count(),1);
    // Re-entering a tab must not force new supporting sections open.
    if(await supporting.evaluate(e=>e.open))await supporting.locator(':scope > summary').click();
    assert.equal(await vesting.evaluate(e=>e.open),false);assert.equal(await issuance.evaluate(e=>e.open),false);assert.equal(await material.evaluate(e=>e.open),false);await noOverflow(width,tab,'collapsed');
    await supporting.locator(':scope > summary').click();await issuance.locator(':scope > summary').click();await material.locator(':scope > summary').click();await vesting.locator(':scope > summary').click();
    const vestingText=await vesting.innerText();assert.match(vestingText,/Creator-funded vesting evidence/);assert.match(vestingText,/Current escrow balance, release controls and remaining allocation state remain unverified/);assert.match(vestingText,/Current observed escrow balance: 0 raw units/);assert.match(vestingText,/Current observed escrow balance: 60000000000000 raw units/);assert.match(vestingText,/relationship to the token creator remains unverified/);assert.match(vestingText,/not added together or netted into a current holding/);assert.match(vestingText,/Recipient update rights observed: Escrow sender and recipient/);assert.match(vestingText,/A withdrawal from escrow is not classified as a market sale/);assert.doesNotMatch(vestingText,/60%|40%|creator-owned|permanently locked/);
    if(['Overview','Creator Intelligence'].includes(tab)){
     // This fixture's60trillion/1quadrillion balance is6%, so it meets the
     // existing5%finding threshold, not the20%prominent-warning threshold.
     const finding=page.getByText('Vesting allocation evidence',{exact:true});assert.equal(await finding.count(),1);
     if(!await finding.isVisible())await page.getByText(/^Show additional findings \(/).click();
     assert.equal(await finding.isVisible(),true);
     assert.doesNotMatch(await page.locator('.simple-score-warnings').innerText(),/Historical allocation unresolved/);
    }
    const issuanceText=await issuance.innerText(),materialText=await material.innerText();
    assert.match(issuanceText,/recorded separately from project creator attribution/);assert.match(issuanceText,/add no risk-score or coverage points/);assert.match(issuanceText,/Instruction and recipient balance verified/);assert.match(issuanceText,/balance boundary unverified/);assert.match(issuanceText,/Recipient authority at this transaction/);assert.match(issuanceText,/Economic creator, issuer identity and current allocation controls remain separate/);
    assert.ok(issuanceText.includes(issuer));assert.ok(issuanceText.includes(recipient));assert.equal(await issuance.getByRole('link',{name:'Transaction evidence',exact:true}).count(),2);
    assert.match(materialText,/Sales and creator control of recipients are not established/);assert.match(materialText,/2 subsequent account transfers verified/);assert.match(materialText,/Recipient history remains incomplete/);assert.match(materialText,/1 verified transfers into the current sampled largest/);assert.match(materialText,/exposures are not added together/);assert.ok(materialText.includes(currentAuthority));
    await noOverflow(width,tab,'expanded');assert.deepEqual(await gauges(),baseline[tab]);
    if(!unresolved&&[390,1440].includes(width))await page.screenshot({path:out+'/historical-'+width+'-'+tabs.indexOf(tab)+'.png',fullPage:true});
    await issuance.locator(':scope > summary').click();await material.locator(':scope > summary').click();await vesting.locator(':scope > summary').click();
   }
  }
 }
 // The existing20%prominence threshold requires a fresh verified current
 // account balance, never a historical deposit or a sum of unrelated rows.
 for(const width of [320,337,360,390,449,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  const current=fixture(false).enriched,row=current.workerEvidence.investigation.jupiterLockAllocations[2];
  row.currentBalanceRaw='200000000000000';row.currentObservation.amountRaw=row.currentBalanceRaw;
  const historicalOnly=structuredClone(current);
  for(const r of historicalOnly.workerEvidence.investigation.jupiterLockAllocations){r.currentBalanceRaw=null;r.currentStateVerified=false;r.remainingBalanceVerified=false;delete r.currentObservation;}
  const materialGauges={};await put(current);
  for(const tab of ['Overview','Creator Intelligence']){
   await page.getByRole('button',{name:tab,exact:true}).click();materialGauges[tab]=await gauges();
   const warnings=page.locator('.simple-score-warnings');assert.equal(await warnings.getByText('Unresolved allocation exposure:',{exact:true}).count(),1);
   assert.match(await warnings.innerText(),/At least one verified current account holds 5% or more/);
   assert.doesNotMatch(await warnings.innerText(),/Historical allocation unresolved/);await noOverflow(width,tab,'verified_current_material_allocation');
  }
  await put(historicalOnly);
  for(const tab of ['Overview','Creator Intelligence']){
   await page.getByRole('button',{name:tab,exact:true}).click();assert.deepEqual(await gauges(),materialGauges[tab]);
   assert.doesNotMatch(await page.locator('.simple-score-warnings').innerText(),/historical Jupiter Lock allocation|Historical allocation unresolved/);
   const finding=page.getByText('Vesting allocation evidence',{exact:true});assert.equal(await finding.count(),1);
   if(!await finding.isVisible())await page.getByText(/^Show additional findings \(/).click();assert.equal(await finding.isVisible(),true);
   await noOverflow(width,tab,'historical_only_contextual_allocation');
  }
 }
 // A historical transfer cannot lend verification to an unavailable current
 // observation, even if old balance-shaped fields remain in the fixture.
 const unavailable=fixture(true).enriched;unavailable.workerEvidence.investigation.materialTransferInvestigations[0].status='current_recipient_unavailable';await page.setViewportSize({width:320,height:900});await put(unavailable);
 for(const tab of tabs){await page.getByRole('button',{name:tab,exact:true}).click();const supporting=page.locator('details.ti-evidence');if(!await supporting.evaluate(e=>e.open))await supporting.locator(':scope > summary').click();const section=page.locator('details').filter({has:page.locator(':scope > summary').filter({hasText:/^Material transfer investigation \(1\)$/})});if(!await section.evaluate(e=>e.open))await section.locator(':scope > summary').click();const text=await section.innerText();assert.match(text,/Current recipient balance or controls remain unverified/);assert.doesNotMatch(text,/Last verified destination balance/);assert.equal(text.includes(currentAuthority),false);await noOverflow(320,tab,'current_unavailable');}
 // Cross-token retained evidence must disappear without contaminating scores.
 const f=fixture(true),wrong=structuredClone(f.enriched);wrong.workerEvidence.investigation.mint=address(50);wrong.workerEvidence.investigation.tokenIssuanceEvidence.mint=address(50);await put(wrong);
 for(const tab of tabs){await page.getByRole('button',{name:tab,exact:true}).click();assert.equal(await page.getByText(/^Token issuance evidence \(/).count(),0);assert.equal(await page.getByText(/^Material transfer investigation \(/).count(),0);assert.equal(await page.getByText(/^Historical Jupiter Lock allocations \(/).count(),0);}
 assert.equal(errors.length,0);assert.equal(apiRequests.length,0);assert.equal(external.length,0);passed=true;
}finally{fs.writeFileSync(out+'/acceptance.json',JSON.stringify({scope:'Local production UI with synthetic presentation facts, not live blockchain or hosted/Android qualification.',checks:rows.length,rows,errors,apiRequests,external,passed,rolesRemainDistinct:passed,scoresAndCoverageUnchanged:passed},null,2));console.log(JSON.stringify({passed,checks:rows.length,errors,apiRequests,external}));await browser.close();server?.kill('SIGTERM');}
