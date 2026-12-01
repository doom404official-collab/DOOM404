// Pure continuation policy. No provider calls, scheduling or privilege changes.
const MAX_STALLS=3, BASE_DELAY=60000, MAX_DELAY=900000;
function cursor(o){
 const c=o?.adaptiveCreator?.checkpoint;
 if(!c||c.mint!==o.mint||c.creator!==o.creator?.creator||c.historyComplete!==false||o.adaptiveCreator.paginationRemaining!==true||typeof c.targetAddress!=='string'||typeof c.paginationToken!=='string'||!c.paginationToken)return null;
 return JSON.stringify([c.targetAddress,c.paginationToken]);
}
export function continuationDecision(row,now=Date.now()){
 if(!Number.isFinite(now)||row?.status!=='complete')return {eligible:false,reason:'not_completed'};
 const o=row.observation, key=cursor(o), at=Date.parse(row.updated_at);
 if(!key||o.mint!==row.mint||!Number.isFinite(at)||at>now)return {eligible:false,reason:'no_verified_pending_cursor'};
 const state=o.progressiveContinuation;
 const stalls=state?.cursor===key&&Number.isSafeInteger(state.stalls)&&state.stalls>=0?state.stalls:0;
 if(stalls>=MAX_STALLS)return {eligible:false,reason:'stalled_retry_limit'};
 const delay=Math.min(MAX_DELAY,BASE_DELAY*2**stalls);
 return {eligible:now-at>=delay,reason:now-at>=delay?'pending_history':'cooldown',retryAt:at+delay};
}
export function recordContinuation(previous,next){
 const key=cursor(next);
 if(!key)return null;
 const prior=cursor(previous), state=previous?.progressiveContinuation;
 const old=state?.cursor===prior&&Number.isSafeInteger(state.stalls)&&state.stalls>=0?state.stalls:0;
 return {cursor:key,stalls:key===prior?Math.min(MAX_STALLS,old+1):0};
}
