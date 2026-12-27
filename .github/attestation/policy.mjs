import {createHash,createHmac,verify,timingSafeEqual} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
export const sha=b=>createHash('sha256').update(b).digest('hex');
export const repo='doom404official-collab/DOOM404',ref='refs/heads/main';
export const file=repo+'/.github/workflows/j56-binding.yml@'+ref;
export const target='https://doom404-wallet-signal-1q6u4xq83-doom-404.vercel.app/api/token-investigation?providerBinding=attest-v1';
export const cutoff=Date.parse('2027-01-01T00:00:00Z');
export const policy={
 scope:'J66-single-provider-free-binding-v1',target,
 projectId:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',deploymentId:'dpl_Bm8ULgh1EEqL9J3hVPyvZxhyBm8E',
 candidateSHA:'b8e7cbb2bbc56ebbedfb088d12156c65caac142c',tree:'03b4d83463760c9969d89f77573a43cef1ac1c49',
 branch:'integration/glitch-app-main-20261118',environment:'preview',maxPosts:1,providerRequests:0,
 manifest:{
  heliusSlots:['d1.scan','s1.secondary','reports.default.primary'].map(transportSlot=>({transportSlot,endpointClass:transportSlot==='d1.scan'?'helius-mainnet-scan':'helius-mainnet-rpc',accountingProvider:'helius'})),
  nonHeliusSlots:['s1.primary','reports.default.fallback.1'].map(transportSlot=>({transportSlot,endpointClass:'non-helius',accountingProvider:'alchemy'}))
 }
};
export const domain=Buffer.from('DOOM404-J72-J56-AUTHORITY-V1\0');
export const audit={deploymentAndTree:true,ledgerAndRates:true,noConflicts:true,exclusiveGrant:true,restrictedEgress:true,independentProjectKey:true,persistentJournal:true};
export function check(ok){if(!ok)throw Error('DENIED')}
export function context(e){
 check(e.GITHUB_REPOSITORY===repo&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&e.GITHUB_REF===ref&&
 e.GITHUB_REF_PROTECTED==='true'&&e.GITHUB_WORKFLOW_REF===file&&e.GITHUB_SHA===e.GITHUB_WORKFLOW_SHA&&
 /^[a-f0-9]{40}$/.test(e.GITHUB_SHA)&&e.GITHUB_RUN_ATTEMPT==='1'&&e.GITHUB_TRIGGERING_ACTOR===e.GITHUB_ACTOR&&
 !!e.GITHUB_ACTOR&&e.GITHUB_SERVER_URL==='https://github.com'&&e.RUNNER_ENVIRONMENT==='github-hosted'&&!e.DEBUG_MODE);
 const out={file,sha:e.GITHUB_SHA,run:e.GITHUB_RUN_ID,actor:e.GITHUB_ACTOR_ID,repository:e.GITHUB_REPOSITORY_ID};
 for(const n of [out.run,out.actor,out.repository])check(typeof n==='string'&&/^[1-9][0-9]*$/.test(n));
 return out;
}
export const referenceTag=(key,ctx)=>createHmac('sha256',key).update('J72-REFERENCE-V1\0'+JSON.stringify(ctx)).digest();
export function authorize(e,pub,now){
 const ctx=context(e);
 check(pub?.asymmetricKeyType==='ed25519'&&pub.type==='public');
 const token=e.SIGNED_TICKET;
 check(typeof token==='string'&&token.length<8192&&/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9_-]{86}$/.test(token));
 const [raw,sig]=token.split('.').map(x=>Buffer.from(x,'base64url'));
 check(raw.toString('base64url')+'.'+sig.toString('base64url')===token);
 check(verify(null,Buffer.concat([domain,raw]),pub,sig));
 const grant=JSON.parse(raw);
 const {start,stop,tag}=grant;
 check(raw.toString()===JSON.stringify(grant)&&isDeepStrictEqual(grant,{ctx,policy,audit,start,stop,tag}));
 check(Number.isSafeInteger(start)&&Number.isSafeInteger(stop)&&start<=now&&stop-start<=300000&&stop<=cutoff&&stop-now>=115000);
 check(typeof tag==='string'&&/^[a-f0-9]{64}$/.test(tag));
 const key=/^https:\/\/mainnet\.helius-rpc\.com\/\?api-key=([a-zA-Z0-9_-]{16,256})$/.exec(e.REFERENCE||'')?.[1];
 check(key&&timingSafeEqual(referenceTag(key,ctx),Buffer.from(tag,'hex')));
 check([e.WORKER,e.PREVIEW].every(x=>typeof x==='string'&&/^[!-~]{1,1024}$/.test(x))&&e.WORKER.length>=43&&new Set([e.PREVIEW,e.WORKER,key]).size===3);
 return {key,stop,ticket:sha(token)};
}
