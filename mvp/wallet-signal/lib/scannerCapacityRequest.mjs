import {ScannerDenied} from './scannerRequestContext.mjs';
import {classifyScopedScan} from './engineeringScanContract.mjs';
import {classifyScopedLayout} from './engineeringLayoutContract.mjs';

const endpointNames={alchemy:['ALCHEMY_RPC_URL','ALCHEMY_SOLANA_ARCHIVE_RPC_URL'],helius:['HELIUS_RPC_URL'],configured_rpc:['SOLANA_RPC_URL','RPC_URL']};
const maxBytes=2000000;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const base58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function quoteMint(value){
 if(typeof value!=='string'||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value))return false;
 let n=0n,bytes=0;for(const c of value)n=n*58n+BigInt(base58.indexOf(c));
 while(n){bytes++;n>>=8n;}return bytes+(value.match(/^1*/)?.[0].length||0)===32;
}
function configuredQuote(url,input,init,env){
 const matches=[...endpointNames.alchemy,...endpointNames.configured_rpc].some(name=>{
  try{const rpc=new URL(env[name]);return rpc.protocol==='https:'&&rpc.hostname==='solana-mainnet.g.alchemy.com'&&!rpc.port&&!rpc.username&&!rpc.password&&!rpc.search&&!rpc.hash&&/^\/v2\/[^/]+\/?$/.test(rpc.pathname)&&url.origin===rpc.origin&&url.pathname===rpc.pathname.replace(/\/$/,'')+'/swap/v2/order';}catch{return false;}
 });
 if(!matches)return null;
 const method=init?.method??(typeof input==='object'?input.method:undefined)??'GET';
 if(typeof method!=='string'||method.toUpperCase()!=='GET'||init?.body!==undefined||url.username||url.password||url.hash)throw new ScannerDenied('INVALID_QUOTE_REQUEST',400);
 const keys=[...url.searchParams.keys()];
 if(new Set(keys).size!==keys.length||keys.some(k=>!['inputMint','outputMint','amount','slippageBps'].includes(k)))throw new ScannerDenied('INVALID_QUOTE_REQUEST',400);
 const amount=url.searchParams.get('amount'),slippage=url.searchParams.get('slippageBps');
 if(!quoteMint(url.searchParams.get('inputMint'))||!quoteMint(url.searchParams.get('outputMint'))||!/^[1-9][0-9]{0,19}$/.test(amount||'')||BigInt(amount)>18446744073709551615n||slippage!==null&&(!/^(0|[1-9][0-9]{0,4})$/.test(slippage)||Number(slippage)>10000))throw new ScannerDenied('INVALID_QUOTE_REQUEST',400);
 // The existing quote-only REST endpoint consumes the same provider account:
 // verified configuration prices it at100CU/80TCU before transport. It is never
 // an unmetered HTTP exception and cannot build or execute a transaction.
 return {kind:'rpc',provider:'alchemy',calls:1,methods:[{method:'alchemySwapQuoteOrder',calls:1}],transportKind:'quote'};
}
function endpointProvider(url,env,strict){
 for(const [provider,names]of Object.entries(endpointNames))for(const name of names){
  if(!env[name])continue;
  try{if(new URL(env[name]).href===url.href)return provider;}catch{}
 }
 if(strict)return null;
 const host=url.hostname;
 if(host==='solana-mainnet.g.alchemy.com'||host.endsWith('.g.alchemy.com'))return 'alchemy';
 if(host==='mainnet.helius-rpc.com'||host.endsWith('.helius-rpc.com')||host==='mainnet.helius.xyz')return 'helius';
 return null;
}
function operations(body){
 const batch=Array.isArray(body)?body:[body];
 if(!batch.length||batch.length>100)throw new ScannerDenied('INVALID_RPC_BATCH',400);
 const grouped=new Map();
 for(const operation of batch){
  if(!plain(operation)||operation.jsonrpc!=='2.0'||typeof operation.method!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(operation.method)||operation.params!==undefined&&!Array.isArray(operation.params)&&!plain(operation.params))throw new ScannerDenied('INVALID_RPC_OPERATION',400);
  const item={method:operation.method,calls:1};
  if(operation.method==='getTransactionsForAddress'){
   if(operation.params!==undefined&&!Array.isArray(operation.params))throw new ScannerDenied('INVALID_RPC_OPERATION',400);
   const options=operation.params?.[1]??{};
   if(!plain(options))throw new ScannerDenied('INVALID_RPC_OPERATION',400);
   const limit=options.limit??1000;
   if(!Number.isInteger(limit)||limit<1||limit>1000)throw new ScannerDenied('INVALID_RPC_OPERATION',400);
   const responseType=options.transactionDetails??'full';
   if(!['full','signatures'].includes(responseType))throw new ScannerDenied('INVALID_RPC_OPERATION',400);
   item.maxResults=limit;item.responseType=responseType;
  }
  const key=JSON.stringify(item),prior=grouped.get(key);
  if(prior)prior.calls++;else grouped.set(key,item);
 }
 return {calls:batch.length,methods:[...grouped.values()]};
}
/** Classifies the actual transport body. Never accepts a caller-supplied price,
 * lane or account label. Active capacity mode binds RPCs to configured URLs. */
