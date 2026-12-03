import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {ScannerDenied} from './scannerRequestContext.mjs';

const address=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
const canonicalAddress=x=>{if(!address(x))return false;try{return new PublicKey(x).toBase58()===x;}catch{return false;}};
const signature=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(x);
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const keys=(x,allowed)=>plain(x)&&Object.keys(x).every(k=>allowed.includes(k));
// Loader metadata fits in 45 bytes. A fixed header prevents downloading the
// executable payload merely to independently verify upgrade control.
const headerSlice=options=>options?.dataSlice===undefined?null:
 keys(options.dataSlice,['offset','length'])&&options.dataSlice.offset===0&&options.dataSlice.length===64&&options.encoding==='base64'?{offset:0,length:64}:false;
// Only fixed transport-validation codes may leave this engineering boundary.
// Provider bodies, exception messages and configured URLs remain private.
const referenceDiagnostics=new Set([
 'REFERENCE_BODY_MISSING','REFERENCE_RESPONSE_BYTE_LIMIT','REFERENCE_CONTENT_LENGTH_MISMATCH',
 'REFERENCE_JSON_INVALID','REFERENCE_RPC_ENVELOPE_INVALID','REFERENCE_RECEIPT_BINDING_FAILURE',
 'REFERENCE_SIGNATURE_PAGE_INVALID','REFERENCE_INDEXED_PAGE_INVALID',
 'REFERENCE_ACCOUNT_BATCH_BINDING_FAILURE','REFERENCE_PROGRAM_METADATA_BINDING_FAILURE',
 'REFERENCE_TOTAL_BYTE_LIMIT',
 'REFERENCE_RPC_VERSION_INVALID','REFERENCE_RPC_ID_MISMATCH','REFERENCE_RPC_RESULT_MISSING',
 'REFERENCE_RPC_ERROR','REFERENCE_RPC_METHOD_NOT_FOUND','REFERENCE_RPC_INVALID_PARAMS',
 'REFERENCE_RPC_INDEX_EXCLUDED','REFERENCE_RPC_NODE_UNHEALTHY','REFERENCE_RPC_INTERNAL_ERROR'
]);
const fail=code=>{throw referenceDiagnostics.has(code)?new ScannerDenied(code):Object.assign(Error(code),{code});};
export const REFERENCE_DOWNLOAD_LIMITS=Object.freeze({operations:8,responseBytes:2000000,totalRawBytes:4000000,deadlineMs:33000});
// Engineering metadata lookup contract only; these layout facts establish no
// pool safety, creator role or runtime scoring eligibility. Pinned MIT SDK:
// MeteoraAg/dynamic-bonding-curve-sdk@cb789c05b152c6aef575a73ff5c391ff1b6dc25b
// packages/dynamic-bonding-curve/src/services/state.ts
// (8eea759487f995dfa2b191b9b4543edfbfbdd7e1) and
// packages/dynamic-bonding-curve/src/idl/dynamic-bonding-curve/idl.json
// (5a2589a932b420c090664fc4150417d58025b289).
export const REFERENCE_DBC_METADATA_CONTRACT=Object.freeze({program:'dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',dataSize:424,mintOffset:136,sliceBytes:32,maxAccounts:128,responseBytes:65536,discriminators:Object.freeze(['cmrfVvtHrjd','gnXMCshfb9U'])});
// Fixed V2 metadata layout facts from published @metaplex-foundation/genesis
// 0.44.0 (declared Apache-2.0), npm gitHead f6828070e80e5a7d16ef5ceca3cd1971bc81f089.
// src/generated/accounts/genesisAccountV2.ts SHA256
// 898818da23deb969b89397473edd4591574e2b2176fe795c7fa7cfc54485d063.
// The one-byte Key.GenesisAccountV2 value is 18, not an Anchor discriminator.
// Variable Genesis V1/BondingCurve layouts are deliberately unsupported here.
export const REFERENCE_GENESIS_V2_METADATA_CONTRACT=Object.freeze({program:'GNS1S5J5AspKXgpjz6SvKL66kPaKWAhaGRhCqPRxii2B',dataSize:136,mintOffset:40,sliceBytes:32,maxAccounts:128,responseBytes:65536,discriminators:Object.freeze(['K'])});
// Candidate catalog metadata only. SDK0.4.15 MintLayout and AccountType.Mint;
// sizes202/234/278 are getMintLen(MintCloseAuthority/TransferHook/TransferFeeConfig).
export const REFERENCE_MINT_METADATA_CONTRACT=Object.freeze({programs:Object.freeze({'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA':Object.freeze([82]),'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb':Object.freeze([82,202,234,278])}),maxAccounts:128,responseBytes:65536,sliceBytes:0});
const programMetadataContract=(program,options)=>{
 if(program===REFERENCE_DBC_METADATA_CONTRACT.program)return REFERENCE_DBC_METADATA_CONTRACT;
 if(program===REFERENCE_GENESIS_V2_METADATA_CONTRACT.program)return REFERENCE_GENESIS_V2_METADATA_CONTRACT;
 const sizes=Object.hasOwn(REFERENCE_MINT_METADATA_CONTRACT.programs,program)?REFERENCE_MINT_METADATA_CONTRACT.programs[program]:null,size=options?.filters?.[0]?.dataSize;
 return sizes?.includes(size)?{...REFERENCE_MINT_METADATA_CONTRACT,program,dataSize:size,kind:'mint_candidate',mintOffset:0}:null;
};
function activeAuthorityPrefix(value){try{if(typeof value!=='string'||value.length<1||value.length>9)return null;const b=Buffer.from(bs58.decode(value));return typeof value==='string'&&b.length>=5&&b.length<=6&&b.subarray(0,4).equals(Buffer.from([1,0,0,0]))&&bs58.encode(b)===value?b.subarray(4):null;}catch{return null;}}
function normalizeMintMetadata(target,options,c){
 const f=options?.filters,extended=c.dataSize!==82;
 if(!canonicalAddress(target)||!keys(options,['encoding','commitment','withContext','dataSlice','filters'])||options.encoding!=='base64'||options.commitment!=='finalized'||options.withContext!==true||!keys(options.dataSlice,['offset','length'])||options.dataSlice.offset!==0||options.dataSlice.length!==0||!Array.isArray(f)||f.length!==(extended?4:3)||!keys(f[0],['dataSize'])||f[0].dataSize!==c.dataSize||!keys(f[1],['memcmp'])||!keys(f[1].memcmp,['offset','bytes'])||f[1].memcmp.offset!==45||f[1].memcmp.bytes!=='2'||!keys(f[2],['memcmp'])||!keys(f[2].memcmp,['offset','bytes'])||f[2].memcmp.offset!==0||!activeAuthorityPrefix(f[2].memcmp.bytes)||extended&&(!keys(f[3],['memcmp'])||!keys(f[3].memcmp,['offset','bytes'])||f[3].memcmp.offset!==165||f[3].memcmp.bytes!=='2'))fail('INVALID_REFERENCE_PROGRAM_METADATA');
 return [target,{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:0,length:0},filters:structuredClone(f)}];
}

