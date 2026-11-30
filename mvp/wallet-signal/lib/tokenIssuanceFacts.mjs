import {PublicKey} from '@solana/web3.js';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const key=x=>typeof x==='string'?x:x?.pubkey;
export const TOKEN_ISSUANCE_DECODER_VERSION='direct-token-issuance-facts-v1';
/** Canonical instruction fields only. Authorization and balance evidence must
 * be established separately by the caller; this function produces no fact. */
export function tokenIssuanceInstructionFields(ix,mint){
 if(!TOKENS.has(ix?.programId)||!['mintTo','mintToChecked'].includes(ix.parsed?.type)||ix.parsed.info?.mint!==mint)return null;
 const i=ix.parsed.info,amount=i.tokenAmount?.amount??i.amount,destination=i.account??i.destination,authority=i.mintAuthority??i.multisigMintAuthority,checked=ix.parsed.type==='mintToChecked',decimals=checked?i.tokenAmount?.decimals:null;
 if(!uint(amount)||BigInt(amount)===0n||!address(destination)||!address(authority)||checked&&(!Number.isInteger(decimals)||decimals<0||decimals>255))return null;
 return {amount,destination,authority,checked,decimals,multisig:i.multisigMintAuthority!==undefined};
}
/** Finalized direct Token issuance is a fact independent of economic creator
 * attribution. Historic RPC may omit token-balance metadata/programId. A
 * successful canonical Token instruction binds its actual program; an absent
 * balance boundary is disclosed and never promoted to a verified allocation.
 * Program-CPI issuance and mixed destination movements remain unsupported. */
