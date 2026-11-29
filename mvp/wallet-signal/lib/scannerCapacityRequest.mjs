import {ScannerDenied} from './scannerRequestContext.mjs';

const endpointNames={alchemy:['ALCHEMY_RPC_URL','ALCHEMY_SOLANA_ARCHIVE_RPC_URL'],helius:['HELIUS_RPC_URL'],configured_rpc:['SOLANA_RPC_URL','RPC_URL']};
const maxBytes=2000000;
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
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
  if(!plain(operation)||operation.jsonrpc!=='2.0'||typeof operation.method!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,95}$/.test(operation.method)||operation.params!==undefined&&!Array.isArray(operation.params))throw new ScannerDenied('INVALID_RPC_OPERATION',400);
  const item={method:operation.method,calls:1};
  if(operation.method==='getTransactionsForAddress'){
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
export function classifyCapacityRequest(input,init,{env=process.env,strict=false}={}){
 const url=new URL(typeof input==='string'||input instanceof URL?input:input.url);
 if(url.protocol!=='https:')throw new ScannerDenied('PROVIDER_HTTPS_REQUIRED');
 if(url.hostname.endsWith('.supabase.co')){
  if(!strict)return null;
  let vault;try{vault=new URL(env.SUPABASE_URL);}catch{}
  if(vault?.origin===url.origin&&/^\/(rest|auth|storage)\/v1\//.test(url.pathname))return null;
  throw new ScannerDenied('PROVIDER_NOT_CONFIGURED');
 }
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
