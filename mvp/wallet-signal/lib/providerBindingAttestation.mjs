import {runtimeHeader} from './bigintRuntimeWitness.mjs';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {configuredScanEndpoint} from './engineeringScanContract.mjs';
import {classifyCapacityRequest} from './scannerCapacityRequest.mjs';
import {investigationProviderEndpoints,reliableConnectionDefaults,reliableConnectionEndpoints} from './providerEndpointSelection.mjs';
import {scannerContext,ScannerDenied} from './scannerRequestContext.mjs';

const PROJECT='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e';
const BRANCH='integration/glitch-app-main-20261118';
export const BINDING_NAMESPACE='DOOM404_PROVIDER_BINDING_V1';
// Filled from the reviewed selector/Scan/classifier source byte identities.
export const PROVIDER_BINDING_RESOLVER_SEAL='63217572e5e78a4a3e497ceb088274caa0aa86ffeb0d44bf15837fdaba6a1c0d';
const deny=(code,status=400)=>{throw new ScannerDenied(code,status);};
const plain=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype;
const exact=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const utc=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(x)&&new Date(x).toISOString()===x;
export const bindingHash=x=>createHash('sha256').update(x).digest('hex');

export function providerBindingOperation(request){
 const u=new URL(request.url);
 return request.method==='POST'&&u.pathname==='/api/token-investigation'&&u.searchParams.get('providerBinding')==='attest-v1';
}
export function providerBindingEnabled(env){return env.GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED==='1';}
export function canonicalBindingRequest(body){
 if(!exact(body,['schema','challengeHex','notBeforeUTC','expiresAtUTC'])||body.schema!==BINDING_NAMESPACE||!/^[a-f0-9]{64}$/.test(body.challengeHex||'')||!utc(body.notBeforeUTC)||!utc(body.expiresAtUTC))deny('BINDING_REQUEST_INVALID');
 const n=Date.parse(body.notBeforeUTC),e=Date.parse(body.expiresAtUTC);
 if(e<=n||e-n>300000)deny('BINDING_REQUEST_WINDOW');
 return JSON.stringify({schema:body.schema,challengeHex:body.challengeHex,notBeforeUTC:body.notBeforeUTC,expiresAtUTC:body.expiresAtUTC});
}
export function assertBindingFreshness(body,now=Date.now()){
 canonicalBindingRequest(body);
 if(!Number.isSafeInteger(now)||now<Date.parse(body.notBeforeUTC)||now>=Date.parse(body.expiresAtUTC))deny('BINDING_REQUEST_EXPIRED');
}
export function bindingRuntimeIdentity(env){
 if(env.VERCEL!=='1'||env.VERCEL_ENV!=='preview'||env.VERCEL_PROJECT_ID!==PROJECT||env.VERCEL_GIT_COMMIT_REF!==BRANCH||!/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')||!/^dpl_[A-Za-z0-9]{10,100}$/.test(env.VERCEL_DEPLOYMENT_ID||''))deny('BINDING_RUNTIME_INVALID',503);
 return {projectId:env.VERCEL_PROJECT_ID,deploymentId:env.VERCEL_DEPLOYMENT_ID,candidateSHA:env.VERCEL_GIT_COMMIT_SHA,branch:env.VERCEL_GIT_COMMIT_REF,environment:env.VERCEL_ENV};
}
function accountingProvider(endpoint,env){
 return classifyCapacityRequest(endpoint,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:'provider-binding-local-classification',method:'getAccountInfo',params:[]})},{env,strict:true}).provider;
}
function heliusCredential(endpoint,scan,accounting){
 let u;try{u=new URL(endpoint);}catch{deny('BINDING_ENDPOINT_INVALID',503);}
 if(u.hostname!=='mainnet.helius-rpc.com'){
  if(accounting==='helius'||u.hostname.includes('helius'))deny('BINDING_ENDPOINT_UNSUPPORTED',503);
  return null;
 }
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.pathname!==(scan?'/v1/parsed-events/scan':'/')||[...u.searchParams.keys()].length!==1||u.searchParams.getAll('api-key').length!==1||!u.searchParams.get('api-key'))deny('BINDING_ENDPOINT_INVALID',503);
 if(accounting!=='helius')deny('BINDING_ACCOUNTING_MISMATCH',503);
 return u.searchParams.get('api-key');
}
function fixedTransportSlots(env){
 const s1=investigationProviderEndpoints(env),general=reliableConnectionDefaults(env);
 const defaults=reliableConnectionEndpoints(general.primary,general.fallbacks);
 if(defaults.length>9)deny('BINDING_ENDPOINT_LIMIT',503);
 return [{slot:'d1.scan',endpoint:configuredScanEndpoint(env),scan:true,accounting:'helius'},
  {slot:'s1.primary',endpoint:s1.primary},...(s1.secondary?[{slot:'s1.secondary',endpoint:s1.secondary}]:[]),
  ...defaults.map((endpoint,i)=>({slot:i===0?'reports.default.primary':'reports.default.fallback.'+i,endpoint}))];
}
export function bindingContext(identity,request,slot,endpointClass,accounting){
 return {namespace:BINDING_NAMESPACE,...identity,resolverSeal:PROVIDER_BINDING_RESOLVER_SEAL,transportSlot:slot,endpointClass,accountingProvider:accounting,challengeHex:request.challengeHex,notBeforeUTC:request.notBeforeUTC,expiresAtUTC:request.expiresAtUTC};
}
export function bindingMessage(c){
 return JSON.stringify([c.namespace,c.projectId,c.deploymentId,c.candidateSHA,c.branch,c.environment,c.resolverSeal,c.transportSlot,c.endpointClass,c.accountingProvider,c.challengeHex,c.notBeforeUTC,c.expiresAtUTC]);
}
export function bindingTag(key,context){return createHmac('sha256',Buffer.from(key,'utf8')).update(bindingMessage(context)).digest('hex');}

