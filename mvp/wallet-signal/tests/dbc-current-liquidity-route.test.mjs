import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PublicKey} from '@solana/web3.js';
import {withScannerAdmissionFixture} from './helpers/scanner-admission-fixture.mjs';
import {verifyAtomicPoolVaultIdentity} from '../lib/poolVaultIdentity.mjs';
import {identifyCurrentPool} from '../lib/currentPoolIdentity.mjs';
import {inspectDbcConfigHeader} from '../lib/dbcPoolIdentity.mjs';
import {validPoolAccountFact} from '../lib/poolAccountFactValidation.mjs';
import {derivePumpCurveIdentity,verifyAtomicPumpCurveIdentity,readAtomicPumpCurveIdentity,PUMP_CURVE_PROGRAM} from '../lib/pumpCurveIdentity.mjs';
import {dbcFixture,accountInfo,editDbc,TOKEN} from './helpers/dbc-current-pool-fixture.mjs';
const source=withScannerAdmissionFixture(readFileSync(new URL('../app/api/current-liquidity/route.js',import.meta.url),'utf8'));
const build=new Function('derivePumpCurveIdentity','verifyAtomicPumpCurveIdentity','readAtomicPumpCurveIdentity','PUMP_CURVE_PROGRAM','verifyAtomicPoolVaultIdentity','createAccountEvidenceStore','createScannerScopedFetch','traceSpan','traceEvent','summarizeQuoteDiagnostics','identifyCurrentPool','inspectDbcConfigHeader','collectAlchemyQuotesV2','RAYDIUM_CPMM_PROGRAM','decodeCpmmPool','projectRaydiumCpmmV2','NextResponse','PublicKey','PUMP_AMM_SDK','PUMP_AMM_PROGRAM_ID','GLOBAL_CONFIG_PDA','PUMP_AMM_FEE_CONFIG_PDA','createReliableConnection','projectPumpLiquidityV2','withProviderUsage',source.replace(/^import .*;\n/gm,'').replace('export const dynamic','const dynamic').replace('export async function GET','async function GET')+'\nreturn GET;');
async function observe({options={},mutateConfig=null,mutateAtomic=null,alternates=[]}={}){
 const f=dbcFixture(options),calls=[],appended=[];
 const connection={
  getMultipleAccountsInfo:async(keys,commitment)=>{calls.push('pool_headers');assert.equal(commitment,'finalized');assert.ok(keys.length<=2);return keys.map(()=>accountInfo(f.raw.response.value[0]));},
  getAccountInfo:async(key,commitment)=>{calls.push('config_hint');assert.equal(key.toBase58(),f.raw.addresses[5]);assert.equal(commitment,'finalized');const a=structuredClone(f.raw.response.value[5]);if(mutateConfig)mutateConfig(a);return accountInfo(a);},
  getMultipleAccountsInfoAndContext:async(keys,config)=>{calls.push('atomic_six');assert.equal(config.commitment,'finalized');assert.deepEqual(keys.map(String),f.raw.addresses);const raw=structuredClone(f.raw);if(mutateAtomic)mutateAtomic(raw);return {context:raw.response.context,value:raw.response.value.map(accountInfo)};},
 };
 const json={json:(body,options)=>({body,options})},unused=()=>{throw Error('wrong protocol calculation');};
 // Quote diagnostics are an independent boundary; retain no fake quote proof.
 const get=build(derivePumpCurveIdentity,verifyAtomicPumpCurveIdentity,readAtomicPumpCurveIdentity,PUMP_CURVE_PROGRAM,verifyAtomicPoolVaultIdentity,()=>({append:async(mint,facts)=>{assert.equal(mint,f.mint);for(const fact of facts)assert.equal(validPoolAccountFact(fact,{mint:fact.mint}),true);appended.push(...facts);return {status:'confirmed'};}}),()=>unused,(_name,op)=>op(),()=>{},()=>({status:'quote_unavailable',reason:'fixture_quote_unavailable'}),identifyCurrentPool,inspectDbcConfigHeader,async()=>null,'other-cpmm-program',unused,unused,json,PublicKey,{},new PublicKey(TOKEN),null,null,()=>connection,unused,(fn,req)=>fn(req));
 const response=await get({url:'https://fixture.invalid/api/current-liquidity?mint='+f.mint+'&pool='+f.pool+(alternates.length?'&alternates='+alternates.join(','):''),signal:new AbortController().signal});
 return {response,calls,appended,f};
}
for(const options of [{},{baseType:1,quoteType:1},{baseType:1,transferHook:true}])test('actual current liquidity route atomically proves DBC identities and persists facts without quoting '+JSON.stringify(options),async()=>{
 const {response,calls,appended}=await observe({options});
 assert.deepEqual(calls,['pool_headers','config_hint','atomic_six']);
 assert.equal(response.body.observation,undefined);
 assert.equal(response.body.poolIdentityObservations.length,1);
 assert.equal(response.body.poolIdentityObservations[0].protocol,'meteora_dbc');
 assert.equal(response.body.poolIdentityObservations[0].executableDepthVerified,false);
 assert.equal(appended.length,2);
 assert.equal(response.body.accountRegistryPersistence.status,'confirmed');
});
test('a wrong preliminary config cannot select an atomic proof or create registry facts',async()=>{
 const {response,calls,appended}=await observe({mutateConfig:a=>a.owner=TOKEN});
 assert.deepEqual(calls,['pool_headers','config_hint']);
 assert.deepEqual(response.body.poolIdentityObservations,[]);assert.deepEqual(appended,[]);
});
test('changed final atomic config invalidates the preliminary discovery hint',async()=>{
 const {response,calls,appended}=await observe({mutateAtomic:r=>editDbc(r,5,b=>b[8]^=1)});
 assert.deepEqual(calls,['pool_headers','config_hint','atomic_six']);
 assert.deepEqual(response.body.poolIdentityObservations,[]);assert.deepEqual(appended,[]);
 assert.equal(response.body.poolAttempts[0].calculationReason,'dbc_atomic_pool_mint_vault_binding_unverified');
});
