import {PublicKey,SystemInstruction,TransactionInstruction} from '@solana/web3.js';
import {decodePumpFunCreate} from './pumpFunCreation.mjs';
import bs58 from 'bs58';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {verifiedInvocationTree,compactInvocationTrace,verifiedCpiInvocationCoordinates} from './tokenCpiInvocationEvidence.mjs';
import {inspectTokenIssuanceFacts,tokenIssuanceInstructionFields} from './tokenIssuanceFacts.mjs';
const SYSTEM='11111111111111111111111111111111';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const address=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const key=x=>typeof x==='string'?x:x?.pubkey;
export const GENERIC_MINT_ORIGIN_DECODER='receipt-local-mint-origin-v1';
function bytes(x){if(x?.type==='Buffer'&&Array.isArray(x.data)&&x.data.every(n=>Number.isInteger(n)&&n>=0&&n<=255))return Buffer.from(x.data);if(x instanceof Uint8Array)return Buffer.from(x);if(Array.isArray(x)&&x[1]==='base64')return Buffer.from(x[0],'base64');if(Array.isArray(x)&&x.every(n=>Number.isInteger(n)&&n>=0&&n<=255))return Buffer.from(x);return typeof x==='string'?Buffer.from(bs58.decode(x)):null;}
/** Resolve compiled/parsed legacy and versioned account indices without inventing
 * signer rights for lookup-table addresses. RPC parsed accountKeys already include
 * loaded addresses; staticAccountKeys/compiled messages require explicit loading. */
function normalize(tx,mint){
 if(!address(mint)||tx?.meta?.err!==null||!['legacy',0,1].includes(tx.version)||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0||(typeof tx.transaction?.signatures?.[0]!=='string'||!tx.transaction.signatures[0].length||tx.transaction.signatures[0].length>128))throw Error('invalid_receipt');
 const m=tx.transaction.message,staticKeys=m.staticAccountKeys||m.accountKeys;if(!Array.isArray(staticKeys)||!staticKeys.length)throw Error('invalid_accounts');
 const compiled=m.staticAccountKeys!==undefined||staticKeys.every(k=>typeof k==='string');
 if(compiled&&(!Number.isSafeInteger(m.header?.numRequiredSignatures)||m.header.numRequiredSignatures<1||m.header.numRequiredSignatures>staticKeys.length))throw Error('missing_signer_header');
 const keys=staticKeys.map((k,i)=>({pubkey:key(k),signer:compiled?i<m.header.numRequiredSignatures:k.signer===true}));
 if(compiled)for(const k of [...(tx.meta.loadedAddresses?.writable||[]),...(tx.meta.loadedAddresses?.readonly||[])])keys.push({pubkey:key(k),signer:false});
 if(keys.length>256||keys.some(k=>!address(k.pubkey))||new Set(keys.map(key)).size!==keys.length||!keys.some(k=>key(k)===mint))throw Error('invalid_accounts');
 const outer=m.instructions||m.compiledInstructions;if(!Array.isArray(outer)||outer.length>128||!Array.isArray(tx.meta.innerInstructions))throw Error('invalid_instructions');
 const resolve=ix=>{const programId=ix.programId??keys[ix.programIdIndex]?.pubkey;if(!address(programId)||!keys.some(k=>k.pubkey===programId))throw Error('invalid_program');const a=ix.accounts||ix.accountKeyIndexes||[];if(!Array.isArray(a)&&!(a instanceof Uint8Array))throw Error('invalid_instruction_accounts');const accounts=Array.from(a,x=>typeof x==='number'?keys[x]?.pubkey:key(x));if(accounts.some(x=>!address(x)||!keys.some(k=>k.pubkey===x)))throw Error('invalid_instruction_accounts');return {...ix,programId,accounts};};
 const groups=new Map();for(const g of tx.meta.innerInstructions){if(!Number.isSafeInteger(g.index)||g.index<0||g.index>=outer.length||groups.has(g.index)||!Array.isArray(g.instructions)||g.instructions.length>1024)throw Error('invalid_inner_coordinates');groups.set(g.index,g.instructions);}
 const flat=[];outer.forEach((ix,index)=>{flat.push({ix:resolve(ix),instructionIndex:index,innerInstructionIndex:null});(groups.get(index)||[]).forEach((ix,inner)=>flat.push({ix:resolve(ix),instructionIndex:index,innerInstructionIndex:inner}));});if(flat.length>1024)throw Error('instruction_bound');
 return {keys,flat,signer:a=>keys.some(k=>k.pubkey===a&&k.signer)};
}
function decodedToken(ix){
 if(!TOKENS.has(ix.programId))return ix;
 if(ix.parsed){const i=ix.parsed.info||{},a=ix.accounts;if(a.length&&(['initializeMint','initializeMint2'].includes(ix.parsed.type)&&a[0]!==i.mint||['mintTo','mintToChecked'].includes(ix.parsed.type)&&(a[0]!==i.mint||a[1]!==i.account&&a[1]!==i.destination||a[2]!==i.mintAuthority&&a[2]!==i.multisigMintAuthority)))throw Error('contradictory_parsed_instruction_accounts');return ix;}
 const b=bytes(ix.data),a=ix.accounts;if(!b)return ix;
 let type,info;
 if([0,20].includes(b[0])&&[35,67].includes(b.length)&&b[34]<=1&&b.length===(b[34]?67:35)&&a.length>=(b[0]===0?2:1)){type=b[0]===0?'initializeMint':'initializeMint2';info={mint:a[0],decimals:b[1],mintAuthority:new PublicKey(b.subarray(2,34)).toBase58(),freezeAuthority:b[34]?new PublicKey(b.subarray(35,67)).toBase58():null};}
 if([7,14].includes(b[0])&&b.length===(b[0]===7?9:10)&&a.length>=3){type=b[0]===7?'mintTo':'mintToChecked';info={mint:a[0],account:a[1],...(b[0]===7?{amount:b.readBigUInt64LE(1).toString()}:{tokenAmount:{amount:b.readBigUInt64LE(1).toString(),decimals:b[9]}}),...(a.length===3?{mintAuthority:a[2]}:{multisigMintAuthority:a[2],signers:a.slice(3)})};}
 return type?{...ix,parsed:{type,info}}:ix;
}
function creation(ix,mint,signer,verifiedChild=false){
 if(ix.programId!==SYSTEM)return null;
 try{let i=ix.parsed?.info,type=ix.parsed?.type;
 if(!i){const raw=new TransactionInstruction({programId:new PublicKey(SYSTEM),keys:ix.accounts.map(pubkey=>({pubkey:new PublicKey(pubkey),isSigner:signer(pubkey),isWritable:true})),data:bytes(ix.data)});type=SystemInstruction.decodeInstructionType(raw);const d=type==='Create'?SystemInstruction.decodeCreateAccount(raw):type==='CreateWithSeed'?SystemInstruction.decodeCreateWithSeed(raw):null;if(!d)return null;i={newAccount:d.newAccountPubkey.toBase58(),source:d.fromPubkey.toBase58(),owner:d.programId.toBase58(),space:d.space,...(d.basePubkey?{base:d.basePubkey.toBase58(),seed:d.seed}:{})};}
 if(!['createAccount','createAccountWithSeed','Create','CreateWithSeed'].includes(type)||i.newAccount!==mint||!TOKENS.has(i.owner)||!Number.isSafeInteger(i.space)||i.space<82||!address(i.source)||(!verifiedChild&&!signer(i.source)))return null;
 const seeded=['createAccountWithSeed','CreateWithSeed'].includes(type);
 if(!seeded&&!verifiedChild&&!signer(mint))return null;
 if(seeded){if(!address(i.base)||(!verifiedChild&&!signer(i.base))||typeof i.seed!=='string'||Buffer.byteLength(i.seed)>32)return null;const hash=createHash('sha256').update(Buffer.concat([new PublicKey(i.base).toBuffer(),Buffer.from(i.seed),new PublicKey(i.owner).toBuffer()])).digest();if(new PublicKey(hash).toBase58()!==mint)return null;}
 return {creationMethod:seeded?'system_create_with_seed':'system_create_account',space:i.space,tokenProgram:i.owner,creationPayer:i.source};
 }catch{return null;}
}
/** Successful transaction-local initialization facts only. No earliest-history,
 * first-ever mint birth, beneficial owner, or protocol creator assertion. CPI
 * issuance uses the existing exact issuance interpreter and only actual outer
 * transaction signers; program-derived invocation authority stays unsupported. */
