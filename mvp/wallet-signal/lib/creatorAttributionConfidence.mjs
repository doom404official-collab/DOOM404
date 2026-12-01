import {PublicKey} from '@solana/web3.js';
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
/** Discovery confidence and role verification are separate axes. Agreement
 * between indexes never upgrades a wallet into an on-chain creator role. */
export function creatorAttributionConfidence({verifiedRole=null,candidates=[],conflict=false,evidenceUnavailable=false}={}){
 const retained=candidates.slice(0,10).filter(c=>address(c?.creator)).map(c=>({creator:c.creator,source:/^[a-z][a-z0-9_.-]{0,63}$/.test(c.provider||c.source||'')?c.provider||c.source:'retained_index',creationSignature:typeof c.creationSignature==='string'?c.creationSignature:null,createdTimestamp:Number.isFinite(c.createdTimestamp)?c.createdTimestamp:null,verified:false}));
 const creators=[...new Set(retained.map(c=>c.creator))];
 if(conflict)return {status:'CONFLICTING_ATTRIBUTION',creator:null,candidates:retained,riskEligible:false};
 if(verifiedRole?.verified===true&&address(verifiedRole.creator))return {status:'VERIFIED_ONCHAIN_CREATOR_ROLE',creator:verifiedRole.creator,candidates:retained,indexedCandidatesAgree:retained.filter(c=>c.creator===verifiedRole.creator).length,indexedCandidatesContradict:retained.filter(c=>c.creator!==verifiedRole.creator).length,beneficialOwnershipEstablished:false,onchainRoleEstablished:true,riskEligible:false,scoreFromAttributionAlone:false,scope:'Verified assigned role only; candidate disagreement is retained, not silently rewritten.'};
 const sources=creators.length===1?new Set(retained.map(c=>c.source)).size:0;
 return {status:creators.length>1?'CONFLICTING_INDEXED_CANDIDATES':creators.length?sources>1?'CORROBORATED_INDEXED_CANDIDATE':'SINGLE_SOURCE_INDEXED_CANDIDATE':evidenceUnavailable?'EVIDENCE_UNAVAILABLE':'CREATOR_ROLE_NOT_ESTABLISHED',creator:null,candidates:retained,riskEligible:false,providerAgreementIsOnchainProof:false};
}