export function inspectTokenIssuanceFacts({mint,signature,transaction:tx,sourceProvider='admitted_rpc',sourceMethod='getTransactionsForAddress',observedAt}={}){
 const out={status:'no_supported_issuance',facts:[],diagnostics:[],historyComplete:false};
 const reject=(reason,index=null,inner=null)=>{out.diagnostics.push({instructionIndex:index,innerInstructionIndex:inner,reason});};
 try{
  if(!address(mint)||typeof signature!=='string'||!signature.length||signature.length>128||tx?.transaction?.signatures?.[0]!==signature||tx.meta?.err!==null||!['legacy',0,1].includes(tx.version)||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0)throw Error('invalid_transaction_identity');
  const m=tx.transaction.message,keys=m.accountKeys;
  if(!Array.isArray(keys)||keys.length>256||keys.some(k=>!address(key(k)))||new Set(keys.map(key)).size!==keys.length||!Array.isArray(m.instructions)||m.instructions.length>128||!Array.isArray(tx.meta.innerInstructions))throw Error('malformed_instruction_accounts');
  const flat=m.instructions.map((ix,index)=>({ix,index,inner:null})),groups=new Set();
  for(const g of tx.meta.innerInstructions){if(!Number.isSafeInteger(g.index)||g.index<0||g.index>=m.instructions.length||groups.has(g.index)||!Array.isArray(g.instructions)||g.instructions.length>1024)throw Error('invalid_inner_instruction_groups');groups.add(g.index);g.instructions.forEach((ix,inner)=>flat.push({ix,index:g.index,inner}));}
  if(flat.length>1024)throw Error('instruction_bound_exceeded');
  const candidates=flat.filter(p=>TOKENS.has(p.ix?.programId)&&['mintTo','mintToChecked'].includes(p.ix.parsed?.type)&&p.ix.parsed.info?.mint===mint);
  const successful=[];
  for(const p of candidates){
   if(p.inner!==null){reject('program_cpi_issuance_not_supported',p.index,p.inner);continue;}
   const i=p.ix.parsed.info,fields=tokenIssuanceInstructionFields(p.ix,mint),amount=fields?.amount,destination=fields?.destination,authority=fields?.authority;
   if(!uint(amount)||BigInt(amount)===0n||!address(destination)||!address(authority)||!keys.some(k=>key(k)===destination)||!keys.some(k=>key(k)===mint)){reject('invalid_issuance_instruction_binding',p.index);continue;}
   const signer=a=>keys.some(k=>k?.pubkey===a&&k.signer===true);
   const multisig=i.multisigMintAuthority!==undefined;
   if(i.mintAuthority!==undefined&&multisig||!multisig&&!signer(authority)||multisig&&(!Array.isArray(i.signers)||!i.signers.length||i.signers.length>11||new Set(i.signers).size!==i.signers.length||i.signers.some(a=>!address(a)||!signer(a)))){reject('issuance_authority_signers_unverified',p.index);continue;}
   const checked=p.ix.parsed.type==='mintToChecked',decimals=checked?i.tokenAmount?.decimals:null;
   if(checked&&(!Number.isInteger(decimals)||decimals<0||decimals>255)){reject('invalid_checked_decimals',p.index);continue;}
   successful.push({...p,destination,authority,amount,checked,decimals,authorization:multisig?'parsed_multisig_transaction_signers':'direct_transaction_signer'});
  }
  for(const p of successful){
   const group=successful.filter(q=>q.destination===p.destination),program=p.ix.programId;
   if(group.some(q=>q.ix.programId!==program)){reject('conflicting_destination_programs',p.index);continue;}
   const touching=flat.filter(q=>TOKENS.has(q.ix?.programId)&&![q.ix.parsed?.info?.source,q.ix.parsed?.info?.destination,q.ix.parsed?.info?.account].every(a=>a!==p.destination));
   const allowed=new Set(['mintTo','mintToChecked','initializeAccount','initializeAccount2','initializeAccount3','initializeImmutableOwner']);
   if(touching.some(q=>q.ix.programId!==program||!allowed.has(q.ix.parsed?.type))||flat.some(q=>TOKENS.has(q.ix?.programId)&&!q.ix.parsed&&(q.ix.accounts||[]).includes(p.destination))){reject('unsupported_destination_movement',p.index);continue;}
   const rows=name=>{const all=tx.meta[name]??[];if(!Array.isArray(all))throw Error('token_balance_metadata_missing');const seen=new Set();for(const b of all){if(!Number.isSafeInteger(b.accountIndex)||b.accountIndex<0||b.accountIndex>=keys.length||seen.has(b.accountIndex))throw Error('conflicting_token_balance_rows');seen.add(b.accountIndex);}return all.filter(b=>key(keys[b.accountIndex])===p.destination);};
   let pre,post;try{pre=rows('preTokenBalances');post=rows('postTokenBalances');}catch(e){reject(e.message,p.index);continue;}
   const missing=pre.length===0&&post.length===0;
   let owner=null,before=null,after=null,decimals=p.decimals,balanceVerified=false,programBinding='successful_canonical_token_instruction';
   if(!missing){
    if(pre.length>1||post.length!==1||[...pre,...post].some(b=>b.mint!==mint||b.programId!=null&&b.programId!==program||!uint(b.uiTokenAmount?.amount)||!Number.isInteger(b.uiTokenAmount.decimals)||b.uiTokenAmount.decimals<0||b.uiTokenAmount.decimals>255||b.owner!=null&&!address(b.owner))){reject('invalid_destination_balance_binding',p.index);continue;}
    decimals=post[0].uiTokenAmount.decimals;
    if([...pre,...post].some(b=>b.uiTokenAmount.decimals!==decimals)||group.some(q=>q.checked&&q.decimals!==decimals)||pre[0]?.owner!=null&&post[0].owner!=null&&pre[0].owner!==post[0].owner){reject('destination_owner_or_decimals_changed',p.index);continue;}
    const birth=flat.some(q=>q.ix.programId===program&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(q.ix.parsed?.type)&&q.ix.parsed.info?.account===p.destination&&q.ix.parsed.info.mint===mint&&q.index<p.index);
    const birthRows=flat.filter(q=>q.ix.programId===program&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(q.ix.parsed?.type)&&q.ix.parsed.info?.account===p.destination&&q.ix.parsed.info.mint===mint&&q.index<p.index);
    if(!pre.length&&post[0].owner!=null&&birthRows.some(q=>q.ix.parsed.info.owner!==post[0].owner)){reject('destination_birth_owner_mismatch',p.index);continue;}
    if(!pre.length&&!birth){reject('destination_opening_balance_unverified',p.index);continue;}
    before=pre[0]?.uiTokenAmount.amount??'0';after=post[0].uiTokenAmount.amount;
    const total=group.reduce((n,q)=>n+BigInt(q.amount),0n);
    if(total>18446744073709551615n||BigInt(after)-BigInt(before)!==total){reject('destination_issuance_amount_unreconciled',p.index);continue;}
    owner=post[0].owner??pre[0]?.owner??null;balanceVerified=true;
    if([...pre,...post].every(b=>b.programId===program))programBinding='instruction_and_explicit_balance_metadata';
   }
   const fact={mint,signature,instructionIndex:p.index,innerInstructionIndex:null,slot:tx.slot,timestamp:tx.blockTime,evidenceType:'token_issuance',type:'TOKEN_ISSUANCE',amountRaw:p.amount,decimals,tokenProgram:program,destinationTokenAccount:p.destination,observedMintAuthority:p.authority,authorityRole:'mint_instruction_authority',authorityAuthorization:p.authorization,recipientAuthorityAtTransaction:owner,allocationBalanceVerified:balanceVerified,balanceBeforeRaw:before,balanceAfterRaw:after,tokenProgramBinding:programBinding,verificationStatus:balanceVerified?'verified_instruction_and_destination_balance':'verified_finalized_instruction_only',instructionVerified:true,economicCreatorEstablished:false,issuerIdentityEstablished:false,beneficialOwnershipEstablished:false,decoderVersion:TOKEN_ISSUANCE_DECODER_VERSION,sourceProvider,sourceMethod,historyComplete:false,...(observedAt?{observedAt}:{})};
   if(missing)fact.limitation='Historical token-balance metadata unavailable; recipient authority and allocation balance boundary remain unverified.';
   out.facts.push(fact);
  }
  out.status=out.facts.length?'issuance_facts_recovered':candidates.length?'issuance_boundary_unverified':'no_supported_issuance';return out;
 }catch(e){reject(/^[a-z_]+$/.test(e.message)?e.message:'malformed_transaction');out.status='issuance_boundary_unverified';return out;}
}

