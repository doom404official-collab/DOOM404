import {withScannerAdmissionFixture} from './helpers/scanner-admission-fixture.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {PublicKey} from '@solana/web3.js';
import {mintBaseObservation} from '../lib/mintBaseObservation.mjs';import {mintAuthorityEvidence,normalizeMintAuthority} from '../lib/mintAuthorityEvidence.mjs';import {normalizeTransferFee} from '../lib/tokenTransferFeeEvidence.mjs';import {decodeToken2022BinaryMint} from '../lib/token2022BinaryMint.mjs';import {projectSecurityConfiguration} from '../lib/securityConfigurationV2.mjs';import {assessSecurityV2} from '../lib/securityAssessmentV2.mjs';
const source=withScannerAdmissionFixture(fs.readFileSync(new URL('../app/api/token-current/route.js',import.meta.url),'utf8')).replace(/^import .*;\n/gm,'').replace('export const dynamic','const dynamic').replace('export async function GET','async function GET');
function handler(value){let calls=0;const fn=new Function('NextResponse','PublicKey','createReliableConnection','decodeToken2022BinaryMint','projectSecurityConfiguration','withProviderUsage','mintBaseObservation','mintAuthorityEvidence','normalizeMintAuthority','normalizeTransferFee',source+';return GET;')({json:(body,options)=>({body,...options})},PublicKey,()=>({getParsedAccountInfo:async()=>{calls++;return {context:{slot:100},value};}}),decodeToken2022BinaryMint,projectSecurityConfiguration,(fn,r)=>fn(r),mintBaseObservation,mintAuthorityEvidence,normalizeMintAuthority,normalizeTransferFee);return {call:mint=>fn(new Request('https://fixture.invalid?mint='+mint)),calls:()=>calls};}
const f=JSON.parse(fs.readFileSync(new URL('./fixtures/pyusd-live-privileged-controls.json',import.meta.url))),a={...f.response.value,owner:new PublicKey(f.response.value.owner),data:Buffer.from(f.response.value.data[0],'base64')};
test('one current RPC exposes real PYUSD powers without calling them malicious or charging observed zero fees',async()=>{
 const h=handler(a),r=await h.call(f.mint);assert.equal(h.calls(),1);assert.equal(r.body.currentExtensions.transferFee.effectiveFee.percentage,0);
 const score=assessSecurityV2({tokenProgram:r.body.tokenProgram,authoritiesParsed:true,mintAuthority:r.body.mintAuthority,freezeAuthority:r.body.freezeAuthority,extensions:r.body.currentExtensions});assert.equal(score.riskScore,100);assert.equal(score.coveragePct,100);assert.ok(score.flags.some(f=>f.id==='permanent_delegate'));assert.ok(!JSON.stringify(score).includes('proven malicious'));
});
test('mint, executable state and program validation fail closed before scoring',async()=>{
 assert.equal((await handler(a).call('bad')).status,400);
 for(const value of [null,{...a,executable:true},{...a,owner:new PublicKey(f.mint)}])assert.equal((await handler(value).call(f.mint)).status,422);
});

test('actual parsed-RPC route retains delegate/pause controls alongside native accountState and validated display scaling',async()=>{
 const f=JSON.parse(fs.readFileSync(new URL('./fixtures/default-account-state-native-rpc.json',import.meta.url))),a={...f.value,owner:new PublicKey(f.value.owner)},r=await handler(a).call(f.mint);assert.equal(r.status,undefined);const c=r.body.currentExtensions.configuration;assert.ok(c);assert.ok(c.permissions.delegate);assert.equal(c.permissions.defaultFrozen,false);assert.ok(c.permissions.pause.authority);assert.deepEqual(c.permissions.scaledUiAmount,{authority:f.value.data.parsed.info.extensions.find(x=>x.extension==='scaledUiAmountConfig').state.authority,multiplier:1,newMultiplier:1,newMultiplierEffectiveTimestamp:'0'});
 assert.ok(!c.unknownExtensions.includes('scaledUiAmountConfig'));
 const malformed=structuredClone(f.value);
 malformed.data.parsed.info.extensions.find(x=>x.extension==='scaledUiAmountConfig').state.multiplier='invalid';
 const partial=await handler({...malformed,owner:new PublicKey(malformed.owner)}).call(f.mint);
 const config=partial.body.currentExtensions.configuration;
 assert.ok(config.unknownExtensions.includes('scaledUiAmountConfig'));
 assert.ok(config.permissions.delegate&&config.permissions.pause.authority);
 const score=assessSecurityV2({tokenProgram:r.body.tokenProgram,authoritiesParsed:true,mintAuthority:r.body.mintAuthority,freezeAuthority:r.body.freezeAuthority,extensions:r.body.currentExtensions});assert.equal(score.riskScore,100);assert.ok(score.flags.some(f=>f.id==='permanent_delegate'));
});
