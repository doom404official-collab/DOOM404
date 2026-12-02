// Server-side adapter only. Never run in a browser or expose via a public RPC.
// query must use an existing authorized TLS database connection; no new role/grant.
const names=Object.freeze({preview:'doom404_historical_preview_access',worker:'doom404_historical_worker_token'});
export function createVaultCredentials(query){
 if(typeof query!=='function')throw new Error('VAULT_ADAPTER_REQUIRED');
 const read=async(kind)=>{
  let rows;
  try{const result=await query('select decrypted_secret from vault.decrypted_secrets where name=$1 limit 2',[names[kind]]);rows=result.rows;}
  catch{throw new Error('VAULT_READ_UNAVAILABLE');}
  if(!Array.isArray(rows)||rows.length!==1||typeof rows[0].decrypted_secret!=='string'||!rows[0].decrypted_secret||/[\r\n]/.test(rows[0].decrypted_secret))throw new Error('VAULT_SECRET_UNAVAILABLE');
  return rows[0].decrypted_secret;
 };
 return Object.freeze({preview:()=>read('preview'),worker:()=>read('worker')});
}
