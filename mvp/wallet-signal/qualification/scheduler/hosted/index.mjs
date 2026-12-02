import {openEnvelope,QUALIFICATION_AUDIENCE} from '../envelope.mjs';
const ORIGIN='https://acwmtobcbpkjfqiatyke.supabase.co';
export function createQualificationHandler({env,fetchImpl=fetch}={}){
 const reply=(status,outcome)=>Response.json({outcome,workerDispatch:false},{status,headers:{'cache-control':'no-store','x-doom404-qualification':'no-dispatch-v1'}});
 async function rpc(action,id=null,owner=null){
  if(env.SUPABASE_URL?.replace(/\/$/,'')!==ORIGIN||!env.SUPABASE_SERVICE_ROLE_KEY)throw Error();
  const c=new AbortController();let timer;
  try{return await Promise.race([(async()=>{
   const r=await fetchImpl(ORIGIN+'/rest/v1/rpc/scanner_scheduler_qualification_rpc_v1',{method:'POST',headers:{'content-type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},body:JSON.stringify({p_action:action,p_id:id,p_owner:owner}),redirect:'error',signal:c.signal});
   if(r.status!==200||r.redirected||!r.headers.get('content-type')?.includes('application/json'))throw Error();
   const reader=r.body.getReader();let bytes=0,s='';for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>2048){await reader.cancel();throw Error();}s+=new TextDecoder().decode(value);}return JSON.parse(s);
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>{c.abort();reject(Error());},5000);})]);}finally{clearTimeout(timer);c.abort();}
 }
 return async request=>{
  // No user-controlled URL or action is dispatched. This handler has NO worker call.
  if(request.url!==QUALIFICATION_AUDIENCE||request.method!=='POST'||!request.headers.get('content-type')?.includes('application/json'))return reply(404,'NOT_FOUND');
  let t;const c=new AbortController();let timer;
  try{
   const reader=request.body?.getReader();if(!reader)throw Error();
   const read=async()=>{let n=0,s='';for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>16384){await reader.cancel();throw Error();}s+=new TextDecoder().decode(value);}return JSON.parse(s);};
   const envelope=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>{void reader.cancel().catch(()=>{});reject(Error());},2000);})]);clearTimeout(timer);
   // Reject malformed envelopes before loading any key.
   if(Object.keys(envelope||{}).sort().join(',')!=='ciphertext,iv,mac,version')throw Error();
   const k=await rpc('key');t=await openEnvelope(envelope,k,{audience:QUALIFICATION_AUDIENCE});
  }catch{return reply(401,'ENVELOPE_REJECTED');}finally{clearTimeout(timer);c.abort();}
  try{const r=await rpc('accept',t.id,t.owner);return reply(r.allowed?200:409,r.outcome||'DISABLED');}catch{return reply(503,'QUALIFICATION_INFRASTRUCTURE_FAILURE');}
 };
}
if(typeof Deno!=='undefined')Deno.serve(createQualificationHandler({env:{SUPABASE_URL:Deno.env.get('SUPABASE_URL'),SUPABASE_SERVICE_ROLE_KEY:Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}}));
