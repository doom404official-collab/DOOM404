// Local UI/storage regression only; every API request is intercepted.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright'),base=process.env.SCANNER_TEST_URL||'http://127.0.0.1:3217';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||chromium.executablePath(),args:['--no-sandbox']}),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const requestedMint='1'.repeat(32);let checks=0;
try{for(const mode of ['rejected','unavailable','denied','cancelled']){
 const context=await browser.newContext(),calls=[],errors=[];context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 let release;const cancelled=new Promise(resolve=>release=resolve);
 await context.route('**/api/**',async route=>{
  const u=new URL(route.request().url());calls.push({path:u.pathname,page:route.request().frame().page()});let data={mint:u.searchParams.get('mint'),status:'unavailable'},status=200,headers={};
  if(u.pathname==='/api/token-current'){
   if(mode==='cancelled')await cancelled;else await pause(500);
   status=mode==='rejected'?422:mode==='denied'?429:503;data={mint:requestedMint,error:mode==='rejected'?'NOT_A_SUPPORTED_TOKEN_MINT':mode==='denied'?'RATE_LIMIT':'CURRENT_MINT_UNAVAILABLE'};
   if(mode==='denied')headers={'Retry-After':'120'};
  }
  try{await route.fulfill({status,headers,json:data});}catch{assert.equal(mode,'cancelled');}
 });
 const page=await context.newPage();await page.goto(base,{waitUntil:'domcontentloaded',timeout:60000});await page.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill(requestedMint);const opened=page.waitForEvent('popup');await page.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();const report=await opened;await report.waitForLoadState('domcontentloaded');
 if(mode==='cancelled'){
  // Simulate the existing input-change cancellation while the initial provider
  // is still pending; the old attempt must still notify its own report ID.
  const input=page.getByRole('textbox',{name:'Solana token mint address',exact:true});await input.evaluate(e=>{e.disabled=false;});await input.fill('7'.repeat(32));release();
 }
 const terminal=report.locator('[data-inspection-outcome="'+mode+'"]');await terminal.waitFor({timeout:20000});assert.ok((await terminal.innerText()).includes(requestedMint));assert.match(await terminal.innerText(),/No token assessment was completed|Evidence remains Unknown/);assert.equal(await report.getByRole('button',{name:'Overview',exact:true}).count(),0);assert.equal(await report.locator('[data-gauge="risk"]').count(),0);assert.equal(await report.locator('[data-final-report-rendered-ms]').count(),0);assert.equal(calls.filter(c=>c.page===report).length,0);checks+=6;
 const id=new URL(report.url()).searchParams.get('report'),stored=await report.evaluate(id=>new Promise((resolve,reject)=>{const r=indexedDB.open('glitch-completed-reports',1);r.onerror=()=>reject(r.error);r.onsuccess=()=>{const db=r.result,q=db.transaction('reports').objectStore('reports').get(id);q.onsuccess=()=>{db.close();resolve(q.result);};q.onerror=()=>reject(q.error);};}),id);assert.equal(stored.kind,'initial_inspection_failure');assert.equal(stored.props,undefined);assert.equal(stored.firstRender,undefined);assert.equal(stored.failure.outcome,mode);checks+=4;
 const before=calls.length,text=await terminal.innerText();await page.reload({waitUntil:'domcontentloaded'});await report.reload({waitUntil:'domcontentloaded'});await report.locator('[data-inspection-outcome="'+mode+'"]').waitFor();assert.equal(await report.locator('[data-inspection-outcome]').innerText(),text);assert.equal(calls.length,before);checks+=2;
 await report.clock.setFixedTime(Date.now()+86400000);await report.reload({waitUntil:'domcontentloaded'});await report.locator('[data-inspection-outcome="'+mode+'"]').waitFor();assert.equal(calls.length,before);assert.equal(await report.locator('[data-inspection-outcome]').innerText(),text);assert.equal(calls.filter(c=>c.path==='/api/token-current').length,1);assert.deepEqual(errors,[]);checks+=4;await context.close();
}}
finally{await browser.close();}
console.log(JSON.stringify({status:'passed',checks,cases:4,scope:'Local intercepted-API failure handoff; no live/provider or hosted qualification'}));