/** Pure local comparison primitive. Actual selector output is consumed directly.
 * No provider, DNS, debit, secret API, file, cache, trace or logging operation. */
export function createBindingReceipt(env,body,{now=Date.now()}={}){
 assertBindingFreshness(body,now);
 const identity=bindingRuntimeIdentity(env),proofs=[],uncovered=[];
 for(const t of fixedTransportSlots(env)){
  const accounting=t.accounting||accountingProvider(t.endpoint,env),key=heliusCredential(t.endpoint,!!t.scan,accounting);
  if(key===null){uncovered.push({transportSlot:t.slot,endpointClass:'non-helius',accountingProvider:accounting});continue;}
  const context=bindingContext(identity,body,t.slot,t.scan?'helius-mainnet-scan':'helius-mainnet-rpc',accounting);
  proofs.push({context,tag:bindingTag(key,context)});
 }
 return {schema:BINDING_NAMESPACE,identity,resolverSeal:PROVIDER_BINDING_RESOLVER_SEAL,request:JSON.parse(canonicalBindingRequest(body)),generatedAtUTC:new Date(now).toISOString(),proofs,nonHeliusSlots:uncovered,coverage:'D1_SCAN_S1_PRIMARY_SECONDARY_AND_GENERAL_REPORT_DEFAULTS_ONLY'};
}

