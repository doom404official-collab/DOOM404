import {createRequire} from 'node:module';
import {enterVault,fixtureRow} from './fixtures/private-vault.mjs';
import {replay} from './fixtures/ui-assessment-replay.mjs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const base=process.env.SCANNER_TEST_URL||'http://127.0.0.1:3371';
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']});
let scans=0,external=0;const api=[],documents=[];const errors=[];
async function profile(){
 const c=await browser.newContext({serviceWorkers:'block'});
 c.setDefaultTimeout(9000);
 c.on('page',p=>p.on('pageerror',e=>errors.push(e.name)));
 // Wait for the four concurrent reads before returning the rejection.
 // An immediate mint rejection can otherwise abort a sibling before interception.
 let release;
 const started=new Promise(resolve=>{release=resolve});
 let requests=0;
 await c.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.origin!==base){external++;return r.abort()}
  if(r.request().isNavigationRequest())documents.push(u.href);
  if(!u.pathname.startsWith('/api/'))return r.continue();
  api.push(u.pathname);
  if(u.pathname==='/api/token-current')scans++;
  if(++requests===4)release();
  if(u.pathname!=='/api/creator-evidence')await started;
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
 const other=await page(b,path);
 // An old writer retains access to its synthetic plaintext. The new reader must never adopt or erase it.
 const legacy=async write=>other.evaluate(async({id,write})=>{
  const db=await new Promise(resolve=>{
   const r=indexedDB.open('glitch-completed-reports',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('reports');r.onsuccess=()=>resolve(r.result);
  });
  const tx=db.transaction('reports',write?'readwrite':'readonly');
  const store=tx.objectStore('reports');
  if(write)store.put({mint:'legacy-private-canary'},id);
  const query=store.get(id);
  await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=no});db.close();return query.result.mint;
 },{id,write});
 await legacy(true);await other.reload();await unlock(other,code);await missing(other);
 await other.getByText(/Older reports may be stored unencrypted/).waitFor();
 assert.equal(await legacy(false),'legacy-private-canary');
 assert.ok(!(await other.locator('body').innerText()).includes('legacy-private-canary'));
 console.log('PASS legacy synthetic plaintext retained and excluded, original store still readable');
 console.log('PASS separate browser profile and ciphertext-only rows');
 const u=await page(a,path);await locked(u);await unlock(u,'a'.repeat(64));await missing(u);
 await shown(q);await p.getByText(/Lock reports/).waitFor();await locked(u);
 await unlock(u,code);await shown(u);
 await u.getByText(/Lock reports/).click();await locked(u);await locked(p);await locked(q);
 console.log('PASS wrong code leaves original tabs live, same vault rejoins and explicit logout revokes all');
 await u.goto(base+path);await locked(u);await unlock(u,code);await shown(u);
 await u.reload();await locked(u);await unlock(u,code);await shown(u);
 console.log('PASS explicit logout, locked reload and recovery with no repeat scan');
 // Keep the decrypted document alive after logout and before the next document commits.
 let release,intercepted;
 const paused=new Promise(ok=>{release=ok}),started=new Promise(ok=>{intercepted=ok});

 await u.route(/locked=1$/,async r=>{intercepted();await paused;await r.continue()},{times:1});
 const visibleAfterLogout=await u.evaluate(()=>{
  const target=document.querySelector('[data-inspection-outcome]');
  if(!target)throw Error('missing private view');
  const probe=setInterval(()=>{
   if(!localStorage.getItem('glitch-report-session-v2')?.startsWith('locked:'))return;
   clearInterval(probe);
   document.dispatchEvent(new Event('freeze'));
   document.dispatchEvent(new Event('resume'));
   document.dispatchEvent(new Event('visibilitychange'));
   localStorage.setItem('logout-probe',document.hidden||!target.isConnected?'inactive':getComputedStyle(target).visibility);
  },25);
  document.querySelector('[aria-label="Private reports"] button').click();
  document.dispatchEvent(new Event('visibilitychange'));
  document.dispatchEvent(new Event('resume'));
  return getComputedStyle(target).visibility;
 });
 await Promise.race([started,new Promise((_,reject)=>setTimeout(()=>reject(Error('logout navigation missing')),5000))]);
 let after;
 try{
  await p.waitForFunction(()=>localStorage.getItem('logout-probe'),null,{timeout:5000});
  after=await p.evaluate(()=>localStorage.getItem('logout-probe'));
  console.log('logout visibility before and after shared lock, pending navigation',visibleAfterLogout,after);
  assert.deepEqual([visibleAfterLogout,after],['hidden','hidden']);
 }finally{release()}
 await locked(u);
 await u.goBack();await locked(u);
 assert.equal(await u.locator('[data-inspection-outcome]').count(),0);
 const good=crypto.randomUUID(),full=replay();
 full.liquidity=full.reportedLiquidity;
 full.result={...full.result,decimals:6,metadata:{name:'Private Test Asset',symbol:'FIXTURE'}};
 full.investigationProgress={stage:'bounded_complete',historyComplete:false};
 await fixtureRow(u,good,full);
 const saved=await page(a,'/?report='+good);
 saved.once('dialog',d=>d.accept());await enterVault(saved);
 await saved.locator('.ti-report').waitFor();
 const attack=await page(a,'/?report='+good);
 await unlock(attack,'b'.repeat(64));await missing(attack);await saved.locator('.ti-report').waitFor();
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
 const link=fresh.url();assert.deepEqual([...new URL(link).searchParams.keys()],['report']);
 const marker=()=>phone.evaluate(()=>localStorage.getItem('glitch-report-session-v2'));
 const before=await marker();
 const wrong=await page(mobile,new URL(link).search);
 for(const bad of ['bad','f'.repeat(64)]){
  await unlock(wrong,bad);await missing(wrong);assert.equal(await marker(),before);await shown(fresh);
 }
 const peer=await page(mobile);
 await peer.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill('1'.repeat(32));
 peer.once('dialog',d=>d.dismiss());
 await peer.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();
 await peer.getByText('Session switch cancelled.').waitFor();await shown(fresh);assert.equal(await marker(),before);
 assert.equal(scans,2);
 const frozen=await mobile.newCDPSession(fresh);
 await frozen.send('Page.setWebLifecycleState',{state:'frozen'});
 await frozen.send('Page.setWebLifecycleState',{state:'active'});
 await shown(fresh);
 await fresh.evaluate(()=>document.dispatchEvent(new Event('freeze')));
 assert.equal(await fresh.evaluate(()=>document.documentElement.style.visibility),'hidden');
 await fresh.evaluate(()=>document.dispatchEvent(new Event('resume')));await shown(fresh);
 console.log('PASS unrelated and malformed recovery, cancelled second scanner and lifecycle masking');
 await phone.evaluate(()=>{Storage.prototype.setItem=()=>{throw new DOMException('denied','SecurityError')}});
 await phone.getByText(/Lock reports/).click();
 await phone.getByText(/Could not confirm lock/).waitFor();

 await locked(fresh);await fresh.goto(link);await locked(fresh);
 assert.equal(await fresh.locator('[data-inspection-outcome]').count(),0);
 console.log('PASS automatic private scan without recovery at mobile width, lock revokes child, opaque link alone denied');
 assert.equal(scans,2);// stagedTokenScan starts three reads then admits scoring on creator completion for each explicit scan.
 const initial=['/api/token-current','/api/token-concentration','/api/creator-evidence','/api/scoring-evidence'];
 assert.deepEqual(api.slice(0,4).sort(),initial.slice().sort());
 assert.deepEqual(api.slice(4).sort(),initial.slice().sort());
 assert.ok(documents.every(url=>!url.includes('pendingMint')&&!url.includes('1'.repeat(32))));
 assert.equal(external,0);assert.deepEqual(errors,[]);
 console.log('PASS history traversal, two intercepted attempts, zero external requests');
}finally{await browser.close()}
