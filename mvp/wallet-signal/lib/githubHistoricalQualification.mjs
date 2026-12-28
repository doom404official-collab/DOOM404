import {createHash} from 'node:crypto';
const PROJECT='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e',BRANCH='integration/glitch-app-main-20261118';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MINT=/^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const KEYS=['schemaVersion','authorizationId','candidateSha','deploymentId','targetUrl','projectId','branch','mints','notBeforeUTC','expiresUTC','maxTicks','minimumIntervalSeconds','maxRequestsPerTick'].sort();
const sha=value=>createHash('sha256').update(value).digest('hex');
const deny=()=>{throw Error('GITHUB_QUALIFICATION_NOT_AUTHORIZED');};
/** Opt-in qualification of the existing GitHub worker path. Header labels are
 * authenticated by the existing worker token; they are not GitHub OIDC proof.
 * The durable policy RPC additionally limits/rejects duplicate invocation labels.
 * Absent/0 retains the prior worker behavior; a proposed activation MUST set1. */
export function githubHistoricalQualification(env,request,{now=Date.now}={}){
 const flag=env.SCANNER_GITHUB_QUALIFICATION_ENABLED;
 if(flag===undefined||flag==='0')return null;
 if(flag!=='1'||env.SCANNER_HISTORICAL_SCHEDULER_CONTROL_ENABLED!=='1')return deny();
 if(request.headers.get('x-glitch-scheduler-source')==='supabase')return cronQualification(env,request,now());
 // A deployment cannot snapshot a policy containing its own not-yet-known ID.
 // The authenticated caller supplies exact reviewed bytes after runtime creation;
 // the immutable database policy/hash remains the execution authority.
 const encoded=request.headers.get('x-glitch-github-policy-base64');
 if(typeof encoded!=='string'||!encoded.length||encoded.length>5464)return deny();
 let raw,policy;try{
  const bytes=Buffer.from(encoded,'base64');
  if(!bytes.length||bytes.length>4096||bytes.toString('base64')!==encoded)return deny();
  raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  policy=JSON.parse(raw);
 }catch{return deny();}
 if(!policy||Array.isArray(policy)||Object.keys(policy).sort().join('|')!==KEYS.join('|'))return deny();
 const hash=sha(raw),runId=request.headers.get('x-glitch-github-run-id'),runAttempt=request.headers.get('x-glitch-github-run-attempt');
 if(policy.schemaVersion!==1||!UUID.test(policy.authorizationId||'')||!/^[a-f0-9]{40}$/.test(policy.candidateSha||'')||!/^dpl_[A-Za-z0-9]{1,80}$/.test(policy.deploymentId||''))return deny();
 if(policy.projectId!==PROJECT||policy.branch!==BRANCH||env.VERCEL_ENV!=='preview'||env.VERCEL_PROJECT_ID!==PROJECT||env.VERCEL_GIT_COMMIT_REF!==BRANCH||env.VERCEL_GIT_COMMIT_SHA!==policy.candidateSha||env.VERCEL_DEPLOYMENT_ID!==policy.deploymentId)return deny();
 if(!Array.isArray(policy.mints)||policy.mints.length<1||policy.mints.length>2||new Set(policy.mints).size!==policy.mints.length||policy.mints.some(m=>!MINT.test(m)))return deny();
 const start=Date.parse(policy.notBeforeUTC),end=Date.parse(policy.expiresUTC),at=now();
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>1800000||at<start||at>=end||![1,2].includes(policy.maxTicks)||policy.minimumIntervalSeconds!==300||policy.maxRequestsPerTick!==18)return deny();
 let target,url;try{target=new URL(policy.targetUrl);url=new URL(request.url);}catch{return deny();}
 if(target.protocol!=='https:'||!/^doom404-wallet-signal-[a-z0-9]+-doom-404\.vercel\.app$/.test(target.hostname)||target.port||target.username||target.password||target.pathname!=='/api/token-investigation'||target.search||target.hash||url.href!==target.href||request.method!=='POST')return deny();
 if(request.headers.get('x-glitch-scheduler-source')!=='github'||request.headers.get('x-glitch-github-policy-sha256')!==hash||!/^[1-9][0-9]{0,19}$/.test(runId||'')||runAttempt!=='1')return deny();
 return Object.freeze({policy:Object.freeze({...policy,mints:Object.freeze([...policy.mints])}),policySha256:hash,cohortSha256:sha(JSON.stringify(policy.mints)),runId,runAttempt:1});
}

const METHODS=new Set(['getAccountInfo','getMultipleAccounts','getSignaturesForAddress','getTokenAccountsByOwner','getTokenLargestAccounts','getTransaction','getTransactionsForAddress']);
/** This qualification profile only narrows the actual investigation call graph.
 * Existing provider admission/pricing/debits still decide every transport. */
export function assertGithubQualificationOperation(qualification,method,params,provider,{now=Date.now}={}){
 if(!qualification)return;
 const at=now();if(at<Date.parse(qualification.policy.notBeforeUTC)||at>=Date.parse(qualification.policy.expiresUTC))throw Error('GITHUB_QUALIFICATION_WINDOW_ENDED');
 if(!['alchemy','helius'].includes(provider)||!METHODS.has(method)||!Array.isArray(params))throw Error('GITHUB_QUALIFICATION_RPC_PROFILE');
 if(method==='getTransactionsForAddress'){
  const options=params[1],limit=options?.limit,details=options?.transactionDetails??'full';
  if(!options||!['full','signatures'].includes(details)||!Number.isInteger(limit)||limit<1||limit>(details==='full'?12:100))throw Error('GITHUB_QUALIFICATION_RPC_PROFILE');
 }
}

// Supabase has a separate single-use ticket. No GitHub run identity is fabricated.
// The database rechecks the entire target and deadline when binding admission.
function cronQualification(env,request,at){
 const get=k=>request.headers.get('x-glitch-scheduler-'+k);
 const runId=get('attempt'),mint=get('mint'),expiresUTC=get('expires'),end=Date.parse(expiresUTC);
 const url=new URL(request.url);
 if(!UUID.test(runId||'')||!UUID.test(get('owner')||'')||!MINT.test(mint||'')||
    request.method!=='POST'||env.VERCEL_ENV!=='preview'||env.VERCEL_PROJECT_ID!==PROJECT||
    env.VERCEL_GIT_COMMIT_REF!==BRANCH||!/^dpl_[a-zA-Z0-9]+$/.test(env.VERCEL_DEPLOYMENT_ID||'')||
    !/^[a-f0-9]{40}$/.test(env.VERCEL_GIT_COMMIT_SHA||'')||
    !/^doom404-wallet-signal-[a-z0-9]+-doom-404\.vercel\.app$/.test(url.hostname)||
    url.href!=='https://'+url.hostname+'/api/token-investigation'||
    !Number.isFinite(end)||end-at<60000||end-at>900000||request.headers.has('x-glitch-github-run-id'))return deny();
 return {cron:true,...(get('operation')==='receipt-bodies-v1'?{receiptBodies:true}:{}),runId,target:url.href,policy:{authorizationId:runId,mints:[mint],notBeforeUTC:new Date(at).toISOString(),expiresUTC}};
}
