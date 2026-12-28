// Narrow, reproducible mitigation for GHSA-3gc7-fjrx-p6mg. No version rewrite.
// Use the exact upstream 1.1.5 browser fallback for the Node entry point, so the
// vulnerable native binding cannot be loaded by bigint-buffer's public API.
import {createHash,randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFile,readdir,lstat,realpath,open,rename,rm} from 'node:fs/promises';
import {resolve,join,dirname,relative,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
export const EXPECTED=Object.freeze({version:'1.1.5',
 integrity:'sha512-trfYco6AoZ+rKhKnxA0hgX0HAbVP/s808/EuDSe2JDzUnCp/xAsli35Orvk67UrTEcwuxZqYZDmfA2RXJgxVvA==',
 package:'fdff33c33f6cb1d8d21671118d437de6ada46aa7f1d0f526f040631e5311ca47',
 original:'6882e3d44987bbb7c47580928fd5e3be126bdae26a448f8a31228cf879a85210',
 pure:'52233e36e5a854477a3f43f255e68474a9e4e46f51107d53320ad38ee5dff47c'});
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const check=(ok,code)=>{if(!ok)throw Error(code);};
const appRoot=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
async function regular(path){check((await lstat(path)).isFile()&&await realpath(path)===path,'BIGINT_UNEXPECTED_FILE');return readFile(path);}
async function installedCopies(modules){
 const found=[];
 async function visit(dir){
  let entries;try{entries=await readdir(dir,{withFileTypes:true});}catch(error){if(error.code==='ENOENT')return;throw error;}
  for(const e of entries){
   if(e.name.startsWith('.'))continue;
   const path=join(dir,e.name);check(!e.isSymbolicLink(),'BIGINT_SYMLINK_PACKAGE');
   if(!e.isDirectory())continue;
   if(e.name.startsWith('@')){await visit(path);continue;}
   if(e.name==='bigint-buffer')found.push(path);
   await visit(join(path,'node_modules'));
  }
 }
 await visit(modules);return found;
}
export async function enforceBigintPureJs({root=appRoot,apply=false}={}){
 root=await realpath(root);
 const lock=JSON.parse(await regular(join(root,'package-lock.json')));
 const records=Object.entries(lock.packages||{}).filter(([path])=>/(^|\/)node_modules\/bigint-buffer$/.test(path));
 check(records.length===1&&records[0][0]==='node_modules/bigint-buffer','BIGINT_UNEXPECTED_LOCK_COPIES');
 const entry=records[0][1];check(entry.version===EXPECTED.version&&entry.integrity===EXPECTED.integrity,'BIGINT_UNEXPECTED_LOCK_IDENTITY');
 const copies=await installedCopies(join(root,'node_modules'));
 const pkg=join(root,'node_modules/bigint-buffer');
 check(copies.length===1&&copies[0]===pkg,'BIGINT_UNEXPECTED_INSTALLED_COPIES');
 check(!(await lstat(pkg)).isSymbolicLink()&&await realpath(pkg)===pkg,'BIGINT_SYMLINK_PACKAGE');
 // Deny a surviving or cached native addon even if the normal loader is pure.
 async function rejectNative(dir){
  for(const entry of await readdir(dir,{withFileTypes:true})){
   check(!entry.isSymbolicLink()&&(entry.isDirectory()||entry.isFile()),'BIGINT_UNEXPECTED_FILE');
   check(!/\.(node|so|dylib|dll)$/i.test(entry.name),'BIGINT_NATIVE_BINARY_PRESENT');
   const path=join(dir,entry.name);
   if(entry.isDirectory()){await rejectNative(path);continue;}
   // Also reject renamed ELF, PE and Mach-O objects in this JS package.
   const file=await open(path,'r');
   try{
    const magic=Buffer.alloc(4);await file.read(magic,0,4,0);
    check(!/^(7f454c46|4d5a|feedface|feedfacf|cefaedfe|cffaedfe|cafebabe|cafebabf|bebafeca|bfbafeca)/.test(magic.toString('hex')),'BIGINT_NATIVE_BINARY_PRESENT');
   }finally{await file.close();}
  }
 }
 await rejectNative(pkg);
 const metadata=await regular(join(pkg,'package.json'));
 check(digest(metadata)===EXPECTED.package,'BIGINT_PACKAGE_HASH');
 const browser=await regular(join(pkg,'dist/browser.js'));
 check(digest(browser)===EXPECTED.pure,'BIGINT_PURE_SOURCE_HASH');
 const target=join(pkg,'dist/node.js'),current=await regular(target),hash=digest(current);
 check(hash===EXPECTED.original||hash===EXPECTED.pure,'BIGINT_NODE_SOURCE_HASH');
 if(hash!==EXPECTED.pure){
  check(apply,'BIGINT_NATIVE_ENTRY_NOT_MITIGATED');
  const temp=join(dirname(target),'.doom404-pure-'+randomUUID()+'.tmp'),handle=await open(temp,'wx',0o644);
  try{await handle.writeFile(browser);await handle.sync();}finally{await handle.close();}
  await rename(temp,target);
 }
 check(digest(await regular(target))===EXPECTED.pure,'BIGINT_PATCH_VERIFICATION');
 const require=createRequire(join(root,'package.json'));
 check(require.resolve('bigint-buffer')===target,'BIGINT_UNEXPECTED_ENTRY_RESOLUTION');
 const layoutRequire=createRequire(require.resolve('@solana/buffer-layout-utils'));
 check(layoutRequire.resolve('bigint-buffer')===target,'BIGINT_LAYOUT_RESOLUTION');
 // Next treats node_modules as immutable: its prior snapshot can retain the
 // original native loader even after this same-version dependency is patched.
 // Invalidate generated compiler cache only; never touch application evidence.
 if(apply){
  // The app root is trusted, but generated-cache parents must not redirect
  // this bounded cleanup through a substituted symlink outside the project.
  for(const path of [join(root,'.next'),join(root,'.next/cache')]){
   let stat;try{stat=await lstat(path);}catch(error){if(error.code==='ENOENT')continue;throw error;}
   check(stat.isDirectory()&&!stat.isSymbolicLink()&&await realpath(path)===path,'BIGINT_UNSAFE_BUILD_CACHE_PARENT');
  }
  await rm(join(root,'.next/cache/webpack'),{recursive:true,force:true});
 }
 return {packageVersion:EXPECTED.version,nodeEntrySha256:EXPECTED.pure,nativeBindingReachableThroughPublicApi:false,installedCopies:copies.length,packageNativeBinaries:0};
}
export async function verifyBigintBuild({root=appRoot}={}){
 root=await realpath(root);
 const result=await enforceBigintPureJs({root}),server=join(root,'.next/server'),artifacts=[];
 let scripts=0,traceFiles=0,externalEntries=0,converterModules=0;
 for(const path of [join(root,'.next'),server]){
  const stat=await lstat(path);check(stat.isDirectory()&&!stat.isSymbolicLink()&&await realpath(path)===path,'BIGINT_BUILD_SYMLINK');
 }
 async function walk(dir){
  const canonical=await realpath(dir);check(canonical===dir&&(canonical===server||canonical.startsWith(server+sep)),'BIGINT_BUILD_PATH_ESCAPE');
  for(const e of await readdir(dir,{withFileTypes:true})){
   const path=join(dir,e.name);
   if(e.isDirectory()){await walk(path);continue;}
   check(!e.isSymbolicLink(),'BIGINT_BUILD_SYMLINK');
   check(!/bigint[-_]?buffer.*\.(?:node|so|dll|dylib)$/i.test(path),'BIGINT_NATIVE_SERVER_ARTIFACT');
   if(/\.[cm]?js$/.test(e.name)){
    const source=await readFile(path,'utf8');scripts++;artifacts.push({path:relative(server,path),sha256:digest(source)});
    check(!/bigint_buffer|bigint: Failed to load bindings/.test(source),'BIGINT_NATIVE_CODE_IN_BUILD');
    if(source.includes('toBigIntLE'))converterModules++;
   }
   if(e.name.endsWith('.nft.json')){
    traceFiles++;const raw=await readFile(path,'utf8'),trace=JSON.parse(raw);artifacts.push({path:relative(server,path),sha256:digest(raw)});
    for(const file of trace.files||[]){
     if(!/bigint[-_]?buffer/i.test(file))continue;
     const entry=resolve(dirname(path),file);
     if(/\.(node|so|dll|dylib|c|cc)$/i.test(entry))throw Error('BIGINT_NATIVE_ARTIFACT_IN_TRACE');
     if(entry.endsWith('/bigint-buffer/dist/node.js')){check(digest(await regular(entry))===EXPECTED.pure,'BIGINT_TRACED_ENTRY_HASH');externalEntries++;}
    }
   }
  }
 }
 await walk(server);check(scripts>0&&traceFiles>0,'BIGINT_BUILD_EVIDENCE_MISSING');
 const buildId=(await regular(join(root,'.next/BUILD_ID'))).toString().trim();check(buildId.length>0,'BIGINT_BUILD_ID_MISSING');
 artifacts.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
 return {...result,investigationRouteSha256:artifacts.find(a=>a.path==='app/api/token-investigation/route.js')?.sha256,scripts,traceFiles,externalEntries,converterModules,buildId,serverArtifactSha256:digest(JSON.stringify(artifacts)),nativeLoaderSignaturesFound:0,scope:'Local build artifact only; hosted runtime not qualified'};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const mode=process.argv[2];check(process.argv.length===3&&['--apply','--verify','--verify-build'].includes(mode),'BIGINT_MODE_REQUIRED');
 const result=mode==='--verify-build'?await verifyBigintBuild():await enforceBigintPureJs({apply:mode==='--apply'});
 console.log('BIGINT_PURE_JS_VERIFIED '+JSON.stringify(result));
}
