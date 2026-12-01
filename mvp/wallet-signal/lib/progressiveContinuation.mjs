import {createHash} from 'node:crypto';
// Conservative per-lineage ceiling; no provider or privilege changes.
const MAX_STALLS=3, MAX_PASSES=64, BASE_DELAY=60000, MAX_DELAY=900000;
const hash=x=>createHash('sha256').update(x).digest('hex');
function cursor(o){
 const c=o?.adaptiveCreator?.checkpoint;
 if(!c||c.mint!==o.mint||c.creator!==o.creator?.creator||c.historyComplete!==false||o.adaptiveCreator.paginationRemaining!==true||typeof c.targetAddress!=='string'||typeof c.paginationToken!=='string'||!c.paginationToken)return null;
 return JSON.stringify([c.targetAddress,c.paginationToken]);
}
function state(o){
 const s=o?.progressiveContinuation;
 return {passes:Number.isSafeInteger(s?.passes)&&s.passes>=0?s.passes:0,stalls:Number.isSafeInteger(s?.stalls)&&s.stalls>=0?s.stalls:0,visited:Array.isArray(s?.visited)?s.visited.filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)).slice(0,MAX_PASSES+1):[],cycle:s?.cycle===true};
}
export function continuationDecision(row,now=Date.now()){
 if(!Number.isFinite(now)||row?.status!=='complete')return {eligible:false,reason:'not_completed'};
 const o=row.observation,key=cursor(o),at=Date.parse(row.updated_at);
 if(!key||o.mint!==row.mint||!Number.isFinite(at)||at>now)return {eligible:false,reason:'no_verified_pending_cursor'};
 const s=state(o);
 if(s.cycle)return {eligible:false,reason:'cursor_cycle'};
 if(s.passes>=MAX_PASSES)return {eligible:false,reason:'cumulative_pass_limit'};
 if(s.stalls>=MAX_STALLS)return {eligible:false,reason:'stalled_retry_limit'};
 const delay=Math.min(MAX_DELAY,BASE_DELAY*2**s.stalls);
 return {eligible:now-at>=delay,reason:now-at>=delay?'pending_history':'cooldown',retryAt:at+delay};
}
export function recordContinuation(previous,next){
 const key=cursor(next),prior=cursor(previous),same=previous?.mint===next?.mint&&previous?.creator?.creator===next?.creator?.creator;
 const s=same?state(previous):state(null);
 const visited=new Set(s.visited);if(same&&prior)visited.add(hash(prior));
 const cycle=s.cycle||!!(key&&prior&&key!==prior&&visited.has(hash(key)));
 if(key)visited.add(hash(key));
 // Cursor movement is retrieval progress only, never proof of economic evidence.
 return {cursor:key?hash(key):null,passes:Math.min(MAX_PASSES,s.passes+1),stalls:key&&key===prior?Math.min(MAX_STALLS,s.stalls+1):0,visited:[...visited].slice(0,MAX_PASSES+1),cycle,retrievalAdvanced:!!(key&&prior&&key!==prior&&!cycle),economicEvidenceProgress:'unverified'};
}
