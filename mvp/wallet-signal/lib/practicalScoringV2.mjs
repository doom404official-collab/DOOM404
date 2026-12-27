import {projectCreatorHistoryAccounting} from './creatorHistoryAccountingV1.mjs';
import {applicableMintControls,applicableMintControlConflict} from './sharedMintControlEvidence.mjs';
import {sharedAccountEvidence,reconcileHolderAccountFacts} from './sharedAccountEvidence.mjs';
import {historicalJupiterLockAllocations} from './jupiterLockAllocationPresentation.mjs';
import {isFreshEvidence} from './evidenceFreshnessV1.mjs';
import {withVerifiedAllocationControls,verifiedEscrowFundingWindows} from './materialAllocationPresentation.mjs';
import {canonicalQuote,calibratedFlags} from './riskCalibrationV1.mjs';
import {RISK_METHODOLOGY_VERSION,RISK_WEIGHTS,aggregateRisk,tokenMaturity} from './riskMethodology.mjs';
import {assessSecurityV2} from './securityAssessmentV2.mjs';
const round=x=>Math.round(x*100)/100;
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const raw=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const pct=(n,d)=>raw(n)&&raw(d)&&BigInt(d)>0n?Number(BigInt(n)*1000000n/BigInt(d))/10000:null;
const ramp=(x,low,high)=>Math.max(0,Math.min(1,(x-low)/(high-low)));
const fresh=(x,now,kind='holder_distribution')=>isFreshEvidence(x,kind,now);
const part=(id,max,risk,complete)=>({id,max,riskPoints:number(risk)?round(Math.min(max,risk)):0,complete:complete===true});
const assessment=(id,components,flags=[],missing=[],metrics={})=>({version:'2.0',attribute:id,riskScore:round(components.reduce((n,c)=>n+c.riskPoints,0)),coveragePct:round(components.reduce((n,c)=>n+(number(c.observedWeight)?Math.min(c.max,c.observedWeight):c.complete?c.max:0),0)),components,flags:flags.map(f=>({...f})),missing:[...missing],metrics});
/** Risk points are observed adverse evidence, higher = more observed risk.
 * Unknown criteria never generate safety credit or shrink the denominator.
 * A limited risk floor is never labelled low risk or a complete rating. */
