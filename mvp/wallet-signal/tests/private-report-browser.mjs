import {createRequire} from 'node:module';
import {enterVault,fixtureRow} from './fixtures/private-vault.mjs';
import {replay} from './fixtures/ui-assessment-replay.mjs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.SCANNER_TEST_URL||'http://127.0.0.1:3371';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
let scans=0,external=0;const errors=[];
async function profile(){
 const c=await browser.newContext({serviceWorkers:'block'});
 c.setDefaultTimeout(9000);
 c.on('page',p=>p.on('pageerror',e=>errors.push(e.name)));
 await c.route('**/*',r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base){external++;return r.abort()}
  if(!u.pathname.startsWith('/api/'))return r.continue();
  if(u.pathname==='/api/token-current')scans++;
  return r.fulfill({status:422,json:{error:'NOT_A_SUPPORTED_TOKEN_MINT',mint:'1'.repeat(32)}});
 });
 return c;
}
async function page(c,path='/'){const p=await c.newPage();await p.goto(base+path);return p}
async function unlock(p,key){await p.locator('[name=recovery]').fill(key);await p.getByText('Unlock reports',{exact:true}).click()}
const locked=p=>p.locator('[name=recovery]').waitFor();
const missing=p=>p.getByText(/unavailable in this browser/).waitFor();
const shown=p=>p.locator('[data-inspection-outcome=rejected]').waitFor();
try{
 const a=await profile(),b=await profile(),p=await page(a);
 await p.getByText('Private reports and recovery',{exact:true}).click();
 await p.getByText('Set up optional recovery').click();
 const code=await p.locator('output').innerText();
 await p.getByText(/I saved my code/).click();
 await p.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill('1'.repeat(32));
 const popup=p.waitForEvent('popup');
 await p.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();
 const q=await popup;
 await shown(q);const id=new URL(q.url()).searchParams.get('report'),path='/?report='+id;
 assert.ok(id);assert.equal(await q.evaluate(()=>window.opener===null),true);
 console.log('PASS authorized popup and authenticated local failure snapshot');
 const safe=await q.evaluate(async()=>{
  const db=await new Promise(resolve=>{const req=indexedDB.open('glitch-private-reports-v2');req.onsuccess=()=>resolve(req.result)});
  const rows=await new Promise(resolve=>{const r=db.transaction('reports').objectStore('reports').getAll();r.onsuccess=()=>resolve(r.result)});
  db.close();return rows.length===1&&Object.keys(rows[0]).sort().join()==='data,iv'&&rows[0].iv.byteLength===12&&rows[0].data.byteLength>16;
 });
 assert.ok(safe);
 const plain=await q.evaluate(()=>JSON.stringify([localStorage,sessionStorage]));
 assert.ok(!plain.includes(code));assert.ok(!q.url().includes(code));
 const other=await page(b,path);await unlock(other,code);await missing(other);
 console.log('PASS separate browser profile and ciphertext-only rows');
 const u=await page(a,path);await locked(u);await unlock(u,'a'.repeat(64));await missing(u);
 await locked(p);await locked(q);
 console.log('PASS same-profile switch denies other vault and revokes both original tabs');
 await u.getByText(/Lock reports/).click();await locked(u);
 await u.goto(base+path);await locked(u);await unlock(u,code);await shown(u);
 await u.reload();await locked(u);await unlock(u,code);await shown(u);
 console.log('PASS explicit logout, locked reload and recovery with no repeat scan');
 await u.getByText(/Lock reports/).click();await locked(u);
 await u.goBack();await locked(u);
 assert.equal(await u.locator('[data-inspection-outcome]').count(),0);
 const good=crypto.randomUUID(),full=replay();
 full.liquidity=full.reportedLiquidity;
 full.result={...full.result,decimals:6,metadata:{name:'Private Test Asset',symbol:'FIXTURE'}};
 full.investigationProgress={stage:'bounded_complete',historyComplete:false};
 await fixtureRow(u,good,full);
 const saved=await page(a,'/?report='+good);
 await enterVault(saved);
 await saved.locator('.ti-report').waitFor();
 const attack=await page(a,'/?report='+good);
 await unlock(attack,'b'.repeat(64));await missing(attack);await locked(saved);
 assert.equal(await attack.locator('.ti-report').count(),0);
 assert.ok(!(await attack.locator('body').innerText()).includes('Private Test Asset'));
 await saved.goto(base+'/?report='+good);await enterVault(saved);
 await saved.locator('.ti-report').waitFor();
 await locked(attack);
 console.log('PASS completed synthetic report hidden across sessions and restored after switch');
 assert.equal(scans,1);
 const mobile=await profile(),phone=await page(mobile);
 for(const width of [320,360,390,430]){
  await phone.setViewportSize({width,height:780});
  await phone.getByRole('button',{name:'INSPECT TOKEN',exact:true}).waitFor();
  assert.equal(await phone.locator('[name=recovery]').isVisible(),false);
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await phone.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill('1'.repeat(32));
 const next=phone.waitForEvent('popup');
 await phone.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();
 const fresh=await next;await shown(fresh);
 assert.equal(await phone.locator('output').count(),0);
 const link=fresh.url();await phone.getByText(/Lock reports/).click();
 await locked(fresh);await fresh.goto(link);await locked(fresh);
 assert.equal(await fresh.locator('[data-inspection-outcome]').count(),0);
 console.log('PASS automatic private scan without recovery at mobile width, lock revokes child, opaque link alone denied');
 assert.equal(scans,2);assert.equal(external,0);assert.deepEqual(errors,[]);
 console.log('PASS history traversal, two intercepted attempts, zero external requests');
}finally{await browser.close()}
