import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,mkdir,copyFile,rm,rename,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,dirname} from 'node:path';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {enforceBigintPureJs,verifyBigintBuild,EXPECTED} from '../scripts/security/enforce-bigint-pure-js.mjs';
const require=createRequire(import.meta.url),root=resolve(dirname(new URL(import.meta.url).pathname),'..');
const hash=x=>createHash('sha256').update(x).digest('hex');
const packageRoot=dirname(require.resolve('bigint-buffer/package.json'));
async function fixture(t){
 const dir=await mkdtemp(join(tmpdir(),'bigint-pure-fixture-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const pkg=join(dir,'node_modules/bigint-buffer');await mkdir(join(pkg,'dist'),{recursive:true});
 for(const f of ['package.json','dist/node.js','dist/browser.js'])await copyFile(join(packageRoot,f),join(pkg,f));
 const lock={packages:{'node_modules/bigint-buffer':{version:EXPECTED.version,integrity:EXPECTED.integrity}}};
 await writeFile(join(dir,'package-lock.json'),JSON.stringify(lock));await writeFile(join(dir,'package.json'),'{}');
 const layout=join(dir,'node_modules/@solana/buffer-layout-utils');await mkdir(layout,{recursive:true});await writeFile(join(layout,'package.json'),'{"main":"index.js"}');await writeFile(join(layout,'index.js'),'');
 return {dir,pkg,lock};
}
test('verified upstream fallback keeps the exact four-export ABI and never loads native bindings',()=>{
 const output=execFileSync(process.execPath,['--input-type=commonjs','-e',`
  const assert=require('node:assert/strict'),Module=require('node:module');const original=Module._load;let attempts=0;
  Module._load=function(name,...args){if(name==='bindings'||name.endsWith('.node')){attempts++;throw Error('NATIVE_LOADER_TRAP');}return original.call(this,name,...args);};
  const api=require(${JSON.stringify(require.resolve('bigint-buffer'))});
  assert.deepEqual(Object.keys(api).sort(),['toBigIntBE','toBigIntLE','toBufferBE','toBufferLE']);
  assert.equal(api.toBigIntLE(Buffer.alloc(65,1))>0n,true);assert.equal(api.toBigIntBE(Buffer.alloc(33,1))>0n,true);
  assert.equal(api.toBufferLE(255n,1)[0],255);assert.equal(api.toBufferBE(255n,1)[0],255);assert.equal(attempts,0);console.log('NO_NATIVE_LOAD');
 `],{encoding:'utf8'});assert.match(output,/NO_NATIVE_LOAD/);
});
test('empty, unaligned, above-stack and large buffers preserve endian values without mutating input',()=>{
 const api=require('bigint-buffer');
 for(const size of [0,1,2,7,8,9,31,32,33,63,64,65,257,4096]){
  const input=Buffer.from(Array.from({length:size},(_,i)=>(i*17+3)%256)),before=Buffer.from(input);
  let be=0n,le=0n;for(const byte of input)be=(be<<8n)+BigInt(byte);for(let i=input.length-1;i>=0;i--)le=(le<<8n)+BigInt(input[i]);
  assert.equal(api.toBigIntBE(input),be);assert.equal(api.toBigIntLE(input),le);assert.deepEqual(input,before);
 }
});
test('upstream Buffer encoding and actual Solana integer layouts roundtrip all supported widths',()=>{
 const api=require('bigint-buffer'),layouts=require('@solana/buffer-layout-utils');
 for(const width of [8,16,24,32])for(const value of [0n,1n,(1n<<BigInt(width*8))-1n]){
  assert.equal(api.toBigIntLE(api.toBufferLE(value,width)),value);assert.equal(api.toBigIntBE(api.toBufferBE(value,width)),value);
  for(const endian of ['', 'be']){const layout=layouts['u'+width*8+endian](),buffer=Buffer.alloc(width+4,0x5a);assert.equal(layout.encode(value,buffer,2),width);assert.equal(layout.decode(buffer,2),value);assert.equal(buffer[0],0x5a);assert.equal(buffer.at(-1),0x5a);}
 }
 assert.deepEqual(api.toBufferLE(0n,0),Buffer.alloc(0));assert.deepEqual(api.toBufferBE(0n,0),Buffer.alloc(0));
});
test('apply is exact-hash guarded, reproducible and idempotent; verify rejects original native loader',async t=>{
 const {dir,pkg}=await fixture(t),browser=await readFile(join(pkg,'dist/browser.js'),'utf8');
 const prefix="{\n    try {\n        converter = require('bindings')('bigint_buffer');\n    }\n    catch (e) {\n        console.warn('bigint: Failed to load bindings, pure JS will be used (try npm run rebuild?)');\n    }\n}\n";
 const original=browser.replace('let converter;\n','let converter;\n'+prefix).replaceAll('    {\n','    if (converter === undefined) {\n');
 assert.equal(hash(original),EXPECTED.original);await writeFile(join(pkg,'dist/node.js'),original);
 await assert.rejects(enforceBigintPureJs({root:dir}),/NATIVE_ENTRY_NOT_MITIGATED/);
 await enforceBigintPureJs({root:dir,apply:true});assert.equal(hash(await readFile(join(pkg,'dist/node.js'))),EXPECTED.pure);
 assert.equal((await enforceBigintPureJs({root:dir,apply:true})).installedCopies,1);
});
for(const field of ['version','integrity'])test('unexpected lock '+field+' fails closed',async t=>{const {dir,lock}=await fixture(t);lock.packages['node_modules/bigint-buffer'][field]='unexpected';await writeFile(join(dir,'package-lock.json'),JSON.stringify(lock));await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/LOCK_IDENTITY/);});
for(const path of ['package.json','dist/node.js','dist/browser.js'])test('unexpected installed '+path+' bytes fail closed',async t=>{const {dir,pkg}=await fixture(t);await writeFile(join(pkg,path),'unexpected');await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/HASH/);});
test('duplicate installed package and optional nested lock copies are rejected',async t=>{
 const {dir,lock}=await fixture(t);await mkdir(join(dir,'node_modules/fixture/node_modules/bigint-buffer'),{recursive:true});await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/INSTALLED_COPIES/);
 lock.packages['node_modules/fixture/node_modules/bigint-buffer']={version:EXPECTED.version,integrity:EXPECTED.integrity,optional:true};await writeFile(join(dir,'package-lock.json'),JSON.stringify(lock));await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/LOCK_COPIES/);
});
test('unmitigated compiled native code blocks startup verification even when installed dependency is patched',async t=>{
 const {dir}=await fixture(t);const server=join(dir,'.next/server');await mkdir(server,{recursive:true});
 await writeFile(join(server,'route.js'),'exports.toBigIntLE = converter; require("bindings")("bigint_buffer");');await writeFile(join(server,'route.js.nft.json'),'{"files":[]}');
 await assert.rejects(verifyBigintBuild({root:dir}),/NATIVE_CODE_IN_BUILD/);
});
test('native artifacts in an external deployment trace are rejected',async t=>{
 const {dir}=await fixture(t);const server=join(dir,'.next/server');await mkdir(server,{recursive:true});
 await writeFile(join(server,'route.js'),'exports.toBigIntLE = pure;');await writeFile(join(server,'route.js.nft.json'),JSON.stringify({files:['../../node_modules/bigint-buffer/build/Release/bigint_buffer.node']}));
 await assert.rejects(verifyBigintBuild({root:dir}),/NATIVE_ARTIFACT_IN_TRACE/);
});
test('apply invalidates only generated webpack snapshots while retaining other caches',async t=>{
 const {dir}=await fixture(t);const cache=join(dir,'.next/cache');await mkdir(join(cache,'webpack'),{recursive:true});await writeFile(join(cache,'webpack/stale-native'),'native');await mkdir(join(cache,'fetch-cache'));await writeFile(join(cache,'fetch-cache/retained'),'retained');
 await enforceBigintPureJs({root:dir,apply:true});await assert.rejects(readFile(join(cache,'webpack/stale-native')),/ENOENT/);assert.equal(await readFile(join(cache,'fetch-cache/retained'),'utf8'),'retained');
});
test('symlinked dependency source directory is rejected before any patch write',async t=>{
 const {dir,pkg}=await fixture(t);await rename(join(pkg,'dist'),join(pkg,'original-dist'));await symlink(join(pkg,'original-dist'),join(pkg,'dist'),'dir');
 await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/UNEXPECTED_FILE/);
});
test('symlinked generated-cache parents cannot redirect cleanup outside the trusted app root',async t=>{
 for(const parent of ['.next','.next/cache']){
  const {dir}=await fixture(t),outside=join(dir,'outside'),sentinel=join(outside,parent==='.next'?'cache/webpack':'webpack','retained');await mkdir(dirname(sentinel),{recursive:true});await writeFile(sentinel,'retain');
  if(parent!=='.next')await mkdir(join(dir,'.next'));await symlink(outside,join(dir,parent),'dir');
  await assert.rejects(enforceBigintPureJs({root:dir,apply:true}),/UNSAFE_BUILD_CACHE_PARENT/);assert.equal(await readFile(sentinel,'utf8'),'retain');
 }
});
test('build verification rejects substituted output and server roots before following external artifact trees',async t=>{
 for(const parent of ['.next','.next/server']){
  const {dir}=await fixture(t),outside=join(dir,'external-artifacts');await mkdir(outside);await writeFile(join(outside,'route.js'),'exports.toBigIntLE=pure;');
  if(parent!=='.next')await mkdir(join(dir,'.next'));await symlink(outside,join(dir,parent),'dir');
  await assert.rejects(verifyBigintBuild({root:dir}),/BUILD_SYMLINK/);assert.equal(await readFile(join(outside,'route.js'),'utf8'),'exports.toBigIntLE=pure;');
 }
});
test('native install is explicitly denied and stale binaries fail both apply and startup',async t=>{
 const policy=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
 assert.equal(policy.allowScripts['bigint-buffer'],false);
 const {dir,pkg}=await fixture(t);
 const folder=join(pkg,'build','Release');
 await mkdir(folder,{recursive:true});
 for(const [name,bytes] of [['bigint_buffer.node','0000'],['renamed','7f454c46'],['renamed.dll','1234']]){
  const path=join(folder,name);await writeFile(path,Buffer.from(bytes,'hex'));
  for(const apply of [true,false])await assert.rejects(enforceBigintPureJs({root:dir,apply}),/NATIVE_BINARY_PRESENT/);
  await rm(path);
 }
});
test('build rejects copied native addon even without a trace entry',async t=>{
 const {dir}=await fixture(t),server=join(dir,'.next/server');
 await mkdir(server,{recursive:true});
 await writeFile(join(server,'bigint_buffer.node'),'fixture');
 await assert.rejects(verifyBigintBuild({root:dir}),/NATIVE_SERVER_ARTIFACT/);
});
