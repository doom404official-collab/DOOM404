const ORIGIN='https://acwmtobcbpkjfqiatyke.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Optional common worker gate. Default preserves the existing GitHub-only
 * runtime; alternative activation MUST enable it on an authorized successor.
 * This is not provider admission: the existing admitted worker path still runs. */
export async function historicalSchedulerSourceAllowed(env,request,{fetchImpl=fetch}={}){
 const flag=env.SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED;
 if(flag===undefined||flag==='0')return (request.headers.get('x-glitch-scheduler-source')||'github')==='github';
 if(flag!=='1'||![ORIGIN,ORIGIN+'/'].includes(env.SUPABASE_URL)||!env.SUPABASE_SERVICE_ROLE_KEY)return false;
 const source=request.headers.get('x-glitch-scheduler-source')||'github';
 if(!['github','supabase'].includes(source))return false;
 const id=request.headers.get('x-glitch-scheduler-attempt'),owner=request.headers.get('x-glitch-scheduler-owner');
 if(source==='supabase'&&(!UUID.test(id||'')||!UUID.test(owner||'')))return false;
 const controller=new AbortController();let timer;
 try{
  return await Promise.race([(async()=>{
   const response=await fetchImpl(ORIGIN+'/rest/v1/rpc/scanner_historical_scheduler_gate_v1',{method:'POST',headers:{'content-type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},body:JSON.stringify({p_source:source,p_id:source==='supabase'?id:null,p_owner:source==='supabase'?owner:null}),redirect:'error',signal:controller.signal,cache:'no-store'});
   if(response.status!==200||response.redirected||!response.headers.get('content-type')?.includes('application/json'))return false;
   const reader=response.body?.getReader();if(!reader)return false;let text='',size=0;
   try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32){await reader.cancel();return false;}text+=new TextDecoder().decode(value);}}finally{reader.releaseLock();}
   return text.trim()==='true';
  })(),new Promise(resolve=>{timer=setTimeout(()=>{controller.abort();resolve(false);},2000);})]);
 }catch{return false;}finally{clearTimeout(timer);controller.abort();}
}
