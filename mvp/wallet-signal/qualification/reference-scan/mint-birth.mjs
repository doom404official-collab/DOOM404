// Provider-free source proposal. No fetch/store, selection promotion or writes.
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {inspectGenericMintOrigin} from '../../lib/genericMintOriginFacts.mjs';
import {verifyBoundedCreatorOrigin} from '../../lib/boundedCreatorOriginV2.mjs';
import {initialScanOperation,continuedScanOperation,parseScanRaw,scanCanonical} from '../../lib/engineeringScanContract.mjs';

const SYSTEM='11111111111111111111111111111111';
const COMPUTE='ComputeBudget111111111111111111111111111111';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN2022='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const TOKENS=new Set([TOKEN,TOKEN2022]);
const hash=x=>createHash('sha256').update(x).digest('hex');
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x);
const key=x=>typeof x==='string'?x:x?.pubkey;
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const integer=x=>Number.isSafeInteger(x)&&x>=0;
const fail=code=>{throw new Error(code);};

// Complete success skeleton for outer instructions too. A missing/failed inner
// invocation cannot be hidden by a successful transaction or a program log.
function receiptCoordinates(tx){
 const m=tx.transaction?.message,keys=(m?.staticAccountKeys||m?.accountKeys||[]).map(key);
 if(m?.staticAccountKeys||keys.length&&typeof m.accountKeys?.[0]==='string')keys.push(...(tx.meta?.loadedAddresses?.writable||[]),...(tx.meta?.loadedAddresses?.readonly||[]));
 if(!keys.length||keys.length>256||keys.some(k=>!address(k))||new Set(keys).size!==keys.length)return null;
 const outer=m.instructions||m.compiledInstructions,groups=tx.meta.innerInstructions,logs=tx.meta.logMessages;
 if(!Array.isArray(outer)||outer.length>128||!Array.isArray(groups)||!Array.isArray(logs)||logs.length>4096||logs.some(x=>typeof x!=='string'||/log truncated/i.test(x)))return null;
 const resolve=ix=>({...ix,programId:ix.programId??keys[ix.programIdIndex]});
 const byParent=new Map();
 for(const g of groups){if(!integer(g.index)||g.index>=outer.length||byParent.has(g.index)||!Array.isArray(g.instructions)||g.instructions.length>1024)return null;byParent.set(g.index,g.instructions);}
 const flat=outer.flatMap((ix,instructionIndex)=>[{ix:resolve(ix),instructionIndex,innerInstructionIndex:null},...(byParent.get(instructionIndex)||[]).map((ix,innerInstructionIndex)=>({ix:resolve(ix),instructionIndex,innerInstructionIndex}))]);
 if(flat.length>1024||flat.some(p=>!address(p.ix.programId)))return null;
 const expected=flat.filter(p=>!(p.innerInstructionIndex===null&&p.ix.programId===COMPUTE)),stack=[];let next=0;
 for(const line of logs){
  const invoke=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) invoke \[([1-5])\]$/.exec(line),success=/^Program ([1-9A-HJ-NP-Za-km-z]{32,44}) success$/.exec(line);
  if(/^Program [1-9A-HJ-NP-Za-km-z]{32,44} (invoke|success|failed)/.test(line)&&!invoke&&!success)return null;
  if(invoke){const p=expected[next++],depth=Number(invoke[2]);if(!p||p.ix.programId!==invoke[1]||depth!==stack.length+1||depth!==(p.innerInstructionIndex===null?1:p.ix.stackHeight)||p.innerInstructionIndex!==null&&stack[0]?.instructionIndex!==p.instructionIndex)return null;stack.push(p);}
  if(success){const p=stack.pop();if(!p||p.ix.programId!==success[1])return null;}
 }
 return !stack.length&&next===expected.length?{keys,flat}:null;
}

function candidateMints({keys,flat}){
 const out=new Set();
 for(const {ix} of flat){
  if(!TOKENS.has(ix.programId))continue;
  if(['initializeMint','initializeMint2'].includes(ix.parsed?.type)){if(address(ix.parsed.info?.mint))out.add(ix.parsed.info.mint);continue;}
  try{if(typeof ix.data!=='string'||ix.data.length>8192)continue;const raw=bs58.decode(ix.data);if(![0,20].includes(raw[0]))continue;const a=(ix.accounts||ix.accountKeyIndexes||[])[0],mint=typeof a==='number'?keys[a]:key(a);if(address(mint))out.add(mint);}catch{}
 }
 return [...out];
}

