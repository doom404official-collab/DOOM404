// Anonymous vault. A recovery code is a bearer secret. No key in persistent browser storage.
const epochKey='glitch-report-session-v2';
let session=null;
// Logout is terminal for this document, even while navigation is pending.
let logoutStarted=false;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export function newRecoveryCode(){return hex(crypto.getRandomValues(new Uint8Array(32)))}
export function activeSession(){
 if(!session||localStorage.getItem(epochKey)!==session.epoch)throw Error('REPORT_LOCKED');
 return session;
}
export function checkSession(s){if(s!==activeSession())throw Error('REPORT_LOCKED')}
// Only deliberate creation can start an empty vault. A recovery attempt must
// authenticate stored ciphertext before it can replace another tab's epoch.
export function createReports(code){return activate(code,null)}
export function unlockReports(code,authenticate){
 if(typeof authenticate!=='function')throw Error('REPORT_LOCKED');
 return activate(code,authenticate);
}
async function activate(code,authenticate){
 if(!/^[a-f0-9]{64}$/.test(code)||session)throw Error('REPORT_LOCKED');
 const before=localStorage.getItem(epochKey);
 const bytes=Uint8Array.from(code.match(/../g),s=>parseInt(s,16));
 const vault=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
 bytes.fill(0);
 if(authenticate&&await authenticate(vault,key)!==true)throw Error('REPORT_LOCKED');
 const same=before?.startsWith(vault+':');
 // Ask before a possibly irreversible change, even if a suspended tab cannot reply.
 if(!same&&/^[a-f0-9]{64}:/.test(before||'')&&
    !globalThis.confirm('Start a different private session? OK locks other report tabs and loses access to temporary reports. Choose Cancel to keep reading your existing report in its original tab.'))throw Error('SWITCH_CANCELLED');
 await navigator.locks.request(epochKey,async()=>{
  if(session||before!==localStorage.getItem(epochKey))throw Error('REPORT_LOCKED');
  const epoch=same?before:vault+':'+crypto.randomUUID();
  localStorage.setItem(epochKey,epoch);
  session=Object.freeze({vault,key,epoch});
 });
}
// An admitted ciphertext transaction finishes before the exclusive switch.
// Later transactions must recheck their original epoch inside the shared lock.
export function duringEpoch(s,task){
 return navigator.locks.request(epochKey,{mode:'shared',signal:AbortSignal.timeout(5000)},async()=>{
  checkSession(s);
  return task();
 });
}
export async function lockReports(){
 logoutStarted=true;
 if(typeof document!=="undefined")document.documentElement.style.visibility="hidden";
 const old=session;session=null;
 if(!old)return true;
 try{
  return await navigator.locks.request(epochKey,{signal:AbortSignal.timeout(5000)},async()=>{
   if(localStorage.getItem(epochKey)!==old.epoch)return true;
   // Retain a fresh tombstone so a pending unlock cannot mistake a logout for initial state.
   localStorage.setItem(epochKey,'locked:'+crypto.randomUUID());
   return localStorage.getItem(epochKey)!==old.epoch;
  });
 }catch{return false}
 finally{
  try{
   const channel=new BroadcastChannel(epochKey);
   channel.postMessage(old.epoch);
   channel.close();
  }catch{}
 }
}
export function guardTabs(onLock){
 const revoke=()=>{revoked=true;session=null;onLock()};
 const verify=()=>{if(session){try{activeSession()}catch{revoke()}}};
 let channel;
 try{
  channel=new BroadcastChannel(epochKey);
  channel.onmessage=event=>{
   if(session&&session.epoch===event.data)revoke();
  };
 }catch{}
 // Storage events can be delayed or dropped. Revalidate even in a visible idle tab.
 const poll=setInterval(verify,1000);
 let departed=false,revoked=false;
 const mask=()=>{document.documentElement.style.visibility='hidden'};
 const resume=()=>{
  if(document.hidden||departed||revoked||logoutStarted)return;
  verify();
  if(!revoked)document.documentElement.style.visibility='';
 };
 const visibility=()=>document.hidden?mask():resume();
 const hide=()=>{departed=true;session=null;mask()};
 const show=e=>{if(e.persisted)location.reload()};
 window.addEventListener('storage',verify);
 window.addEventListener('focus',verify);
 window.addEventListener('pagehide',hide);
 window.addEventListener('pageshow',show);
 document.addEventListener('visibilitychange',visibility);
 document.addEventListener('freeze',mask);
 document.addEventListener('resume',resume);
 return ()=>{
  clearInterval(poll);channel?.close();
  window.removeEventListener('storage',verify);window.removeEventListener('focus',verify);
  window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);
  document.removeEventListener('visibilitychange',visibility);
  document.removeEventListener('freeze',mask);
  document.removeEventListener('resume',resume);
 };
}
// Transfer a nonextractable key only to the exact same-origin report window we opened.
export function openReportTab(id,mint){
 const s=activeSession(),url=new URL('/',location.origin);
 url.searchParams.set('report',id);

 const nonce='report-'+crypto.randomUUID();
 const child=window.open('about:blank','_blank');
 if(!child)return false;
 child.opener=null;
 child.name=nonce;
 child.location.replace(url.href);
 const end=Date.now()+15000;
 // Hidden opener tabs throttle timers. The child can wake this check immediately.
 // Never send the key on the broadcast channel or trust its messages as identity.
 let wake;
 const stop=()=>{clearInterval(timer);wake?.close()};
 const deliver=()=>{
  try{
   if(Date.now()>end||child.closed||activeSession()!==s){stop();return}
   if(child.location.href===url.href&&child.name===nonce+'-ready'){
    stop();
    child.postMessage({reportSession:s,id,nonce,mint},location.origin);
   }
  }catch{stop()}
 };
 const timer=setInterval(deliver,50);
 try{wake=new BroadcastChannel(nonce);wake.onmessage=deliver}catch{}
 return true;
}
export function joinReportTab(id,onReady){
 const nonce=window.name;
 if(!id||!/^report-[a-f0-9-]{36}$/.test(nonce))return ()=>{};
 function receive(e){
  const s=e.data?.reportSession;
  if(e.origin!==location.origin||e.data?.nonce!==nonce||session||e.data?.id!==id||
     !s?.epoch||s.epoch!==localStorage.getItem(epochKey)||!(s.key instanceof CryptoKey)||
     s.key.extractable||s.key.algorithm.name!=='AES-GCM'||!s.epoch.startsWith(s.vault+':')||
     !/^[a-f0-9]{64}$/.test(s.vault))return;
  session=Object.freeze(s);window.name='';removeEventListener('message',receive);onReady(e.data.mint);
 }
 addEventListener('message',receive);window.name=nonce+'-ready';
 try{const wake=new BroadcastChannel(nonce);wake.postMessage('ready');wake.close()}catch{}
 return ()=>{removeEventListener('message',receive);if(window.name===nonce+'-ready')window.name=nonce};
}