export function inspectGenericMintOrigin({mint,transaction:tx}={}){
 const result={facts:[],cpiIssuanceFacts:[],diagnostics:[]};
 try{const {keys,flat,signer}=normalize(tx,mint),signature=tx.transaction.signatures[0];
 const receiptSha256=createHash('sha256').update(JSON.stringify(tx)).digest('hex');
 const decoded=flat.map(p=>({...p,ix:decodedToken(p.ix)}));
 const invocationProof=verifiedCpiInvocationCoordinates(tx,decoded);
 const successful=p=>p.innerInstructionIndex===null||invocationProof.has(p.instructionIndex+':'+p.innerInstructionIndex);
 const inits=decoded.filter(p=>TOKENS.has(p.ix.programId)&&['initializeMint','initializeMint2'].includes(p.ix.parsed?.type)&&p.ix.parsed.info?.mint===mint);
 if(inits.length>1)throw Error('multiple_initializations_or_recreation');
 for(const p of inits){if(!successful(p)){result.diagnostics.push({reason:'inner_initialization_invocation_unverified'});continue;}const i=p.ix.parsed.info;if(!address(i.mintAuthority)||i.freezeAuthority!=null&&!address(i.freezeAuthority)||!Number.isInteger(i.decimals)||i.decimals<0||i.decimals>255)throw Error('invalid_initial_authority');
 // Any close/reassign/reinitialization touching the mint makes this bounded
 // receipt insufficient to project a stable receipt-local initialization role.
 if(decoded.some(q=>q!==p&&TOKENS.has(q.ix.programId)&&(['closeAccount'].includes(q.ix.parsed?.type)&&[q.ix.parsed.info?.account,q.ix.parsed.info?.mint].includes(mint)||!q.ix.parsed&&(q.ix.accounts||[]).includes(mint)&&[0,9,20].includes(bytes(q.ix.data)?.[0]))))throw Error('ambiguous_mint_lifecycle');
 const ci=decoded.slice(0,decoded.indexOf(p)).filter(successful).map(q=>({q,c:creation(q.ix,mint,signer)})).filter(x=>x.c);if(ci.length>1||ci.some(x=>x.c.tokenProgram!==p.ix.programId))throw Error('conflicting_creation');
 const row={type:'MINT_INITIALIZATION',mint,signature,slot:tx.slot,timestamp:tx.blockTime,instructionIndex:p.instructionIndex,innerInstructionIndex:p.innerInstructionIndex,tokenProgram:p.ix.programId,decimals:i.decimals,initialMintAuthority:i.mintAuthority,initialFreezeAuthority:i.freezeAuthority??null,initialFreezeAuthorityStatus:i.freezeAuthority===undefined?'not_reported':i.freezeAuthority===null?'verified_absent':'observed_authority',receiptLocalInitializationVerified:true,fungibilityVerified:false,firstEverBirthVerified:false,accountRecreationExcluded:false,creatorIdentityEstablished:false,beneficialOwnershipEstablished:false,receiptSha256,source:'retained_successful_rpc_receipt',decoderVersion:GENERIC_MINT_ORIGIN_DECODER};
 result.facts.push(row);if(ci.length)result.facts.push({...row,...ci[0].c,type:'MINT_ACCOUNT_CREATION',instructionIndex:ci[0].q.instructionIndex,innerInstructionIndex:ci[0].q.innerInstructionIndex,initializationInstructionIndex:p.instructionIndex,initializationInnerInstructionIndex:p.innerInstructionIndex});
 }
 // Flattening preserves exact execution order for the existing isolated
 // destination-delta interpreter. Restore original coordinates immediately;
 // these inner facts never enter the outer-only approved issuance archive.
 const normalized={...tx,transaction:{...tx.transaction,message:{accountKeys:keys,instructions:decoded.map(p=>p.ix)}},meta:{...tx.meta,innerInstructions:[]}};
 const issuance=inspectTokenIssuanceFacts({mint,signature,transaction:normalized});
 for(const e of issuance.facts){const p=decoded[e.instructionIndex];if(p.innerInstructionIndex===null||!successful(p))continue;if(issuance.facts.some(q=>q.destinationTokenAccount===e.destinationTokenAccount&&decoded[q.instructionIndex].innerInstructionIndex===null)){result.diagnostics.push({reason:'mixed_outer_inner_issuance_group_unprojected'});continue;}result.cpiIssuanceFacts.push({...e,allocationBalanceVerified:false,balanceBeforeRaw:null,balanceAfterRaw:null,recipientAuthorityAtTransaction:null,verificationStatus:'verified_finalized_instruction_only',limitation:'Instruction quantity only; allocation balance and recipient control are not inferred.',instructionIndex:p.instructionIndex,innerInstructionIndex:p.innerInstructionIndex,receiptSha256,source:'retained_successful_rpc_receipt',decoderVersion:GENERIC_MINT_ORIGIN_DECODER,authorityAuthorization:e.authorityAuthorization==='direct_transaction_signer'?'cpi_with_transaction_signer':'cpi_with_transaction_multisig_signers'});}
 // A successful actual canonical Token invocation proves transaction-local
 // mint authorization even when invoke_signed uses a non-transaction-signer
 // authority. This says nothing about which wallet controls that authority.
 for(const p of decoded){if(p.innerInstructionIndex===null||!invocationProof.has(p.instructionIndex+':'+p.innerInstructionIndex)||result.cpiIssuanceFacts.some(e=>e.instructionIndex===p.instructionIndex&&e.innerInstructionIndex===p.innerInstructionIndex))continue;const f=tokenIssuanceInstructionFields(p.ix,mint);if(f&&decoded.some(q=>q.innerInstructionIndex===null&&tokenIssuanceInstructionFields(q.ix,mint)?.destination===f.destination)){result.diagnostics.push({reason:'mixed_outer_inner_issuance_group_unprojected'});continue;}if(!f||!keys.some(k=>k.pubkey===f.destination)||!keys.some(k=>k.pubkey===f.authority))continue;
 result.cpiIssuanceFacts.push({type:'TOKEN_ISSUANCE',evidenceType:'token_issuance',mint,signature,slot:tx.slot,timestamp:tx.blockTime,instructionIndex:p.instructionIndex,innerInstructionIndex:p.innerInstructionIndex,tokenProgram:p.ix.programId,amountRaw:f.amount,decimals:f.decimals,destinationTokenAccount:f.destination,observedMintAuthority:f.authority,authorityRole:'mint_instruction_authority',authorityAuthorization:'successful_canonical_token_invocation',instructionVerified:true,allocationBalanceVerified:false,balanceBeforeRaw:null,balanceAfterRaw:null,recipientAuthorityAtTransaction:null,tokenProgramBinding:'instruction_and_complete_runtime_invocation_trace',verificationStatus:'verified_finalized_instruction_only',economicCreatorEstablished:false,issuerIdentityEstablished:false,beneficialOwnershipEstablished:false,historyComplete:false,decoderVersion:GENERIC_MINT_ORIGIN_DECODER,source:'retained_successful_rpc_receipt',receiptSha256,invocationTraceSha256:createHash('sha256').update(JSON.stringify(compactInvocationTrace(tx.meta.logMessages))).digest('hex'),limitation:'Canonical successful Token invocation establishes transaction-local mint authorization only. Destination balance/allocation, PDA controller and beneficial ownership remain unverified.'});}
 result.diagnostics.push(...issuance.diagnostics.map(d=>({reason:d.reason})));return result;
 }catch(e){return {facts:[],cpiIssuanceFacts:[],diagnostics:[{reason:/^[a-z_]+$/.test(e.message)?e.message:'malformed_receipt'}]};}
}
/** Reverification rather than trusting serialized booleans. Existing private
 * four-receipt/96KB cache is the sole source; no new archive schema or writes. */
