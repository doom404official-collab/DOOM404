import {PublicKey,SystemInstruction,TransactionInstruction} from '@solana/web3.js';
import bs58 from 'bs58';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {verifyBoundedCreatorOrigin} from './boundedCreatorOriginV2.mjs';
import {compactInvocationTrace,verifiedCpiInvocationCoordinates} from './tokenCpiInvocationEvidence.mjs';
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
function creation(ix,mint,signer){
 if(ix.programId!==SYSTEM)return null;
 try{let i=ix.parsed?.info,type=ix.parsed?.type;
 if(!i){const raw=new TransactionInstruction({programId:new PublicKey(SYSTEM),keys:ix.accounts.map(pubkey=>({pubkey:new PublicKey(pubkey),isSigner:signer(pubkey),isWritable:true})),data:bytes(ix.data)});type=SystemInstruction.decodeInstructionType(raw);const d=type==='Create'?SystemInstruction.decodeCreateAccount(raw):type==='CreateWithSeed'?SystemInstruction.decodeCreateWithSeed(raw):null;if(!d)return null;i={newAccount:d.newAccountPubkey.toBase58(),source:d.fromPubkey.toBase58(),owner:d.programId.toBase58(),space:d.space,...(d.basePubkey?{base:d.basePubkey.toBase58(),seed:d.seed}:{})};}
 if(!['createAccount','createAccountWithSeed','Create','CreateWithSeed'].includes(type)||i.newAccount!==mint||!TOKENS.has(i.owner)||!Number.isSafeInteger(i.space)||i.space<82||!address(i.source)||!signer(i.source))return null;
 const seeded=['createAccountWithSeed','CreateWithSeed'].includes(type);
 if(!seeded&&!signer(mint))return null;
 if(seeded){if(!address(i.base)||!signer(i.base)||typeof i.seed!=='string'||Buffer.byteLength(i.seed)>32)return null;const hash=createHash('sha256').update(Buffer.concat([new PublicKey(i.base).toBuffer(),Buffer.from(i.seed),new PublicKey(i.owner).toBuffer()])).digest();if(new PublicKey(hash).toBase58()!==mint)return null;}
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
 const row={type:'MINT_INITIALIZATION',mint,signature,slot:tx.slot,timestamp:tx.blockTime,instructionIndex:p.instructionIndex,innerInstructionIndex:p.innerInstructionIndex,tokenProgram:p.ix.programId,decimals:i.decimals,initialMintAuthority:i.mintAuthority,initialFreezeAuthority:i.freezeAuthority??null,initialFreezeAuthorityStatus:i.freezeAuthority===undefined?'not_reported':i.freezeAuthority===null?'verified_absent':'observed_authority',receiptLocalInitializationVerified:true,firstEverBirthVerified:false,accountRecreationExcluded:false,creatorIdentityEstablished:false,beneficialOwnershipEstablished:false,receiptSha256,source:'retained_successful_rpc_receipt',decoderVersion:GENERIC_MINT_ORIGIN_DECODER};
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
 for(const tx of receipts){try{if(Buffer.byteLength(JSON.stringify(tx))>24000)continue;const r=inspectGenericMintOrigin({mint,transaction:tx}),sig=tx.transaction?.signatures?.[0],semantic=JSON.stringify([r.facts,r.cpiIssuanceFacts].map(xs=>xs.map(({receiptSha256,...row})=>row)));if(groups.has(sig)&&groups.get(sig)!==semantic)conflicts.add(sig);else groups.set(sig,semantic);if(seen.has(sig))continue;seen.add(sig);facts.push(...r.facts);cpiIssuanceFacts.push(...r.cpiIssuanceFacts);diagnostics.push(...r.diagnostics);}catch{}}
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
