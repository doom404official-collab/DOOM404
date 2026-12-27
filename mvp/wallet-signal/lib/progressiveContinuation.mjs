import {receiptCursor} from './receiptRecovery.mjs';
import {createHash} from 'node:crypto';
// Conservative per-lineage ceiling; no provider or privilege changes.
const MAX_STALLS=3, MAX_PASSES=64, BASE_DELAY=60000, MAX_DELAY=900000;
const hash=x=>createHash('sha256').update(x).digest('hex');
function cursor(o,{legacy=false}={}){
 const recovery=receiptCursor(o);
 if(recovery)return recovery;
 const c=o?.adaptiveCreator?.checkpoint;
 if(!c||c.mint!==o.mint||c.creator!==o.creator?.creator||c.historyComplete!==false||o.adaptiveCreator.paginationRemaining!==true||typeof c.targetAddress!=='string'||typeof c.paginationToken!=='string'||!c.paginationToken)return null;
 const provider=c.historyProvider??'primary';
 if(!['primary','secondary'].includes(provider))return null;
 return JSON.stringify(legacy?[c.targetAddress,c.paginationToken]:[provider,c.targetAddress,c.paginationToken]);
}
function state(o){
 const s=o?.progressiveContinuation;
 return {passes:Number.isSafeInteger(s?.passes)&&s.passes>=0?s.passes:0,stalls:Number.isSafeInteger(s?.stalls)&&s.stalls>=0?s.stalls:0,visited:Array.isArray(s?.visited)?s.visited.filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)).slice(0,MAX_PASSES+1):[],cycle:s?.cycle===true};
}
export function continuationDecision(row,now=Date.now()){
 const lease=row?.status==='running'&&typeof row.lease_until==='string'?Date.parse(row.lease_until):NaN;
 const interrupted=Number.isFinite(lease)&&lease<=now;
 if(!Number.isFinite(now)||(row?.status!=='complete'&&!interrupted))return {eligible:false,reason:'not_completed'};
 const o=row.observation,key=cursor(o),at=Math.max(Date.parse(row.updated_at),interrupted?lease:-Infinity);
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
 const scoped=same&&previous?.progressiveContinuation?.cursorVersion===2;
 const providerChanged=!!(same&&key&&prior&&(next.adaptiveCreator?.checkpoint?.historyProvider??'primary')!==(previous.adaptiveCreator?.checkpoint?.historyProvider??'primary'));
 // Legacy digests have no provider provenance. Retain them separately, rather
 // than relabelling every old digest as belonging to the current index.
 const legacyVisited=scoped?(Array.isArray(previous.progressiveContinuation.legacyVisited)?previous.progressiveContinuation.legacyVisited:[]):s.visited;
 const visited=new Set(scoped?s.visited:[]);if(same&&prior)visited.add(hash(prior));
 // Preserve first-upgrade same-index cycle protection. Cross-index equality of
 // opaque cursor strings cannot establish a cycle. Existing cycle decisions
 // remain sticky; this policy never silently clears historical failures.
 const legacyCycle=!scoped&&!providerChanged&&!!(key&&prior&&key!==prior&&legacyVisited.includes(hash(cursor(next,{legacy:true}))));
 const cycle=s.cycle||legacyCycle||!!(key&&prior&&key!==prior&&visited.has(hash(key)));
 if(key)visited.add(hash(key));
 // Cursor movement is retrieval progress only, never proof of economic evidence.
 return {cursorVersion:2,cursor:key?hash(key):null,passes:Math.min(MAX_PASSES,s.passes+1),stalls:key&&(key===prior||providerChanged)?Math.min(MAX_STALLS,s.stalls+1):0,visited:[...visited].slice(0,MAX_PASSES+1),legacyVisited:legacyVisited.filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)).slice(0,MAX_PASSES+1),cycle,providerChanged,retrievalAdvanced:!!(key&&prior&&key!==prior&&!providerChanged&&!cycle),economicEvidenceProgress:'unverified'};
}

export {receiptCursor};