export function genericMintOriginEvidence(mint,receipts=[]){
 if(!address(mint)||!Array.isArray(receipts)||receipts.length>4)return null;
 const facts=[],cpiIssuanceFacts=[],diagnostics=[],seen=new Set(),conflicts=new Set(),groups=new Map();
 for(const tx of receipts){try{if(Buffer.byteLength(JSON.stringify(tx))>24000)continue;const r=inspectGenericMintOrigin({mint,transaction:tx}),sig=tx.transaction?.signatures?.[0],semantic=createHash('sha256').update(JSON.stringify(tx)).digest('hex');if(groups.has(sig)&&groups.get(sig)!==semantic)conflicts.add(sig);else groups.set(sig,semantic);if(seen.has(sig))continue;seen.add(sig);facts.push(...r.facts);cpiIssuanceFacts.push(...r.cpiIssuanceFacts);diagnostics.push(...r.diagnostics);}catch{}}
 const out={schemaVersion:1,mint,decoderVersion:GENERIC_MINT_ORIGIN_DECODER,facts:facts.filter(x=>!conflicts.has(x.signature)),cpiIssuanceFacts:cpiIssuanceFacts.filter(x=>!conflicts.has(x.signature)),diagnostics:[...diagnostics,...[...conflicts].map(signature=>({signature,reason:'conflicting_receipts'}))].slice(0,32),historyComplete:false,creatorIdentityInferred:false,durability:'Bounded existing observation JSON and private receipt cache only; no independent mint-origin/CPI archive. Cache eviction can remove facts; earlier creation, recreation and unsupported CPI authority remain unassessed.'};
 return Buffer.byteLength(JSON.stringify(out))<=24000?out:null;
}

/** Preserve only runtime invocation skeleton lines when needed to reverify CPI
 * authorization. Other verbose program logs never become evidence. */
