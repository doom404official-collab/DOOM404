import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {verifyBoundedCreatorOrigin} from '../lib/boundedCreatorOriginV2.mjs';
import {decodeBase58Bytes,encodeBase58Bytes,PUMP_PROGRAM_ID} from '../lib/pumpFunCreation.mjs';
function fixture(name){
 const tx=JSON.parse(fs.readFileSync(new URL('./fixtures/pump-holder-reward-'+(name==='quote-control'?'quote-chain':name)+'.json',import.meta.url)));
 if(name==='quote-control'){const ix=tx.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID);ix.accounts=ix.accounts.slice(0,21);while(ix.accounts.length<21)ix.accounts.push(ix.accounts.at(-1));const oi=tx.transaction.message.instructions.indexOf(ix),ev=tx.meta.innerInstructions.find(g=>g.index===oi).instructions.find(i=>i.programId===PUMP_PROGRAM_ID&&decodeBase58Bytes(i.data||'').subarray(0,8).toString('hex')==='e445a52e51cb9a1d'),b=decodeBase58Bytes(ev.data);let p=16;for(let j=0;j<3;j++)p+=4+b.readUInt32LE(p);tx.blockTime=Number(b.readBigInt64LE(p+128))+1;}
 return tx;
}
for(const name of ['short','quote-chain','quote-control']){
 const tx=fixture(name),ix=tx.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID),mint=ix.accounts[0];
 test(name+' launch authenticates fee-recipient PDA separately from user and supplied wallet',()=>{const p=verifyBoundedCreatorOrigin(tx,mint);assert.ok(p);assert.equal(p.role,'protocol_launch_creator_argument_holder_reward');assert.equal(p.creator,p.suppliedCreator);assert.notEqual(p.protocolFeeRecipient,p.creator);assert.match(p.scope,/PDA/);});
 for(const mutation of ['failed','mint-reused','unsigned-mint','unsigned-user','wrong-program','wrong-event-authority','wrong-curve','forged-event-creator','event-other-invocation','invalid-event-time','unsafe-event-time','zero-event-time','truncated-event'])test(name+' rejects '+mutation,()=>{
  const t=structuredClone(tx),o=t.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID),oi=t.transaction.message.instructions.indexOf(o),g=t.meta.innerInstructions.find(g=>g.index===oi),ev=g.instructions.find(i=>i.programId===PUMP_PROGRAM_ID&&decodeBase58Bytes(i.data||'').subarray(0,8).toString('hex')==='e445a52e51cb9a1d');
  if(mutation==='failed')t.meta.err={InstructionError:[0,'InvalidArgument']};
  if(mutation==='mint-reused')t.meta.preBalances[t.transaction.message.accountKeys.findIndex(k=>k.pubkey===mint)]=1;
  if(mutation==='unsigned-mint')t.transaction.message.accountKeys.find(k=>k.pubkey===mint).signer=false;
  if(mutation==='unsigned-user')t.transaction.message.accountKeys.find(k=>k.pubkey===o.accounts[5]).signer=false;
  if(mutation==='wrong-program')o.programId='11111111111111111111111111111111';
  if(mutation==='wrong-event-authority')o.accounts[14]=o.accounts[5];
  if(mutation==='wrong-curve')o.accounts[2]=o.accounts[5];
  if(mutation==='event-other-invocation')ev.stackHeight=3;
  if(['invalid-event-time','unsafe-event-time','zero-event-time'].includes(mutation)){const b=decodeBase58Bytes(ev.data);let p=16;for(let j=0;j<3;j++)p+=4+b.readUInt32LE(p);b.writeBigInt64LE(mutation==='invalid-event-time'?-1n:mutation==='zero-event-time'?0n:BigInt(Number.MAX_SAFE_INTEGER)+1n,p+128);ev.data=encodeBase58Bytes(b);}
  if(mutation==='forged-event-creator'||mutation==='truncated-event'){const b=decodeBase58Bytes(ev.data);if(mutation==='truncated-event')ev.data=encodeBase58Bytes(b.subarray(0,-1));else{let p=16;for(let j=0;j<3;j++){p+=4+b.readUInt32LE(p);}b[p+96]^=1;ev.data=encodeBase58Bytes(b);}}
  assert.equal(verifyBoundedCreatorOrigin(t,mint),null);
 });
}

test('quote-control fixture exercises public variable remaining accounts without weakening fixed schema',()=>{
 const tx=fixture('quote-control'),ix=tx.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID),mint=ix.accounts[0];
 assert.equal(ix.accounts.length,21);
 assert.equal(verifyBoundedCreatorOrigin(tx,mint).creator,verifyBoundedCreatorOrigin(fixture('quote-chain'),mint).creator);
 for(const n of [15,257]){const t=structuredClone(tx),i=t.transaction.message.instructions.find(i=>i.programId===PUMP_PROGRAM_ID);i.accounts=n===15?i.accounts.slice(0,15):Array.from({length:n},(_,j)=>i.accounts[j%i.accounts.length]);assert.equal(verifyBoundedCreatorOrigin(t,mint),null);}
});

test('authenticated program clock may differ from RPC estimated blockTime',()=>{
 const tx=fixture('quote-control'),mint=tx.transaction.message.instructions[0].accounts[0];
 const p=verifyBoundedCreatorOrigin(tx,mint);assert.ok(p);assert.equal(p.creationTime,tx.blockTime);assert.equal(p.decoderVersion,'pump-create-event-holder-reward-v2');assert.equal(p.creationTime-p.programClockTimestamp,1);
 tx.blockTime+=1;assert.equal(verifyBoundedCreatorOrigin(tx,mint).creator,p.creator);
});
