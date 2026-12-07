// Shared pre-admission/handler parser. It selects only a frozen private operation;
// it accepts no mint, body, cursor, URL, policy or arbitrary operation argument.
const allowed=new Set(['reference','stratum','continuation','x-vercel-protection-bypass','x-vercel-set-bypass-cookie','_vercel_share']);
export function scanDownloadSelection(request){
 let u;try{u=new URL(request.url);}catch{throw Error('INVALID_SCAN_DOWNLOAD_REQUEST');}
 if(request.method!=='GET'||u.username||u.password||u.hash||u.search.length>4096||request.headers.get('sec-fetch-site')!=='same-origin')throw Error('INVALID_SCAN_DOWNLOAD_REQUEST');
 const origin=request.headers.get('origin');
 if(origin!==null&&origin!==u.origin)throw Error('INVALID_SCAN_DOWNLOAD_REQUEST');
 for(const key of u.searchParams.keys())if(!allowed.has(key)||u.searchParams.getAll(key).length!==1)throw Error('INVALID_SCAN_DOWNLOAD_REQUEST');
 if(u.searchParams.getAll('reference').length!==1||u.searchParams.get('reference')!=='download-scan-v1'||u.searchParams.getAll('stratum').length!==1||!['direct_spl','token_2022'].includes(u.searchParams.get('stratum'))||u.searchParams.has('continuation')&&u.searchParams.get('continuation')!=='1')throw Error('INVALID_SCAN_DOWNLOAD_REQUEST');
 return Object.freeze({stratum:u.searchParams.get('stratum'),continuation:u.searchParams.get('continuation')==='1'});
}