function metadataPrefix(value){
 try{if(typeof value!=='string'||value.length<1||value.length>3)return null;const bytes=Buffer.from(bs58.decode(value));return bytes.length>=1&&bytes.length<=2&&bs58.encode(bytes)===value?bytes:null;}catch{return null;}
}
export function engineeringReferenceEnabled(env){
 return env.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'&&env.VERCEL_GIT_COMMIT_REF==='integration/glitch-app-main-20261118'&&env.GLITCH_SCANNER_CAPACITY_MODE==='provider'&&env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering';
}
/** Offline engineering transport only. It accepts public RPC lookup parameters,
 * never scanner observations, classification assertions, credentials or URLs. */
export function normalizeReferenceOperations(operations){
 if(!Array.isArray(operations)||operations.length<1||operations.length>REFERENCE_DOWNLOAD_LIMITS.operations)fail('INVALID_REFERENCE_OPERATIONS');
 return operations.map(op=>{
  if(!keys(op,['method','params','provider'])||!['alchemy','helius'].includes(op.provider||'alchemy')||!Array.isArray(op.params))fail('INVALID_REFERENCE_OPERATION');
  const [target,options]=op.params;let params;
  if(op.method==='getTransaction'){
   if(!signature(target)||op.params.length>2||options!==undefined&&!keys(options,['encoding','commitment','maxSupportedTransactionVersion'])||options?.encoding&&options.encoding!=='jsonParsed'||options?.commitment&&options.commitment!=='finalized'||options?.maxSupportedTransactionVersion!==undefined&&![0,1].includes(options.maxSupportedTransactionVersion))fail('INVALID_REFERENCE_TRANSACTION');
   params=[target,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:options?.maxSupportedTransactionVersion??1}];
  }else if(op.method==='getSignaturesForAddress'){
   if(!address(target)||op.params.length>2||options!==undefined&&!keys(options,['limit','before','until','commitment'])||options?.commitment&&options.commitment!=='finalized'||options?.before!==undefined&&!signature(options.before)||options?.until!==undefined&&!signature(options.until))fail('INVALID_REFERENCE_SIGNATURE_PAGE');
   const limit=options?.limit??100;if(!Number.isInteger(limit)||limit<1||limit>1000)fail('INVALID_REFERENCE_SIGNATURE_PAGE');
   params=[target,{commitment:'finalized',limit,...(options?.before?{before:options.before}:{}),...(options?.until?{until:options.until}:{})}];
  }else if(op.method==='getTransactionsForAddress'){
   if(!address(target)||op.params.length!==2||!keys(options,['limit','sortOrder','paginationToken','transactionDetails','commitment','encoding','maxSupportedTransactionVersion','filters'])||options.transactionDetails&&options.transactionDetails!=='full'||options.commitment&&options.commitment!=='finalized'||options.encoding&&options.encoding!=='jsonParsed'||options.maxSupportedTransactionVersion!==undefined&&![0,1].includes(options.maxSupportedTransactionVersion)||options.filters!==undefined&&(!keys(options.filters,['status'])||options.filters.status!=='succeeded'))fail('INVALID_REFERENCE_INDEXED_PAGE');
   const limit=options.limit??4;if(!Number.isInteger(limit)||limit<1||limit>12||!['asc','desc'].includes(options.sortOrder||'asc')||options.paginationToken!==undefined&&(typeof options.paginationToken!=='string'||!options.paginationToken.length||options.paginationToken.length>2048))fail('INVALID_REFERENCE_INDEXED_PAGE');
   params=[target,{transactionDetails:'full',sortOrder:options.sortOrder||'asc',limit,commitment:'finalized',encoding:'jsonParsed',maxSupportedTransactionVersion:options.maxSupportedTransactionVersion??1,filters:{status:'succeeded'},...(options.paginationToken?{paginationToken:options.paginationToken}:{})}];
  }else if(op.method==='getProgramAccounts'){
   const c=programMetadataContract(target,options),f=options?.filters;
   if(c?.kind==='mint_candidate'){if(op.params.length!==2)fail('INVALID_REFERENCE_PROGRAM_METADATA');return {method:op.method,params:normalizeMintMetadata(target,options,c),provider:op.provider||'alchemy'};}
   if(!c||!canonicalAddress(target)||op.params.length!==2||!keys(options,['encoding','commitment','withContext','dataSlice','filters'])||options.encoding!=='base64'||options.commitment!=='finalized'||options.withContext!==true||!keys(options.dataSlice,['offset','length'])||options.dataSlice.offset!==c.mintOffset||options.dataSlice.length!==c.sliceBytes||!Array.isArray(f)||f.length!==3||!keys(f[0],['dataSize'])||f[0].dataSize!==c.dataSize||!keys(f[1],['memcmp'])||!keys(f[1].memcmp,['offset','bytes'])||f[1].memcmp.offset!==0||!c.discriminators.includes(f[1].memcmp.bytes)||!keys(f[2],['memcmp'])||!keys(f[2].memcmp,['offset','bytes'])||f[2].memcmp.offset!==c.mintOffset||!metadataPrefix(f[2].memcmp.bytes))fail('INVALID_REFERENCE_PROGRAM_METADATA');
   params=[target,{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:c.mintOffset,length:c.sliceBytes},filters:[{dataSize:c.dataSize},{memcmp:{offset:0,bytes:f[1].memcmp.bytes}},{memcmp:{offset:c.mintOffset,bytes:f[2].memcmp.bytes}}]}];
  }else if(op.method==='getMultipleAccounts'){
   if(!Array.isArray(target)||target.length<1||target.length>100||target.some(x=>!canonicalAddress(x))||new Set(target).size!==target.length||op.params.length>2||options!==undefined&&!keys(options,['encoding','commitment','dataSlice'])||options?.commitment!==undefined&&options.commitment!=='finalized'||options?.encoding!==undefined&&!['base64','jsonParsed'].includes(options.encoding)||headerSlice(options)===false)fail('INVALID_REFERENCE_ACCOUNT_BATCH');
   params=[[...target],{encoding:options?.encoding??'base64',commitment:'finalized',...(headerSlice(options)?{dataSlice:headerSlice(options)}:{})}];
  }else if(['getAccountInfo','getTokenLargestAccounts','getTokenSupply'].includes(op.method)){
   if(!address(target)||op.params.length>2||options!==undefined&&!keys(options,['encoding','commitment','dataSlice'])||options?.commitment&&options.commitment!=='finalized'||options?.encoding&&op.method!=='getAccountInfo'||options?.encoding&&!['base64','jsonParsed'].includes(options.encoding)||headerSlice(options)===false||options?.dataSlice!==undefined&&op.method!=='getAccountInfo')fail('INVALID_REFERENCE_ACCOUNT');
   params=[target,{commitment:'finalized',...(op.method==='getAccountInfo'?{encoding:options?.encoding||'jsonParsed'}:{}),...(headerSlice(options)?{dataSlice:headerSlice(options)}:{})}];
  }else if(op.method==='getTokenAccountsByOwner'){
   const filter=op.params[1],config=op.params[2];
   if(!address(target)||op.params.length!==3||!keys(filter,['mint'])||!address(filter.mint)||!keys(config,['encoding','commitment'])||config.encoding!=='jsonParsed'||config.commitment!=='finalized')fail('INVALID_REFERENCE_OWNER_ACCOUNTS');
   params=[target,{mint:filter.mint},{encoding:'jsonParsed',commitment:'finalized'}];
  }else fail('REFERENCE_METHOD_NOT_ALLOWED');
  return {method:op.method,params,provider:op.provider||'alchemy'};
 });
}

