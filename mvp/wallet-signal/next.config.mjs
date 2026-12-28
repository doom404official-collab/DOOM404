// Private reports live in the origin's IndexedDB. Keep third-party scripts,
// including Preview feedback widgets, out of the report document.
export default {
 async headers(){
  if(process.env.VERCEL_ENV!=='preview')return [];
  return [{source:'/',headers:[
   {key:'Content-Security-Policy',value:"script-src 'self' 'unsafe-inline'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'"},
   {key:'Referrer-Policy',value:'no-referrer'}
  ]}];
 }
};