export function genericMintReceiptForCache(tx,mint){
 if(Buffer.byteLength(JSON.stringify(tx))<=24000)return tx;
 const result=inspectGenericMintOrigin({mint,transaction:tx}),needsTrace=result.cpiIssuanceFacts.some(e=>e.authorityAuthorization==='successful_canonical_token_invocation');
 const trace=compactInvocationTrace(tx.meta?.logMessages),logs=(tx.meta?.logMessages||[]).filter(line=>typeof line==='string'&&(trace.includes(line)||line.startsWith('Program data:')));
 const meta={...tx.meta,logMessages:logs};delete meta.computeUnitsConsumed;delete meta.costUnits;
 const candidate={...tx,meta},before=verifyBoundedCreatorOrigin(tx,mint),after=verifyBoundedCreatorOrigin(candidate,mint);
 // Never trade away an already verified protocol-origin role for generic data.
 if(before&&JSON.stringify(before)!==JSON.stringify(after))return tx;
 if(needsTrace){const again=inspectGenericMintOrigin({mint,transaction:candidate});if(again.cpiIssuanceFacts.filter(e=>e.authorityAuthorization==='successful_canonical_token_invocation').length!==result.cpiIssuanceFacts.filter(e=>e.authorityAuthorization==='successful_canonical_token_invocation').length)return tx;}
 return candidate;
}

/** Restore deliberately omitted logs only when immutable receipt content and
 * every previously supported fact agree. More complete provenance is not a
 * conflicting mint fact; changed instructions, balances or roles still are. */
export function isGenericMintLogRestoration(older,newer,mint){
 try{
  if(older?.meta?.err!==null||newer?.meta?.err!==null||Array.isArray(older.meta.logMessages)&&older.meta.logMessages.length||!Array.isArray(newer.meta.logMessages)||!newer.meta.logMessages.length)return false;
  const shape=tx=>{const copy=structuredClone(tx);delete copy.meta.logMessages;delete copy.meta.computeUnitsConsumed;delete copy.meta.costUnits;delete copy.transactionIndex;if(copy.transaction?.message)delete copy.transaction.message.transactionConfig;return copy;};
  if(!isDeepStrictEqual(shape(older),shape(newer)))return false;
  const before=inspectGenericMintOrigin({mint,transaction:older}),after=inspectGenericMintOrigin({mint,transaction:newer});
  const meaning=row=>JSON.stringify(Object.fromEntries(Object.entries(row).filter(([key])=>!['receiptSha256','invocationTraceSha256'].includes(key))));
  const facts=new Set([...after.facts,...after.cpiIssuanceFacts].map(meaning));
  return facts.size>0&&[...before.facts,...before.cpiIssuanceFacts].every(row=>facts.has(meaning(row)));
 }catch{return false;}
}

const CLASSIC='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const COMPUTE_BUDGET='ComputeBudget111111111111111111111111111111';
const RENT='SysvarRent111111111111111111111111111111111';
const launchPrograms=new Map([
 ['6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P','pump_fun'],
 ['LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj','raydium_launchlab'],
 ['dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN','meteora_dbc']
]);
const extensionKinds=new Set(['initializeMintCloseAuthority','initializeMetadataPointer',
 'initializeTransferFeeConfig','initializeTransferHook','initializePermanentDelegate',
 'initializeNonTransferableMint','initializeDefaultAccountState','initializeInterestBearingMint',
 'initializeGroupPointer','initializeGroupMemberPointer','initializeScaledUiAmountConfig',
 'initializePausableConfig']);
