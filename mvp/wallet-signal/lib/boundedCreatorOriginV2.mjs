import {verifyPumpHolderRewardOrigin} from './pumpHolderRewardOrigin.mjs';
import {verifyDbcCreatorOrigin,DBC_PROGRAM_ID} from './dbcCreatorOrigin.mjs';
import {verifyLaunchLabCreator} from './launchLabCreatorOrigin.mjs';
import {decodePumpFunCreate,PUMP_PROGRAM_ID} from './pumpFunCreation.mjs';
import {receiptInstructionsWithSuccessfulCpi} from './tokenCpiInvocationEvidence.mjs';
/** One indexed earliest transaction is a candidate only. Successful protocol
 * creation, mint-account birth and signers independently establish assigned role. */
export function verifyBoundedCreatorOrigin(transaction,mint){
 try{
  const tx=transaction;if(!["legacy",0,1].includes(tx?.version)||tx?.meta?.err!==null||!Number.isSafeInteger(tx.slot)||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0||!Array.isArray(tx.transaction?.message?.accountKeys)||!Array.isArray(tx.transaction.message.instructions)||!tx.transaction.signatures?.length)return null;
  const keys=tx.transaction.message.accountKeys,mi=keys.findIndex(k=>k.pubkey===mint);if(mi<0||keys[mi].signer!==true||tx.meta.preBalances?.[mi]!==0||!(tx.meta.postBalances?.[mi]>0))return null;
  const all=[...tx.transaction.message.instructions,...(tx.meta.innerInstructions||[]).flatMap(g=>g.instructions)];
  const births=all.filter(i=>i.programId==='11111111111111111111111111111111'&&i.parsed?.type==='createAccount'&&i.parsed.info?.newAccount===mint&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(i.parsed.info.owner));if(births.length!==1)return null;
  const initialization=all.filter(i=>i.programId===births[0].parsed.info.owner&&['initializeMint','initializeMint2'].includes(i.parsed?.type)&&i.parsed.info?.mint===mint);if(initialization.length!==1||!Number.isInteger(initialization[0].parsed.info.decimals)||initialization[0].parsed.info.decimals<0||initialization[0].parsed.info.decimals>255)return null;
  const rewardProof=verifyPumpHolderRewardOrigin(tx,mint);if(rewardProof)return rewardProof;
  const candidates=receiptInstructionsWithSuccessfulCpi(tx).flatMap(ix=>{const d=decodePumpFunCreate({instruction:ix,transaction:tx,mint,programId:ix.programId});return d&&keys.some(k=>k.pubkey===d.user&&k.signer===true)?[d]:[];});
  if(candidates.length===0)return verifyPumpHolderRewardOrigin(tx,mint)||verifyLaunchLabCreator(tx,mint)||verifyDbcCreatorOrigin(tx,mint);
  if(candidates.length!==1)return null;const d=candidates[0];
  return {version:2,mint,creator:d.creator,creationUser:d.user,role:'protocol_assigned_creator',verified:true,verification:'transaction_local_protocol_creator',creationSlot:tx.slot,creationTime:tx.blockTime,creationSignature:tx.transaction.signatures[0],decoderVersion:d.decoderVersion,programId:PUMP_PROGRAM_ID,independentlyReviewed:false,attributionMethod:'decoded_launch_instruction_and_transaction_local_mint_birth',evidenceConfidence:'verified_transaction_local_protocol_role',initialMintAuthority:initialization[0].parsed.info.mintAuthority??null,observedAt:new Date(tx.blockTime*1000).toISOString(),scope:'Assigned on-chain creator role; does not establish off-chain identity or ownership of other wallets.'};
 }catch{return null;}
}

/** Explain a rejected transaction without inventing a creator or treating an
 * indexed window as proof that the launch protocol itself is unsupported. */
