import {derivePumpCurveIdentity,verifyAtomicPumpCurveIdentity,readAtomicPumpCurveIdentity,PUMP_CURVE_PROGRAM} from '../../../lib/pumpCurveIdentity.mjs';
import {verifyAtomicPoolVaultIdentity} from '../../../lib/poolVaultIdentity.mjs';
import {createAccountEvidenceStore} from '../../../lib/accountEvidenceStore.mjs';
import {createScannerScopedFetch} from '../../../lib/scannerProviderGuard.mjs';
import {traceSpan,traceEvent} from '../../../lib/scannerTrace.mjs';
import {summarizeQuoteDiagnostics} from '../../../lib/quoteFailureEvidence.mjs';
import {identifyCurrentPool} from '../../../lib/currentPoolIdentity.mjs';
import {inspectDbcConfigHeader} from '../../../lib/dbcPoolIdentity.mjs';
import {withScannerAdmission} from '../../../lib/scannerAdmission.mjs';
import {collectAlchemyQuotesV2} from '../../../lib/alchemyExecutableQuotesV2.mjs';
import {RAYDIUM_CPMM_PROGRAM,decodeCpmmPool,assessCpmmCandidate} from '../../../lib/raydiumCpmmAssessmentV2.mjs';
import {NextResponse} from 'next/server';
import {PublicKey} from '@solana/web3.js';
import {PUMP_AMM_SDK,PUMP_AMM_PROGRAM_ID,GLOBAL_CONFIG_PDA,PUMP_AMM_FEE_CONFIG_PDA} from '@pump-fun/pump-swap-sdk';
import {createReliableConnection} from '../../../lib/reliableConnection.js';
import {projectPumpLiquidityV2} from '../../../lib/pumpLiquidityAssessmentV2.mjs';
import {withProviderUsage} from '../../../lib/providerUsage.mjs';
export const dynamic='force-dynamic';
const cache=new Map(),active=new Map();
async function handle(request){
 const u=new URL(request.url),mint=u.searchParams.get('mint'),poolAddress=u.searchParams.get('pool');
 try{if(new PublicKey(mint).toBase58()!==mint||new PublicKey(poolAddress).toBase58()!==poolAddress)throw Error();}catch{return NextResponse.json({error:'INVALID_MINT_OR_POOL'},{status:400});}
 let candidates;try{candidates=[...new Set([poolAddress,...(u.searchParams.get('alternates')||'').split(',').filter(Boolean)])].slice(0,2);for(const p of candidates)if(new PublicKey(p).toBase58()!==p)throw Error();}catch{return NextResponse.json({error:'INVALID_POOL'},{status:400});}
 const id=mint+':'+candidates.join(','),saved=cache.get(id);
 if(active.size>=20&&!active.has(id))return NextResponse.json({mint,status:'capacity_limited'},{status:429});
 if(saved&&Date.now()-saved.at<60000){traceEvent('liquidity_cache_hit');return NextResponse.json({...saved.data,cached:true},{headers:{'Cache-Control':'no-store'}});}
 const collect=async()=>{
  const controlObservations=[],attempts=[],poolIdentityObservations=[];
  const controller=new AbortController();let timer;let batchProvider="configured_rpc";const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('DEADLINE'));},9000);});
  try{
   const connection=createReliableConnection({timeoutMs:2500,retries:0,maxResponseBytes:2000000,fetchImpl:createScannerScopedFetch({signal:controller.signal,beforeRequest:url=>{const host=new URL(url).hostname;batchProvider=host.includes('alchemy')?'alchemy':host.includes('helius')?'helius':'configured_rpc';}})});
   const work=(async()=>{
   const poolHeaders=await connection.getMultipleAccountsInfo(candidates.map(p=>new PublicKey(p)),'finalized');
   for(const [i,pool] of candidates.entries()){
    attempts.push({pool,...identifyCurrentPool(poolHeaders[i],mint,pool),calculationStatus:'unassessed',calculationReason:null});
   }
   const rememberIdentity=raw=>{const proof=verifyAtomicPumpCurveIdentity(raw,mint)||verifyAtomicPoolVaultIdentity(raw,mint);if(proof)poolIdentityObservations.push(proof);return proof;};
   const calculate=async(poolAddress,first)=>{
    if(first?.owner.toBase58()===PUMP_CURVE_PROGRAM&&poolAddress===derivePumpCurveIdentity(mint).curve){
     const raw=await readAtomicPumpCurveIdentity(connection,mint,poolAddress,{provider:()=>batchProvider});
     const proof=raw&&rememberIdentity(raw);
     return {mint,status:proof?'bonding_curve_identity_only_quote_and_withdrawal_controls_unverified':'unsupported_or_incompatible_configuration'};
    }
    if(first?.owner.toBase58()===RAYDIUM_CPMM_PROGRAM){
     const cp=await traceSpan('protocol_decode',()=>decodeCpmmPool(first));if(!cp)return {mint,status:'unsupported_or_incompatible_configuration'};
     const addresses=[poolAddress,cp.vaultA.toBase58(),cp.vaultB.toBase58(),cp.mintA.toBase58(),cp.mintB.toBase58(),cp.mintLp.toBase58(),cp.configId.toBase58()];
     const batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});
     const raw={schemaVersion:1,network:'solana-mainnet',provider:batchProvider,commitment:'finalized',observedAt:new Date().toISOString(),addresses,response:{context:batch.context,value:batch.value.map(a=>a?{owner:a.owner.toBase58(),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}};
     rememberIdentity(raw);
     return traceSpan('reference_sale_and_control_calculation',()=>assessCpmmCandidate(raw,mint,controlObservations));
    }
    const known=identifyCurrentPool(first,mint,poolAddress);
    if(known.protocol==='meteora_dbc'&&known.poolHeaderLayoutVerified===true){
     const config=await connection.getAccountInfo(new PublicKey(known.config),'finalized'),candidate=inspectDbcConfigHeader(config,{transferHook:known.transferHook});
     if(!candidate||candidate.tokenType!==known.tokenType)return {mint,status:'unsupported_or_incompatible_configuration',reason:'dbc_pool_config_layout_unverified'};
     const addresses=[poolAddress,...known.vaults,known.baseMint,candidate.quoteMint,known.config],batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});
     const proof=rememberIdentity({schemaVersion:1,network:'solana-mainnet',provider:batchProvider,commitment:'finalized',observedAt:new Date().toISOString(),addresses,response:{context:batch.context,value:batch.value.map(a=>a?{owner:a.owner.toBase58(),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}});
     return proof?{mint,status:'pool_identity_only_quote_and_withdrawal_controls_unverified'}:{mint,status:'unsupported_or_incompatible_configuration',reason:'dbc_atomic_pool_mint_vault_binding_unverified'};
    }
    if(known.status==='pool_identity_verified'&&['raydium_launchlab','raydium_amm'].includes(known.protocol)&&known.vaults?.length===2){const addresses=[poolAddress,...known.vaults,known.baseMint,known.quoteMint],batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});const verified=rememberIdentity({schemaVersion:1,network:'solana-mainnet',provider:batchProvider,commitment:'finalized',observedAt:new Date().toISOString(),addresses,response:{context:batch.context,value:batch.value.map(a=>a?{owner:a.owner.toBase58(),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}});return {mint,status:verified?'pool_identity_only_quote_and_withdrawal_controls_unverified':'atomic_pool_binding_unverified'};}
    if(known.status==='pool_identity_verified'&&['raydium_clmm','orca_whirlpool','meteora_dlmm'].includes(known.protocol)&&known.vaults?.length===2){const addresses=[poolAddress,...known.vaults],batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});const verified=rememberIdentity({schemaVersion:1,network:'solana-mainnet',provider:batchProvider,commitment:'finalized',observedAt:new Date().toISOString(),addresses,response:{context:batch.context,value:batch.value.map(a=>a?{owner:a.owner.toBase58(),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}});return {mint,status:verified?'pool_identity_only_quote_and_withdrawal_controls_unverified':'atomic_pool_binding_unverified'};}
    if(known.protocol==='meteora_dlmm')return {mint,status:'unsupported_or_incompatible_configuration',reason:'dlmm_pool_layout_or_mint_binding_unverified'};
    if(!first||first.owner.toBase58()!==PUMP_AMM_PROGRAM_ID.toBase58()||first.executable!==false)return {mint,status:'unsupported_protocol',observedOwnerProgram:first?.owner.toBase58()??null};
    let p;try{p=await traceSpan('protocol_decode',()=>PUMP_AMM_SDK.decodePool(first));}catch{return {mint,status:'unsupported_or_incompatible_configuration',reason:'supported_program_pool_layout_rejected'};}
    if(p.baseMint.toBase58()!==mint)return {mint,status:'pool_mint_mismatch'};
    const lp=await connection.getTokenLargestAccounts(p.lpMint,'finalized');
    const lpKeys=lp.value.slice(0,20).map(x=>x.address.toBase58());
    const addresses=[poolAddress,p.poolBaseTokenAccount.toBase58(),p.poolQuoteTokenAccount.toBase58(),mint,p.lpMint.toBase58(),p.quoteMint.toBase58(),GLOBAL_CONFIG_PDA.toBase58(),PUMP_AMM_FEE_CONFIG_PDA.toBase58(),...lpKeys];
    const batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});
    const raw={schemaVersion:1,provider:batchProvider,network:'solana-mainnet',commitment:'finalized',observedAt:new Date().toISOString(),addresses,lpTokenAccounts:lpKeys,response:{context:batch.context,value:batch.value.map(a=>a?{owner:a.owner.toBase58(),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}};
    // Provider label identifies the existing RPC evidence pipeline, not a guarantee
    // that the configured fallback endpoint was Alchemy; no provider URL is public.
    rememberIdentity(raw);const observation=await traceSpan('reference_sale_and_control_calculation',()=>projectPumpLiquidityV2(raw,mint));
    return observation?{mint,status:'verified_protocol_calculation',observation}:{mint,status:'unsupported_or_incompatible_configuration'};
   };
   for(let i=0;i<candidates.length;i++){
    let r;try{r=await calculate(candidates[i],poolHeaders[i]);}catch{r={mint,status:'protocol_calculation_unavailable'};}
    attempts[i]={...attempts[i],calculationStatus:r.status,calculationReason:r.reason||null};
    if(r.observation){
     for(const remaining of attempts.slice(i+1))remaining.calculationReason='header_only_after_supported_calculation';
     return {...r,observation:{...r.observation,poolIdentities:attempts},poolAttempts:attempts,poolIdentityObservations};
    }
   }
   // A rejected direct-pool calculation must not suppress supported executable routes.
   const quoteDiagnostics=[];
   const observation=await collectAlchemyQuotesV2({mint,onDiagnostic:d=>quoteDiagnostics.push(d),rpcUrl:process.env.ALCHEMY_RPC_URL||process.env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL||process.env.SOLANA_RPC_URL,signal:controller.signal});
   return observation?{mint,status:'verified_executable_routes',observation:{...observation,poolIdentities:attempts},poolAttempts:attempts,poolIdentityObservations,quoteDiagnostics}:{mint,...summarizeQuoteDiagnostics(quoteDiagnostics),...(attempts.some(a=>a.calculationStatus==='protocol_calculation_unavailable')?{status:'provider_temporarily_unavailable'}:{}),poolAttempts:attempts,poolIdentityObservations,quoteDiagnostics,missing:['Pool-specific reserves or withdrawal controls unavailable for returned configurations. Quote evidence: '+summarizeQuoteDiagnostics(quoteDiagnostics).reason+'. A missing quote is not proof that all routes are unsellable.']};
   })();
   // A failed price lookup cannot erase a completed, independent LP observation.
   const data=await Promise.race([work,deadline]).catch(error=>{
    if(!controlObservations.length&&!poolIdentityObservations.length&&!attempts.length)throw error;
    return {mint,status:'provider_temporarily_unavailable',reason:'quote_unavailable',poolAttempts:attempts.slice(),poolIdentityObservations:poolIdentityObservations.slice(),missing:['Quote unavailable. LP observations have no pricing or redemption authority credit.']};
   });
   if(controlObservations.length)data.controlObservations=controlObservations.slice(0,2);
   const accountFacts=[...new Map([...(data.observation?.accountEvidence||[]),...(data.poolIdentityObservations||[]).flatMap(p=>p.accountEvidence)].map(r=>[r.tokenAccount+':'+r.slot+':'+r.evidenceHash,r])).values()];if(accountFacts.length){try{data.accountRegistryPersistence=await traceSpan('account_registry_append',()=>createAccountEvidenceStore().append(mint,accountFacts,{signal:controller.signal}));}catch{traceEvent('account_registry_append_unconfirmed');data.accountRegistryPersistence={status:'unconfirmed',riskOrCoverageInferred:false};}}if(data.observation)cache.set(id,{at:Date.now(),data});if(cache.size>100)cache.delete(cache.keys().next().value);return data;
  }finally{clearTimeout(timer);controller.abort();}
 };
 try{
  let work=active.get(id);const shared=!!work;if(shared)traceEvent('liquidity_inflight_shared');if(!work){work=collect();active.set(id,work);work.finally(()=>active.delete(id)).catch(()=>{});}
  const data=await work;return NextResponse.json({...data,sharedRequest:shared},{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({mint,status:'unavailable',missing:['Current liquidity read failed or exceeded nine seconds.']},{status:503});}
}
export async function GET(request){
 return withScannerAdmission(request,async (request)=>{return withProviderUsage(handle,request);
 },"current-liquidity");
}