// Decode only fixed, locally supported Token-2022 initialization layouts.
// An extension instruction does not establish the current account's TLV state.
function originInstruction(raw){
 // Classic SPL accepts a None tag followed by padding. Preserve the signed
 // instruction and normalize only the fixed-width, zero-padded representation.
 const payload=raw.programId===CLASSIC&&!raw.parsed?bytes(raw.data):null;
 const padded=payload?.length===67&&[0,20].includes(payload[0])&&payload.subarray(34).every(n=>n===0);
 const ix=padded?{...raw,parsed:decodedToken({...raw,data:payload.subarray(0,35)}).parsed}:decodedToken(raw);
 if(ix.parsed||!TOKENS.has(ix.programId)||ix.programId===CLASSIC||ix.accounts.length!==1)return ix;
 const b=bytes(ix.data);
 if(!b?.length)return ix;
 let type;
 if(feeInitialization(b))type='initializeTransferFeeConfig';
 if(b[0]===25&&((b[1]===0&&b.length===2)||(b[1]===1&&b.length===34)))type='initializeMintCloseAuthority';
 if(b[0]===32&&b.length===1)type='initializeNonTransferableMint';
 if(b[0]===35&&b.length===33)type='initializePermanentDelegate';
 if(b.length===66&&b[1]===0)type=({36:'initializeTransferHook',39:'initializeMetadataPointer',
   40:'initializeGroupPointer',41:'initializeGroupMemberPointer'})[b[0]];
 return type?{...ix,parsed:{type,info:{mint:ix.accounts[0]}}}:ix;
}
// A separate account being initialized, funded or assigned after the mint
// does not establish another mint origin. Admit only exact, bound operations.
const ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL';
const META='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
const INSTRUCTIONS='Sysvar1nstructions1111111111111111111111111';
const pkBytes=a=>new PublicKey(a).toBuffer();
const pda=(program,seeds)=>PublicKey.findProgramAddressSync(seeds,new PublicKey(program))[0].toBase58();
function feeInitialization(b){
 if(b?.[0]!==26||b[1]!==0)return false;
 let offset=2;
 for(let i=0;i<2;i++){
  const option=b[offset++];
  if(option===1)offset+=32;
  else if(option!==0)return false;
 }
 return b.length===offset+10&&b.readUInt16LE(offset)<=10000;
}
// jsonParsed RPC responses omit the raw bytes of recognized instructions.
// Bind all roles to the same mint and PDA as the compiled path.
function parsedAssociatedAccount(p,children,mint,program,signer){
 const {type,info:i}=p.ix.parsed;
 if(!['create','createIdempotent'].includes(type)||i.mint!==mint||i.systemProgram!==SYSTEM||
    i.tokenProgram!==program||!signer(i.source)||!address(i.wallet)||
    i.account!==pda(ATA,[pkBytes(i.wallet),pkBytes(program),pkBytes(mint)]))return false;
 if(!children.length)return type==='createIdempotent';
 if(children.length!==4)return false;
 const matches=(n,id,kind,check)=>{
  const ix=children[n].ix;
  return ix.programId===id&&ix.parsed?.type===kind&&check(ix.parsed.info);
 };
 return matches(0,program,'getAccountDataSize',x=>x.mint===mint&&
   x.extensionTypes?.length===1&&x.extensionTypes[0]==='immutableOwner')&&
  matches(1,SYSTEM,'createAccount',x=>x.newAccount===i.account&&x.source===i.source&&
   x.owner===program&&Number.isSafeInteger(x.space)&&x.space>=165)&&
  matches(2,program,'initializeImmutableOwner',x=>x.account===i.account)&&
  matches(3,program,'initializeAccount3',x=>x.account===i.account&&x.mint===mint&&x.owner===i.wallet);
}
function parsedFunding(ix,position,payer,account){
 const {type,info}=ix.parsed;
 if(position===0)return type==='transfer'&&info.source===payer&&info.destination===account&&
   Number.isSafeInteger(info.lamports)&&info.lamports>0;
 if(info.account!==account)return false;
 return position===1?type==='allocate'&&Number.isSafeInteger(info.space)&&info.space>0:
   type==='assign'&&info.owner===META;
}
// Lighthouse postconditions are not mint constructors. Only recognize
// complete leaf assertions on a signer or its derived token account after
// issuance. Other Lighthouse instructions remain unresolved.
const LIGHTHOUSE='L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95';
function boundPostcondition(raw,account,program,mint,signer){
 if(!raw||raw.length<4||raw[1]>6)return false;
 // AssertAccountInfoMulti: a lamport lower bound and system ownership.
 if(raw[0]===6)return signer(account)&&account!==mint&&raw.length===16&&raw[2]===2&&
    raw[3]===0&&raw[12]===4&&raw[13]===3&&raw[14]===0&&raw[15]===0;
 // AssertTokenAccountMulti: require mint and owner equalities. Read the
 // tagged fields in wire order and reject unhandled values and duplicates.
 if(raw[0]!==10||raw[2]<2||raw[2]>5)return false;
 const seen=new Set();
 let pos=3,owner,asset;
 for(let j=0;j<raw[2];j++){
  const tag=raw[pos++];
  if(seen.has(tag))return false;
  seen.add(tag);
  if(tag===0||tag===1){
   if(pos+33>raw.length||raw[pos+32]!==0)return false;
   const key=bs58.encode(raw.subarray(pos,pos+32));pos+=33;
   if(tag===0)asset=key;else owner=key;
  }else if(tag===2||tag===6){
   pos+=8;
   if(raw[pos++]!==4)return false;
  }else if(tag===3){
   if(raw[pos++]!==0||raw[pos++]!==0)return false;
  }else return false;
 }
 return pos===raw.length&&asset===mint&&signer(owner)&&
  pda(ATA,[pkBytes(owner),pkBytes(program),pkBytes(mint)])===account;
}
function directCompanions(decoded,at,trace,mint,program,signer){
 const accepted=new Set();
 const byParent=new Map();
 for(const p of decoded){
  const owner=trace.get(p);
  if(!owner)continue;
  if(!byParent.has(owner))byParent.set(owner,[]);
  byParent.get(owner).push(p);
 }
 const after=decoded.slice(decoded.indexOf(at)+1);
 const authority=at.ix.parsed.info.mintAuthority;
 const issuedTo=new Set();
 for(const p of after){
  if(p.innerInstructionIndex!==null)continue;
  const {programId:id,accounts:a,data}=p.ix;
  const issuance=id===program&&tokenIssuanceInstructionFields(p.ix,mint);
  if(issuance)issuedTo.add(issuance.destination);
  const b=bytes(data);
  const children=byParent.get(p)||[];
  // Only one level of canonical child calls may accompany these instructions.
  if(children.some(q=>byParent.has(q)))continue;
  if(p.ix.parsed){
   const {type,info}=p.ix.parsed;
   if(a.length||!info)continue;
   if(id===SYSTEM&&type==='transfer'&&!children.length&&signer(info.source)&&address(info.destination)&&
      ![info.source,info.destination].includes(mint)&&Number.isSafeInteger(info.lamports)&&info.lamports>0)accepted.add(p);
   if(id===program&&type==='setAuthority'&&!children.length&&info.mint===mint&&signer(info.authority)&&
      info.newAuthority===null&&['mintTokens','freezeAccount',...(program===CLASSIC?[]:['transferFeeConfig'])].includes(info.authorityType))accepted.add(p);
   if(id===ATA&&parsedAssociatedAccount(p,children,mint,program,signer)){
    accepted.add(p);children.forEach(q=>accepted.add(q));
   }
   continue;
  }
  if(!b)continue;
  if(id===LIGHTHOUSE&&a.length===1&&!children.length&&issuedTo.size>0&&
     (b[0]===6||issuedTo.has(a[0]))&&boundPostcondition(b,a[0],program,mint,signer)){
   accepted.add(p);continue;
  }
  if(id===SYSTEM&&a.length===2&&b.length===12&&b.readUInt32LE(0)===2&&
    signer(a[0])&&!a.includes(mint)&&!children.length){accepted.add(p);continue;}
  if(id===program&&a.length===2&&a[0]===mint&&signer(a[1])&&
    (b.length===3||(program===CLASSIC&&b.length===35&&b.subarray(3).every(n=>n===0)))&&
    b[0]===6&&b[2]===0&&[0,1,...(program===CLASSIC?[]:[4])].includes(b[1])&&!children.length){
   accepted.add(p);continue;
  }
  if(id===ATA&&a.length===6&&a[3]===mint&&signer(a[0])&&a[4]===SYSTEM&&a[5]===program&&
     (b.length===0||(b.length===1&&[0,1].includes(b[0])))&&
     a[1]===pda(ATA,[pkBytes(a[2]),pkBytes(program),pkBytes(mint)])){
   const valid=children.every(({ix})=>{
    const x=ix.accounts,d=bytes(ix.data);
    if(!d)return false;
    if(ix.programId===SYSTEM)return x.length===2&&x[0]===a[0]&&x[1]===a[1]&&
      d.length===52&&d.readUInt32LE(0)===0&&d.subarray(20).equals(pkBytes(program));
    if(ix.programId!==program)return false;
    return (x.length===1&&x[0]===mint&&d.equals(Buffer.from([21,7,0])))||
      (x.length===1&&x[0]===a[1]&&d.equals(Buffer.from([22])))||
      (x.length===2&&x[0]===a[1]&&x[1]===mint&&d.length===33&&d[0]===18&&d.subarray(1).equals(pkBytes(a[2])));
   });
   const ordered=children.length===4&&children[0].ix.programId===program&&
    bytes(children[0].ix.data)?.[0]===21&&children[1].ix.programId===SYSTEM&&
    bytes(children[2].ix.data)?.[0]===22&&bytes(children[3].ix.data)?.[0]===18;
   if(valid&&(ordered||(children.length===0&&b[0]===1))){
    accepted.add(p);children.forEach(q=>accepted.add(q));
   }
  }
  if(id===META&&a[0]===pda(META,[Buffer.from('metadata'),pkBytes(META),pkBytes(mint)])){
   const v3=b[0]===33&&b.length>=20&&(a.length===6||a.length===7&&a[6]===RENT)&&
    a[1]===mint&&a[2]===authority&&signer(a[2])&&signer(a[3])&&a[5]===SYSTEM;
   const v1=b[0]===42&&b[1]===0&&b.length>=24&&a.length===9&&a[1]===META&&
    a[2]===mint&&a[3]===authority&&signer(a[3])&&signer(a[4])&&a[6]===SYSTEM&&
    a[7]===INSTRUCTIONS&&[META,program].includes(a[8]);
   if(!v3&&!v1)continue;
   const payer=a[v3?3:4];
   if(children.length===3&&children.every(({ix},i)=>{
    const d=bytes(ix.data),x=ix.accounts;
    if(ix.programId!==SYSTEM)return false;
    if(ix.parsed)return !x.length&&parsedFunding(ix,i,payer,a[0]);
    if(!d||d.length<4)return false;
    if(i===0)return x.length===2&&x[0]===payer&&x[1]===a[0]&&d.length===12&&d.readUInt32LE()===2;
    if(x.length!==1||x[0]!==a[0])return false;
    return i===1?d.length===12&&d.readUInt32LE()===8:
      d.length===36&&d.readUInt32LE()===1&&d.subarray(4).equals(pkBytes(META));
   })){accepted.add(p);children.forEach(q=>accepted.add(q));}
  }
 }
 return accepted;
}

