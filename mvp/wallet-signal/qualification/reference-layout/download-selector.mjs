const allowed=new Set(['reference','x-vercel-protection-bypass','x-vercel-set-bypass-cookie','_vercel_share']);
export function layoutDownloadSelection(request){
 let u;try{u=new URL(request.url);}catch{throw Error('INVALID_LAYOUT_DOWNLOAD_REQUEST');}
 if(request.method!=='GET'||u.username||u.password||u.hash||u.search.length>4096||request.headers.get('sec-fetch-site')!=='same-origin')throw Error('INVALID_LAYOUT_DOWNLOAD_REQUEST');
 const origin=request.headers.get('origin');if(origin!==null&&origin!==u.origin)throw Error('INVALID_LAYOUT_DOWNLOAD_REQUEST');
 for(const k of u.searchParams.keys())if(!allowed.has(k)||u.searchParams.getAll(k).length!==1)throw Error('INVALID_LAYOUT_DOWNLOAD_REQUEST');
 if(u.searchParams.getAll('reference').length!==1||u.searchParams.get('reference')!=='download-layout-v1')throw Error('INVALID_LAYOUT_DOWNLOAD_REQUEST');
 return Object.freeze({});
}
