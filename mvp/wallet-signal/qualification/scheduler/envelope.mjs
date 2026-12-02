import {TARGET,IDENTITY} from './relay.mjs';
export const QUALIFICATION_AUDIENCE='https://acwmtobcbpkjfqiatyke.supabase.co/functions/v1/doom404-historical-relay-qualification';
export const AUDIENCE='https://acwmtobcbpkjfqiatyke.supabase.co/functions/v1/doom404-historical-relay';
const bytes=hex=>{if(typeof hex!=='string'||hex.length%2||!/^[0-9a-f]+$/.test(hex))throw Error();return Uint8Array.from(hex.match(/../g),b=>parseInt(b,16));};
/** Recipient-bound encrypt-then-MAC envelope. Neither Vault key nor worker or
 * preview credentials enter pg_net queue/headers. Forwarded ciphertext reveals
 * no secret and authorizes only its original one-use DB lease, never a new tick.
 * Authentication is incomplete until store.acceptTicket atomically rejects replay. */
export async function openEnvelope(envelope,key,{now=Date.now(),audience=AUDIENCE}={}){
 try{
  if(!envelope||Object.keys(envelope).sort().join(',')!=='ciphertext,iv,mac,version'||envelope.version!==1||envelope.iv.length!==32||envelope.mac.length!==64||envelope.ciphertext.length>8192||key.enc.length!==64||key.mac.length!==64)throw Error();
  const encoder=new TextEncoder();
  const signing=await crypto.subtle.importKey('raw',bytes(key.mac),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  if(!await crypto.subtle.verify('HMAC',signing,bytes(envelope.mac),encoder.encode('v1.'+envelope.iv+'.'+envelope.ciphertext)))throw Error();
  const encryption=await crypto.subtle.importKey('raw',bytes(key.enc),'AES-CBC',false,['decrypt']);
  const plaintext=await crypto.subtle.decrypt({name:'AES-CBC',iv:bytes(envelope.iv)},encryption,bytes(envelope.ciphertext));
  const claim=JSON.parse(new TextDecoder().decode(plaintext));
  const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
  if(![AUDIENCE,QUALIFICATION_AUDIENCE].includes(audience)||claim.aud!==audience||claim.target!==TARGET||claim.commit!==IDENTITY['x-glitch-commit']||claim.deployment!==IDENTITY['x-glitch-deployment']||claim.source!=='supabase'||!uuid(claim.id)||!uuid(claim.owner)||!Number.isSafeInteger(claim.iat)||!Number.isSafeInteger(claim.exp)||claim.exp-claim.iat!==60||now/1000<claim.iat||now/1000>=claim.exp)throw Error();
  return {id:claim.id,owner:claim.owner};
 }catch{throw new Error('ENVELOPE_REJECTED');}
}