const locationOf=p=>({outer:p.instructionIndex,inner:p.innerInstructionIndex});
const unknown=reason=>({mechanism:'unknown',reason,firstEverBirthVerified:false,creatorIdentityInferred:false});

// This reports the executed path in a single receipt. It does not certify
// fungibility, earliest history, a custom binary version or wallet ownership.
// Mainnet ProgramData (upgradeable loader), upgrade authority removed.
// Hash covers the ELF with trailing zero padding stripped. This pinned
// deployment reference does not establish equivalence to a source build.
const METADATA_DEPLOYMENT=Object.freeze({
 programData:"PwDiXFxQsGra4sFFTT8r1QWRMd4vfumiWC1jfWNfdYT",
 upgradeSlot:380725176,
 immutableAtSlot:482082591,
 programCodeSHA256:"8fdb14984e4756f3157881754fdc9444646b15cad27a5c78fa249dc5f507e3a7",
 sourceBuildVerified:false
});
// Metaplex CreateV1, narrowly scoped to direct fungible mint creation.
// Merely attaching metadata, or a token name or suffix, cannot select this path.
// Deployment identity and binary correspondence require separate evidence.
function fungibleCreateV1(parent,mint,program,birth,info,signer){
 if(!parent||parent.innerInstructionIndex!==null||parent.ix.programId!==META||
    program!==CLASSIC||birth.creationMethod!=='system_create_account'||!signer(mint))return false;
 const a=parent.ix.accounts,d=bytes(parent.ix.data);
 if(a.length!==9||a[0]!==pda(META,[Buffer.from('metadata'),pkBytes(META),pkBytes(mint)])||
    a[1]!==META||a[2]!==mint||a[3]!==info.mintAuthority||a[4]!==birth.creationPayer||a[5]!==a[3]||
    !signer(a[3])||!signer(a[4])||a[6]!==SYSTEM||a[7]!==INSTRUCTIONS||a[8]!==program||
    d?.[0]!==42||d[1]!==0)return false;
 let off=2;
 for(const max of [32,10,200]){
  if(off+4>d.length)return false;
  const n=d.readUInt32LE(off);off+=4;
  if(n>max||off+n>d.length)return false;
  new TextDecoder('utf8',{fatal:true}).decode(d.subarray(off,off+n));off+=n;
 }
 if(off+3>d.length||d.readUInt16LE(off)>10000)return false;
 off+=2;
 const creators=d[off++];
 if(creators===1){
  if(off+4>d.length)return false;
  const count=d.readUInt32LE(off);off+=4;
  if(!count||count>5)return false;
  let total=0;
  for(let i=0;i<count;i++){
   if(off+34>d.length||d[off+32]>1)return false;
   total+=d[off+33];off+=34;
  }
  if(total!==100)return false;
 }else if(creators!==0)return false;
 // No collection, uses, collection details, rule set or print supply.
 return d.length===off+10&&d[off]<=1&&d[off+1]<=1&&d[off+2]===2&&
   d.subarray(off+3).equals(Buffer.from([0,0,0,0,1,info.decimals,0]));
}

