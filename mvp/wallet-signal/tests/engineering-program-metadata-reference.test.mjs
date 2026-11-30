import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {normalizeReferenceOperations,readCompleteReferenceResponse,createEngineeringReferenceDownload,REFERENCE_DOWNLOAD_LIMITS,REFERENCE_DBC_METADATA_CONTRACT as contract} from '../lib/engineeringReferenceDownload.mjs';

const key=n=>new PublicKey(Uint8Array.from({length:32},(_,i)=>i===31?n:0)).toBase58();
const mint=key(1),options={encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:136,length:32},filters:[{dataSize:424},{memcmp:{offset:0,bytes:'cmrfVvtHrjd'}},{memcmp:{offset:136,bytes:'1'}}]};
const operation=()=>({method:'getProgramAccounts',params:[contract.program,structuredClone(options)],provider:'alchemy'});
const account=n=>({pubkey:key(n),account:{owner:contract.program,executable:false,space:424,lamports:1,rentEpoch:0,data:[Buffer.alloc(32).toString('base64'),'base64']}});
const result=()=>({context:{slot:123,apiVersion:'fixture'},value:[account(1),account(2)]});
const read=body=>readCompleteReferenceResponse(Response.json({jsonrpc:'2.0',id:1,result:body}),{id:1,operation:normalizeReferenceOperations([operation()])[0]});
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixture',ALCHEMY_RPC_URL:'https://alchemy.fixture.invalid/existing-secret'};

test('pinned DBC metadata queries require all three filters and preserve exact caller-independent bounds',()=>{
 const input=operation(),before=JSON.stringify(input),normalized=normalizeReferenceOperations([input])[0];
 assert.deepEqual(normalized,input);
 assert.equal(JSON.stringify(input),before);
 assert.notEqual(normalized.params[1],input.params[1]);
 for(const discriminator of contract.discriminators){const op=operation();op.params[1].filters[1].memcmp.bytes=discriminator;assert.equal(normalizeReferenceOperations([op])[0].params[1].filters[1].memcmp.bytes,discriminator);}
 const twoByte=operation();twoByte.params[1].filters[2].memcmp.bytes='11';assert.equal(normalizeReferenceOperations([twoByte])[0].params[1].filters[2].memcmp.bytes,'11');
 assert.equal(REFERENCE_DOWNLOAD_LIMITS.operations,8);
 assert.equal(REFERENCE_DOWNLOAD_LIMITS.responseBytes,2000000);
 assert.equal(REFERENCE_DOWNLOAD_LIMITS.totalRawBytes,4000000);
 assert.ok(contract.responseBytes<REFERENCE_DOWNLOAD_LIMITS.responseBytes);
});

for(const [name,change] of [
 ['unfiltered program scan',op=>delete op.params[1].filters],
 ['different canonical program',op=>op.params[0]=mint],
 ['oversized account layout',op=>op.params[1].filters[0].dataSize=4097],
 ['unrecognized discriminator',op=>op.params[1].filters[1].memcmp.bytes='11111111'],
 ['missing discriminator',op=>op.params[1].filters.splice(1,1)],
 ['discriminator at another offset',op=>op.params[1].filters[1].memcmp.offset=8],
 ['missing mint prefix',op=>op.params[1].filters.pop()],
 ['prefix at another field',op=>op.params[1].filters[2].memcmp.offset=168],
 ['longer than two-byte prefix',op=>op.params[1].filters[2].memcmp.bytes='111'],
 ['invalid base58 prefix',op=>op.params[1].filters[2].memcmp.bytes='0'],
 ['extra memcmp encoding',op=>op.params[1].filters[2].memcmp.encoding='base64'],
 ['extra filter',op=>op.params[1].filters.push({dataSize:424})],
 ['unbounded data slice',op=>delete op.params[1].dataSlice],
 ['wrong slice length',op=>op.params[1].dataSlice.length=33],
 ['wrong slice position',op=>op.params[1].dataSlice.offset=0],
 ['non-finalized commitment',op=>op.params[1].commitment='confirmed'],
 ['omitted context',op=>delete op.params[1].withContext],
 ['non-base64 encoding',op=>op.params[1].encoding='jsonParsed'],
 ['caller limit',op=>op.params[1].limit=128],
 ['caller cursor',op=>op.params[1].paginationToken='untrusted'],
 ['caller endpoint',op=>op.url='https://untrusted.invalid'],
])test('program metadata request rejects '+name,()=>{const op=operation();change(op);assert.throws(()=>normalizeReferenceOperations([op]));});

