/** Keep one browser pipeline below the existing eight-lease client ceiling.
 * Transport priority favours current decision evidence; it grants no quota.
 * A positively denied admission may be retried once after Retry-After. Unknown
 * mutation outcomes (including quota-store timeouts) are never retried here. */
export function createScanReadScheduler({read,signal,limit=6}={}){
 if(typeof read!=='function'||!Number.isInteger(limit)||limit<1||limit>6)throw Error('INVALID_SCAN_SCHEDULER');
 let active=0,blockedUntil=0,wake;const queue=[];
 const cancelled=()=>Object.assign(Error('Inspection cancelled'),{name:'AbortError'});
 const priority=path=>path.startsWith('/api/token-current')||path.startsWith('/api/current-liquidity')||path.startsWith('/api/token-concentration')&&!path.includes('extend=1')?0:path.startsWith('/api/token-investigation')?2:path.includes('extend=1')?3:1;
 const denied=e=>e?.status===429&&['RATE_LIMIT','CONCURRENT_LIMIT','DUPLICATE'].includes(e.code)&&Number.isFinite(e.retryAfterSeconds)&&e.retryAfterSeconds>=1&&e.retryAfterSeconds<=60;
 function enqueue(item){queue.push(item);signal?.addEventListener('abort',item.abort,{once:true});}
 function drain(){
  if(signal?.aborted){clearTimeout(wake);wake=undefined;for(const item of queue.splice(0)){signal?.removeEventListener('abort',item.abort);item.reject(cancelled());}return;}
  if(!queue.length)return;
  const delay=blockedUntil-Date.now();if(delay>0){if(!wake)wake=setTimeout(()=>{wake=undefined;drain();},delay);return;}
  while(active<limit&&queue.length){queue.sort((a,b)=>a.priority-b.priority);const item=queue.shift();signal?.removeEventListener('abort',item.abort);active++;
   Promise.resolve().then(()=>read(item.path,{signal})).then(item.resolve,error=>{
    if(!signal?.aborted&&item.retries===0&&denied(error)){item.retries++;blockedUntil=Math.max(blockedUntil,Date.now()+Math.ceil(error.retryAfterSeconds*1000));enqueue(item);}
    else item.reject(error);
   }).finally(()=>{active--;drain();});
  }
 }
 signal?.addEventListener('abort',drain,{once:true});
 return path=>new Promise((resolve,reject)=>{if(signal?.aborted){reject(cancelled());return;}const item={path,priority:priority(path),resolve,reject,retries:0};item.abort=()=>{const i=queue.indexOf(item);if(i>=0){queue.splice(i,1);signal?.removeEventListener('abort',item.abort);reject(cancelled());}};enqueue(item);drain();});
}