function creationPath(mint,tx){
 const {flat,keys,signer}=normalize(tx,mint);
 if(flat.some(({ix})=>ix.parsed&&ix.data!=null))return unknown('mixed_instruction_encodings');
 const decoded=flat.map(p=>({...p,ix:originInstruction(p.ix)}));
 const init=decoded.filter(({ix})=>TOKENS.has(ix.programId)&&
   ['initializeMint','initializeMint2'].includes(ix.parsed?.type)&&ix.parsed.info?.mint===mint);
 if(!init.length)return null;
 if(init.length!==1)return unknown('multiple_initializations');
 const at=init[0],program=at.ix.programId,info=at.ix.parsed.info;
 const trace=verifiedInvocationTree(tx,decoded);
 if(at.ix.accounts.length&&at.ix.parsed.type==='initializeMint'&&at.ix.accounts[1]!==RENT)return unknown('missing_rent_binding');
 if(!trace?.has(at))return unknown('incomplete_invocation_trace');
 const sig=tx.transaction.signatures[0],mi=keys.findIndex(k=>k.pubkey===mint);
 const signatures=tx.transaction.signatures;
 if(!Array.isArray(signatures)||signatures.length!==keys.filter(k=>k.signer).length||
    new Set(signatures).size!==signatures.length||signatures.some(s=>typeof s!=='string'||
      s.length>88||bs58.decode(s).length!==64||/^1+$/.test(s)))return unknown('invalid_signature_set');
 if(tx.meta.preBalances?.[mi]!==0||
    !Number.isSafeInteger(tx.meta.postBalances?.[mi])||tx.meta.postBalances[mi]<=0||
    !address(info.mintAuthority)||!Number.isInteger(info.decimals)||info.decimals<0||info.decimals>255||
    (info.freezeAuthority!=null&&!address(info.freezeAuthority)))return unknown('mint_birth_context_incomplete');
 if(at.ix.parsed.type==='initializeMint'&&(info.rentSysvar??at.ix.accounts[1])!==RENT)return unknown('missing_rent_binding');
 const metaKey=tx.transaction.message.accountKeys?.[mi];
 if(metaKey?.writable===false||metaKey?.source==='lookupTable'&&metaKey.signer===true)
  return unknown('invalid_mint_privileges');
 const parent=trace.get(at);
 if(flat.some(p=>p.innerInstructionIndex===null&&p.ix.stackHeight!=null&&p.ix.stackHeight!==1))
  return unknown('inconsistent_outer_depth');
 const births=[];
 for(const p of decoded){
  if(p.ix.programId!==SYSTEM)continue;
  const ix=p.ix,fields=ix.parsed?.info;
  if(fields?.newAccount!==mint&&ix.accounts[1]!==mint)continue;
  if(fields&&(ix.accounts.length&&(ix.accounts[0]!==fields.source||ix.accounts[1]!==mint)))return unknown('creation_account_mismatch');
  // Program-derived accounts need not sign the outer transaction. A complete
  // successful child CreateAccount proves only that this invocation succeeded.
  const nested=trace.get(p)!=null;
  const c=creation(ix,mint,signer,nested);
  if(!c||c.creationPayer===mint||!trace.has(p)||c.tokenProgram!==program||decoded.indexOf(p)>=decoded.indexOf(at)||
     trace.get(p)!==parent||!keys.some(k=>k.pubkey===c.creationPayer))return unknown('creation_link_unverified');
  births.push({p,c});
 }
 if(births.length!==1)return unknown('unique_creation_required');
 const {p:birth,c}=births[0];
 if(program===CLASSIC?c.space!==82:c.space!==82&&c.space<166)return unknown('inconsistent_mint_space');
 if(parent&&!parent.ix.accounts.includes(mint))return unknown('parent_mint_binding_missing');
 const extensions=[],issuance=[];
 const companions=parent?new Set():directCompanions(decoded,at,trace,mint,program,signer);
 let direct=true;
 for(const p of decoded){
  const ix=p.ix,type=ix.parsed?.type,i=ix.parsed?.info;
  if(companions.has(p)||p===at||p===birth||ix.programId===COMPUTE_BUDGET&&p.innerInstructionIndex===null)continue;
  if(TOKENS.has(ix.programId)&&((type==='closeAccount'&&[i?.account,i?.mint].includes(mint))||
     (!type&&ix.accounts.includes(mint)&&[0,9,20].includes(bytes(ix.data)?.[0]))))return unknown('ambiguous_lifecycle');
  if(ix.programId!==program||i?.mint!==mint){direct=false;continue;}
  if(extensionKinds.has(type)&&program!==CLASSIC&&trace.get(p)===parent&&
     decoded.indexOf(birth)<decoded.indexOf(p)&&decoded.indexOf(p)<decoded.indexOf(at)&&c.space>=166){
   if(ix.accounts.length&&ix.accounts[0]!==mint)return unknown('extension_mint_mismatch');
   if(extensions.some(x=>x.type===type))return unknown('duplicate_extension');
   extensions.push({type,...locationOf(p)});continue;
  }
  const issued=tokenIssuanceInstructionFields(ix,mint);
  if(issued&&(!issued.checked||issued.decimals===info.decimals)&&trace.has(p)&&decoded.indexOf(p)>decoded.indexOf(at)&&keys.some(k=>k.pubkey===issued.destination)){
   issuance.push({amountRaw:issued.amount,destination:issued.destination,...locationOf(p)});
   if(p.innerInstructionIndex!==null)direct=false;
  }else direct=false;
 }
 const extensionBytes={
   initializeTransferFeeConfig:108,initializeMintCloseAuthority:32,initializeMetadataPointer:64,initializeGroupPointer:64,
   initializeGroupMemberPointer:64,initializeTransferHook:64,initializePermanentDelegate:32
 };
 const minimumSpace=extensions.reduce((n,x)=>n+4+(extensionBytes[x.type]??0),0);
 if(extensions.length&&166+minimumSpace>c.space)return unknown('inconsistent_extension_space');
 const proof=verifyBoundedCreatorOrigin(tx,mint);
 let protocol=null;
 if(parent&&proof?.verified&&proof.programId===parent.ix.programId&&proof.creationSignature===sig){
  const kind=launchPrograms.get(proof.programId);
  if(kind==='pump_fun'){
   const launch=decodePumpFunCreate({instruction:parent.ix,transaction:tx,mint,programId:proof.programId});
   if(proof.role==='protocol_launch_creator_argument_holder_reward'){
    const disc=createHash('sha256').update('global:create_v2').digest().subarray(0,8);
    const calls=decoded.filter(p=>p.innerInstructionIndex===null&&p.ix.programId===proof.programId&&
      p.ix.accounts[0]===mint&&bytes(p.ix.data)?.subarray(0,8).equals(disc));
    if(calls.length===1&&calls[0]===parent)protocol=kind;
   }else if(launch?.creator===proof.creator)protocol=kind;
  }else if(kind==='raydium_launchlab'&&proof.creationInstructionIndex===parent.instructionIndex&&
    proof.creationInnerInstructionIndex===parent.innerInstructionIndex)protocol=kind;
  else if(kind==='meteora_dbc'&&parent.innerInstructionIndex===null&&parent.ix.accounts[3]===mint&&
    bytes(parent.ix.data)?.subarray(0,8).equals(Buffer.from('8c55d7b06636684f','hex')))protocol=kind;
 }
 const nativeCreate=!proof&&tx.slot>METADATA_DEPLOYMENT.upgradeSlot&&
   at.ix.parsed.type==='initializeMint2'&&fungibleCreateV1(parent,mint,program,c,info,signer);
 const mechanism=protocol||(nativeCreate?'metaplex_create_v1':null)||(!parent&&direct&&!proof?(program===CLASSIC?'direct_spl':'token_2022'):'unknown');
 return {mechanism,reason:protocol?'decoded_protocol_creation':nativeCreate?'metaplex_fungible_creation_cpi':parent?'unverified_program_provenance':
   direct?'top_level_system_creation_and_token_initialization':'additional_program_or_instruction_unresolved',
   signature:sig,slot:tx.slot,tokenProgram:program,programFamily:program===CLASSIC?'spl_token':'token_2022',
   creationMethod:c.creationMethod,creation:locationOf(birth),initialization:locationOf(at),instruction:at.ix.parsed.type,
   parent:parent?{programId:parent.ix.programId,...locationOf(parent)}:null,
   ...(nativeCreate?{programEvidence:{instruction:'CreateV1',programId:META,metadata:parent.ix.accounts[0],
     deploymentReference:METADATA_DEPLOYMENT,scope:'successful_invocation'}}:{}),
   observedExtensionInstructions:extensions.slice(0,16),extensionLayoutVerified:false,
   issuance:issuance.slice(0,8),issuanceCount:issuance.length,initialDistributionComplete:false,
   initialMintAuthority:info.mintAuthority,decimals:info.decimals,
   creatorEvidence:protocol?{address:proof.creator,role:proof.role,decoder:proof.decoderVersion}:null,
   creatorIdentityInferred:false,
   fungibilityVerified:false,firstEverBirthVerified:false,accountRecreationExcluded:false,scope:'transaction_local'};
}

