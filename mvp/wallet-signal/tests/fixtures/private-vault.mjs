import {randomBytes} from 'node:crypto';
// Ephemeral test-only secret, never persisted by the browser.
const code=randomBytes(32).toString('hex');
export async function enterVault(page){
 // A recovery attempt must prove it owns an existing encrypted row.
 const seed=new URL(page.url()).searchParams.has('report')?null:crypto.randomUUID();
 if(seed)await fixtureRow(page,seed,{result:{mint:'1'.repeat(32)}});
 await page.locator('summary').first().waitFor();
 if(!await page.locator('input[name=recovery]').isVisible())await page.getByText('Private reports and recovery',{exact:true}).click();
 await page.locator('input[name=recovery]').fill(code);
 await page.getByText('Unlock reports',{exact:true}).click();
 await page.getByText('Lock reports and switch session',{exact:true}).waitFor();
 if(seed)await page.evaluate(async id=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('glitch-private-reports-v2');r.onsuccess=()=>resolve(r.result)});
  const key=localStorage.getItem('glitch-report-session-v2').split(':')[0]+':'+id;
  await new Promise((ok,no)=>{const tx=db.transaction('reports','readwrite');tx.objectStore('reports').delete(key);tx.oncomplete=ok;tx.onabort=no});
  db.close();
 },seed);
}
export async function fixtureRow(page,id,props){
 return page.evaluate(async({code,id,props})=>{
  const bytes=Uint8Array.from(code.match(/../g),b=>parseInt(b,16));
  const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
  const vault=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
  const ref=vault+':'+id,additionalData=new TextEncoder().encode('v2:'+ref);
  const db=await new Promise((ok,no)=>{
   const r=indexedDB.open('glitch-private-reports-v2',1);
   r.onupgradeneeded=()=>r.result.createObjectStore('reports');
   r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);
  });
  try{
   if(props){
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const row={version:2,createdAt:Date.now(),mint:props.result.mint,props};
    const data=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData},key,new TextEncoder().encode(JSON.stringify(row)));
    await new Promise((ok,no)=>{const tx=db.transaction('reports','readwrite');tx.objectStore('reports').put({iv,data},ref);tx.oncomplete=()=>ok();tx.onabort=()=>no(tx.error)});
   }else{
    const {iv,data}=await new Promise((ok,no)=>{const r=db.transaction('reports').objectStore('reports').get(ref);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
    return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData},key,data)));
   }
  }finally{db.close()}
 },{code,id,props});
}
