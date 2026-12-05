import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
const hook=fileURLToPath(new URL('../scripts/vercel-ignore-unrelated.mjs',import.meta.url));
const preview={VERCEL:'1',VERCEL_ENV:'preview',VERCEL_PROJECT_ID:'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',VERCEL_GIT_COMMIT_REF:'integration/glitch-app-main-20261118',GLITCH_SCANNER_CAPACITY_MODE:'provider',GLITCH_SCANNER_CAPACITY_CHANNEL:'engineering',GLITCH_REFERENCE_V2_ENABLED:'1'};
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'doom404-preview-ignore-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const git=(...args)=>{const result=spawnSync('git',args,{cwd:root,encoding:'utf8'});assert.equal(result.status,0,result.stderr);return result.stdout.trim();};
 git('init','--quiet');git('config','user.name','Offline fixture');git('config','user.email','offline@example.invalid');
 const app=join(root,'mvp/wallet-signal');mkdirSync(app,{recursive:true});writeFileSync(join(app,'source.mjs'),'export const value=1;\n');writeFileSync(join(root,'unrelated.txt'),'initial\n');git('add','.');git('commit','--quiet','-m','initial fixture');const initial=git('rev-parse','HEAD');
 writeFileSync(join(app,'source.mjs'),'export const value=2;\n');git('add','.');git('commit','--quiet','-m','app change');const changed=git('rev-parse','HEAD');
 writeFileSync(join(root,'unrelated.txt'),'outside app\n');git('add','.');git('commit','--quiet','-m','unrelated change');const current=git('rev-parse','HEAD');
 function run(patch={},previous=current){
  const env={...process.env};for(const key of [...Object.keys(preview),'VERCEL_GIT_PREVIOUS_SHA'])delete env[key];
  for(const [key,value]of Object.entries({...preview,...patch,VERCEL_GIT_PREVIOUS_SHA:previous})){if(value===undefined)delete env[key];else env[key]=value;}
  const result=spawnSync(process.execPath,[hook],{cwd:app,env,encoding:'utf8'});assert.equal(result.signal,null);assert.equal(result.stderr,'');return result.status;
 }
 return {initial,changed,current,run};
}
test('same-source activated engineering preview builds instead of being skipped',t=>{const f=fixture(t);assert.equal(f.run(),1);assert.equal(f.run({},f.changed),1);});
test('production retains unchanged-source skip and genuine application-change build',t=>{const f=fixture(t);assert.equal(f.run({VERCEL_ENV:'production'}),0);assert.equal(f.run({VERCEL_ENV:'production'},f.initial),1);});
test('unrelated preview branch retains its existing scoped diff behavior',t=>{const f=fixture(t);assert.equal(f.run({VERCEL_GIT_COMMIT_REF:'engineering/unrelated'}),0);assert.equal(f.run({VERCEL_GIT_COMMIT_REF:'engineering/unrelated'},f.initial),1);});
for(const [name,patch]of [
 ['wrong project',{VERCEL_PROJECT_ID:'prj_unrelated'}],
 ['flag disabled',{GLITCH_REFERENCE_V2_ENABLED:'0'}],
 ['flag absent',{GLITCH_REFERENCE_V2_ENABLED:undefined}],
 ['flag nonliteral',{GLITCH_REFERENCE_V2_ENABLED:'true'}],
 ['production capacity lane',{GLITCH_SCANNER_CAPACITY_CHANNEL:'production'}],
 ['engineering channel absent',{GLITCH_SCANNER_CAPACITY_CHANNEL:undefined}],
 ['legacy capacity mode',{GLITCH_SCANNER_CAPACITY_MODE:'legacy'}],
 ['capacity mode absent',{GLITCH_SCANNER_CAPACITY_MODE:undefined}],
 ['non-Vercel execution',{VERCEL:undefined}],
 ['non-preview environment',{VERCEL_ENV:'development'}]
])test(name+' cannot force unchanged source to build',t=>{const f=fixture(t);assert.equal(f.run(patch),0);assert.equal(f.run(patch,f.changed),0);assert.equal(f.run(patch,f.initial),1);});
test('ordinary missing comparison base still builds; invalid SHA retains HEAD-parent fallback',t=>{const f=fixture(t);const off={GLITCH_REFERENCE_V2_ENABLED:'0'};assert.equal(f.run(off,'0'.repeat(40)),1);assert.equal(f.run(off,'invalid-sha'),0);});
