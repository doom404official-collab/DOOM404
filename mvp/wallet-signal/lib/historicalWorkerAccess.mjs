import {timingSafeEqual} from 'node:crypto';
export function historicalWorkerAccess(env,request){
 if(env.SCANNER_PROGRESSIVE_CONTINUATION_ENABLED!=='1'||env.SCANNER_HISTORICAL_WORKER_ENABLED!=='1')return 503;
 const expected=env.GLITCH_HISTORICAL_WORKER_TOKEN||'',actual=request.headers.get('x-glitch-historical-worker-token')||'';
 const a=Buffer.from(actual),b=Buffer.from(expected);
 return b.length>=43&&a.length===b.length&&timingSafeEqual(a,b)?200:401;
}
