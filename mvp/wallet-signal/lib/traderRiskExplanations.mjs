import {canonicalQuote,findingPresentation} from './riskCalibrationV1.mjs';
/** Presentation only: no scores, thresholds, coverage or provider access. */
import {RISK_WEIGHTS} from './riskMethodology.mjs';
import {formatMetric as fmt,holderSampleLabel,exitQuoteValue} from './evidenceHudPresentation.mjs';
const S='token_security',H='holder_intelligence',L='liquidity_quality_safety',C='creator_intelligence';
export const criterionExplanations={
 supply_dilution:[S,'Active mint authority','Additional token issuance could dilute existing holders.'],
 holder_asset_seizure:[S,'Token seizure controls','An authorized delegate could move or burn affected holders’ tokens without approval.'],
 transfer_and_fee_friction:[S,'Transfer controls and fees','Restrictions could prevent transfers or sales; applicable fees could reduce value received.'],
 eligible_distribution_risk:[H,'Holder concentration','A sale of these concentrated tokens could create significant price pressure. Unrestricted transferability, economic ownership and actual selling have not been established.',m=>`${holderSampleLabel(m.eligibleObservedWallets,m.rankingComplete)} hold ${fmt(m.top20Pct,'%')} of supply; the largest observed wallet holds ${fmt(m.largestPct,'%')}.`],
 material_relationship_exposure:[H,'Connected wallet exposure','Linked holders selling could increase selling pressure. Common ownership or coordination is not established.',m=>`Observed transaction links involve holders of ${fmt(m.connectedExposurePct,'%')} of supply.`],
 exit_cost_and_depth:[L,'Trading exit costs','Larger sell orders may receive less value than expected because they consume available liquidity and incur applicable fees where assessed.',m=>quoteSummary(m.quotes)],
 current_lp_withdrawal_exposure:[L,'Liquidity withdrawal exposure','Exercising available withdrawal rights could reduce liquidity and make selling more costly.',m=>`Current assessed LP withdrawal exposure: ${fmt(m.maxCurrentWithdrawalPct,'%')} of reserves.`],
 reserve_valuation_buffer:[L,'Liquidity backing','Limited liquidity relative to token valuation could make larger exits more sensitive to selling pressure.',m=>`Pool liquidity is ${fmt(m.liquidityToFullyDilutedValuePct,'%')} of fully diluted token value.`],
 attributed_wallet_exposure:[C,'Creator holdings','If the creator sells these tokens, selling pressure could affect other holders.',m=>`The attributed creator’s direct wallet holds ${fmt(m.currentWalletSharePct,'%')} of observed supply. Linked wallets are not inferred.`],
 observed_market_and_transfer_disposals:[C,'Creator sales and transfers','Verified sales represent observed selling activity. Transferred tokens could create future selling pressure; transfers alone do not establish sales.',m=>`External transfers equal ${fmt(m.transferToPurchaseBaselinePct,'%')} of the creator’s verified purchases. ${m.verifiedSalesRaw==='0'?'No matching sales were recovered in the assessed history.':`Recovered sales equal ${purchasePct(m.verifiedSalesRaw,m.purchaseBaselineRaw)} of that purchase baseline.`}`]
};
// attribute, title, impact, contributing criterion, unresolved evidence
export const findingExplanations={
 mint_authority_active:[S,'Active mint authority',criterionExplanations.supply_dilution[2],'supply_dilution'],
 freeze_authority_active:[S,'Active freeze authority','Authorized freezing could prevent affected holders from transferring or selling tokens.','transfer_and_fee_friction'],
 permanent_delegate:[S,'Token seizure control',criterionExplanations.holder_asset_seizure[2],'holder_asset_seizure'],
 transfer_restrictions:[S,'Transfer restrictions','Observed controls could restrict affected holders’ ability to transfer or sell.','transfer_and_fee_friction'],
 mutable_transfer_fee:[S,'Transfer fees can change','An authorized fee increase could reduce value received on future transfers or sales.','transfer_and_fee_friction'],
 transfer_fee:[S,'Configured transfer fee','Applicable fees could reduce value received; amount-dependent caps may apply.','transfer_and_fee_friction'],
 unsupported_extensions:[S,'Unsupported token extensions','Unassessed controls could affect holders; their practical effect remains unresolved.',null,true],
 unverified_extensions:[S,'Token controls unresolved','The scanner cannot establish whether unassessed controls could affect transfers or sales.',null,true],
 unsupported_program:[S,'Token program unassessed','The scanner cannot establish how unsupported program controls could affect holders.',null,true],
 high_holder_concentration:[H,'Holder concentration',criterionExplanations.eligible_distribution_risk[2],'eligible_distribution_risk'],
 connected_holder_exposure:[H,'Connected wallet exposure',criterionExplanations.material_relationship_exposure[2],'material_relationship_exposure'],
 reported_pool_concentration:[L,'Liquidity concentrated in one reported pool','Dependence on one pool could make trading more difficult if its liquidity decreases.'],
 outstanding_lp_withdrawal_upper_bound:[L,'LP withdrawal claim upper bound','If outstanding claims are exercisable, withdrawals could reduce liquidity; locks and actual rights remain unresolved.',null,true],
 material_lp_withdrawal_exposure:[L,'Liquidity withdrawal exposure',criterionExplanations.current_lp_withdrawal_exposure[2],'current_lp_withdrawal_exposure'],
 external_vault_delegate:[L,'External reserve spending control','An authorized delegate could spend affected reserves, potentially reducing liquidity.'],
 protocol_admin_controls:[L,'Protocol administrator controls','Depending on the verified settings changed, trading or access to liquidity could be affected.'],
 selling_disabled:[L,'Protocol selling unavailable','Affected traders may be unable to sell through this protocol under the observed state.','exit_cost_and_depth'],
 withdrawals_disabled:[L,'Protocol withdrawals disabled','Liquidity providers may be unable to withdraw through this protocol under the observed state.'],
 reference_exit_unavailable:[L,'Reference sale unavailable','The stated sale cannot be quoted as executable under the assessed state; this does not establish that all trading routes are unavailable.','exit_cost_and_depth',true],
 severe_reference_exit_cost:[L,'Severe reference exit cost',criterionExplanations.exit_cost_and_depth[2],'exit_cost_and_depth'],
 route_lp_controls_unassessed:[L,'Route liquidity controls unresolved','Quoted routes do not establish whether liquidity could be withdrawn.',null,true],
 historical_fee_recipient_mismatch:[C,'Unresolved fee-recipient authorization','No direct effect on selling, pool reserves or executable liquidity has been established.',null,true],
 creator_material_external_transfers:[C,'Creator external transfers','Transferred tokens could create future selling pressure. Transfers alone do not establish sales.','observed_market_and_transfer_disposals'],
 creator_verified_disposals:[C,'Verified creator sales','Observed creator selling may contribute to selling pressure; further selling is not established.','observed_market_and_transfer_disposals'],
 creator_receipt_mismatch:[C,'Creator records could not be reconciled','Creator holdings and sales cannot be reliably attributed. No creator was selected.',null,true],
 conflicting_creator_origin_evidence:[C,'Creator attribution conflict','Conflicting verified origin evidence prevents a reliable creator exposure or selling assessment; no creator is selected until the conflict is reconciled.',null,true],
 creator_acquisition_unresolved:[C,'Creator acquisition history unresolved','Unestablished acquisition history limits the assessment of current creator token exposure.',null,true],
 historical_jupiter_lock_allocations:[C,'Vesting allocation evidence','Historical flows do not establish current exposure. Current account controls are shown only when verified; beneficial ownership, transferability and permanent locking require separate evidence.',null,true],
 creator_disposition_unresolved:[C,'Creator token disposition unresolved','The scanner cannot establish where a material quantity of acquired tokens went, leaving potential selling exposure unresolved.',null,true]
};
function purchasePct(raw,baseline){try{return typeof raw==='string'&&/^\d+$/.test(raw)&&typeof baseline==='string'&&/^\d+$/.test(baseline)&&BigInt(baseline)>0n?fmt(Number(BigInt(raw)*1000000n/BigInt(baseline))/10000,'%'):'not assessed';}catch{return 'not assessed';}}
export function quoteSummary(quotes=[]){return [1,10,100].map(size=>{const q=quotes.find(q=>Number(q.referenceNotional)===size),label=`${size} ${q?.quoteSymbol||'SOL'}-equivalent sale`;if(!q)return `${label}: quote unavailable.`;if(q.executable===false)return `${label}: unavailable under the assessed state (${canonicalQuote(q).basis}).`;const value=exitQuoteValue(q);if(value===null)return `${label}: estimate unavailable.`;if(canonicalQuote(q).feeVerified)return `${label}: estimated exit cost ${fmt(value,'%')}, including applicable protocol fees.`;return `${label}: ${fmt(value,'%')} ${canonicalQuote(q).basis==='quote recovery shortfall'?'quoted recovery shortfall':'provider-reported price impact'}; fee coverage unverified.`;}).join(' ');}
const points=c=>typeof c?.riskPoints==='number'&&Number.isFinite(c.riskPoints)?c.riskPoints:0;
export function traderFindings(assessment,selected){const scores=assessment.scores,all=[],seen=new Map();
 for(const [attribute,a] of [...Object.entries(scores),[null,{flags:assessment.flags||[]}]])for(const f of a.flags||[]){if(f.severity==='information')continue;const def=findingExplanations[f.id]||(f.id.startsWith('scheduled_allocation_')?[H,'Scheduled allocation release','When the scheduled tokens become available, a substantial sale could add price pressure. Current contract restrictions do not certify protection from future program changes.']:null)||(f.id.startsWith('unclassified_allocation_')?[H,'Material allocation control unresolved','If these tokens become available for sale, they could create substantial selling pressure. Release conditions have not been verified.',null,true]:null)||(f.id==='largest_holder_concentration'?[H,'Largest holder concentration',criterionExplanations.eligible_distribution_risk[2],'eligible_distribution_risk']:f.id.startsWith('reference_exit_')&&f.id!=='reference_exit_unavailable'?[L,'Reference sale: '+f.quoteSize+' SOL',criterionExplanations.exit_cost_and_depth[2],'exit_cost_and_depth']:f.id==='concentration_liquidity_interaction'?[H,'Concentrated holders and limited exit depth','Large holder sales could amplify price declines. No coordinated selling is established.']:null),mapped=def?.[0]||f.attribute||attribute||'liquidity_quality_safety',old=seen.get(f.id);if(old&&(old.severity==='critical'||f.severity!=='critical'))continue;const m=scores[mapped]?.metrics||{},criterion=def?.[3],c=scores[mapped]?.components?.find(c=>c.id===criterion);
 const evidence=['high_holder_concentration','connected_holder_exposure'].includes(f.id)?criterionExplanations[criterion][3](m):f.id==='reported_pool_concentration'?`${fmt(m.reportedLargestPoolSharePct,'%')} of provider-reported liquidity is in the largest returned pool; the inventory may be incomplete.`:f.id==='protocol_admin_controls'?'The protocol administrator retains the ability to change certain operating settings.':f.id==='severe_reference_exit_cost'?'The assessed reference sale has a severe estimated exit cost.':['creator_material_external_transfers','creator_verified_disposals'].includes(f.id)?criterionExplanations.observed_market_and_transfer_disposals[3](m):f.detail;
 const feeSeverity=f.id==='transfer_fee'&&Number.isFinite(m.configuredFeePct)?m.configuredFeePct<=1?'low':m.configuredFeePct<=3?'moderate':m.configuredFeePct<=5?'elevated':'high':f.severity;
 seen.set(f.id,{...f,severity:feeSeverity,technicalEvidence:f.detail,attribute:mapped,title:def?.[1]||f.id.replaceAll('_',' '),evidence,impact:def?.[2]||'The practical consequence is not established by this observation.',criterion,contribution:points(c),unresolved:!!def?.[4]&&!(f.id==='reference_exit_unavailable'&&f.severity==='critical'),supportingOnly:f.id==='historical_fee_recipient_mismatch',category:def?.[4]&&!(f.id==='reference_exit_unavailable'&&f.severity==='critical')?'Unresolved evidence':f.severity==='critical'?'Critical risk':f.severity==='high'&&(points(c)>0||f.id==='concentration_liquidity_interaction')?'High risk':points(c)>0?'Observed risk factor':'Unscored contextual observation'});}
 for(const [attribute,a] of Object.entries(scores))for(const c of a.components||[]){if(points(c)<=0)continue;const def=criterionExplanations[c.id];if([...seen.values()].some(f=>f.attribute===attribute&&f.criterion===c.id))continue;all.push({id:'criterion_'+c.id,attribute,criterion:c.id,title:def?.[1]||c.id.replaceAll('_',' '),evidence:c.id==='exit_cost_and_depth'?'Estimates vary by position size under the assessed conditions.':(def?.[3]?def[3](a.metrics||{}):'Observed privileged token controls contribute to this criterion.'),impact:def?.[2]||'The practical consequence requires supporting evidence review.',contribution:points(c),severity:c.id==='exit_cost_and_depth'?(a.metrics?.quotes||[]).map(q=>canonicalQuote(q)).filter(q=>q.value!==null).sort((a,b)=>b.value-a.value)[0]?.severity||'observed':'observed',category:'Observed risk factor'});}
 const mutable=seen.get('mutable_transfer_fee'),configured=seen.get('transfer_fee');if(mutable&&configured){mutable.title='Transfer fee controls';mutable.evidence=[configured.evidence,mutable.evidence].join(' ');mutable.technicalEvidence=[configured.technicalEvidence,mutable.technicalEvidence].join(' ');seen.delete('transfer_fee');}
 const concentration=seen.get('high_holder_concentration'),largest=seen.get('largest_holder_concentration');
 if(concentration&&largest){
  concentration.title=['critical','high'].includes(concentration.severity)||['critical','high'].includes(largest.severity)?'Extreme holder concentration':'Holder concentration';
  if(findingPresentation(largest).rank<findingPresentation(concentration).rank)concentration.severity=largest.severity;
  concentration.category=concentration.severity==='critical'?'Critical risk':concentration.severity==='high'?'High risk':concentration.category;
  concentration.indicators=[{id:concentration.id,evidence:concentration.technicalEvidence},{id:largest.id,evidence:largest.technicalEvidence}];
  concentration.technicalEvidence=concentration.indicators.map(x=>x.evidence).join(' ');
  seen.delete('largest_holder_concentration');
 }
 const allocation=unresolvedAllocationExposure(scores[H]?.metrics?.allocationClassification);
 if(allocation&&allocation.sharePct>=5){
  for(const id of seen.keys())if(id.startsWith('unclassified_allocation_'))seen.delete(id);
  seen.set('material_unresolved_allocations',{id:'material_unresolved_allocations',attribute:H,title:'Material allocation controls unverified',severity:'high',unresolved:true,materialAllocation:allocation.sharePct>=20,category:'Unresolved evidence',contribution:0,evidence:`Approximately ${fmt(allocation.sharePct,'%')} of observed supply is held in ${allocation.accounts} distinct assessed token accounts whose release conditions have not been established.`,impact:'Release or withdrawal restrictions and economic control remain unresolved. These balances are not established as freely sellable.',technicalEvidence:JSON.stringify(allocation),allocation});
 }
 const liquidity=scores[L]?.metrics||{},worst=(liquidity.quotes||[]).map(q=>({...canonicalQuote(q),size:q.referenceNotional})).filter(q=>q.value!==null).sort((a,b)=>b.value-a.value)[0];
 const pool=seen.get('reported_pool_concentration');
 if(pool&&worst?.value>=10&&!(Number.isFinite(liquidity.maxCurrentWithdrawalPct))){pool.evidence+=` The ${worst.size} SOL-equivalent reference sale has ${fmt(worst.value,'%')} ${worst.feeVerified?'estimated selling cost':'estimated selling shortfall'}. Withdrawal rights remain unresolved.`;pool.impact='Dependence on this reported pool and costly larger exits could amplify the impact of reduced liquidity. Current withdrawal authority and actual withdrawal capability have not been established.';}
 all.push(...seen.values());for(const f of all)f.sharedCriterion=!!f.criterion&&all.filter(x=>x.attribute===f.attribute&&x.criterion===f.criterion).length>1;return all.filter(f=>!selected||selected==='overall'||f.attribute===selected).sort((a,b)=>findingPresentation(a).rank-findingPresentation(b).rank||(b.contribution*(selected==='overall'||!selected?RISK_WEIGHTS[b.attribute]||0:1))-(a.contribution*(selected==='overall'||!selected?RISK_WEIGHTS[a.attribute]||0:1))||a.id.localeCompare(b.id));}

