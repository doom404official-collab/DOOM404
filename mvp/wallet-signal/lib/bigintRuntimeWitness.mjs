// Server-only. Never load the converter just to manufacture a positive observation.
import {createHash,createHmac} from 'node:crypto';
import {historicalWorkerAccess} from './historicalWorkerAccess.mjs';

const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const pure='52233e36e5a854477a3f43f255e68474a9e4e46f51107d53320ad38ee5dff47c';
const exportsDigest='103b403c88b0ef406cbadbf0bf4b4319bc434508439f2ac0fcb467431dda56af';
const marker=Symbol.for('doom404.bigint.observer.v1');
const isNative=name=>/bigint[-_]?buffer.*\.node$/i.test(name);
const isPackage=name=>name.includes('/bigint-buffer/')&&/\.(?:[cm]?js|node)$/.test(name);
const routeTail='/.next/server/app/api/token-investigation/route.js';

export function startRuntimeWitness(){
  if(globalThis[marker])return;
  const state={installed:false,prior:false,native:false,entries:new Map(),route:null};
  Object.defineProperty(globalThis,marker,{value:state});
  try{
    const mod=process.getBuiltinModule('module');
    const cache=mod.createRequire(process.cwd()+'/package.json').cache;
    state.prior=Object.keys(cache).some(isPackage);
    if(typeof mod.registerHooks!=='function')return;
    mod.registerHooks({load(url,context,next){
      const result=next(url,context);
      try{
        if(isNative(url))state.native=true;
        if(url.endsWith(routeTail)&&result.source!=null)state.route=hash(result.source);
        if(isPackage(url)){
          const digest=result.source==null?null:hash(result.source);
          if(state.entries.has(url)&&state.entries.get(url)!==digest)state.prior=true;
          if(state.entries.size<2)state.entries.set(url,digest);
        }
      }catch{state.prior=true}
      return result;
    }});
    state.installed=true;
  }catch{ /* Unsupported observation stays inconclusive. */ }
}

function inspect(){
  const s=globalThis[marker];
  if(!s?.installed)return ['unsupported',null];
  const route=s.route;
  try{
    const {createRequire}=process.getBuiltinModule('module');
    const {pathToFileURL}=process.getBuiltinModule('url');
    const fs=process.getBuiltinModule('fs');
    const app=createRequire(process.cwd()+'/package.json');
    const names=Object.keys(app.cache);
    if(s.native||names.some(isNative)||process.report.getReport().sharedObjects.some(isNative))return ['native-signal',route];
    const copies=names.filter(isPackage);
    if(s.prior||copies.length>1||s.entries.size>1)return ['ambiguous',route];
    if(!copies.length&&!s.entries.size)return ['not-observed',route];
    const path=app.resolve('bigint-buffer');
    const fromSolana=createRequire(app.resolve('@solana/web3.js')).resolve('bigint-buffer');
    const loaded=app.cache[path];
    if(!loaded?.loaded||fromSolana!==path||copies[0]!==path||fs.realpathSync(path)!==path)return ['ambiguous',route];
    if(s.entries.get(pathToFileURL(path).href)!==pure||hash(fs.readFileSync(path))!==pure||loaded.children.length)return ['mismatch',route];
    const signatures=Object.keys(loaded.exports).sort().map(k=>[
      k,hash(Function.prototype.toString.call(Object.getOwnPropertyDescriptor(loaded.exports,k).value))
    ]);
    return [hash(JSON.stringify(signatures))===exportsDigest?'pure-entry-observed':'mismatch',route];
  }catch{return ['inconclusive',route]}
}

// Called only inside the existing admitted, canonical, fresh binding transaction.
// The detached MAC covers the entire receipt (including identity and challenge).
export function runtimeHeader(request,env,receipt){
  if(env.VERCEL_ENV!=='preview'||historicalWorkerAccess(env,request)!==200)return null;
  const [state,route]=inspect();
  const value=['v1',state,route||'unobserved'].join('.');
  const mac=createHmac('sha256',env.GLITCH_HISTORICAL_WORKER_TOKEN)
    .update(JSON.stringify(['DOOM404_RUNTIME_BIGINT_V1',value,hash(JSON.stringify(receipt))])).digest('hex');
  return value+'.'+mac;
}