test('complete DBC metadata responses retain native wire bytes, context and precise slice binding',async()=>{
 const body=result(),raw=JSON.stringify({jsonrpc:'2.0',id:1,result:body}).replace('"lamports":1','"lamports":18446744073709551615');
 const captured=await readCompleteReferenceResponse(new Response(raw),{id:1,operation:operation()});
 assert.equal(captured.rawRpcUtf8,raw);
 assert.equal(captured.sha256,createHash('sha256').update(raw).digest('hex'));
 assert.equal(captured.available,true);
 assert.match(captured.rawRpcUtf8,/18446744073709551615/);
 assert.equal(JSON.parse(captured.rawRpcUtf8).result.value.length,2);
 assert.equal((await read({context:{slot:123},value:[]})).available,true);
});

for(const [name,change] of [
 ['wrong account owner',r=>r.value[0].account.owner=mint],
 ['executable account',r=>r.value[0].account.executable=true],
 ['wrong account size',r=>r.value[0].account.space=423],
 ['truncated account key',r=>r.value[0].pubkey='7'.repeat(32)],
 ['duplicate account key',r=>r.value[1].pubkey=r.value[0].pubkey],
 ['missing context',r=>delete r.context],
 ['unsafe context slot',r=>r.context.slot=2**53],
 ['negative context slot',r=>r.context.slot=-1],
 ['truncated slice',r=>r.value[0].account.data[0]=Buffer.alloc(31).toString('base64')],
 ['longer slice',r=>r.value[0].account.data[0]=Buffer.alloc(33).toString('base64')],
 ['incorrect encoding',r=>r.value[0].account.data[1]='base58'],
 ['noncanonical base64',r=>r.value[0].account.data[0]+=' '],
 ['prefix mismatch',r=>r.value[0].account.data[0]=Buffer.alloc(32,255).toString('base64')],
 ['provider pagination',r=>r.paginationToken='partial-response'],
 ['missing value array',r=>delete r.value],
 ['null account',r=>r.value[0].account=null],
])test('program metadata response rejects entire '+name,async()=>{const body=result();change(body);await assert.rejects(read(body),/PROGRAM_METADATA_BINDING_FAILURE/);});

test('result-count ceiling rejects an oversized complete array instead of truncating a catalog',async()=>{
 await assert.rejects(read({context:{slot:123},value:Array.from({length:129},(_,i)=>account(i))}),/PROGRAM_METADATA_BINDING_FAILURE/);
 const accepted=await read({context:{slot:123},value:Array.from({length:128},(_,i)=>account(i))});
 assert.equal(JSON.parse(accepted.rawRpcUtf8).result.value.length,128);
});

test('metadata transport enforces the tighter whole-body byte cap before returning any account',async()=>{
 const raw=JSON.stringify({jsonrpc:'2.0',id:1,result:result()})+' '.repeat(contract.responseBytes);
 await assert.rejects(readCompleteReferenceResponse(new Response(raw),{id:1,operation:operation()}),/BYTE_LIMIT/);
 const partial=JSON.stringify({jsonrpc:'2.0',id:1,result:result()}).slice(0,-8);
 await assert.rejects(readCompleteReferenceResponse(new Response(partial),{id:1,operation:operation()}),/JSON_INVALID/);
});

test('catalog artifact stays engineering-only and readonly with configured provider transport and no risk classifications',async()=>{
 let calls=0;
 const fetchImpl=async(url,init)=>{calls++;assert.equal(url,env.ALCHEMY_RPC_URL);const request=JSON.parse(init.body);assert.equal(request.method,'getProgramAccounts');assert.equal(request.params[0],contract.program);return Response.json({jsonrpc:'2.0',id:request.id,result:result()});};
 await assert.rejects(createEngineeringReferenceDownload({mint,env:{...env,VERCEL_ENV:'production'},operations:[operation()],fetchImpl}),/ENGINEERING_REFERENCE_UNAVAILABLE/);
 assert.equal(calls,0);
 const file=await createEngineeringReferenceDownload({mint,env,operations:[operation()],fetchImpl}),raw=await file.text(),artifact=JSON.parse(raw);
 assert.equal(calls,1);
 assert.equal(artifact.items.length,1);
 assert.equal(artifact.items[0].method,'getProgramAccounts');
 assert.equal(artifact.items[0].params[1].withContext,true);
 assert.doesNotMatch(raw,/existing-secret|riskScore|beneficialOwner/);
 assert.match(artifact.scope,/No classifications/);
});