/** Retain complete wire UTF8, not JSON.stringify(JSON.parse(...)): native u64
 * values must remain exact for the independent Python/decimal review. */
export async function readCompleteReferenceResponse(response,{id,operation,signal,maxBytes=REFERENCE_DOWNLOAD_LIMITS.responseBytes}={}){
 if(!Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>REFERENCE_DOWNLOAD_LIMITS.responseBytes)fail('INVALID_REFERENCE_BYTE_LIMIT');
 if(operation?.method==='getProgramAccounts'){const c=programMetadataContract(operation.params?.[0],operation.params?.[1]);if(!c)fail('INVALID_REFERENCE_PROGRAM_METADATA');maxBytes=Math.min(maxBytes,c.responseBytes);}
 if(response?.status===429){const n=Number(response.headers.get('retry-after'));throw new ScannerDenied('REFERENCE_PROVIDER_THROTTLED',429,Number.isFinite(n)&&n>=1&&n<=60?Math.ceil(n):5);}
 if(!response?.ok)throw new ScannerDenied('REFERENCE_PROVIDER_UNAVAILABLE',503,5);
 const reader=response.body?.getReader();if(!reader)fail('REFERENCE_BODY_MISSING');
 const declared=response.headers.get('content-length');if(declared!==null&&(!/^\d+$/.test(declared)||BigInt(declared)>BigInt(maxBytes))){await reader.cancel();fail('REFERENCE_RESPONSE_BYTE_LIMIT');}
 let size=0;const chunks=[];const abort=()=>{void reader.cancel().catch(()=>{});};signal?.addEventListener('abort',abort,{once:true});
 try{for(;;){signal?.throwIfAborted();const part=await reader.read();signal?.throwIfAborted();if(part.done)break;size+=part.value.byteLength;if(size>maxBytes){await reader.cancel();fail('REFERENCE_RESPONSE_BYTE_LIMIT');}chunks.push(part.value);}}
 finally{signal?.removeEventListener('abort',abort);reader.releaseLock();}
 if(declared!==null&&!response.headers.get('content-encoding')&&BigInt(declared)!==BigInt(size))fail('REFERENCE_CONTENT_LENGTH_MISMATCH');
 const rawRpcUtf8=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));let body;
 try{body=JSON.parse(rawRpcUtf8);}catch{fail('REFERENCE_JSON_INVALID');}
 if(!plain(body))fail('REFERENCE_RPC_ENVELOPE_INVALID');
 if(body.jsonrpc!=='2.0')fail('REFERENCE_RPC_VERSION_INVALID');
 if(body.id!==id)fail('REFERENCE_RPC_ID_MISMATCH');
 if(body.error){
  // Only pinned numeric protocol errors select fixed diagnostics. Never copy
  // provider messages/data, identifiers or URLs into the public response.
  const code=plain(body.error)?body.error.code:null;
  const diagnostic=new Map([
   [-32601,'REFERENCE_RPC_METHOD_NOT_FOUND'],[-32602,'REFERENCE_RPC_INVALID_PARAMS'],
   [-32010,'REFERENCE_RPC_INDEX_EXCLUDED'],[-32005,'REFERENCE_RPC_NODE_UNHEALTHY'],
   [-32603,'REFERENCE_RPC_INTERNAL_ERROR']
  ]).get(code);
  fail(diagnostic||'REFERENCE_RPC_ERROR');
 }
 if(!Object.hasOwn(body,'result'))fail('REFERENCE_RPC_RESULT_MISSING');
 const result=body.result;
 if(operation.method==='getTransaction'&&result!==null&&(result?.transaction?.signatures?.[0]!==operation.params[0]||!Number.isSafeInteger(result.slot)||!Object.hasOwn(result.meta||{},'err')))fail('REFERENCE_RECEIPT_BINDING_FAILURE');
 if(operation.method==='getSignaturesForAddress'&&(!Array.isArray(result)||result.length>operation.params[1].limit||result.some(x=>!signature(x?.signature)||!Number.isSafeInteger(x.slot)||!Object.hasOwn(x,'err'))))fail('REFERENCE_SIGNATURE_PAGE_INVALID');
 if(operation.method==='getTransactionsForAddress'&&(!Array.isArray(result?.data)||result.data.length>operation.params[1].limit||result.data.some(x=>!signature(x?.transaction?.signatures?.[0])||!Number.isSafeInteger(x.slot)||!Object.hasOwn(x.meta||{},'err'))))fail('REFERENCE_INDEXED_PAGE_INVALID');
 if(operation.method==='getMultipleAccounts'&&(!plain(result)||!plain(result.context)||!Number.isSafeInteger(result.context.slot)||result.context.slot<0||!Array.isArray(result.value)||result.value.length!==operation.params[0].length||result.value.some(x=>x!==null&&!plain(x))))fail('REFERENCE_ACCOUNT_BATCH_BINDING_FAILURE');
 if(operation.method==='getProgramAccounts'){
  const normalized=normalizeReferenceOperations([operation])[0],c=programMetadataContract(normalized.params[0],normalized.params[1]),prefix=c.kind==='mint_candidate'?null:metadataPrefix(normalized.params[1].filters[2].memcmp.bytes),seen=new Set();
  if(!keys(result,['context','value'])||!keys(result.context,['slot','apiVersion'])||!Number.isSafeInteger(result.context.slot)||result.context.slot<0||!Array.isArray(result.value)||result.value.length>c.maxAccounts)fail('REFERENCE_PROGRAM_METADATA_BINDING_FAILURE');
  for(const row of result.value){
   const a=row?.account,data=a?.data;
   if(!keys(row,['pubkey','account'])||!canonicalAddress(row.pubkey)||seen.has(row.pubkey)||!keys(a,['lamports','data','owner','executable','rentEpoch','space'])||a.owner!==c.program||a.executable!==false||a.space!==c.dataSize||!Array.isArray(data)||data.length!==2||data[1]!=='base64'||typeof data[0]!=='string')fail('REFERENCE_PROGRAM_METADATA_BINDING_FAILURE');
   const bytes=Buffer.from(data[0],'base64');
   if(bytes.length!==c.sliceBytes||bytes.toString('base64')!==data[0]||prefix&&!bytes.subarray(0,prefix.length).equals(prefix))fail('REFERENCE_PROGRAM_METADATA_BINDING_FAILURE');
   seen.add(row.pubkey);
  }
 }
 return {rawRpcUtf8,rawBytes:size,sha256:createHash('sha256').update(rawRpcUtf8).digest('hex'),available:result!==null};
}

