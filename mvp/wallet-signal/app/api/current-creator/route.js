import {creatorAttributionConfidence} from '../../../lib/creatorAttributionConfidence.mjs';
import {recoverCreatorOriginCandidates} from '../../../lib/autonomousOriginFallback.mjs';
import {createScannerScopedFetch} from '../../../lib/scannerProviderGuard.mjs';
import {creatorOriginPage} from '../../../lib/sharedCreatorOriginV1.mjs';
import {traceSpan,traceEvent} from '../../../lib/scannerTrace.mjs';
import {createTokenInvestigationStore,publicInvestigation} from '../../../lib/tokenInvestigationStore.mjs';
import {withScannerAdmission} from '../../../lib/scannerAdmission.mjs';
import {verifyBoundedCreatorOrigin,diagnoseBoundedCreatorOrigin,creatorOriginLimitation} from '../../../lib/boundedCreatorOriginV2.mjs';
import {NextResponse} from 'next/server';
import {PublicKey} from '@solana/web3.js';
import {createReliableConnection} from '../../../lib/reliableConnection.js';
import {createIntelligenceVault} from '../../../lib/intelligenceVault.mjs';
import {resolveCachedCreator} from '../../../lib/resolveCachedCreator.mjs';
import {withProviderUsage} from '../../../lib/providerUsage.mjs';
export const dynamic='force-dynamic';
const cache=new Map(),active=new Map(),originCache=new Map();
async function handle(request){
 const mint=new URL(request.url).searchParams.get('mint')||'';
 try{if(new PublicKey(mint).toBase58()!==mint)throw Error();}catch{return NextResponse.json({mint,error:'INVALID_MINT'},{status:400});}
 if(active.has(mint)){try{return NextResponse.json({...await active.get(mint),sharedRequest:true});}catch{return NextResponse.json({mint,status:'current_wallet_unavailable'},{status:503});}}
 if(active.size>=20)return NextResponse.json({mint,status:'capacity_limited'},{status:429});
 const saved=cache.get(mint);if(saved&&Date.now()-saved.at<(saved.data.status==='verified_current_wallet'?60000:3000)){traceEvent('creator_balance_cache_hit');return NextResponse.json({...saved.data,cached:true});}traceEvent('creator_balance_cache_miss');
 let timer;const controller=new AbortController();
 const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('DEADLINE'));},9000);});
 try{
  const work=(async()=>{
   const scopedFetch=createScannerScopedFetch({signal:controller.signal});
   const vault=createIntelligenceVault({url:process.env.SUPABASE_URL,serviceRoleKey:process.env.SUPABASE_SERVICE_ROLE_KEY,fetchImpl:scopedFetch});
   let attribution;const immutable=originCache.get(mint);
   if(immutable&&Date.now()-immutable.at<7*86400000){attribution=immutable.attribution;traceEvent('creator_origin_cache_hit');}
   else{
    traceEvent('creator_origin_cache_miss');
    const [reviewed,retained]=await traceSpan('creator_attribution_cache',()=>Promise.allSettled([
     resolveCachedCreator({mint,vault}),
     createTokenInvestigationStore({fetchImpl:scopedFetch}).read(mint)
    ]));
    attribution=reviewed.status==='fulfilled'?reviewed.value:{status:'CACHE_UNAVAILABLE'};
    if(attribution.status!=='VERIFIED'||attribution.independentlyReviewed!==true){
     const stored=retained.status==='fulfilled'?publicInvestigation(retained.value):null,proof=stored?.creator?.attribution;
     if(proof?.verified===true&&proof.mint===mint&&proof.verification==='transaction_local_protocol_creator')attribution={status:'ONCHAIN_PROTOCOL_CREATOR',boundedProof:true,creator:proof.creator,proof};
    }
   }
   const connection=createReliableConnection({timeoutMs:2500,retries:0,maxResponseBytes:2000000,fetchImpl:scopedFetch});
   if(!attribution.boundedProof&&(attribution.status!=='VERIFIED'||attribution.independentlyReviewed!==true)){
    // One indexed page of at most twelve historical candidates. Never backfill.
    const indexConnection=createReliableConnection({primary:process.env.ALCHEMY_RPC_URL||process.env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL||process.env.SOLANA_RPC_URL||process.env.HELIUS_RPC_URL,timeoutMs:2500,retries:0,maxResponseBytes:2000000,fetchImpl:scopedFetch});
    const indexed=await traceSpan('creator_origin',()=>creatorOriginPage(mint,async()=>{return recoverCreatorOriginCandidates({mint,indexedCandidates:attribution.status==='INDEXED_UNVERIFIED'&&attribution.creator?[{creator:attribution.creator,createdTimestamp:attribution.createdTimestamp,source:attribution.source}]:[],read:async(method,params)=>{const response=await indexConnection._rpcRequest(method,params);if(response.error){const e=Error('RPC_ORIGIN_UNAVAILABLE');e.code=response.error.code;throw e;}return response.result;}});}).then(result=>({result})).catch(e=>({error:{code:e.code}})));
    if(indexed.error){const code=Number.isSafeInteger(indexed.error.code)?indexed.error.code:null;console.info('GLITCH_ORIGIN_PROVIDER_STATUS',JSON.stringify({code}));return {mint,status:'bounded_origin_provider_unavailable',providerStatus:code===-32601?'indexed_method_unavailable':code===-32602?'indexed_request_rejected':code===-32015?'unsupported_transaction_version':'indexed_provider_error'};}
    if(!Array.isArray(indexed.result?.data)||indexed.result.data.length>12)return {mint,status:'bounded_origin_provider_unavailable',reason:'invalid_bounded_origin_page'};
    const proofs=indexed.result.data.map(tx=>verifyBoundedCreatorOrigin(tx,mint)).filter(Boolean);const proof=proofs[0];
    if(new Set(proofs.map(p=>p.creator)).size>1)return {mint,status:'attribution_conflict',attributionConfidence:creatorAttributionConfidence({conflict:true})};
    if(!proof){const candidateDiagnostics=indexed.result.data.map(tx=>diagnoseBoundedCreatorOrigin(tx,mint));return {mint,status:'attribution_inconclusive',attributionConfidence:indexed.result.originRetrieval?.attributionConfidence||creatorAttributionConfidence({candidates:attribution.status==='INDEXED_UNVERIFIED'?[{creator:attribution.creator,source:'retained_index'}]:[]}),reason:creatorOriginLimitation(candidateDiagnostics),candidateDiagnostics};}
    attribution={creator:proof.creator,status:'ONCHAIN_PROTOCOL_CREATOR',proof};
   }
   if(attribution.proof?.verified===true){originCache.set(mint,{at:Date.now(),attribution});if(originCache.size>100)originCache.delete(originCache.keys().next().value);}
   const rows=await traceSpan('creator_current_holdings',()=>connection.getParsedTokenAccountsByOwner(new PublicKey(attribution.creator),{mint:new PublicKey(mint)},'finalized'));
   if(rows.value.length>1000)throw Error('UNBOUNDED_INVENTORY');let amount=0n;
   const seen=new Set();for(const row of rows.value){const a=row.account,info=a.data?.parsed?.info;if(seen.has(row.pubkey.toBase58())||a.executable!==false||!['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'].includes(a.owner.toBase58())||a.data.parsed.type!=='account'||info.mint!==mint||info.owner!==attribution.creator||!/^(0|[1-9][0-9]*)$/.test(info.tokenAmount?.amount||''))throw Error('INVALID_HOLDINGS');seen.add(row.pubkey.toBase58());amount+=BigInt(info.tokenAmount.amount);}
   if(amount>18446744073709551615n)throw Error('INVALID_SUPPLY');
   return {version:2,mint,attributionConfidence:creatorAttributionConfidence({verifiedRole:{verified:true,creator:attribution.creator}}),creator:attribution.creator,attribution:attribution.proof||{verification:'reviewed_persisted_attribution',verified:true},status:'verified_current_wallet',rawBalance:amount.toString(),accountCount:rows.value.length,slot:rows.context.slot,observedAt:new Date().toISOString(),scope:'verified_creator_wallet_only',linkedWalletsAssessed:false};
  })();
  const pending=Promise.race([work,deadline]);active.set(mint,pending);const data=await pending;cache.set(mint,{at:Date.now(),data});if(cache.size>100)cache.delete(cache.keys().next().value);return NextResponse.json(data,{headers:{'Cache-Control':'no-store'}});
 }catch{return NextResponse.json({mint,status:'current_wallet_unavailable'},{status:503});}finally{active.delete(mint);clearTimeout(timer);controller.abort();}
}
export async function GET(request){
 return withScannerAdmission(request,async (request)=>{return withProviderUsage(handle,request);
 },"current-creator");
}