/** A bounded public projection. It carries issuance roles only, never creator
 * assertions, arbitrary cached fields, raw transactions or private checkpoints. */
export function projectTokenIssuanceEvidence(evidence,mint){
 try{
  if(evidence?.schemaVersion!==1||evidence.mint!==mint||!address(mint)||!Array.isArray(evidence.facts)||evidence.facts.length>256)return null;
  const facts=[],ids=new Set(),groups=new Map();
  for(const e of evidence.facts){
   if(e?.mint!==mint||e.type!=='TOKEN_ISSUANCE'||e.evidenceType!=='token_issuance'||e.decoderVersion!==TOKEN_ISSUANCE_DECODER_VERSION||!TOKENS.has(e.tokenProgram)||!uint(e.amountRaw)||BigInt(e.amountRaw)===0n||!address(e.destinationTokenAccount)||!address(e.observedMintAuthority)||!Number.isSafeInteger(e.slot)||e.slot<0||!Number.isSafeInteger(e.timestamp)||e.timestamp<=0||typeof e.signature!=='string'||!e.signature.length||e.signature.length>128||!Number.isSafeInteger(e.instructionIndex)||e.instructionIndex<0||e.innerInstructionIndex!==null||e.instructionVerified!==true||e.economicCreatorEstablished!==false||e.issuerIdentityEstablished!==false||e.beneficialOwnershipEstablished!==false||!['direct_transaction_signer','parsed_multisig_transaction_signers'].includes(e.authorityAuthorization)||e.authorityRole!=='mint_instruction_authority'||![true,false].includes(e.allocationBalanceVerified))return null;
   if(!['successful_canonical_token_instruction','instruction_and_explicit_balance_metadata'].includes(e.tokenProgramBinding))return null;
   if(e.decimals!==null&&(!Number.isInteger(e.decimals)||e.decimals<0||e.decimals>255))return null;
   if(e.allocationBalanceVerified){if(!uint(e.balanceBeforeRaw)||!uint(e.balanceAfterRaw)||e.decimals===null||e.recipientAuthorityAtTransaction!==null&&!address(e.recipientAuthorityAtTransaction)||e.verificationStatus!=='verified_instruction_and_destination_balance')return null;}
   else if(e.balanceBeforeRaw!==null||e.balanceAfterRaw!==null||e.recipientAuthorityAtTransaction!==null||e.verificationStatus!=='verified_finalized_instruction_only')return null;
   const id=`${e.signature}:${e.instructionIndex}:outer`;if(ids.has(id))return null;ids.add(id);
   const fields=['mint','signature','instructionIndex','innerInstructionIndex','slot','timestamp','evidenceType','type','amountRaw','decimals','tokenProgram','destinationTokenAccount','observedMintAuthority','authorityRole','authorityAuthorization','recipientAuthorityAtTransaction','allocationBalanceVerified','balanceBeforeRaw','balanceAfterRaw','tokenProgramBinding','verificationStatus','instructionVerified','economicCreatorEstablished','issuerIdentityEstablished','beneficialOwnershipEstablished','decoderVersion'];
   const row=Object.fromEntries(fields.map(k=>[k,e[k]]));row.historyComplete=false;
   if(['admitted_rpc','alchemy','helius','configured_rpc','retained_finalized_rpc'].includes(e.sourceProvider))row.sourceProvider=e.sourceProvider;
   if(['getTransactionsForAddress','getTransaction','retained_verified_receipt'].includes(e.sourceMethod))row.sourceMethod=e.sourceMethod;
   if(typeof e.observedAt==='string'&&Number.isFinite(Date.parse(e.observedAt)))row.observedAt=e.observedAt;
   if(!row.allocationBalanceVerified)row.limitation='Historical token-balance metadata unavailable; recipient authority and allocation balance boundary remain unverified.';
   facts.push(row);
   if(row.allocationBalanceVerified){const id=`${row.signature}:${row.destinationTokenAccount}:${row.tokenProgram}`,g=groups.get(id)||{before:row.balanceBeforeRaw,after:row.balanceAfterRaw,owner:row.recipientAuthorityAtTransaction,decimals:row.decimals,total:0n};if(g.before!==row.balanceBeforeRaw||g.after!==row.balanceAfterRaw||g.owner!==row.recipientAuthorityAtTransaction||g.decimals!==row.decimals)return null;g.total+=BigInt(row.amountRaw);groups.set(id,g);}
  }
  for(const g of groups.values())if(BigInt(g.after)-BigInt(g.before)!==g.total)return null;
  return {schemaVersion:1,mint,facts,historyComplete:false,creatorIdentityInferred:false,scope:'Direct finalized token issuance instructions; economic creator and current allocation controls are separate.'};
 }catch{return null;}
}
/** Merge automatically recovered immutable facts without replacing a stronger
 * balance proof with an older provider's metadata-poor representation. Any
 * contradictory immutable transaction is quarantined as a whole. */
