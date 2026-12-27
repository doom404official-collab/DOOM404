// Trusted server process only. No default transport, CLI, credentials or output.
import {randomBytes} from 'node:crypto';
const api=await import(process.env.J56_APP+'/lib/providerBindingAttestation.mjs');
export const identity=Object.freeze({projectId:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',deploymentId:'dpl_Bm8ULgh1EEqL9J3hVPyvZxhyBm8E',candidateSHA:'b8e7cbb2bbc56ebbedfb088d12156c65caac142c',branch:'integration/glitch-app-main-20261118',environment:'preview'});
const url='https://doom404-wallet-signal-1q6u4xq83-doom-404.vercel.app/api/token-investigation?providerBinding=attest-v1';
function check(ok){if(!ok)throw Error('REJECTED')}
export async function once({consumeGrant,sendProtected,keyForSlot,claim,manifest,now=Date.now}){
 try{
 const t=now(),request={schema:api.BINDING_NAMESPACE,challengeHex:randomBytes(32).toString('hex'),notBeforeUTC:new Date(t-5000).toISOString(),expiresAtUTC:new Date(t+115000).toISOString()};
 const expected={identity,request,resolverSeal:'63217572e5e78a4a3e497ceb088274caa0aa86ffeb0d44bf15837fdaba6a1c0d',heliusSlots:structuredClone(manifest.heliusSlots),nonHeliusSlots:structuredClone(manifest.nonHeliusSlots)};
 check(expected.resolverSeal===api.PROVIDER_BINDING_RESOLVER_SEAL);
 check(await consumeGrant(identity,request.challengeHex,structuredClone(expected))===true);
 const r=await sendProtected(new Request(url,{method:'POST',redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(30000),headers:{'content-type':'application/json'},body:api.canonicalBindingRequest(request)}));
 check(r.status===200&&!r.redirected&&r.url===url);
 const h=k=>r.headers.get('x-glitch-'+k);
 check(h('admission')==='durable-v1'&&!h('admission-cache')&&h('project')===identity.projectId&&h('branch')===identity.branch&&h('deployment')===identity.deploymentId&&h('commit')===identity.candidateSHA);
 check(['rpc-requests','rpc-calls','market-requests','quote-requests','provider-http-requests'].every(k=>h(k)==='0'));
 check(/private.*no-store/.test(r.headers.get('cache-control'))&&/^application\/json\b/.test(r.headers.get('content-type')));
 let size=0,parts=[];for await(const chunk of r.body){size+=chunk.length;check(size<=32768);parts.push(chunk)}
 return api.verifyBindingReceipt(JSON.parse(Buffer.concat(parts).toString()),expected,{now:now(),keyForSlot,claim});
 }catch{throw Error('ATTESTATION_NOT_ACCEPTED')}
}