export function identifyMintCreation(mint,receipts=[],quarantined=[]){
 if(!address(mint)||!Array.isArray(receipts)||receipts.length>16)return unknown('invalid_receipt_set');
 if(quarantined.length)return unknown('conflicting_receipts');
 const found=new Map(),seen=new Map();
 for(const tx of receipts){
  try{
   if(Buffer.byteLength(JSON.stringify(tx))>262144)return unknown('receipt_limit');
   const signature=tx.transaction.signatures[0];
   if(seen.has(signature)&&!isDeepStrictEqual(seen.get(signature),tx))return unknown('conflicting_receipts');
   seen.set(signature,tx);
   const msg=tx.transaction.message,loaded=tx.meta.loadedAddresses;
   if(![...(msg.staticAccountKeys||msg.accountKeys),...(loaded?.writable||[]),...(loaded?.readonly||[])].some(k=>key(k)===mint))continue;
   const result=creationPath(mint,tx);
   if(!result)continue;
   if(!result.signature)return result;
   found.set(result.signature,result);
  }catch{return unknown('incomplete_or_malformed_receipt');}
 }
 return found.size===1?[...found.values()][0]:unknown(found.size?'multiple_birth_candidates':'creation_not_observed');
}

// Project verified full originals when the cached copy was compacted. Any
// conflicting representation keeps the origin unresolved across read paths.
export function projectMintCreation(observation,restored=null,now=Date.now()){
 try{
  const {mint,transactionCache:cache=[]}=observation;
  if(!Array.isArray(cache)||cache.length>4||cache.some(tx=>Buffer.byteLength(JSON.stringify(tx))>24000))
   return unknown('cache_limit');
  if(observation.creator?.status==='attribution_conflict'||observation.tokenOriginRecoveryDiagnostics?.some(
    d=>d.reason==='conflicting_receipts_quarantined')||restored?.quarantinedSignatures?.length)
   return unknown('conflicting_receipts');
  const originals=restored?.receipts||[];
  if(originals.length>12||originals.some(r=>r.semanticConflict))return unknown('archive_conflict');
  const receipts=originals.map(r=>r.transaction);
  for(const tx of cache){
   const sig=tx.transaction.signatures[0];
   const full=originals.find(r=>r.transaction.transaction.signatures[0]===sig);
   if(!full){receipts.push(tx);continue;}
   const bound=observation.transactionCacheProvenance?.[sig]?.originalReceiptHash;
   if((bound&&bound!==full.receiptHash)||(!isDeepStrictEqual(tx,full.transaction)&&
      !isDeepStrictEqual(tx,genericMintReceiptForCache(full.transaction,mint))&&
      !isGenericMintLogRestoration(tx,full.transaction,mint)))return unknown('conflicting_receipts');
  }
  if(receipts.some(tx=>tx.blockTime>now/1000))return unknown('future_receipt');
  return identifyMintCreation(mint,receipts);
 }catch{return unknown('invalid_receipt_set');}
}