export function findingCounts(findings=[]){const unique=[...new Map(findings.map(f=>[f.attribute+':'+f.id,f])).values()];return {critical:unique.filter(f=>!f.unresolved&&f.severity==='critical').length,observed:unique.filter(f=>!f.unresolved&&f.severity!=='critical'&&['Observed risk factor','High risk'].includes(f.category)).length,unresolved:unique.filter(f=>f.unresolved).length,contextual:unique.filter(f=>!f.unresolved&&f.category==='Unscored contextual observation').length};}
export function compactExitQuotes(quotes=[]){return [1,10,100].map(size=>{const q=quotes.find(q=>Number(q.referenceNotional)===size),c=canonicalQuote(q);return {size,symbol:q?.quoteSymbol||'SOL',cost:c.value,label:c.label,basis:c.basis,feeVerified:c.feeVerified,proceeds:c.proceeds,severity:c.severity,metricLabel:c.feeVerified?'Estimated selling cost':c.value===null?'Unavailable':'Estimated selling shortfall · Fees not fully verified'};});}

/** Sum distinct mint-bound token balances using one raw supply denominator.
 * Never add owner authority balances or rounded percentages. Conflicts fail closed. */
export function unresolvedAllocationExposure(classification){
 const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x);
 if(classification?.version!==1||!classification.mint||!uint(classification.supplyRaw)||BigInt(classification.supplyRaw)===0n||!Array.isArray(classification.allocations))return null;
 const seen=new Map();let sum=0n;
 for(const r of classification.allocations){
  if(!r?.tokenAccount||!uint(r.amountRaw)||BigInt(r.amountRaw)>BigInt(classification.supplyRaw)||r.mint&&r.mint!==classification.mint||r.supplyRaw&&r.supplyRaw!==classification.supplyRaw)return null;
  const prior=seen.get(r.tokenAccount);if(prior){if(['amountRaw','classification','wallet','eligible','infrastructureVerified','releaseConditionsVerified','unclassifiedAmountRaw'].some(k=>prior[k]!==r[k]))return null;continue;}seen.set(r.tokenAccount,r);
  sum+=BigInt(r.amountRaw);
 }
 if(sum>BigInt(classification.supplyRaw))return null;
 const rows=[...seen.values()].filter(r=>!r.eligible&&!r.infrastructureVerified&&r.classification!=='burn_account'&&!(r.releaseConditionsVerified===true&&!uint(r.unclassifiedAmountRaw)));
 let amount=0n;for(const r of rows){const n=r.unclassifiedAmountRaw??r.amountRaw;if(!uint(n)||BigInt(n)>BigInt(r.amountRaw))return null;amount+=BigInt(n);}
 return {mint:classification.mint,supplyRaw:classification.supplyRaw,amountRaw:amount.toString(),sharePct:Number(amount*1000000n/BigInt(classification.supplyRaw))/10000,accounts:rows.filter(r=>BigInt(r.unclassifiedAmountRaw??r.amountRaw)>0n).length,tokenAccounts:rows.map(r=>r.tokenAccount)};
}
