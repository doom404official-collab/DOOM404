// Durable source permit wrapper. Deployed activation requires reviewed hosted RPCs.
import {randomUUID} from 'node:crypto';
const bounded=async action=>{let timer;try{return await Promise.race([Promise.resolve().then(action),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('LEDGER_TIMEOUT')),5000);})]);}finally{clearTimeout(timer);}};
/** Store adapter must commit enter_worker / finish_worker before resolving.
 * Use only after existing worker authentication. Provider admission remains in operation.
 * An uncertain/failed action retains the permit and disables the source gate.
 * No automatic recovery, retry or alternative source is attempted. */
export async function runSourceGatedWorker({store,source,attempt=null,attemptOwner=null,operation,signal}={}){
 if(!['github','supabase'].includes(source)||typeof operation!=='function')return {status:'NOT_ADMITTED',dispatched:false};
 const id=randomUUID(),owner=randomUUID();let admitted;
 try{admitted=await bounded(()=>store.enter({source,id,owner,attempt,attemptOwner}));}catch{return {status:'ENTRY_UNCERTAIN',dispatched:false,halt:true};}
 if(admitted!==true)return {status:'NOT_ADMITTED',dispatched:false};
 let response,dispatched=false,certain=false;
 try{if(!signal?.aborted){dispatched=true;response=await operation(Object.freeze({id,owner}));certain=!signal?.aborted&&[200,202].includes(response?.status);}}catch{certain=false;}
 let completed;try{completed=await bounded(()=>store.finish({id,owner,certain}));}catch{return {status:'FINALIZATION_UNCERTAIN',dispatched,halt:true};}
 if(!certain||completed!==true)return {status:'COMPLETION_UNCERTAIN',dispatched,halt:true};
 return {status:'COMPLETE',dispatched,response};
}
