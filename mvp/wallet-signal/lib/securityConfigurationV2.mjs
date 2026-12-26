import {normalizeMintAuthority} from './mintAuthorityEvidence.mjs';
function scale(state){
 try{
  const decimal=x=>typeof x==='string'&&/^[0-9]+(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?$/i.test(x)?Number(x):x;
  const authority=normalizeMintAuthority(state.authority);
  const multiplier=decimal(state.multiplier),newMultiplier=decimal(state.newMultiplier);
  const t=state.newMultiplierEffectiveTimestamp;
  if(authority===undefined||![multiplier,newMultiplier].every(x=>Number.isFinite(x)&&x>=2**-1022))return null;
  if(!Number.isSafeInteger(t)&&!(typeof t==='string'&&/^-?(0|[1-9][0-9]{0,18})$/.test(t)))return null;
  if(BigInt(t)<-(2n**63n)||BigInt(t)>=2n**63n)return null;
  return {authority,multiplier,newMultiplier,newMultiplierEffectiveTimestamp:String(t)};
 }catch{return null}
}
// Resolve only against an explicitly supplied bank clock. Never rescale raw balances.
export function observedUiMultiplier(state,unixSeconds){
 const v=scale(state);
 if(!v||!Number.isSafeInteger(unixSeconds)||unixSeconds<0)return null;
 return BigInt(unixSeconds)>=BigInt(v.newMultiplierEffectiveTimestamp)?v.newMultiplier:v.multiplier;
}
// Public projection of validated mint configuration. No provider URLs or raw state.
export function projectSecurityConfiguration(info,{slot,commitment='confirmed'}={}){
 try{
  if(!info||info.isInitialized!==true||!Array.isArray(info.extensions)||!Number.isSafeInteger(slot)||!['confirmed','finalized'].includes(commitment))return null;
  const mintAuthority=normalizeMintAuthority(info.mintAuthority),freezeAuthority=normalizeMintAuthority(info.freezeAuthority);
  if(mintAuthority===undefined||freezeAuthority===undefined)return null;
  const permissions={},unknown=[],seen=new Set();
  for(const e of info.extensions){
   const t=e.extension||e.type,s=e.state;
   if(typeof t!=='string'||seen.has(t))return null;seen.add(t);
   const authority=(k)=>{const v=normalizeMintAuthority(s?.[k]);if(v===undefined)throw Error();return v;};
   if(t==='scaledUiAmountConfig'){const v=scale(s);if(v)permissions.scaledUiAmount=v;else unknown.push(t);}
   else if(t==='permanentDelegate')permissions.delegate=authority('delegate');
   else if(t==='transferHook')permissions.hook={authority:authority('authority'),programId:authority('programId')};
   else if(t==='pausableConfig'){if(typeof s?.paused!=='boolean')throw Error();permissions.pause={authority:authority('authority'),paused:s.paused};}
   else if(t==='defaultAccountState'){
    // Native parsed RPC names this accountState; our validated binary decoder
    // emits state. Accept only these exact enum shapes and reject conflicts.
    const state=v=>v==='initialized'||v===1?1:v==='frozen'||v===2?2:null;
    const values=['accountState','state'].filter(k=>Object.hasOwn(s||{},k)).map(k=>state(s[k]));
    if(!values.length||values.some(v=>v===null)||new Set(values).size!==1)throw Error();
    permissions.defaultFrozen=values[0]===2;
   }
   else if(t==='nonTransferable')permissions.nonTransferable=true;
   else if(t==='confidentialTransferMint'){permissions.confidentialAuthority=authority('authority');if(typeof s?.autoApproveNewAccounts!=='boolean')throw Error();}
   else if(t==='confidentialTransferFeeConfig'){permissions.confidentialFeeAuthority=authority('authority');if(typeof s?.harvestToMintEnabled!=='boolean')throw Error();}
   else if(t==='mintCloseAuthority')permissions.closeAuthority=authority('closeAuthority');
   else if(!['transferFeeConfig','metadataPointer','tokenMetadata'].includes(t))unknown.push(t);
  }
  return {version:2,slot,commitment,mintAuthority,freezeAuthority,permissions,unknownExtensions:unknown,extensionTypes:[...seen],scope:'Mint-level controls; account-specific freezes and actual transfer execution are separate evidence.'};
 }catch{return null;}
}

export function validSecurityConfiguration(c){
 try{
  if(c?.version!==2||!Number.isSafeInteger(c.slot)||c.slot<0||!['confirmed','finalized'].includes(c.commitment)||normalizeMintAuthority(c.mintAuthority)===undefined||normalizeMintAuthority(c.freezeAuthority)===undefined||!Array.isArray(c.extensionTypes)||new Set(c.extensionTypes).size!==c.extensionTypes.length||c.extensionTypes.length>128||c.extensionTypes.some(t=>typeof t!=='string'||!t.length)||!Array.isArray(c.unknownExtensions)||!c.permissions||typeof c.permissions!=='object'||Array.isArray(c.permissions))return false;
  const p=c.permissions,key=k=>Object.hasOwn(p,k)&&normalizeMintAuthority(p[k])!==undefined;
  if(Object.hasOwn(p,'scaledUiAmount')&&!c.extensionTypes.includes('scaledUiAmountConfig'))return false;
  if(Object.hasOwn(p,'scaledUiAmount')&&!scale(p.scaledUiAmount))return false;
  for(const t of c.extensionTypes){
   if(t==='permanentDelegate'&&!key('delegate'))return false;
   if(t==='mintCloseAuthority'&&!key('closeAuthority'))return false;
   if(t==='transferHook'&&(!p.hook||normalizeMintAuthority(p.hook.authority)===undefined||normalizeMintAuthority(p.hook.programId)===undefined))return false;
   if(t==='pausableConfig'&&(!p.pause||normalizeMintAuthority(p.pause.authority)===undefined||typeof p.pause.paused!=='boolean'))return false;
   if(t==='nonTransferable'&&p.nonTransferable!==true)return false;
   if(t==='defaultAccountState'&&typeof p.defaultFrozen!=='boolean')return false;
   if(t==='confidentialTransferMint'&&!key('confidentialAuthority'))return false;
   if(t==='confidentialTransferFeeConfig'&&!key('confidentialFeeAuthority'))return false;
  }
  const known=['permanentDelegate','mintCloseAuthority','transferHook','pausableConfig','nonTransferable','defaultAccountState','confidentialTransferMint','confidentialTransferFeeConfig','transferFeeConfig','metadataPointer','tokenMetadata'];
  // Incomplete parsed UI data remains explicitly unknown without dropping
  // the independent permanent delegate, freeze authority or other controls.
  if(Object.hasOwn(p,'scaledUiAmount'))known.push('scaledUiAmountConfig');
  return JSON.stringify(c.extensionTypes.filter(t=>!known.includes(t)))===JSON.stringify(c.unknownExtensions);
 }catch{return false;}
}
