// Anonymous vault. A recovery code is a bearer secret. No key in persistent browser storage.
const epochKey='glitch-report-session-v2';
let session=null;
const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
export function newRecoveryCode(){return hex(crypto.getRandomValues(new Uint8Array(32)))}
export function activeSession(){
 if(!session||localStorage.getItem(epochKey)!==session.epoch)throw Error('REPORT_LOCKED');
 return session;
}
export function checkSession(s){if(s!==activeSession())throw Error('REPORT_LOCKED')}
export async function unlockReports(code){
 if(!/^[a-f0-9]{64}$/.test(code)||session)throw Error('REPORT_LOCKED');
 const before=localStorage.getItem(epochKey);
 const bytes=Uint8Array.from(code.match(/../g),s=>parseInt(s,16));
 const vault=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
 bytes.fill(0);
 if(session||before!==localStorage.getItem(epochKey))throw Error('REPORT_LOCKED');
 const epoch=before?.startsWith(vault+':')?before:vault+':'+crypto.randomUUID();
 localStorage.setItem(epochKey,epoch);
 session=Object.freeze({vault,key,epoch});
}
export function lockReports(){
 const old=session;session=null;
 if(old&&localStorage.getItem(epochKey)===old.epoch)localStorage.removeItem(epochKey);
}
export function guardTabs(onLock){
 const verify=()=>{if(session){try{activeSession()}catch{session=null;onLock()}}};
 const hide=()=>{session=null;document.documentElement.style.visibility='hidden'};
 const show=e=>{if(e.persisted)location.reload()};
 window.addEventListener('storage',verify);
 window.addEventListener('focus',verify);
 window.addEventListener('pagehide',hide);
 window.addEventListener('pageshow',show);
 document.addEventListener('visibilitychange',verify);
 return ()=>{
  window.removeEventListener('storage',verify);window.removeEventListener('focus',verify);
  window.removeEventListener('pagehide',hide);window.removeEventListener('pageshow',show);
  document.removeEventListener('visibilitychange',verify);
 };
}
// Transfer a nonextractable key only to the exact same-origin report window we opened.
export function openReportTab(id,mint){
 const s=activeSession(),url=new URL('/',location.origin);
 url.searchParams.set('report',id);
 if(mint)url.searchParams.set('pendingMint',mint);
 const nonce='report-'+crypto.randomUUID();
 const child=window.open('about:blank','_blank');
 if(!child)return false;
 child.opener=null;
 child.name=nonce;
 child.location.replace(url.href);
 const end=Date.now()+15000;
 const timer=setInterval(()=>{
  try{
   if(Date.now()>end||child.closed||activeSession()!==s){clearInterval(timer);return}
   if(child.location.href===url.href&&child.name===nonce+'-ready'){
    clearInterval(timer);
    child.postMessage({reportSession:s,id,nonce},location.origin);
   }
  }catch{clearInterval(timer)}
 },50);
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
  session=Object.freeze(s);window.name='';removeEventListener('message',receive);onReady();
 }
 addEventListener('message',receive);window.name=nonce+'-ready';
 return ()=>{removeEventListener('message',receive);if(window.name===nonce+'-ready')window.name=nonce};
}