export const TOKEN_ISSUANCE_VIEW_BYTES=65536;
export function retainTokenIssuanceFacts({mint,previous=null,recovered=[]}={}){
 const facts=new Map(),conflicts=new Set(),diagnostics=[],old=projectTokenIssuanceEvidence(previous,mint);
 const id=e=>e.signature+':'+e.instructionIndex+':outer';
 const bytes=rows=>new TextEncoder().encode(JSON.stringify(projectTokenIssuanceEvidence({schemaVersion:1,mint,facts:rows},mint)||{schemaVersion:1,mint,facts:rows})).byteLength;
 const oldGroups=new Map();for(const e of old?.facts||[]){const group=oldGroups.get(e.signature)||[];group.push(e);oldGroups.set(e.signature,group);}
 for(const group of oldGroups.values()){if(bytes([...facts.values(),...group])>TOKEN_ISSUANCE_VIEW_BYTES){diagnostics.push({reason:'prior_issuance_view_retention_bound'});continue;}for(const e of group)facts.set(id(e),e);}
 for(const evidence of recovered){const normalized=projectTokenIssuanceEvidence({schemaVersion:1,mint,facts:evidence},mint);if(!normalized){diagnostics.push({reason:'invalid_issuance_fact_group'});continue;}
  const incoming=normalized.facts;
  // A retention limit cannot suppress an observed immutable contradiction.
  // Quarantine conflicting signatures before deciding whether the new view fits.
  for(const e of incoming){const before=facts.get(id(e));if(!before)continue;
   const base=['mint','signature','instructionIndex','innerInstructionIndex','slot','timestamp','amountRaw','tokenProgram','destinationTokenAccount','observedMintAuthority'];
   const conflict=base.some(k=>before[k]!==e[k])||before.decimals!==null&&e.decimals!==null&&before.decimals!==e.decimals||before.allocationBalanceVerified&&e.allocationBalanceVerified&&['balanceBeforeRaw','balanceAfterRaw','recipientAuthorityAtTransaction'].some(k=>before[k]!==e[k]);
   if(conflict){conflicts.add(e.signature);for(const [key,fact]of facts)if(fact.signature===e.signature)facts.delete(key);diagnostics.push({signature:e.signature,reason:'conflicting_immutable_issuance_facts'});}
  }
  const extra=incoming.filter(e=>!facts.has(id(e))).length;
  if(facts.size+extra>256){diagnostics.push({reason:'issuance_fact_retention_bound'});continue;}
  const ids=new Set(incoming.map(id));
  if(bytes([...facts.values()].filter(e=>!ids.has(id(e))).concat(incoming))>TOKEN_ISSUANCE_VIEW_BYTES){diagnostics.push({reason:'issuance_fact_byte_retention_bound'});continue;}
  for(const e of incoming){if(conflicts.has(e.signature))continue;const before=facts.get(id(e));
   const base=['mint','signature','instructionIndex','innerInstructionIndex','slot','timestamp','amountRaw','tokenProgram','destinationTokenAccount','observedMintAuthority'];
   const conflict=before&&(base.some(k=>before[k]!==e[k])||before.decimals!==null&&e.decimals!==null&&before.decimals!==e.decimals||before.allocationBalanceVerified&&e.allocationBalanceVerified&&['balanceBeforeRaw','balanceAfterRaw','recipientAuthorityAtTransaction'].some(k=>before[k]!==e[k]));
   if(conflict){conflicts.add(e.signature);for(const [key,fact]of facts)if(fact.signature===e.signature)facts.delete(key);diagnostics.push({signature:e.signature,reason:'conflicting_immutable_issuance_facts'});continue;}
   if(!before||e.allocationBalanceVerified||!before.allocationBalanceVerified)facts.set(id(e),e);
  }
 }
 return {evidence:projectTokenIssuanceEvidence({schemaVersion:1,mint,facts:[...facts.values()]},mint),diagnostics};
}
