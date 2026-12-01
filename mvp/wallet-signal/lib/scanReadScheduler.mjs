/** Three active reads per pipeline fit two clients within the existing six
 * engineering leases, while staying below the eight-lease client ceiling.
 * Transport priority favours current decision evidence; it grants no quota.
 * Explicit duplicate worker joins retain their exact key and respect Retry-After
 * until the caller's existing completion deadline (at most60s). Other positive
 * denials retain their finite attempt limits. Unknown mutation outcomes,
 * including503s, are never retried. Waiting workers release local read slots. */
export function createScanReadScheduler({read,signal,limit=3,joinDeadlineMs=null}={}){
 if(typeof read!=='function'||!Number.isInteger(limit)||limit<1||limit>6)throw Error('INVALID_SCAN_SCHEDULER');
 const joinDeadline=Number.isFinite(joinDeadlineMs)?Math.min(joinDeadlineMs,Date.now()+60000):null;
 let active=0,blockedUntil=0,wake;const queue=[];
 const cancelled=()=>Object.assign(Error('Inspection cancelled'),{name:'AbortError'});
 const priority=path=>path.startsWith('/api/token-investigation?run=1')?-1:path.startsWith('/api/token-current')||path.startsWith('/api/current-liquidity')||path.startsWith('/api/token-concentration')&&!path.includes('extend=1')?0:path.startsWith('/api/token-investigation')?0.5:path.includes('extend=1')?3:1;
 const denied=e=>e?.status===429&&['RATE_LIMIT','CONCURRENT_LIMIT','DUPLICATE'].includes(e.code)&&Number.isFinite(e.retryAfterSeconds)&&e.retryAfterSeconds>=1&&e.retryAfterSeconds<=60;
 function enqueue(item){queue.push(item);signal?.addEventListener('abort',item.abort,{once:true});}
 function drain(){
  if(signal?.aborted){clearTimeout(wake);wake=undefined;for(const item of queue.splice(0)){signal?.removeEventListener('abort',item.abort);item.reject(cancelled());}return;}
  if(!queue.length)return;
  const available=queue.filter(item=>(item.notBefore||0)<=Date.now());
  const nextReady=Math.min(...queue.map(item=>item.notBefore||0));
  const delay=Math.max(blockedUntil-Date.now(),available.length?0:nextReady-Date.now());if(delay>0){if(!wake)wake=setTimeout(()=>{wake=undefined;drain();},delay);return;}
  while(active<limit&&queue.some(item=>(item.notBefore||0)<=Date.now())){queue.sort((a,b)=>a.priority-b.priority);const index=queue.findIndex(item=>(item.notBefore||0)<=Date.now()),item=queue.splice(index,1)[0];signal?.removeEventListener('abort',item.abort);if(item.joinError&&Date.now()>=joinDeadline){item.reject(item.joinError);continue;}active++;
   Promise.resolve().then(()=>read(item.path,{signal})).then(item.resolve,error=>{
    const independentWait=['CONCURRENT_LIMIT','DUPLICATE'].includes(error?.code);
    const ready=Date.now()+Math.ceil(error?.retryAfterSeconds*1000);
    const boundedWorkerJoin=error?.code==='DUPLICATE'&&item.path.startsWith('/api/token-investigation?run=1')&&Number.isFinite(joinDeadline)&&joinDeadline>Date.now()&&ready<joinDeadline;
    if(!signal?.aborted&&(boundedWorkerJoin||item.retries<(independentWait?4:1)&&!(error?.code==='DUPLICATE'&&item.path.startsWith('/api/token-investigation?run=1')&&Number.isFinite(joinDeadline)&&ready>=joinDeadline))&&denied(error)){item.retries++;if(error.code==='DUPLICATE'&&item.path.startsWith('/api/token-investigation?run=1')&&Number.isFinite(joinDeadline))item.joinError=error;if(independentWait)item.notBefore=ready;else blockedUntil=Math.max(blockedUntil,ready);enqueue(item);}
    else item.reject(error);
   }).finally(()=>{active--;drain();});
  }
 }
 signal?.addEventListener('abort',drain,{once:true});
 return path=>new Promise((resolve,reject)=>{if(signal?.aborted){reject(cancelled());return;}const item={path,priority:priority(path),resolve,reject,retries:0};item.abort=()=>{const i=queue.indexOf(item);if(i>=0){queue.splice(i,1);signal?.removeEventListener('abort',item.abort);reject(cancelled());}};enqueue(item);drain();});
}
