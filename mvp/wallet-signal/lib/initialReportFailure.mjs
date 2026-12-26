import {scannerFailureMessage} from './scanTiming.mjs';
const mint=x=>typeof x==='string'&&/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x);
const rejected=new Set(['INVALID_MINT','NOT_A_SUPPORTED_TOKEN_MINT','MINT_CONFIGURATION_UNSUPPORTED','TOKEN_EVIDENCE_IDENTITY_MISMATCH']);
const denied=new Set(['RATE_LIMIT','CONCURRENT_LIMIT','DUPLICATE','RELEASE_NOT_AUTHORIZED','SERVER_AUTH_REQUIRED','SERVER_CREDENTIAL_REQUIRED']);
const cancelled=new Set(['SCAN_CANCELLED','SCAN_DEADLINE','SCAN_COMPLETION_DEADLINE']);
const codes=new Set([...rejected,...denied,...cancelled,'MINT_PROVIDER_THROTTLED','MINT_PROVIDER_TIMEOUT','MINT_PROVIDER_UNAVAILABLE','CURRENT_MINT_UNAVAILABLE','QUOTA_STORE_UNAVAILABLE','PROVIDER_TEMPORARILY_UNAVAILABLE','CAPACITY_RATE_LIMIT','CAPACITY_EXHAUSTED','ENGINEERING_CAPACITY_EXHAUSTED','CAPACITY_POLICY_UNAVAILABLE','POLICY_UNAVAILABLE','CAPACITY_CREDENTIAL_UNAVAILABLE','CAPACITY_NOT_ACTIVE','CAPACITY_FINALIZATION_UNAVAILABLE','PROVIDER_BUDGET','REQUEST_BUDGET']);
/** A requested address and a terminal attempt outcome, never an assessment.
 * Raw error text, endpoint details and numerical scores are not persisted. */
export function initialReportFailure(requestedMint,failure={}){
 if(!mint(requestedMint))throw Error('INVALID_FAILED_REPORT_MINT');
 const code=codes.has(failure.code)?failure.code:null,status=Number.isSafeInteger(failure.status)&&failure.status>=400&&failure.status<=599?failure.status:null;
 const stopped=cancelled.has(code)||code===null&&failure.name==='AbortError';
 const outcome=stopped?'cancelled':rejected.has(code)?'rejected':denied.has(code)||status===429?'denied':'unavailable';
 const retryAfterSeconds=Number.isFinite(failure.retryAfterSeconds)&&failure.retryAfterSeconds>0&&failure.retryAfterSeconds<=86400?failure.retryAfterSeconds:null;
 return {version:1,requestedMint,outcome,code,status,retryAfterSeconds};
}
export function projectInitialReportFailure(value,requestedMint=value?.requestedMint){
 if(value?.version!==1||value.requestedMint!==requestedMint||!['cancelled','rejected','denied','unavailable'].includes(value.outcome))return null;
 try{const normalized=initialReportFailure(requestedMint,{...value,...(value.outcome==='cancelled'?{name:'AbortError'}:{})});return ['outcome','code','status','retryAfterSeconds'].every(k=>normalized[k]===value[k])?normalized:null;}catch{return null;}
}
export function initialReportFailureMessage(value){
 const f=projectInitialReportFailure(value);if(!f)return 'This inspection status is unavailable.';
 if(f.code==='CURRENT_MINT_UNAVAILABLE'&&f.status===422)return 'No current mint account was observed. Historical mint status and security controls remain unverified.';
 if(f.code==='NOT_A_SUPPORTED_TOKEN_MINT')return 'This address was not observed as a supported token mint. No token assessment was completed.';
 if(f.code==='INVALID_MINT')return 'The requested address is not a valid token mint. No token assessment was completed.';
 if(f.code==='MINT_CONFIGURATION_UNSUPPORTED')return 'The mint configuration could not be assessed. Evidence remains Unknown.';
 if(f.code==='TOKEN_EVIDENCE_IDENTITY_MISMATCH')return 'Initial token evidence did not match the requested address. No token assessment was completed.';
 if(f.outcome==='cancelled')return f.code==='SCAN_CANCELLED'?'Token inspection was cancelled. No token assessment was completed.':f.code==='SCAN_DEADLINE'||f.code==='SCAN_COMPLETION_DEADLINE'?'Token inspection timed out. No token assessment was completed.':'Token inspection stopped before initial mint evidence was accepted. No token assessment was completed.';
 if(f.outcome==='denied'&&f.code===null)return 'The initial inspection request was not admitted. No token assessment was completed.';
 return scannerFailureMessage({code:f.code,retryAfterSeconds:f.retryAfterSeconds,primaryAccepted:false});
}
