import {openEnvelope,AUDIENCE} from './envelope.mjs';
import {runRelayTick} from './relay.mjs';
const reply=(status,outcome)=>Response.json({outcome},{status,headers:{'cache-control':'no-store'}});
/** Candidate Edge ingress. No redirect response, free-form destination, lane,
 * mint, SQL or caller credential is accepted. Not deployed/registered anywhere. */
export async function handleRelay(request,{store,secrets,fetchImpl,timeoutMs}={}){
 if(request.url!==AUDIENCE||request.method!=='POST'||!request.headers.get('content-type')?.includes('application/json'))return reply(404,'NOT_FOUND');
 let ticket;
 try{
  // Bound inbound bytes before parsing. Request body is ciphertext only.
  const reader=request.body?.getReader();if(!reader)return reply(401,'UNAUTHORIZED');
  let raw='';const decoder=new TextDecoder();let size=0;
  const read=async()=>{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16384)throw Error();raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();return raw;};
  let timer;
  try{raw=await Promise.race([read(),new Promise((_,reject)=>{timer=setTimeout(()=>{void reader.cancel().catch(()=>{});reject(Error());},2000);})]);}finally{clearTimeout(timer);}
  const envelope=JSON.parse(raw);
  let keyTimer;
  try{ticket=await Promise.race([Promise.resolve().then(async()=>openEnvelope(envelope,await secrets.relayKey())),new Promise((_,reject)=>{keyTimer=setTimeout(()=>reject(Error()),5000);})]);}finally{clearTimeout(keyTimer);}
 }catch{return reply(401,'UNAUTHORIZED');}
 let accepted;
 let acceptTimer;
 try{accepted=await Promise.race([store.acceptTicket(ticket.id,ticket.owner),new Promise((_,reject)=>{acceptTimer=setTimeout(()=>reject(Error()),5000);})]);}catch{return reply(503,'LEDGER_UNAVAILABLE');}finally{clearTimeout(acceptTimer);}
 if(!accepted)return reply(409,'DUPLICATE_EXPIRED_OR_DISABLED');
 // acceptTicket commits before returning and is the ONLY ingress to this claim.
 // The generic core cannot acquire any fresh permit on duplicate invocation.
 let result;
 try{result=await runRelayTick({store:{...store,claim:async()=>ticket,markDispatch:(...a)=>store.markDispatch(...a),finish:(...a)=>store.finish(...a)},secrets,fetchImpl,timeoutMs});}
 catch{return reply(503,'LEDGER_UNAVAILABLE');}
 return reply(result.halt?503:200,result.outcome);
}