export function classifyCapacityRequest(input,init,{env=process.env,strict=false,scanContext}={}){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.protocol!=='https:')throw new ScannerDenied('PROVIDER_HTTPS_REQUIRED');
 const scan=classifyScopedScan(input,init,{env,scanContext});if(scan)return scan;
 const layout=classifyScopedLayout(input,init,{env,scanContext});if(layout)return layout;
 if(url.hostname.endsWith('.supabase.co')){
  if(!strict)return null;
  let vault;try{vault=new URL(env.SUPABASE_URL);}catch{}
  if(vault?.origin===url.origin&&/^\/(rest|auth|storage)\/v1\//.test(url.pathname))return null;
  throw new ScannerDenied('PROVIDER_NOT_CONFIGURED');
 }
 const quote=configuredQuote(url,input,init,env);if(quote)return quote;
 if(/\/swap\/v2\/order\/?$/.test(url.pathname))throw new ScannerDenied('PROVIDER_NOT_CONFIGURED');
 const provider=endpointProvider(url,env,strict);
 const recognizableRpcHost=endpointProvider(url,{},false)!==null;
 let body;
 if(init?.body!==undefined){
  if(typeof init.body!=='string'||Buffer.byteLength(init.body)>maxBytes)throw new ScannerDenied('INVALID_PROVIDER_BODY',400);
  try{body=JSON.parse(init.body);}catch{if(provider||recognizableRpcHost)throw new ScannerDenied('INVALID_RPC_OPERATION',400);}
 }
 const rpcLooking=plain(body)&&Object.hasOwn(body,'jsonrpc')||Array.isArray(body)&&body.some(x=>plain(x)&&Object.hasOwn(x,'jsonrpc'));
 if(provider||recognizableRpcHost||rpcLooking){
  if(strict&&!provider)throw new ScannerDenied('PROVIDER_NOT_CONFIGURED');
  if(provider==='helius'&&Array.isArray(body)&&body.some(x=>['getTransactionsForAddress','getTransfersByAddress'].includes(x?.method)))throw new ScannerDenied('INVALID_RPC_BATCH',400);
  return {kind:'rpc',provider:provider||'configured_rpc',...operations(body)};
 }
 if(url.hostname==='api.dexscreener.com')return {kind:'market',provider:'market',calls:1,methods:[]};
 return {kind:'other',provider:'other',calls:1,methods:[]};
}
/** A Request object's hidden body must not turn an RPC into a cheap HTTP call.
 * Read only a bounded clone; preserve the original stream for transport. */
export async function inspectCapacityRequest(input,init,options){
 if(init?.body===undefined&&typeof input==='object'&&typeof input?.clone==='function'&&input.body!==null){
  const reader=input.clone().body?.getReader();let size=0;const chunks=[];
  if(reader){const cancel=()=>{reader.cancel(options.signal.reason).catch(()=>{});};options?.signal?.addEventListener('abort',cancel,{once:true});try{while(true){options?.signal?.throwIfAborted();const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>maxBytes){reader.cancel().catch(()=>{});throw new ScannerDenied('INVALID_PROVIDER_BODY',400);}chunks.push(part.value);}}finally{options?.signal?.removeEventListener('abort',cancel);reader.releaseLock();}}
  options?.signal?.throwIfAborted();
  return classifyCapacityRequest(input,{...init,body:Buffer.concat(chunks).toString('utf8')},options);
 }
 return classifyCapacityRequest(input,init,options);
}
