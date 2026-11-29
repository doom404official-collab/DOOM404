import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {decodeBase58Bytes,encodeBase58Bytes,PUMP_PROGRAM_ID} from '../lib/pumpFunCreation.mjs';
for(const name of ['short','quote-chain']){
 const tx=JSON.parse(fs.readFileSync(new URL('./fixtures/pump-holder-reward-'+name+'.json',import.meta.url))),ix=tx.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID),mint=ix.accounts[0];
 test(name+' launch authenticates fee-recipient PDA separately from user and supplied wallet',()=>{const p=verifyBoundedCreatorOrigin(tx,mint);assert.ok(p);assert.equal(p.role,'protocol_launch_creator_argument_holder_reward');assert.equal(p.creator,p.suppliedCreator);assert.notEqual(p.protocolFeeRecipient,p.creator);assert.match(p.scope,/PDA/);});
 for(const mutation of ['failed','mint-reused','unsigned-mint','unsigned-user','wrong-program','wrong-event-authority','wrong-curve','forged-event-creator','event-other-invocation','wrong-event-time','truncated-event'])test(name+' rejects '+mutation,()=>{
  const t=structuredClone(tx),o=t.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID),oi=t.transaction.message.instructions.indexOf(o),g=t.meta.innerInstructions.find(g=>g.index===oi),ev=g.instructions.find(i=>i.programId===PUMP_PROGRAM_ID&&decodeBase58Bytes(i.data||'').subarray(0,8).toString('hex')==='e445a52e51cb9a1d');
  if(mutation==='failed')t.meta.err={InstructionError:[0,'InvalidArgument']};
  if(mutation==='mint-reused')t.meta.preBalances[t.transaction.message.accountKeys.findIndex(k=>k.pubkey===mint)]=1;
  if(mutation==='unsigned-mint')t.transaction.message.accountKeys.find(k=>k.pubkey===mint).signer=false;
  if(mutation==='unsigned-user')t.transaction.message.accountKeys.find(k=>k.pubkey===o.accounts[5]).signer=false;
  if(mutation==='wrong-program')o.programId='11111111111111111111111111111111';
  if(mutation==='wrong-event-authority')o.accounts[14]=o.accounts[5];
  if(mutation==='wrong-curve')o.accounts[2]=o.accounts[5];
  if(mutation==='event-other-invocation')ev.stackHeight=3;
  if(mutation==='wrong-event-time')t.blockTime++;
  if(mutation==='forged-event-creator'||mutation==='truncated-event'){const b=decodeBase58Bytes(ev.data);if(mutation==='truncated-event')ev.data=encodeBase58Bytes(b.subarray(0,-1));else{let p=16;for(let j=0;j<3;j++){p+=4+b.readUInt32LE(p);}b[p+96]^=1;ev.data=encodeBase58Bytes(b);}}
  assert.equal(verifyBoundedCreatorOrigin(t,mint),null);
 });
}