export function practicalAssessmentV2({result,extensions,workerEvidence,creatorEvidence,concentration,currentLiquidity,currentCreator,reportedLiquidity,now=Date.now()}={}){
 const mint=result?.mint,registry=sharedAccountEvidence({mint,currentLiquidity,currentCreator,result,extensions,accountFacts:concentration?.accountEvidence||[],creatorRoleObservations:[workerEvidence?.version==='1.1'&&workerEvidence.mint===mint?workerEvidence.investigation:null],now});
 if(concentration?.sampledWalletObservation)concentration={...concentration,sampledWalletObservation:reconcileHolderAccountFacts(concentration.sampledWalletObservation,registry,{now})};
 const same=x=>!!mint&&x?.mint===mint;
 const bridge=workerEvidence?.version==='1.1'&&same(workerEvidence)?workerEvidence:null;
 const controlConflict=registry.securityControlConflict,authorityConflict=controlConflict?.authorityConflict===true;
 const ext=controlConflict?null:registry.security?.extensionEvidence||(same(extensions)?extensions:null);
 const security=assessSecurityV2({tokenProgram:result?.tokenProgram,authoritiesParsed:!authorityConflict&&result?.authorityDetailsStatus==='available'&&(!result?.observedAt||fresh(result.observedAt,now,'mint_authorities')),mintAuthority:authorityConflict?undefined:controlConflict?.uncontestedAuthorities?controlConflict.uncontestedAuthorities.mintAuthority:result?.mintAuthority,freezeAuthority:authorityConflict?undefined:controlConflict?.uncontestedAuthorities?controlConflict.uncontestedAuthorities.freezeAuthority:result?.freezeAuthority,extensions:ext,now});
 if(controlConflict){security.evidenceStatus='conflicting_evidence';security.assessmentStatus=security.coveragePct===0?'unassessed':'partially_assessed';security.flags.push({id:'conflicting_mint_control_evidence',severity:'high',unresolved:true,detail:'Same-slot mint-control observations conflict. Disputed controls are unassessed; neither source supplies verified safety or adverse points for those criteria.'});}
 security.metrics={transferFee:ext?.transferFee,program:result?.tokenProgram,observedAt:ext?.observedAt||result?.observedAt,scope:security.scope,configuredFeePct:ext?.transferFee?.effectiveFee?.percentage};
 const sampled=same(concentration)&&fresh(concentration.sampledWalletObservation?.observedAt,now)&&concentration.sampledWalletObservation?.version===2&&concentration.sampledWalletObservation.atomicSubset===true&&Number.isSafeInteger(concentration.sampledWalletObservation.contextSlots?.mint)&&concentration.sampledWalletObservation.contextSlots.mint===concentration.sampledWalletObservation.contextSlots.sampledAccounts&&Number.isSafeInteger(concentration.sampledWalletObservation.eligibleWallets)&&concentration.sampledWalletObservation.eligibleWallets>=0&&concentration.sampledWalletObservation.eligibleWallets<=20?concentration.sampledWalletObservation:null;
 // Zero eligible balances retain account evidence, never distribution points.
 const sampleProof=sampled&&sampled.eligibleWallets>0&&raw(sampled.supplyRaw)&&BigInt(sampled.supplyRaw)>0n&&Array.isArray(sampled.wallets)&&sampled.wallets.length===sampled.eligibleWallets&&new Set(sampled.wallets.map(h=>h.wallet)).size===sampled.wallets.length&&sampled.wallets.every(h=>typeof h.wallet==='string'&&h.wallet.length>0&&raw(h.amountRaw))&&sampled.wallets.reduce((n,h)=>n+BigInt(h.amountRaw),0n)<=BigInt(sampled.supplyRaw)&&pct(sampled.wallets.reduce((n,h)=>n+BigInt(h.amountRaw),0n).toString(),sampled.supplyRaw)===sampled.observedSharePct&&pct(sampled.wallets.reduce((n,h)=>BigInt(h.amountRaw)>n?BigInt(h.amountRaw):n,0n).toString(),sampled.supplyRaw)===sampled.largestSharePct;
 const share=sampleProof?sampled.observedSharePct:null,largest=sampleProof?sampled.largestSharePct:null;
 const severityShare=sampleProof?share:null,severityLargest=sampleProof?largest:null;
 const distribution=(sampleProof)&&number(share)&&share<=100&&number(largest)&&largest<=100?70*Math.max(ramp(share,15,65),ramp(largest,2,20)):null;
 const boundedRelationships=bridge?.holderRelationships;
 const matchingSample=sampleProof&&boundedRelationships?.supplyRaw===sampled.supplyRaw&&Number.isSafeInteger(boundedRelationships.snapshotSlot)&&fresh(boundedRelationships.observedAt,now)&&Array.isArray(boundedRelationships.sampleWallets)&&boundedRelationships.sampleWallets.length===sampled.eligibleWallets&&boundedRelationships.sampleWallets.every(w=>typeof w?.wallet==='string')&&sampled.wallets&&JSON.stringify(boundedRelationships.sampleWallets.map(h=>h.wallet).sort())===JSON.stringify(sampled.wallets.map(h=>h.wallet).sort());
 const standalone=boundedRelationships?.version===2&&same(boundedRelationships)&&Number.isSafeInteger(boundedRelationships.snapshotSlot)&&fresh(boundedRelationships.observedAt,now)&&raw(boundedRelationships.supplyRaw)&&BigInt(boundedRelationships.supplyRaw)>0n&&Array.isArray(boundedRelationships.sampleWallets)&&boundedRelationships.sampleWallets.length>0&&boundedRelationships.sampleWallets.length<=20&&new Set(boundedRelationships.sampleWallets.map(h=>h.wallet)).size===boundedRelationships.sampleWallets.length&&boundedRelationships.sampleWallets.every(h=>typeof h?.wallet==='string'&&h.wallet.length>0&&raw(h.amountRaw))&&boundedRelationships.sampleWallets.reduce((n,h)=>n+BigInt(h.amountRaw),0n)<=BigInt(boundedRelationships.supplyRaw);
 const rel=same(boundedRelationships)&&boundedRelationships.version===2&&(matchingSample||standalone)?boundedRelationships:null;
 const relationshipSample=standalone?{wallets:boundedRelationships.sampleWallets,supplyRaw:boundedRelationships.supplyRaw}:matchingSample?sampled:null;
 const members=new Set(relationshipSample?.wallets.map(w=>w.wallet)||[]);
 const usableLinks=!!relationshipSample&&Array.isArray(rel?.relationships)&&rel.relationships.every(e=>e&&e.from!==e.to&&members.has(e.from)&&members.has(e.to))&&
  (rel.relationshipCount==null||rel.relationshipCount===rel.relationships.length);
 const connectedMembers=usableLinks?new Set(rel.relationships.flatMap(e=>[e.from,e.to])):null;
 const connected=connectedMembers?Number(relationshipSample.wallets.filter(h=>connectedMembers.has(h.wallet)).reduce((n,h)=>n+BigInt(h.amountRaw),0n)*1000000n/BigInt(relationshipSample.supplyRaw))/10000:null;
 const relationshipsComplete=!!(matchingSample&&usableLinks&&rel.historyComplete===true&&rel.snapshotSlot===sampled.contextSlots.sampledAccounts&&
  rel.sampleWallets.every(w=>sampled.wallets.some(s=>s.wallet===w.wallet&&s.amountRaw===w.amountRaw)));
 const holderMissing=[];
 if(!sampleProof||sampled.eligibleWallets!==20||sampled.rankingComplete!==true)holderMissing.push('Full eligible-wallet ranking is unverified.');
 if(!relationshipsComplete)holderMissing.push('Bounded relationship observations do not prove wallet independence or common ownership.');
 const distributionPart={...part('eligible_distribution_risk',70,distribution,!!sampleProof&&sampled?.eligibleWallets===20&&sampled?.rankingComplete===true),observedWeight:sampleProof&&distribution!==null?70*sampled.eligibleWallets/20:0};
 const holder=assessment('holder_intelligence',[distributionPart,part('material_relationship_exposure',30,connected===null?null:30*ramp(connected,0,20),relationshipsComplete)],[],holderMissing,{top20Pct:share,largestPct:largest,connectedExposurePct:connected,relationshipCount:rel?.relationshipCount??rel?.relationships?.length??null,snapshotSlot:sampled?.contextSlots?.sampledAccounts,snapshotObservedAt:sampled?.observedAt,distributionScope:sampled?.scope,eligibleObservedWallets:sampled?.eligibleWallets,rankingComplete:sampled?.rankingComplete===true,allocationClassification:sampled?.allocationClassification,candidateAccounts:sampled?.returnedAccounts,excludedAccounts:sampled?.excludedSampleAccounts,unresolvedAccounts:Number.isSafeInteger(sampled?.returnedAccounts)&&Number.isSafeInteger(sampled?.resolvedSampleAccounts)&&sampled.returnedAccounts>=sampled.resolvedSampleAccounts?sampled.returnedAccounts-sampled.resolvedSampleAccounts:null,sampleScope:'Eligible observed subset, not proof of independence; total mint supply denominator.',relationshipScope:rel?.coverageScope,relationshipSnapshotSlot:rel?.snapshotSlot,relationshipStatus:rel&&!usableLinks?'evidence_unavailable':rel?(rel.relationshipCount>0?'verified_material_relationships':bridge?.investigation?.execution?.failures?.length?'evidence_unavailable':'no_material_relationships_observed_in_bounded_scope'):bridge?.investigation?.status==='assessment_in_progress'?'investigation_in_progress':bridge?.investigation?.execution?.failures?.some(f=>f.producer==='holder_relationships')?'evidence_unavailable':'not_investigated',historyComplete:relationshipsComplete,commonOwnershipEstablished:false});
 holder.flags.push(...calibratedFlags({share:severityShare,largest:severityLargest}));
 const allocations=withVerifiedAllocationControls(sampled?.allocationClassification,bridge?.investigation?.materialAllocationEvidence,{mint,now,jupiterLockAllocations:bridge?.investigation?.jupiterLockAllocations||[],sampledSlot:sampled?.contextSlots?.sampledAccounts,sampledObservedAt:sampled?.observedAt});
 holder.metrics.allocationClassification=allocations;
 if(allocations?.version===1&&allocations.mint===mint){
  for(const row of allocations.allocations||[]){
   if(row.classification==='vesting_escrow'&&row.restrictedSharePct>=5)holder.flags.push({id:'scheduled_allocation_'+row.tokenAccount,severity:'contextual',detail:`${row.restrictedSharePct}% of observed supply is scheduled for release at ${new Date(Number(row.controlEvidence.releaseTime)*1000).toISOString()}. The observed contract disables local cancellation and transfer. Gross escrow share is ${row.sharePct}%; ${row.unclassifiedSharePct}% remains unclassified surplus. Local release restrictions are not a permanent-lock guarantee; internal administrative paths remain unassessed.`});
   const unknownShare=row.unclassifiedSharePct??row.sharePct;
   if(!row.eligible&&!row.infrastructureVerified&&row.classification!=='burn_account'&&unknownShare>=5)holder.flags.push({id:'unclassified_allocation_'+row.tokenAccount,severity:'high',unresolved:true,materialAllocation:unknownShare>=20,detail:`${unknownShare}% of observed supply is in a ${row.classification.replaceAll('_',' ')} (${row.wallet}). ${row.controlEvidence?.classification==='jupiter_lock_escrow'?'Economic control and current withdrawal availability remain unresolved despite verified protocol account controls':'Release conditions and economic control remain unresolved'} for this portion; the allocation is retained outside the eligible-wallet subtotal.`});
  }
 }
 if(connected!==null&&connected>=10)holder.flags.push({id:'connected_holder_exposure',severity:'high',detail:'Material observed transfer links involve holders of at least 10% of mint supply; common ownership is not established.'});
 const quoteCompatible=liq=>same(liq)&&liq.version===2&&liq.executableDepth?.verified===true&&fresh(liq.observedAt,now,'executable_quotes')&&liq.referenceQuotes?.length===3;
 // An identity-only sidecar cannot suppress independently compatible quote evidence.
 const l=[currentLiquidity,bridge?.liquidity?.currentScoringV2].find(quoteCompatible)||null;
 const ref=l?.referenceQuotes?.[2],small=l?.referenceQuotes?.[1];
 const impactLarge=canonicalQuote(ref).value,impactSmall=canonicalQuote(small).value;
 const depth=l?.referenceQuotes.some(q=>q.executable===false)?50:number(impactLarge)&&number(impactSmall)?50*Math.max(ramp(impactLarge,1,15),ramp(impactSmall,1,5)):null;
 const withdrawal=number(l?.withdrawal?.maxCurrentWithdrawalPct)&&l.withdrawal.maxCurrentWithdrawalPct<=100?l.withdrawal.maxCurrentWithdrawalPct:null;
 const ratio=number(l?.liquidityToMarketCapPct)?l.liquidityToMarketCapPct:null;
 const withdrawalVerified=withdrawal!==null&&l?.withdrawal?.actualRightsVerified===true&&l?.withdrawal?.currentRedemptionRulesVerified===true;
 const liquidity=assessment('liquidity_quality_safety',[part('exit_cost_and_depth',50,depth,depth!==null),part('current_lp_withdrawal_exposure',35,withdrawalVerified?35*ramp(withdrawal,1,20):null,withdrawalVerified),part('reserve_valuation_buffer',15,ratio===null?null:15*(1-ramp(ratio,2,20)),ratio!==null)],[...(l?.flags||[])],l?.limitations?[...l.limitations]:['Current protocol-specific liquidity calculation unavailable; reserve observations alone are insufficient.'],l?{provider:l.provider,quoteSource:l.protocol==='alchemy_executable_routes'?'Alchemy swap quote API':'Protocol calculation',routingService:l.protocol==='alchemy_executable_routes'?'Provider-selected route':'Direct assessed pool',routePoolAddresses:[...new Set((l.referenceQuotes||[]).flatMap(q=>q.routePoolAddresses||[]))],pool:l.pool,observedAt:l.observedAt,slot:l.slot,protocol:l.protocol,baseReserveRaw:l.baseReserveRaw,quoteReserveRaw:l.quoteReserveRaw,baseDecimals:l.baseDecimals,quotes:l.referenceQuotes,liquidityToFullyDilutedValuePct:ratio,maxCurrentWithdrawalPct:withdrawalVerified?withdrawal:null,lpHolders:l.withdrawal?.lpHolders,scope:l.valuationDefinition}:{});
 // Preserve independently dated, same-mint LP claims when an alternate supplies prices.
 // Do not add across pools or represent the upper bound as an exercisable right.
 const controls=same(currentLiquidity)&&Array.isArray(currentLiquidity.controlObservations)?currentLiquidity.controlObservations.slice(0,2):[];
 if(currentLiquidity?.controlOnly===true)controls.push(currentLiquidity);
 const claims=[];
 for(const entry of controls){
  const w=entry?.withdrawal,claim=w?.lpClaimOnlyMaxPct;
  if(!same(entry)||entry.protocol!=='raydium_cpmm'||entry.controlOnly!==true||entry.commitment!=='finalized'||
     !Number.isSafeInteger(entry.slot)||entry.slot<1||!fresh(entry.observedAt,now,'executable_quotes')||
     typeof entry.pool!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(entry.pool)||
     !number(claim)||claim>100||!raw(w.outstandingLpRaw)||!raw(w.protocolLpDenominatorRaw)||
     BigInt(w.protocolLpDenominatorRaw)===0n||BigInt(w.outstandingLpRaw)>BigInt(w.protocolLpDenominatorRaw)||
     Number(BigInt(w.outstandingLpRaw)*100000000n/BigInt(w.protocolLpDenominatorRaw))/1000000!==claim)continue;
  claims.push({pool:entry.pool,slot:entry.slot,observedAt:entry.observedAt,claim});
 }
 if(number(l?.withdrawal?.lpClaimOnlyMaxPct)&&l.withdrawal.lpClaimOnlyMaxPct<=100){
  liquidity.metrics.lpClaimUpperBoundPct=l.withdrawal.lpClaimOnlyMaxPct;
 }
 if(claims.length){
  liquidity.metrics.unpricedClaims=claims;
  const biggest=claims.reduce((a,b)=>a.claim>b.claim?a:b);
  if(biggest.claim>(liquidity.metrics.lpClaimUpperBoundPct??-1)){
   liquidity.metrics.lpClaimUpperBoundPct=biggest.claim;
   liquidity.metrics.lpClaimPool=biggest.pool;
  }
  liquidity.missing.push('An assessed pool has no supported price. Actual withdrawal rights and beneficial control remain unverified.');
  if(biggest.claim>20&&!liquidity.flags.some(f=>f.id==='outstanding_lp_withdrawal_upper_bound')){
   liquidity.flags.push({id:'outstanding_lp_withdrawal_upper_bound',severity:'high',unresolved:true,detail:'Outstanding LP claims represent up to '+biggest.claim+'% of reserves in pool '+biggest.pool+'. Actual withdrawal authority is unverified.'});
  }
 }
 // Registry identities remain inspectable even when executable quotes or
 // withdrawal controls are unavailable; they grant no liquidity risk/coverage.
 liquidity.metrics.identityMint=mint;liquidity.metrics.identityAsOf=now;
 liquidity.metrics.poolVaultIdentities=registry.accounts.map(r=>({...r,withdrawalConditionsVerified:false,beneficialOwnershipVerified:false}));
 if(l&&!withdrawalVerified)liquidity.missing.push('LP custody and actual withdrawal rights are unverified; a small outstanding claim is not proof of locking or control safety.');
 liquidity.flags.push(...calibratedFlags({quotes:l?.referenceQuotes||[]}).filter(f=>f.id.startsWith('reference_exit_')));
 holder.flags.push(...calibratedFlags({share:severityShare,quotes:l?.referenceQuotes||[]}).filter(f=>f.id==='concentration_liquidity_interaction'));
 const reported=same(reportedLiquidity)&&fresh(reportedLiquidity.observedAt,now,'pool_inventory')&&reportedLiquidity.status==='pools_reported'?reportedLiquidity:null;
 liquidity.metrics.reportedPoolCount=Number.isSafeInteger(reported?.poolCountReturned)?reported.poolCountReturned:null;
 liquidity.metrics.reportedLargestPoolSharePct=number(reported?.largestReportedPoolSharePct)&&reported.largestReportedPoolSharePct<=100?reported.largestReportedPoolSharePct:null;
 if(liquidity.metrics.reportedLargestPoolSharePct>80)liquidity.flags.push({id:'reported_pool_concentration',severity:'high',detail:'Provider-returned liquidity is concentrated in one reported pool. This is not an exhaustive on-chain pool inventory or proof of independent control.'});
 const historical=bridge?.liquidity?.lq09Observation;
 if(same(historical)&&historical.creatorRecipientMatchesHistoricalState===false)liquidity.flags.push({id:'historical_fee_recipient_mismatch',severity:'high',detail:'Historical creator fee recipient differs from historical pool creator. Authorization remains unresolved; this is not proof of liquidity withdrawal.'});
 const c=bridge?.creator,b=c?.behaviourV2;
 // The shared registry has compared immutable origin meaning across verified
 // producers. A quarantined conflict cannot be overridden by choosing whichever
 // current or retained attribution happens to be available to this scorer.
 const creatorOriginConflict=registry.conflicts.find(r=>r.reason==='conflicting_creator_origin_roles')||null;
 const currentAttribution=!creatorOriginConflict&&same(currentCreator)&&currentCreator.version===2&&currentCreator.attribution?.verified===true&&['transaction_local_protocol_creator','reviewed_persisted_attribution'].includes(currentCreator.attribution.verification)?currentCreator:null;
 const attributedCreator=creatorOriginConflict?null:same(creatorEvidence)&&creatorEvidence.status==='VERIFIED'&&creatorEvidence.independentlyReviewed===true?creatorEvidence.creator:currentAttribution?.creator||(same(c)&&c.attribution?.verified===true&&c.attribution.verification==='transaction_local_protocol_creator'?c.attribution.creator:null);
 const identity=!!attributedCreator&&(!b||same(b)&&b.version===2&&b.creator===attributedCreator);
 const walletCandidate=identity&&same(currentCreator)&&currentCreator.version===2&&currentCreator.creator===attributedCreator&&currentCreator.status==='verified_current_wallet'&&fresh(currentCreator.observedAt,now,'current_balances')?currentCreator:identity&&b?.currentWallet&&fresh(b.currentWallet.observedAt,now,'current_balances')?b.currentWallet:null;
 // A retained balance must still agree with the selected wallet. Account closure
 // and receipt totals are never substitutes for a wallet observation.
 const wallet=walletCandidate&&(!Object.hasOwn(walletCandidate,'creator')||walletCandidate.creator===attributedCreator)&&
  (!Object.hasOwn(walletCandidate,'mint')||walletCandidate.mint===mint)&&
  (!Object.hasOwn(walletCandidate,'status')||walletCandidate.status==='verified_current_wallet')?walletCandidate:null;
 const resultSupply=result?.supplyRaw||result?.rawSupply;
 const useMintResult=raw(resultSupply)&&(!raw(l?.mintSupplyRaw)||Number.isSafeInteger(result.contextSlot)&&result.contextSlot>=l.slot);
 const supply=useMintResult?resultSupply:l?.mintSupplyRaw,supplySlot=useMintResult?result.contextSlot:l?.slot;
 const currentPct=wallet&&raw(wallet.rawBalance)&&raw(supply)&&BigInt(wallet.rawBalance)<=BigInt(supply)?BigInt(supply)>0n?Number(BigInt(wallet.rawBalance))/Number(BigInt(supply))*100:null:null;
 // Producers retain some acquisition subtotals on behaviourV2, others inside ledger.
 // Merge only matching raw fields and leave conflicting data unassessed.
 const ledger=identity&&b?.ledger?{...b.ledger}:null;
 if(ledger)for(const field of ['directMintReceivedRaw','launchRaw','externalReceivedRaw','rewardReceivedRaw','ordinaryIncomingRaw','escrowDepositedRaw','protocolEscrowDepositedRaw','escrowWithdrawnRaw','protocolFeesPaidRaw','ordinaryOutgoingRaw','totalAcquiredRaw']){
  if(raw(b[field])&&ledger[field]===undefined)ledger[field]=b[field];
  else if(raw(b[field])&&b[field]!==ledger[field])ledger[field]=null;
 }
 const acquired=ledger?.purchasedRaw;
 const transferBaseline=ledger?pct(ledger.externalTransferredOutRaw,acquired):null,saleBaseline=ledger?pct(ledger.verifiedSoldRaw,acquired):null;
 // Reported against a fixed verified purchase baseline, not total lifetime acquisitions.
 const behaviorRisk=number(transferBaseline)&&number(saleBaseline)?40*Math.max(ramp(saleBaseline,0,50),0.25*ramp(transferBaseline,0,50)):null;
 // A bounded receipt page, even if arithmetically balanced, never grants complete coverage.
 const accounting=identity?projectCreatorHistoryAccounting(b?.creatorAccounting,mint,attributedCreator):null;
 const dispositionComplete=!!(behaviorRisk!==null&&ledger?.scoreEligible===true&&ledger.historyComplete===true&&ledger.attributionComplete===true&&
  ledger.status==='EVIDENCE_READY'&&b?.historyComplete===true&&accounting?.historyComplete&&accounting.openingBalanceRaw==='0'&&
  accounting.eventWindow?.slotBoundaryVerified===true&&accounting.eventWindow.excludedAfterClosingCount===0&&
  accounting.eventWindow.closingObservationSlot===wallet?.slot&&accounting.closingBalanceRaw===wallet?.rawBalance&&
  ledger.reconciledRemainingRaw===wallet?.rawBalance&&accounting.acceptedEventCount===ledger.acceptedCount&&
  raw(ledger.totalAcquiredRaw)&&raw(ledger.purchasedRaw)&&BigInt(ledger.purchasedRaw)<=BigInt(ledger.totalAcquiredRaw)&&
  raw(ledger.escrowWithdrawnRaw??'0')&&BigInt(ledger.totalAcquiredRaw)+BigInt(ledger.escrowWithdrawnRaw??'0')===BigInt(accounting.verifiedInflowsRaw)&&
  [ledger.verifiedSoldRaw,ledger.externalTransferredOutRaw,ledger.burnedRaw,ledger.protocolEscrowDepositedRaw??'0'].every(raw)&&
  BigInt(ledger.verifiedSoldRaw)+BigInt(ledger.externalTransferredOutRaw)+BigInt(ledger.burnedRaw)+BigInt(ledger.protocolEscrowDepositedRaw??'0')===BigInt(accounting.verifiedOutflowsRaw));
 const creator=assessment('creator_intelligence',[part('attributed_wallet_exposure',60,currentPct===null?null:60*ramp(currentPct,2,20),currentPct!==null),part('observed_market_and_transfer_disposals',40,behaviorRisk,dispositionComplete)],[],dispositionComplete?[]:identity?(b?.limitations||['Current creator identity is known; compatible historical behavior evidence is unavailable.']):['Verified creator attribution or compatible retained behavior evidence unavailable.'],{creator:identity?attributedCreator:null,currentWalletRaw:wallet?.rawBalance,currentWalletSlot:wallet?.slot,currentWalletObservedAt:wallet?.observedAt,currentWalletSharePct:currentPct,supplyObservationSlot:supplySlot,exposureAtomic:wallet?.slot===supplySlot,exposureScope:'Direct wallet balance / observed mint total supply; separate slots are not an atomic snapshot and linked wallets are not inferred.',purchaseBaselineRaw:acquired,burnedRaw:ledger?.burnedRaw,externalTransfersRaw:ledger?.externalTransferredOutRaw,verifiedSalesRaw:ledger?.verifiedSoldRaw,transferToPurchaseBaselinePct:transferBaseline,lifetimeSellingPct:null,processedSignatures:b?.processedHistoricalSignatures,investigationStopReason:b?.investigationStopReason,attributionReason:bridge?.investigation?.creator?.reason||currentCreator?.reason||currentCreator?.providerStatus,creatorInvestigation:bridge?.investigation?.creatorInvestigation,directMintReceivedRaw:ledger?.directMintReceivedRaw,launchRaw:ledger?.launchRaw,externalReceivedRaw:ledger?.ordinaryIncomingRaw??ledger?.externalReceivedRaw,rewardReceivedRaw:ledger?.rewardReceivedRaw,escrowDepositedRaw:ledger?.escrowDepositedRaw,protocolEscrowDepositedRaw:ledger?.protocolEscrowDepositedRaw,protocolFeesPaidRaw:ledger?.protocolFeesPaidRaw,ordinaryOutgoingRaw:ledger?.ordinaryOutgoingRaw,totalAcquiredRaw:ledger?.totalAcquiredRaw,verifiedEventCount:ledger?.acceptedCount,historicalLatestEventAt:b?.historicalLatestEventAt,historicalWindowStart:b?.historicalWindowStart,historicalAccounting:accounting,verifiedFundingWindows:verifiedEscrowFundingWindows(bridge?.investigation?.verifiedEscrowFundingWindows,{mint,creator:attributedCreator}),linkedRestrictedAllocations:allocations?.allocations?.filter(row=>row.classification==='vesting_escrow'&&row.controlEvidence?.sender===attributedCreator).map(row=>({tokenAccount:row.tokenAccount,restrictedAmountRaw:row.restrictedAmountRaw,restrictedSharePct:row.restrictedSharePct,unclassifiedAmountRaw:row.unclassifiedAmountRaw,controlEvidence:row.controlEvidence})),historyComplete:dispositionComplete});
 if(creatorOriginConflict){
  creator.metrics.sharedCreatorOriginConflict=creatorOriginConflict;
  const receiptMismatch=workerEvidence?.mint===mint&&workerEvidence?.version==='1.1'&&workerEvidence.investigation?.mint===mint&&workerEvidence.investigation.creator?.reason==='conflicting_full_receipt_variants';
  if(receiptMismatch){
   creator.flags.push({id:'creator_receipt_mismatch',severity:'high',unresolved:true,detail:'Different versions of the same transaction records were found. These differences alone do not establish competing creator identities or fraud.'});
   creator.missing.push('Creator identity and transaction history remain unverified until the records can be reconciled.');
  }else{
  creator.flags.push({id:'conflicting_creator_origin_evidence',severity:'high',unresolved:true,detail:'Verified origin evidence conflicts. Creator identity, wallet exposure and historical disposition are unassessed until the conflicting attribution is reconciled.'});
  creator.missing.push('Conflicting immutable creator-origin evidence prevents selecting a score-eligible creator. The original observations remain retained for reconciliation.');
  }
 }
 if(wallet&&raw(wallet.rawBalance)&&BigInt(wallet.rawBalance)>0n&&(!raw(ledger?.totalAcquiredRaw)||BigInt(ledger.totalAcquiredRaw)===0n)&&(!raw(ledger?.purchasedRaw)||BigInt(ledger.purchasedRaw)===0n))creator.flags.push({id:'creator_acquisition_unresolved',severity:'high',detail:'The attributed creator wallet currently holds tokens, but their acquisition history has not been established in the assessed history. No purchase or initial allocation is inferred.'});
 if(number(transferBaseline)&&transferBaseline>=20)creator.flags.push({id:'creator_material_external_transfers',severity:'high',detail:'Verified external token transfers reach at least 20% of the fixed verified purchase baseline. They are not classified as sales; recipient ownership and later disposal remain unresolved.'});
 if(number(saleBaseline)&&saleBaseline>=20)creator.flags.push({id:'creator_verified_disposals',severity:'high',detail:'Verified market sales reach at least 20% of the fixed verified purchase baseline; this is not a lifetime selling percentage.'});
 // Standalone protocol escrow deposits explain a historical destination. The
 // aggregate escrow subtotal also contains external transfers already counted.
 const protocolDeposits=raw(ledger?.protocolEscrowDepositedRaw)?BigInt(ledger.protocolEscrowDepositedRaw):0n;
 const protocolWithdrawals=raw(ledger?.escrowWithdrawnRaw)?BigInt(ledger.escrowWithdrawnRaw):0n;
 // A deposit later returned to the actor cannot explain a subsequent missing
 // wallet balance. This is historical flow accounting, never a current lock claim.
 const knownProtocolEscrow=protocolDeposits>protocolWithdrawals?protocolDeposits-protocolWithdrawals:0n;
 if(raw(acquired)&&raw(supply)&&BigInt(supply)>0n&&BigInt(acquired)*100n>=BigInt(supply)&&wallet&&raw(wallet.rawBalance)&&BigInt(wallet.rawBalance)*100n<BigInt(acquired)&&raw(ledger?.verifiedSoldRaw)&&raw(ledger?.burnedRaw)&&raw(ledger?.externalTransferredOutRaw)&&(BigInt(ledger.verifiedSoldRaw)+BigInt(ledger.burnedRaw)+BigInt(ledger.externalTransferredOutRaw)+knownProtocolEscrow)*100n<BigInt(acquired)*99n){
  creator.flags.push({id:'creator_disposition_unresolved',severity:'high',detail:'Material creator token disposition remains unexplained within the assessed transaction history. Verified purchases and negligible current direct holdings require targeted review; this is not proof of a sale.'});
 }
 // Historical flows alone establish neither current material exposure nor risk severity.
 const historicalVesting=creatorOriginConflict?[]:historicalJupiterLockAllocations(bridge?.investigation,mint,attributedCreator||null,now);
 creator.metrics.historicalJupiterLockAllocations=historicalVesting;
 // Apply the existing5%unresolved-allocation and20%prominence policy only to
 // one freshly verified current account/supply pair. Historical deposits are
 // not current balances, and distinct observations are never added together.
 const currentVesting=historicalVesting.filter(r=>r.currentStateVerified&&r.remainingBalanceVerified&&raw(r.currentObservation?.amountRaw)&&raw(r.currentObservation?.supplyRaw)&&BigInt(r.currentObservation.supplyRaw)>0n);
 const materialVesting=currentVesting.filter(r=>BigInt(r.currentObservation.amountRaw)*100n>=BigInt(r.currentObservation.supplyRaw)*5n);
 const prominentVesting=materialVesting.some(r=>BigInt(r.currentObservation.amountRaw)*100n>=BigInt(r.currentObservation.supplyRaw)*20n);
 if(historicalVesting.length)creator.flags.push({id:'historical_jupiter_lock_allocations',severity:materialVesting.length?'high':'contextual',unresolved:true,materialAllocation:prominentVesting,historicalAllocation:!materialVesting.length,detail:`${historicalVesting.length} historical Jupiter Lock allocation${historicalVesting.length===1?'':'s'} verified. ${currentVesting.length} current escrow account observation${currentVesting.length===1?'':'s'} verified. ${materialVesting.length?'At least one verified current account holds 5% or more of its observed supply; release conditions, beneficial control and transferability require separate assessment.':'Material current exposure is not established from these historical flows.'} Historical deposits and claims are not added to current exposure; beneficial ownership and permanent locking are not inferred.`});
 const scores={token_security:security,holder_intelligence:holder,liquidity_quality_safety:liquidity,creator_intelligence:creator};
 // Fixed overall weights; never renormalize to available evidence.
 const values=Object.values(scores),{coveragePct,riskScore}=aggregateRisk(scores);
 const flags=values.flatMap(a=>a.flags.map(f=>({...f,attribute:a.attribute}))).sort((a,b)=>({critical:0,high:1,information:2}[a.severity]??3)-({critical:0,high:1,information:2}[b.severity]??3));
 const reliable=security.calibrated===true&&!flags.some(f=>f.unresolved===true)&&coveragePct>=80&&values.every(a=>a.coveragePct>=50)&&liquidity.coveragePct===100&&security.coveragePct===100;
 security.metrics.sharedMintControlConflict=controlConflict||null;
 holder.metrics.sharedMintControlConflict=applicableMintControlConflict(controlConflict,{mint,slot:sampled?.contextSlots?.sampledAccounts,observedAt:sampled?.observedAt,now});
 liquidity.metrics.sharedMintControlConflict=applicableMintControlConflict(controlConflict,{mint,slot:l?.slot??currentLiquidity?.slot??liquidity.metrics.poolVaultIdentities[0]?.slot,observedAt:l?.observedAt??currentLiquidity?.observedAt??liquidity.metrics.poolVaultIdentities[0]?.observedAt,now});
 creator.metrics.sharedMintControlConflict=applicableMintControlConflict(controlConflict,{mint,slot:currentCreator?.slot,observedAt:currentCreator?.observedAt,now});
 security.metrics.sharedMintControls=registry.security;
 holder.metrics.sharedMintControls=applicableMintControls(registry.security,{mint,slot:sampled?.contextSlots?.sampledAccounts,observedAt:sampled?.observedAt,now});
 liquidity.metrics.sharedMintControls=applicableMintControls(registry.security,{mint,slot:l?.slot??currentLiquidity?.slot??liquidity.metrics.poolVaultIdentities[0]?.slot,observedAt:l?.observedAt??currentLiquidity?.observedAt??liquidity.metrics.poolVaultIdentities[0]?.observedAt,now});
 creator.metrics.sharedMintControls=applicableMintControls(registry.security,{mint,slot:currentCreator?.slot,observedAt:currentCreator?.observedAt,now});
 return {version:'2.0',sharedEvidenceRegistry:registry,methodologyVersion:RISK_METHODOLOGY_VERSION,weights:RISK_WEIGHTS,maturity:tokenMaturity({mint,attribution:creatorOriginConflict?null:currentAttribution?.attribution||c?.attribution,now}),criticalRisk:flags.some(f=>f.severity==='critical'),mint,scores,riskScore,coveragePct,flags,status:reliable?'bounded_assessment':'limited_assessment',complete:reliable&&values.every(a=>a.coveragePct===100&&a.components.every(p=>p.complete===true)),riskDirection:'Higher means more observed risk. Missing evidence is not evidence of safety.',unresolved:values.flatMap(a=>a.missing.map(detail=>({attribute:a.attribute,detail}))),calibration:'Control-policy and protocol-math validation; product calibration is reported separately.'};
}