export async function createEngineeringReferenceDownload({operations,mint,env=process.env,fetchImpl=fetch,signal,now=Date.now}={}){
 if(!engineeringReferenceEnabled(env)||!address(mint))fail('ENGINEERING_REFERENCE_UNAVAILABLE');
 const normalized=normalizeReferenceOperations(operations),items=[];let total=0;
 const deadline=AbortSignal.timeout(REFERENCE_DOWNLOAD_LIMITS.deadlineMs),combined=signal?AbortSignal.any([signal,deadline]):deadline;
 for(const [index,operation]of normalized.entries()){
  combined.throwIfAborted();const endpoint=operation.provider==='alchemy'?(env.ALCHEMY_RPC_URL||env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL):env.HELIUS_RPC_URL;
  let url;try{url=new URL(endpoint);}catch{fail('REFERENCE_PROVIDER_NOT_CONFIGURED');}
  if(url.protocol!=='https:')fail('REFERENCE_PROVIDER_NOT_CONFIGURED');
  const id=index+1,response=await fetchImpl(url.href,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id,method:operation.method,params:operation.params}),signal:combined,cache:'no-store'});
  const captured=await readCompleteReferenceResponse(response,{id,operation,signal:combined});total+=captured.rawBytes;if(total>REFERENCE_DOWNLOAD_LIMITS.totalRawBytes)fail('REFERENCE_TOTAL_BYTE_LIMIT');
  items.push({...operation,...captured,...(programMetadataContract(operation.params[0],operation.params[1])?.kind==='mint_candidate'?{metadataScope:'candidate_catalog_only',mintValidityVerified:false,creatorIdentityVerified:false,controlVerified:false}:{}),retrievedAt:new Date(now()).toISOString()});
 }
 combined.throwIfAborted();
 const artifact={schemaVersion:1,kind:'independent_reference_transport',mint,network:'solana-mainnet',commitment:'finalized',sourceSha:env.VERCEL_GIT_COMMIT_SHA,deploymentId:env.VERCEL_DEPLOYMENT_ID,capturedAt:new Date(now()).toISOString(),scope:'Offline reference collection only. No classifications, scanner observations, persistence writes or qualification results are accepted by this transport.',totalRawBytes:total,items};
 const bytes=Buffer.from(JSON.stringify(artifact)),digest=createHash('sha256').update(bytes).digest('hex');
 return new Response(bytes,{headers:{'content-type':'application/octet-stream','content-disposition':'attachment; filename="glitch-reference-'+digest.slice(0,20)+'.json"','content-length':String(bytes.length),'cache-control':'no-store','x-content-type-options':'nosniff','x-glitch-reference-sha256':digest}});
}

export function engineeringReferenceForm(mint){
 if(!address(mint))fail('INVALID_REFERENCE_MINT');
 return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><title>GLITCH engineering reference transport</title><body><h1>Bounded independent reference download</h1><p>Engineering preview only. Complete finalized RPC response files; no scanner facts or qualification archives are written.</p><form method="get"><input type="hidden" name="mint" value="'+mint+'"><input type="hidden" name="reference" value="download-v1"><label>Reference operations JSON<textarea name="operations" rows="12" cols="90" required></textarea></label><p><button type="submit">Download bounded reference artifact</button></p></form></body></html>',{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",'x-content-type-options':'nosniff'}});
}