/** Exact accepted Scan envelopes -> existing receipt-local origin decoders.
 * Birth leads remain unqualified until missing precedence/fungibility evidence
 * and deterministic transactionIndex exist. No current catalog substitution. */
export function extractScanMintBirthLeads(captures,{excludedMints=[]}={}){
 if(!Array.isArray(captures)||!captures.length||captures.length>4||!Array.isArray(excludedMints)||excludedMints.length>50000||excludedMints.some(x=>typeof x!=='string'))fail('SCAN_BIRTH_INPUT');
 const exclusions=new Set(excludedMints),parents=new Map(),slots=new Set(),attempts=new Set(),debits=new Set(),signatures=new Map(),leads=[],observations=[];let binding=null,lastOrder=-1;
 for(const c of captures){
  if(c?.kind!=='targeted_discovery_scan'||c.status!=='ACCEPTED'||c.durableCompletion!=='CONFIRMED'||c.responseComplete!==true||c.httpStatus!==200||c.guardInvocations!==1||c.maximumReservedCredits!==20||!uuid(c.policyId)||!uuid(c.principalId)||!uuid(c.attemptId)||!/^[1-9][0-9]*$/.test(String(c.debitId))||!/^dpl_[A-Za-z0-9]{10,100}$/.test(c.deploymentId||'')||!/^[a-f0-9]{40}$/.test(c.candidateSha||'')||c.sourceSha!==c.candidateSha)fail('SCAN_BIRTH_CAPTURE_BINDING');
  const current={policyId:c.policyId,principalId:c.principalId,candidateSha:c.candidateSha,deploymentId:c.deploymentId};
  if(binding&&scanCanonical(binding)!==scanCanonical(current))fail('SCAN_BIRTH_FOREIGN_POLICY');binding=current;
  const order=(c.stratum==='direct_spl'?0:c.stratum==='token_2022'?2:-10)+c.page,slot=c.stratum+':'+c.page;
  if(![1,2].includes(c.page)||order<1||order<lastOrder||slots.has(slot)||attempts.has(c.attemptId)||debits.has(String(c.debitId)))fail('SCAN_BIRTH_REPLAY');lastOrder=order;slots.add(slot);attempts.add(c.attemptId);debits.add(String(c.debitId));
  const parent=parents.get(c.stratum),operation=c.page===1?initialScanOperation(c.stratum):parent?continuedScanOperation(c.stratum,{...binding,stratum:c.stratum,page:1,bodyHash:parent.bodyHash,attemptId:parent.attemptId,outcome:'ACCEPTED',accounting:'CONFIRMED',responseHash:parent.responseHash,rawResponseBase64:parent.rawBase64},binding):fail('SCAN_BIRTH_PARENT_MISSING');
  if(scanCanonical(c.request)!==operation.rawBody||c.bodyHash!==operation.bodyHash||c.bodyBytes!==operation.bodyBytes||c.page===2&&scanCanonical(c.parent)!==scanCanonical(operation.parent))fail('SCAN_BIRTH_BODY_BINDING');
  if(typeof c.rawBase64!=='string'||c.rawBase64.length>2666668)fail('SCAN_BIRTH_RAW_LIMIT');const raw=Buffer.from(c.rawBase64,'base64');
  if(raw.length>2000000||raw.toString('base64')!==c.rawBase64||hash(raw)!==c.responseHash)fail('SCAN_BIRTH_RAW_HASH');
  let wire;try{wire=new TextDecoder('utf-8',{fatal:true}).decode(raw);}catch{fail('SCAN_BIRTH_RAW_UTF8');}parseScanRaw(wire);const body=JSON.parse(wire);
  if(c.page===1)parents.set(c.stratum,c);
  for(const [index,item] of body.data.entries()){
   const tx=item.rawTransaction,pointer='/data/'+index+'/rawTransaction';let reason='NATIVE_RECEIPT_INCOMPLETE';
   const observation={scanAttemptId:c.attemptId,scanItem:index,signature:item.signature,status:reason,birthLeads:0};observations.push(observation);
   if(!tx||tx.meta?.err!==null||!['legacy',0,1].includes(tx.version)||!integer(tx.slot)||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<1796428800||tx.blockTime>=1796429700||tx.transaction?.signatures?.[0]!==item.signature)continue;
   const semanticHash=hash(scanCanonical(tx));
   if(signatures.has(item.signature)){if(signatures.get(item.signature)!==semanticHash)fail('SCAN_BIRTH_CONFLICTING_RECEIPT');observation.status='DUPLICATE_RECEIPT';continue;}signatures.set(item.signature,semanticHash);
   const coordinates=receiptCoordinates(tx);if(!coordinates){observation.status='COMPLETE_SUCCESS_TRACE_UNAVAILABLE';continue;}
   observation.status='NO_SUPPORTED_TOP_LEVEL_MINT_BIRTH';
   for(const mint of candidateMints(coordinates)){
    if(exclusions.has(mint)){observation.status='EXCLUDED_PRIOR_IDENTITY';continue;}
    const evidence=inspectGenericMintOrigin({mint,transaction:tx}),init=evidence.facts.filter(x=>x.type==='MINT_INITIALIZATION'),birth=evidence.facts.filter(x=>x.type==='MINT_ACCOUNT_CREATION');
    if(init.length!==1||birth.length!==1||init[0].innerInstructionIndex!==null||birth[0].innerInstructionIndex!==null||birth[0].instructionIndex>=init[0].instructionIndex||birth[0].creationMethod!=='system_create_account'||birth[0].tokenProgram!==init[0].tokenProgram)continue;
    const expectedProgram=c.stratum==='direct_spl'?TOKEN:TOKEN2022;if(init[0].tokenProgram!==expectedProgram||expectedProgram===TOKEN&&birth[0].space!==82||expectedProgram===TOKEN2022&&birth[0].space!==82&&birth[0].space<166)continue;
    const provenProtocol=verifyBoundedCreatorOrigin(tx,mint),nativeIndex=tx.transactionIndex??item.transactionIndex;
    if(tx.transactionIndex!==undefined&&item.transactionIndex!==undefined&&tx.transactionIndex!==item.transactionIndex){observation.status='TRANSACTION_INDEX_CONFLICT';continue;}
    const transactionIndex=integer(nativeIndex)?nativeIndex:null;
    leads.push({mint,signature:item.signature,slot:tx.slot,blockTime:tx.blockTime,transactionIndex,candidateStratum:c.stratum,tokenProgram:expectedProgram,instructionIndex:init[0].instructionIndex,innerInstructionIndex:null,systemBirthInstructionIndex:birth[0].instructionIndex,initializationKind:coordinates.flat.find(p=>p.instructionIndex===init[0].instructionIndex&&p.innerInstructionIndex===null)?.ix.parsed?.type??'fully_decoded_binary_initialize_mint',receiptLocalMintBirthVerified:true,firstEverBirthVerified:false,accountRecreationExcluded:false,primaryOriginVerified:false,positiveFungibilityVerified:false,selectionQualified:false,independentAccuracyTruth:false,deterministicSelectionReady:transactionIndex!==null,knownProtocolRole:provenProtocol?{programId:provenProtocol.programId,verification:provenProtocol.verification,decoderVersion:provenProtocol.decoderVersion}:null,requiredAdjudication:provenProtocol?['KNOWN_PROTOCOL_OFF_CATEGORY','FROZEN_PRIMARY_PRECEDENCE','POSITIVE_FUNGIBILITY']:['FROZEN_PRIMARY_PRECEDENCE','POSITIVE_FUNGIBILITY',...(transactionIndex===null?['TRANSACTION_INDEX_UNAVAILABLE']:[])],provenance:{...binding,scanAttemptId:c.attemptId,nativeDebitId:String(c.debitId),requestBodySHA256:c.bodyHash,rawScanResponseSHA256:c.responseHash,rawScanResponseBytes:raw.length,nativeJSONPointer:pointer,canonicalNativeSubobjectSHA256:semanticHash,existingOriginDecoder:init[0].decoderVersion,creationPayer:birth[0].creationPayer}});
    observation.birthLeads++;observation.status='RECEIPT_LOCAL_MINT_BIRTH_LEADS_ONLY';
   }
  }
 }
 return {kind:'offline_scan_native_mint_birth_leads',captures:captures.length,maximumReservedHeliusCredits:captures.length*20,providerRequests:0,leads,observations,selectionQualified:false,primaryOriginVerified:false,independentAccuracyTruth:false,missing:['Original frozen protocol precedence/source lineage or approved prospective epoch','Positive fungibility and final account layout evidence','Response-dependent transactionIndex where absent'],noExtraProviderRequests:true};
}
