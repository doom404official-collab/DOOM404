import test from 'node:test';
import assert from 'node:assert/strict';
import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
import {normalizeReferenceOperations,readCompleteReferenceResponse,createEngineeringReferenceDownload,REFERENCE_DBC_METADATA_CONTRACT as dbc,REFERENCE_GENESIS_V2_METADATA_CONTRACT as genesis} from '../lib/engineeringReferenceDownload.mjs';
const key=n=>new PublicKey(Uint8Array.from({length:32},(_,i)=>i===31?n:0)).toBase58();
const operation=(contract=genesis,prefix='1')=>({method:'getProgramAccounts',params:[contract.program,{encoding:'base64',commitment:'finalized',withContext:true,dataSlice:{offset:contract.mintOffset,length:32},filters:[{dataSize:contract.dataSize},{memcmp:{offset:0,bytes:contract.discriminators[0]}},{memcmp:{offset:contract.mintOffset,bytes:prefix}}]}],provider:'alchemy'});
const account=(n,contract=genesis,bytes=Buffer.alloc(32))=>({pubkey:key(n),account:{owner:contract.program,executable:false,space:contract.dataSize,lamports:100,rentEpoch:0,data:[bytes.toString('base64'),'base64']}});
const read=(result,op=operation())=>readCompleteReferenceResponse(Response.json({jsonrpc:'2.0',id:1,result}),{id:1,operation:normalizeReferenceOperations([op])[0]});
const env={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',VERCEL_GIT_COMMIT_SHA:'a'.repeat(40),VERCEL_DEPLOYMENT_ID:'dpl_fixture',ALCHEMY_RPC_URL:'https://alchemy.fixture.invalid/existing-secret'};

test('fixed Genesis V2 contract normalizes its own one-byte discriminator and exact mint-only slice',()=>{
 const input=operation(),before=JSON.stringify(input),normalized=normalizeReferenceOperations([input])[0];
 assert.deepEqual(normalized,input);
 assert.equal(JSON.stringify(input),before);
 assert.equal(normalized.params[0],'GNS1S5J5AspKXgpjz6SvKL66kPaKWAhaGRhCqPRxii2B');
 assert.deepEqual(normalized.params[1].dataSlice,{offset:40,length:32});
 assert.deepEqual(normalized.params[1].filters,[{dataSize:136},{memcmp:{offset:0,bytes:'K'}},{memcmp:{offset:40,bytes:'1'}}]);
 assert.equal(bs58.decode('K')[0],18);
 assert.equal(genesis.maxAccounts,128);
 assert.equal(genesis.responseBytes,65536);
 assert.ok(Object.isFrozen(genesis));
});

for(const [name,mutate] of [
 ['other protocol program with unchanged layout',(op,other)=>op.params[0]=other.program],
 ['other protocol data size',(op,other)=>op.params[1].filters[0].dataSize=other.dataSize],
 ['other protocol discriminator',(op,other)=>op.params[1].filters[1].memcmp.bytes=other.discriminators[0]],
 ['other protocol data slice',(op,other)=>op.params[1].dataSlice.offset=other.mintOffset],
 ['other protocol mint filter offset',(op,other)=>op.params[1].filters[2].memcmp.offset=other.mintOffset],
 ['caller-supplied replacement contract',op=>op.contract={program:op.params[0],dataSize:136,mintOffset:40}],
])for(const [contract,other] of [[genesis,dbc],[dbc,genesis]])test('trusted fixed-contract lookup rejects '+name+' for '+contract.program,()=>{
 const op=operation(contract);mutate(op,other);
 assert.throws(()=>normalizeReferenceOperations([op]),/INVALID_REFERENCE/);
});

for(const discriminator of ['2','S'])test('Genesis variable V1 and bonding-curve layouts remain unsupported: '+discriminator,()=>{
 const op=operation();op.params[1].filters[1].memcmp.bytes=discriminator;
 assert.throws(()=>normalizeReferenceOperations([op]),/INVALID_REFERENCE_PROGRAM_METADATA/);
});

test('Genesis metadata supports both bounded prefix widths without accepting full-mint filters or arbitrary slices',async()=>{
 for(const prefixBytes of [Buffer.from([255]),Buffer.from([255,255])]){
  const bytes=Buffer.alloc(32);prefixBytes.copy(bytes);
  const op=operation(genesis,bs58.encode(prefixBytes)),captured=await read({context:{slot:321},value:[account(1,genesis,bytes)]},op);
  assert.equal(JSON.parse(captured.rawRpcUtf8).result.value.length,1);
 }
 for(const mutate of [op=>op.params[1].filters[2].memcmp.bytes=key(1),op=>op.params[1].dataSlice.length=31,op=>op.params[1].filters[0].dataSize=137]){
  const op=operation();mutate(op);assert.throws(()=>normalizeReferenceOperations([op]));
 }
});

for(const [name,mutate] of [
 ['DBC owner on Genesis-sized account',r=>r.value[0].account.owner=dbc.program],
 ['DBC space on Genesis-owned account',r=>r.value[0].account.space=dbc.dataSize],
 ['mixed protocol account in result',r=>r.value.push(account(2,dbc))],
 ['executable Genesis account',r=>r.value[0].account.executable=true],
 ['wrong mint prefix',r=>r.value[0].account.data[0]=Buffer.alloc(32,255).toString('base64')],
 ['truncated Genesis mint slice',r=>r.value[0].account.data[0]=Buffer.alloc(31).toString('base64')],
 ['duplicate Genesis account key',r=>r.value.push(structuredClone(r.value[0]))],
])test('Genesis metadata binding rejects entire response with '+name,async()=>{
 const result={context:{slot:321},value:[account(1)]};mutate(result);
 await assert.rejects(read(result),/REFERENCE_PROGRAM_METADATA_BINDING_FAILURE/);
});

test('Genesis result count and byte limits reject whole oversized responses without truncation',async()=>{
 const accepted=await read({context:{slot:321},value:Array.from({length:128},(_,n)=>account(n))});
 assert.equal(JSON.parse(accepted.rawRpcUtf8).result.value.length,128);
 await assert.rejects(read({context:{slot:321},value:Array.from({length:129},(_,n)=>account(n))}),/REFERENCE_PROGRAM_METADATA_BINDING_FAILURE/);
 const raw=JSON.stringify({jsonrpc:'2.0',id:1,result:{context:{slot:321},value:[]}})+' '.repeat(65536);
 await assert.rejects(readCompleteReferenceResponse(new Response(raw),{id:1,operation:operation()}),/REFERENCE_RESPONSE_BYTE_LIMIT/);
});

test('combined trusted Genesis and DBC references retain separate program contracts without classification or new endpoints',async()=>{
 let calls=0;
 const operations=[operation(genesis),operation(dbc)];
 const fetchImpl=async(url,init)=>{
  calls++;assert.equal(url,env.ALCHEMY_RPC_URL);
  const request=JSON.parse(init.body),contract=request.params[0]===genesis.program?genesis:dbc;
  assert.equal(request.method,'getProgramAccounts');
  assert.deepEqual(request.params[1].dataSlice,{offset:contract.mintOffset,length:32});
  return Response.json({jsonrpc:'2.0',id:request.id,result:{context:{slot:321},value:[account(calls,contract)]}});
 };
 await assert.rejects(createEngineeringReferenceDownload({mint:key(1),env:{...env,VERCEL_ENV:'production'},operations,fetchImpl}),/ENGINEERING_REFERENCE_UNAVAILABLE/);
 assert.equal(calls,0);
 const download=await createEngineeringReferenceDownload({mint:key(1),env,operations,fetchImpl}),raw=await download.text(),artifact=JSON.parse(raw);
 assert.equal(calls,2);
 assert.deepEqual(artifact.items.map(x=>x.params[0]),[genesis.program,dbc.program]);
 assert.equal(JSON.parse(artifact.items[0].rawRpcUtf8).result.value[0].account.space,136);
 assert.equal(JSON.parse(artifact.items[1].rawRpcUtf8).result.value[0].account.space,424);
 assert.doesNotMatch(raw,/existing-secret|riskScore|beneficialOwner/);
 assert.match(artifact.scope,/No classifications/);
});
