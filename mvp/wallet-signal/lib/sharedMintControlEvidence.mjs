import {validSecurityConfiguration} from './securityConfigurationV2.mjs';
import {normalizeMintAuthority} from './mintAuthorityEvidence.mjs';
import {resolveEpochFee,consistentEpochContext} from './tokenTransferFeeEvidence.mjs';
const PROGRAMS={'spl-token':'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','spl-token-2022':'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'};
const fresh=(at,now)=>Number.isFinite(Date.parse(at))&&Date.parse(at)<=now&&now-Date.parse(at)<60000;
const stable=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const same=(a,b)=>stable(a)===stable(b);
export const SHARED_MINT_CONTROL_DECODER='shared-mint-controls-v1';
/** Current control evidence only. Immutable historical roles and transaction
 * execution cannot inherit these mutable, separately observed controls. */
export function sharedMintControlEvidence({mint,result,extensions,now=Date.now()}={}){
 const rejected=[],conflicts=[];
 if(!mint||result?.mint!==mint||!Object.hasOwn(PROGRAMS,result.tokenProgram)||result.verificationMethod!=='current_onchain_mint'||result.authorityDetailsStatus!=='available'||!Number.isSafeInteger(result.contextSlot)||result.contextSlot<0||(!Number.isFinite(Date.parse(result.observedAt))||Date.parse(result.observedAt)>now)||normalizeMintAuthority(result.mintAuthority)===undefined||normalizeMintAuthority(result.freezeAuthority)===undefined)return {fact:null,rejected,conflicts};
 const program=PROGRAMS[result.tokenProgram],candidates=[];
 for(const [source,e] of [['token_current',result.currentExtensions],['token_extensions',extensions]]){
  if(!e)continue;
  const c=e.configuration;
  const provenance=source==='token_current'||e.status==='parsed_extensions_observed'&&e.owner===program&&e.coverage?.source==='Solana RPC getParsedAccountInfo';
  if(result.tokenProgram!=='spl-token-2022'||e.mint!==mint||e.verified!==true||!provenance||!validSecurityConfiguration(c)||!Number.isFinite(Date.parse(e.observedAt))||Date.parse(e.observedAt)>now||Math.abs(c.slot-result.contextSlot)>150||c.slot<result.contextSlot){rejected.push({source,reason:'mint_control_scope_or_provenance_unverified'});continue;}
  if(e.transferFee&&c.extensionTypes.includes('transferFeeConfig')!==(e.transferFee.status==='observed')){rejected.push({source,reason:'fee_configuration_presence_conflict'});continue;}
  // Effective fee evidence must match its own bracketed epoch and schedules;
  // a configuration-only current response may legitimately lack that resolution.
  if(source==='token_extensions'&&e.transferFee?.effectiveFee){const epoch=e.epochContext,expected=epoch&&resolveEpochFee({...e.transferFee,epoch:epoch.epoch});if(!epoch||!same(epoch,consistentEpochContext({epoch:epoch.epoch,absoluteSlot:epoch.beforeSlot},{epoch:epoch.epoch,absoluteSlot:epoch.afterSlot},c.slot,epoch.commitment))||!same(expected,e.transferFee.effectiveFee)){rejected.push({source,reason:'fee_epoch_binding_unverified'});continue;}}
  if(!fresh(e.observedAt,now))rejected.push({source,reason:'mint_control_observation_stale'});
  candidates.push({source,e,current:fresh(e.observedAt,now),slot:c.slot,at:e.observedAt,static:{mintAuthority:c.mintAuthority,freezeAuthority:c.freezeAuthority,permissions:c.permissions,extensionTypes:c.extensionTypes,unknownExtensions:c.unknownExtensions,fee:e.transferFee?{status:e.transferFee.status,configAuthority:e.transferFee.configAuthority,olderFee:e.transferFee.olderFee,newerFee:e.transferFee.newerFee}:null}});
 }
 const disputedAuthorities=new Set(),conflictSlots=new Set();let extensionConflict=false;
 for(const p of candidates)if(p.slot===result.contextSlot)for(const field of ['mintAuthority','freezeAuthority'])if(p.static[field]!==result[field]){disputedAuthorities.add(field);conflictSlots.add(p.slot);}
 for(const a of candidates)for(const b of candidates)if(a!==b&&a.slot===b.slot&&!same(a.static,b.static)){conflictSlots.add(a.slot);extensionConflict=true;for(const field of ['mintAuthority','freezeAuthority'])if(a.static[field]!==b.static[field])disputedAuthorities.add(field);}
 if(disputedAuthorities.size)conflicts.push({reason:'same_slot_mint_authority_conflict',fields:[...disputedAuthorities]});
 if(extensionConflict)conflicts.push({reason:'same_slot_mint_control_conflict'});
 if(conflicts.length){const slot=Math.max(...conflictSlots),at=candidates.filter(c=>c.slot===slot).map(c=>c.at).sort().at(-1)||result.observedAt;
  return {fact:null,rejected,conflicts,conflict:{version:1,network:'solana-mainnet',mint,tokenProgram:program,slot,observedAt:at,decoderVersion:SHARED_MINT_CONTROL_DECODER,verificationStatus:'conflicting_evidence',authorityConflict:disputedAuthorities.size>0,disputedAuthorityFields:[...disputedAuthorities],extensionConflict:true,uncontestedAuthorities:disputedAuthorities.size===0&&slot===result.contextSlot?{mintAuthority:result.mintAuthority,freezeAuthority:result.freezeAuthority}:null,transferRestrictionStatus:'unassessed',riskPointsTransferred:false,historyApplicable:false}};
 }
 if(!fresh(result.observedAt,now))return {fact:null,rejected,conflicts};
 const currentCandidates=candidates.filter(c=>c.current);currentCandidates.sort((a,b)=>b.slot-a.slot||(b.source==='token_extensions'?1:0)-(a.source==='token_extensions'?1:0));
 const selected=currentCandidates[0],configuration=selected?.e.configuration||null,at=selected?.at||result.observedAt,slot=selected?.slot??result.contextSlot;
 const mintAuthority=configuration?configuration.mintAuthority:result.mintAuthority,freezeAuthority=configuration?configuration.freezeAuthority:result.freezeAuthority,p=configuration?.permissions||{},fee=selected?.e.transferFee;
 const hasRestriction=!!(freezeAuthority||p.delegate||p.nonTransferable||p.defaultFrozen||p.hook?.authority||p.hook?.programId||p.pause?.authority||p.pause?.paused||fee?.configAuthority||fee?.effectiveFee?.percentage>0);
 const controlsAssessed=result.tokenProgram==='spl-token'||!!configuration&&configuration.unknownExtensions.length===0&&(!configuration.extensionTypes.includes('transferFeeConfig')||fee?.status==='observed'&&fee.configAuthorityReported===true&&normalizeMintAuthority(fee.configAuthority)!==undefined&&(!!fee.configAuthority||!!fee.effectiveFee));
 const fact={version:1,network:'solana-mainnet',mint,tokenProgram:program,slot,observedAt:at,commitment:configuration?.commitment||'confirmed',decoderVersion:SHARED_MINT_CONTROL_DECODER,provenance:{source:selected?.source||'token_current',method:'validated_current_mint_rpc_projection',configurationVersion:configuration?.version??null},mintAuthority,freezeAuthority,configuration,extensionEvidence:selected?.e||null,hasObservedTransferOrSeizureRestriction:hasRestriction,transferRestrictionStatus:hasRestriction?'observed_restriction':controlsAssessed?'none_observed_in_supported_configuration':'unassessed',transferExecutionVerified:false,beneficialOwnershipVerified:false,historyApplicable:false,riskPointsTransferred:false};
 fact.evidenceKey=stable([fact.network,mint,program,slot,at,fact.decoderVersion,fact.provenance]);
 return {fact,rejected,conflicts};
}
export function applicableMintControls(fact,{mint,slot,observedAt,tokenProgram,now=Date.now()}={}){
 return fact?.version===1&&fact.decoderVersion===SHARED_MINT_CONTROL_DECODER&&fact.mint===mint&&fact.network==='solana-mainnet'&&fresh(fact.observedAt,now)&&fresh(observedAt,now)&&Number.isSafeInteger(slot)&&Math.abs(slot-fact.slot)<=150&&(!tokenProgram||tokenProgram===fact.tokenProgram)?fact:null;
}

export function applicableMintControlConflict(conflict,scope={}){return conflict?.verificationStatus==='conflicting_evidence'&&applicableMintControls(conflict,scope)?conflict:null;}
