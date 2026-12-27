import {enterVault,fixtureRow} from './fixtures/private-vault.mjs';
// Presentation fixtures only. Delayed API responses exercise browser activation,
// committed local report delivery and polling fallback; no provider calls.
import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {replay} from './fixtures/ui-assessment-replay.mjs';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright'),browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/tmp/chromium',args:['--no-sandbox']}),base=process.env.SCANNER_TEST_URL||'http://127.0.0.1:3101',sleep=ms=>new Promise(r=>setTimeout(r,ms));
let checks=0;
try{for(const mode of ['notifications','polling_fallback']){
 const context=await browser.newContext({viewport:{width:390,height:844}}),errors=[],calls=[];context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
 await context.addInitScript(mode=>{window.__commitMessages=[];if(mode==='polling_fallback'){window.BroadcastChannel=undefined;return;}const Channel=window.BroadcastChannel;window.BroadcastChannel=class extends Channel{postMessage(data){window.__commitMessages.push({data,at:Date.now()});super.postMessage(data);}};const native=window.setTimeout;window.setTimeout=(fn,ms,...args)=>native(fn,ms===1000?10000:ms,...args);},mode);
 const r=replay();let workerFinishedAt=null;
 await context.route('**/api/**',async route=>{const url=new URL(route.request().url()),path=url.pathname,mint=url.searchParams.get('mint');calls.push({path,page:route.request().frame().page()});let data={mint,status:'unavailable'};
  if(path==='/api/token-current'){await sleep(5500);data=r.result;}
  else if(path==='/api/token-concentration')data=r.concentration||{mint,status:'unavailable'};
  else if(path==='/api/creator-evidence')data=r.creatorEvidence;
  else if(path==='/api/scoring-evidence')data=r.workerEvidence;
  else if(path==='/api/current-creator')data=r.currentCreator;
  else if(path==='/api/token-liquidity')data={...r.reportedLiquidity,pools:[]};
  else if(path==='/api/token-investigation'){await sleep(1200);workerFinishedAt=Date.now();data={mint,status:'investigation_completed',creator:{creator:r.currentCreator.creator}};}
  await route.fulfill({json:data});
 });
 const page=await context.newPage();await page.goto(base);await enterVault(page);await page.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill(r.result.mint);const opened=page.waitForEvent('popup'),started=Date.now();await page.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();const report=await opened;await report.waitForURL(url=>url.origin===new URL(base).origin&&url.searchParams.has('report'),{waitUntil:'domcontentloaded',timeout:5000});assert.ok(Date.now()-started<5000,'separate report opens before delayed initial evidence');checks++;assert.deepEqual([...new URL(report.url()).searchParams.keys()],['report']);assert.ok(!report.url().includes(r.result.mint));assert.equal(await report.evaluate(()=>document.referrer),'');assert.equal(await report.evaluate(()=>window.opener),null);checks+=2;await report.getByText('Loading saved intelligence report…').waitFor();assert.equal(await report.locator('[data-initial-report-rendered-ms]').count(),0,'opening a loading tab is not verified report timing');checks+=2;
 if(mode==='notifications'){await page.evaluate(({id,mint})=>{const c=new BroadcastChannel('report:'+localStorage.getItem('glitch-report-session-v2'));c.postMessage({type:'report_committed',id,mint:'wrong-token',evidenceRevision:999,evidence:{fake:true}});c.postMessage({type:'report_committed',id:'00000000-0000-4000-8000-000000000000',mint,evidenceRevision:999});c.close();},{id:new URL(report.url()).searchParams.get('report'),mint:r.result.mint});await sleep(50);assert.equal(await report.getByRole('button',{name:'Overview',exact:true}).count(),0,'uncommitted notifications cannot create evidence');checks++;}
 await report.getByRole('button',{name:'Overview',exact:true}).waitFor({timeout:20000});await report.locator('[data-investigation-stage=bounded_complete]').waitFor({timeout:20000});assert.ok(workerFinishedAt!==null);assert.equal(calls.filter(c=>c.page===report).length,0,'report reads local committed evidence only');assert.deepEqual(errors,[]);checks+=3;
 if(mode==='notifications'){assert.ok(Date.now()-workerFinishedAt<4000,'notification bypasses stretched10second local polling');const messages=await page.evaluate(()=>window.__commitMessages);const committed=messages.filter(m=>m.data===new URL(report.url()).searchParams.get('report'));assert.ok(committed.length>=2);assert.ok(committed.every(m=>typeof m.data==='string'&&m.data.length===36));checks+=3;}
 const before=calls.length,assessment=await report.locator('[data-testid=practical-assessment-v2]').innerText();await report.clock.setFixedTime(Date.now()+86400000);await report.reload();await enterVault(report);await report.getByRole('button',{name:'Overview',exact:true}).waitFor();assert.equal(calls.length,before);assert.equal(await report.locator('[data-testid=practical-assessment-v2]').innerText(),assessment,'saved coverage, risk and critical findings survive a day without fresh provider calls');await report.locator('[data-saved-assessment-at]').waitFor();checks+=3;await context.close();
}
 // A real in-memory pending handoff with an interrupted writer. No URL mint.
 const context=await browser.newContext(),source=await context.newPage();let api=0;
 let release;const hold=new Promise(ok=>release=ok);
 await context.route('**/api/**',async route=>{if(route.request().frame().page()!==source)api++;await hold;await route.abort().catch(()=>{});});
 await source.goto(base);await enterVault(source);
 await source.getByRole('textbox',{name:'Solana token mint address',exact:true}).fill(replay().result.mint);
 const opening=source.waitForEvent('popup');await source.getByRole('button',{name:'INSPECT TOKEN',exact:true}).click();
 const page=await opening;await page.getByText('Loading saved intelligence report…').waitFor();
 assert.deepEqual([...new URL(page.url()).searchParams.keys()],['report']);
 await page.clock.setFixedTime(Date.now()+71000);
 await page.getByText('This report is unavailable in this browser. Return to the scanner to create a report.',{exact:true}).waitFor();
 assert.equal(api,0);assert.equal(await page.getByRole('button',{name:'Overview',exact:true}).count(),0);checks+=2;
 release();await context.close();}
finally{await browser.close();}
console.log(JSON.stringify({status:'passed',checks,scope:'local presentation fixtures; no hosted or physical Android acceptance'}));