export async function providerBindingResponse(request,{env=process.env,context=scannerContext.getStore(),clock=Date.now}={}){
 if(!providerBindingEnabled(env))return new Response(null,{status:404});
 if(!providerBindingOperation(request)||new URL(request.url).search!=='?providerBinding=attest-v1'||!/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')||''))deny('BINDING_REQUEST_INVALID');
 if(context?.closed||context?.store?.capacityMode!=='provider'||context?.capacityLane!=='engineering'||!context?.lease||!Number.isSafeInteger(context?.requestDeadlineAt)||context.requestDeadlineAt<=clock())deny('BINDING_ADMISSION_REQUIRED',503);
 const raw=await request.text();if(Buffer.byteLength(raw)>512)deny('BINDING_REQUEST_INVALID');
 let body;try{body=JSON.parse(raw);}catch{deny('BINDING_REQUEST_INVALID');}
 if(raw!==canonicalBindingRequest(body))deny('BINDING_REQUEST_NONCANONICAL');
 const now=clock();
 if(context.closed||context.requestDeadlineAt<=now)deny('BINDING_ADMISSION_REQUIRED',503);
 const receipt=createBindingReceipt(env,body,{now});
 const response=Response.json(receipt,{headers:{'Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Vary':'*'}});
 const header=runtimeHeader(request,env,receipt);
 const completed=clock();
 assertBindingFreshness(body,completed);
 if(context.closed||context.denial||context.requestDeadlineAt<=completed)deny('BINDING_ADMISSION_REQUIRED',503);
 if(header)response.headers.set('X-Glitch-BigInt',header);
 return response;
}

/** Owner-side verifier. Its independently supplied exact context/slot manifest
 * and trusted existing key references are never derived from the receipt. */
export function verifyBindingReceipt(receipt,expected,{keyForSlot,claim,now=Date.now()}={}){
 const slots=expected?.heliusSlots,other=expected?.nonHeliusSlots;
 const slotName=x=>typeof x==='string'&&/^(d1\.scan|s1\.(primary|secondary)|reports\.default\.(primary|fallback\.[1-8]))$/.test(x);
 if(!Array.isArray(slots)||!slots.length||!Array.isArray(other)||slots.length+other.length>12||slots[0]?.transportSlot!=='d1.scan'||slots.some(s=>!exact(s,['transportSlot','endpointClass','accountingProvider'])||!slotName(s.transportSlot)||s.accountingProvider!=='helius'||s.endpointClass!==(s.transportSlot==='d1.scan'?'helius-mainnet-scan':'helius-mainnet-rpc'))||other.some(s=>!exact(s,['transportSlot','endpointClass','accountingProvider'])||!slotName(s.transportSlot)||s.endpointClass!=='non-helius'||!['alchemy','configured_rpc'].includes(s.accountingProvider)))throw Error('BINDING_EXPECTATION_INVALID');
 const all=[...slots,...other].map(x=>x.transportSlot);
 if(new Set(all).size!==all.length||!['d1.scan','s1.primary','reports.default.primary'].every(s=>all.includes(s)))throw Error('BINDING_EXPECTATION_INVALID');
 if(!exact(receipt,['schema','identity','resolverSeal','request','generatedAtUTC','proofs','nonHeliusSlots','coverage'])||receipt.schema!==BINDING_NAMESPACE||receipt.coverage!=='D1_SCAN_S1_PRIMARY_SECONDARY_AND_GENERAL_REPORT_DEFAULTS_ONLY')throw Error('BINDING_RECEIPT_INVALID');
 assertBindingFreshness(expected.request,now);
 if(!utc(receipt.generatedAtUTC)||Date.parse(receipt.generatedAtUTC)<Date.parse(expected.request.notBeforeUTC)||Date.parse(receipt.generatedAtUTC)>now||Date.parse(receipt.generatedAtUTC)>=Date.parse(expected.request.expiresAtUTC))throw Error('BINDING_RECEIPT_EXPIRED');
 if(JSON.stringify(receipt.identity)!==JSON.stringify(expected.identity)||receipt.resolverSeal!==PROVIDER_BINDING_RESOLVER_SEAL||receipt.resolverSeal!==expected.resolverSeal||canonicalBindingRequest(receipt.request)!==canonicalBindingRequest(expected.request)||JSON.stringify(receipt.nonHeliusSlots)!==JSON.stringify(expected.nonHeliusSlots)||!Array.isArray(receipt.proofs)||receipt.proofs.length!==expected.heliusSlots.length)throw Error('BINDING_CONTEXT_MISMATCH');
 for(let i=0;i<expected.heliusSlots.length;i++){
  const slot=expected.heliusSlots[i],p=receipt.proofs[i],c=bindingContext(expected.identity,expected.request,slot.transportSlot,slot.endpointClass,slot.accountingProvider);
  if(!exact(p,['context','tag'])||JSON.stringify(p.context)!==JSON.stringify(c)||!/^[a-f0-9]{64}$/.test(p.tag||''))throw Error('BINDING_CONTEXT_MISMATCH');
  const key=keyForSlot?.(slot.transportSlot);if(typeof key!=='string'||!key)throw Error('BINDING_REFERENCE_MISSING');
  if(!timingSafeEqual(Buffer.from(p.tag,'hex'),Buffer.from(bindingTag(key,c),'hex')))throw Error('BINDING_REFERENCE_MISMATCH');
 }
 if(typeof claim!=='function')throw Error('BINDING_ACCEPTANCE_LEDGER_REQUIRED');
 const accepted=claim(expected.request.challengeHex,{schema:BINDING_NAMESPACE,acceptedAtUTC:new Date(now).toISOString(),identity:expected.identity,resolverSeal:expected.resolverSeal,receiptSHA256:bindingHash(JSON.stringify(receipt)),proofSlots:expected.heliusSlots.map(x=>x.transportSlot)});
 if(accepted&&typeof accepted.then==='function')Promise.resolve(accepted).catch(()=>{});
 if(accepted!==true)throw Error('BINDING_ACCEPTANCE_NOT_DURABLE');
 return {status:'MATCH_ACCEPTED_ONCE',proofCount:receipt.proofs.length,providerRequests:0,serverDurableReplayClaim:false};
}
