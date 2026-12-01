import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalWorkerAccess} from '../lib/historicalWorkerAccess.mjs';
const token='a'.repeat(48);
const env={SCANNER_PROGRESSIVE_CONTINUATION_ENABLED:'1',SCANNER_HISTORICAL_WORKER_ENABLED:'1',GLITCH_HISTORICAL_WORKER_TOKEN:token};
const req=(value)=>new Request('https://fixture.invalid',{headers:value===undefined?{}:{'x-glitch-historical-worker-token':value}});
test('both flags required',()=>{for(const key of ['SCANNER_PROGRESSIVE_CONTINUATION_ENABLED','SCANNER_HISTORICAL_WORKER_ENABLED'])assert.equal(historicalWorkerAccess({...env,[key]:'0'},req(token)),503);});
test('missing wrong and short credentials rejected',()=>{for(const value of [undefined,'b'.repeat(48),'a'])assert.equal(historicalWorkerAccess(env,req(value)),401);assert.equal(historicalWorkerAccess({...env,GLITCH_HISTORICAL_WORKER_TOKEN:'short'},req('short')),401);});
test('exact configured credential accepted',()=>assert.equal(historicalWorkerAccess(env,req(token)),200));
