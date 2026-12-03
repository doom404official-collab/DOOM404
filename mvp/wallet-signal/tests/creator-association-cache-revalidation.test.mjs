import test from 'node:test';
import assert from 'node:assert/strict';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
import {CREATOR_HISTORY_DECODER_EPOCH} from '../lib/creatorTokenHistoryV1.mjs';
import {CREATOR_ACCOUNT_ASSOCIATION_EPOCH} from '../lib/historicalAccountDiscovery.mjs';
const mint='So11111111111111111111111111111111111111112',creator='11111111111111111111111111111111';
const env={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture-only',VERCEL_ENV:'preview',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_SCANNER_CAPACITY_MODE:'provider',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',SCANNER_CREATOR_ASSOCIATION_REVALIDATION:'v2'};
const snapshot=()=>({mint,status:'complete',updated_at:'2026-12-03T00:00:00Z',observation:{investigationRevision:32,creator:{creator,events:[{signature:'immutable-synthetic'}]},transactionCache:[{synthetic:'preserve'}],creatorHistoryCheckpoint:{version:1,mint,creator,decoderEpoch:'creator-history-decoders-v29',walletDiscovery:{version:1,mint,creator,exhausted:true,paginationToken:null}}}});
function store(options={}){const writes=[];return {writes,api:createTokenInvestigationStore({env:{...env,...options},fetchImpl:async(url,init)=>{writes.push({url,init});return new Response(null,{status:204});}})};}
test('engineering opt-in expires only exact stale association snapshot without changing evidence',async()=>{
 const s=store(),row=snapshot(),before=structuredClone(row);assert.equal(await s.api.expirePriorRevision(mint,row),true);assert.equal(s.writes.length,1);assert.deepEqual(row,before);assert.deepEqual(JSON.parse(s.writes[0].init.body),{expires_at:'1970-01-01T00:00:00.000Z'});assert.equal(new URL(s.writes[0].url).searchParams.get('updated_at'),'eq.'+row.updated_at);
});
test('default-off and production or incorrectly bound environments do not refresh',async()=>{
 for(const override of [{SCANNER_CREATOR_ASSOCIATION_REVALIDATION:undefined},{VERCEL_ENV:'production'},{GLITCH_SCANNER_CAPACITY_CHANNEL:undefined},{GLITCH_SCANNER_CAPACITY_CHANNEL:'production'},{GLITCH_SCANNER_CAPACITY_MODE:undefined},{GLITCH_SCANNER_CAPACITY_MODE:'legacy'},{VERCEL_PROJECT_ID:'other-project'},{VERCEL_GIT_COMMIT_REF:'main'}]){const s=store(override);assert.equal(await s.api.expirePriorRevision(mint,snapshot()),false);assert.equal(s.writes.length,0);}
});
test('current association epochs and newer algorithm revisions remain cached',async()=>{
 const s=store(),row=snapshot();row.observation.creatorHistoryCheckpoint.decoderEpoch=CREATOR_HISTORY_DECODER_EPOCH;row.observation.creatorHistoryCheckpoint.walletDiscovery.associationEpoch=CREATOR_ACCOUNT_ASSOCIATION_EPOCH;assert.equal(await s.api.expirePriorRevision(mint,row),false);row.observation.investigationRevision=33;delete row.observation.creatorHistoryCheckpoint.walletDiscovery.associationEpoch;assert.equal(await s.api.expirePriorRevision(mint,row),false);assert.equal(s.writes.length,0);
});
test('mismatched creator checkpoint cannot request association revalidation',async()=>{const s=store(),row=snapshot();row.observation.creatorHistoryCheckpoint.creator=mint;assert.equal(await s.api.expirePriorRevision(mint,row),false);assert.equal(s.writes.length,0);});