export function diagnoseBoundedCreatorOrigin(tx,mint){
 const proof=verifyBoundedCreatorOrigin(tx,mint);if(proof)return {status:'verified',reason:'verified_protocol_creator_role',signature:proof.creationSignature,slot:proof.creationSlot};
 const signature=typeof tx?.transaction?.signatures?.[0]==='string'?tx.transaction.signatures[0]:null,slot=Number.isSafeInteger(tx?.slot)?tx.slot:null;
 const out=reason=>({status:'unresolved',reason,signature,slot});
 try{
  if(!['legacy',0,1].includes(tx?.version))return out('transaction_version_unsupported');
  if(tx.meta?.err!==null||!Array.isArray(tx.transaction?.message?.accountKeys)||!Array.isArray(tx.transaction.message.instructions))return out('transaction_context_incomplete');
  const keys=tx.transaction.message.accountKeys,mi=keys.findIndex(k=>k.pubkey===mint);
  if(mi<0)return out('mint_not_in_transaction_keys');
  if(tx.meta.preBalances?.[mi]!==0||!(tx.meta.postBalances?.[mi]>0))return out('original_mint_birth_not_in_transaction');
  const all=[...tx.transaction.message.instructions,...(tx.meta.innerInstructions||[]).flatMap(g=>g.instructions||[])];
  const births=all.filter(i=>i.programId==='11111111111111111111111111111111'&&i.parsed?.type==='createAccount'&&i.parsed.info?.newAccount===mint&&['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(i.parsed.info.owner));
  if(births.length!==1)return out('mint_account_birth_instruction_unverified');
  if(keys[mi].signer!==true)return out('mint_birth_signer_requirement_not_met');
  const init=all.filter(i=>i.programId===births[0].parsed.info.owner&&['initializeMint','initializeMint2'].includes(i.parsed?.type)&&i.parsed.info?.mint===mint);
  if(init.length!==1)return out('mint_initialization_unverified');
  if(all.some(i=>i.programId===PUMP_PROGRAM_ID))return out('pump_creation_layout_or_creator_proof_inconclusive');
  if(all.some(i=>i.programId==='LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj'))return out('launchlab_creation_layout_or_creator_proof_inconclusive');
  if(all.some(i=>i.programId===DBC_PROGRAM_ID))return out('meteora_dbc_creation_layout_or_creator_proof_inconclusive');
  return out('mint_initializer_observed_creator_role_not_established');
 }catch{return out('transaction_context_incomplete');}
}
export function creatorOriginLimitation(diagnostics=[]){
 if(!diagnostics.length)return 'original_launch_transaction_unavailable';
 if(diagnostics.some(d=>['pump_creation_layout_or_creator_proof_inconclusive','launchlab_creation_layout_or_creator_proof_inconclusive','meteora_dbc_creation_layout_or_creator_proof_inconclusive'].includes(d.reason)))return 'creator_attribution_evidence_inconclusive';
 if(diagnostics.some(d=>d.reason==='mint_initializer_observed_creator_role_not_established'))return 'creator_role_not_established_from_mint_initialization';
 if(diagnostics.every(d=>['original_mint_birth_not_in_transaction','mint_not_in_transaction_keys'].includes(d.reason)))return 'original_launch_transaction_not_in_returned_window';
 return 'original_launch_transaction_proof_incomplete';
}

// An initialization authority can be a program or an issuer service.
// This observation is never eligible for creator-history or scoring attribution.
export function observeInitializationAuthority(tx,mint){
 try{
  if(tx.meta.err!==null||!Number.isSafeInteger(tx.slot)||!tx.transaction.signatures[0])return null;
  const msg=tx.transaction.message,keys=msg.accountKeys;
  const actions=[];
  for(const [i,parent]of msg.instructions.entries()){
   for(const [j,ix]of [parent,...(tx.meta.innerInstructions.find(g=>g.index===i)?.instructions||[])].entries()){
    const info=ix.parsed?.info;
    if(!['initializeMint2','initializeMint'].includes(ix.parsed?.type)||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(ix.programId)||info?.mint!==mint)continue;
    if(!keys.some(k=>k.pubkey===mint)||typeof info.mintAuthority!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(info.mintAuthority))return null;
    actions.push({mint,authority:info.mintAuthority,authoritySigned:keys.some(k=>k.pubkey===info.mintAuthority&&k.signer===true),signature:tx.transaction.signatures[0],slot:tx.slot,outer:i,inner:j-1,topLevelProgram:parent.programId,creator:null,creatorScoreEligible:false});
   }
  }
  return actions.length===1?actions[0]:null;
 }catch{return null}
}


// Keep the initial signer distinct from any owner of subsequent issuance rights.
export function traceMintAuthorityAtCreation(tx,mint){
 try{
  const init=observeInitializationAuthority(tx,mint);
  if(!init)return null;
  const msg=tx.transaction.message,groups=new Map(),proved=receiptInstructionsWithSuccessfulCpi(tx);
  for(const g of tx.meta.innerInstructions){
   if(!Number.isSafeInteger(g.index)||g.index<0||g.index>=msg.instructions.length||groups.has(g.index)||!Array.isArray(g.instructions))return null;
   groups.set(g.index,g.instructions);
  }
  let program=null,authority=init.authority,changedInReceipt=0;
  for(const [i,outer]of msg.instructions.entries()){
   for(const [j,ix]of [outer,...(groups.get(i)||[])].entries()){
    if(i===init.outer&&j===init.inner+1){program=ix.programId;continue;}
    if(!program||ix.programId!==program)continue;
    const type=ix.parsed?.type,f=ix.parsed?.info;
    if(!type&&(!Array.isArray(ix.accounts)||ix.accounts.includes(mint)))return null;
    if(type==='closeAccount'&&f?.account===mint)return null;
    if(type!=='setAuthority'||(f?.mint!==mint&&f?.account!==mint))continue;
    if(f.authorityType!=='mintTokens')continue;
    if(!proved.some(p=>p.parsed===ix.parsed)||f.mint!==mint||!authority||f.authority!==authority||
       !(f.newAuthority===null||typeof f.newAuthority==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(f.newAuthority)))return null;
    authority=f.newAuthority;changedInReceipt++;
   }
  }
  return program?{mint,atBirth:init.authority,afterReceipt:authority,changedInReceipt,signature:init.signature,slot:init.slot,creator:null,creatorScoreEligible:false}:null;
 }catch{return null}
}
