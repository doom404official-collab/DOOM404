import {formatMetric} from './evidenceHudPresentation.mjs';
import {RISK_WEIGHTS} from './riskMethodology.mjs';
export const attributeNames={token_security:'Token Security',holder_intelligence:'Holder Intelligence',liquidity_quality_safety:'Liquidity & Safety',creator_intelligence:'Creator Intelligence'};
export function riskContributions(scores){const rows=Object.entries(RISK_WEIGHTS).map(([id,weight])=>({id,name:attributeNames[id],weighted:(Number.isFinite(scores[id]?.riskScore)?scores[id].riskScore:0)*weight}));const total=rows.reduce((n,r)=>n+r.weighted,0);return rows.map(r=>({...r,percentage:total>0?r.weighted/total*100:0})).sort((a,b)=>b.weighted-a.weighted);}
export function tokenInsights(assessment){
 const s=assessment.scores,h=s.holder_intelligence.metrics,l=s.liquidity_quality_safety.metrics,c=s.creator_intelligence.metrics;
 const rows=[],seen=new Set(),flags=assessment.flags||[];
 const add=(topic,name,detail)=>{
  if(!seen.has(topic)&&detail){seen.add(topic);rows.push({topic,name,detail})}
 };
 const concentration=()=>{
  if(!Number.isFinite(h.top20Pct)||!(h.eligibleObservedWallets>0))return;
  const largest=Number.isFinite(h.largestPct)?' The largest holds '+formatMetric(h.largestPct,'%')+'.':'';
  add('holders','Holder concentration',h.eligibleObservedWallets+' assessed authorities hold '+formatMetric(h.top20Pct,'%')+' of mint supply.'+largest+' Check custody before inferring shared control. Circulating supply is unverified.');
 };
 for(const f of flags){
  if(f.severity!=='critical'&&f.id!=='creator_disposition_unresolved')continue;
  if(f.id.startsWith('reference_exit_'))add('depth','Exit cost',f.detail+' Compare the other assessed sizes in Liquidity & Safety.');
  else if(['high_holder_concentration','largest_holder_concentration'].includes(f.id))concentration();
  else add(f.id,f.unresolved?'Unresolved evidence':'Critical finding',f.detail);
 }
 const lp=flags.find(f=>f.id==='outstanding_lp_withdrawal_upper_bound');
 if(lp){
  const n=l.lpClaimUpperBoundPct;
  add('lp','LP withdrawal exposure',Number.isFinite(n)?'Outstanding LP claims cover up to '+formatMetric(n,'%')+' of assessed reserves. Verify locks and redemption authority. Actual control is unknown.':lp.detail);
 }
 for(const f of flags.filter(f=>f.severity==='high'&&!f.unresolved)){
  if(f.id.startsWith('reference_exit_'))add('depth','Exit cost',f.detail);
  else if(['high_holder_concentration','largest_holder_concentration'].includes(f.id))concentration();
  else if(f.id!=='outstanding_lp_withdrawal_upper_bound'&&f.id!=='concentration_liquidity_interaction')add(f.id,'Observed risk',f.detail);
 }
 concentration();
 if(Number.isFinite(c.currentWalletSharePct))add('creator','Creator holdings','The attributed wallet directly holds '+formatMetric(c.currentWalletSharePct,'%')+' of mint supply. Other wallets require separate evidence.');
 else if(s.creator_intelligence.coveragePct===0)add('creator','Creator evidence missing','Verify attribution and transaction history before drawing conclusions about creator activity.');
 if(!l.quotes?.length)add('depth','Exit cost unavailable','Check whether the quoted asset and pool type are supported. A vault balance alone cannot establish exit costs.');
 if(s.token_security.calibrated!==true)add('security','Incomplete security evidence','Review unverified mint controls before interpreting the observed score.');
 return rows.slice(0,3);
}
