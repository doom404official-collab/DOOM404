import {verify} from 'node:crypto';
import {PublicKey,Message,MessageV0,SYSVAR_RENT_PUBKEY} from '@solana/web3.js';
import {decodeBase58Bytes,encodeBase58Bytes} from './pumpFunCreation.mjs';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',SYSTEM='11111111111111111111111111111111',RENT=SYSVAR_RENT_PUBKEY.toBase58();
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Signed outer SPL transfer with bound-mint balances and optional ATA setup. Raw annotations
 * and at most two authority-funded third-party native outflows accompanying an
 * outgoing token transfer are authenticated; their economic purpose is unresolved.
 * Native counterparty settlement and CPI beyond new ATA initialization remain unsupported.
 * Real multisig authorities remain unsupported: the source owner must sign. */
export function verifyCreatorSignedTransfer({mint,creator,signature,transaction:tx}={}){
 try{
  if(!['legacy',0].includes(tx?.version)||tx.meta?.err!==null||tx.transaction?.signatures?.[0]!==signature||!Number.isSafeInteger(tx.slot)||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0)return null;
  const m=tx.transaction.message,keys=m.accountKeys,outer=m.instructions,meta=tx.meta;
  if(!Array.isArray(keys)||keys.length>256||new Set(keys.map(k=>k.pubkey)).size!==keys.length||keys.some(k=>typeof k.pubkey!=='string'||typeof k.signer!=='boolean'||typeof k.writable!=='boolean'||k.source&&k.source!=='transaction')||m.addressTableLookups?.length||!Array.isArray(outer)||!Array.isArray(meta.innerInstructions)||new Set(meta.innerInstructions.map(g=>g.index)).size!==meta.innerInstructions.length)return null;
  const idx=a=>{const n=keys.findIndex(k=>k.pubkey===a);if(n<0)throw Error();return n;};
  const moves=outer.map((ix,index)=>({ix,index})).filter(p=>TOKENS.has(p.ix.programId));
  if(moves.length!==1||!['transfer','transferChecked'].includes(moves[0].ix.parsed?.type))return null;
  const {ix,index}=moves[0],i=ix.parsed.info,checked=ix.parsed.type==='transferChecked',amount=checked?i.tokenAmount?.amount:i.amount,authority=i.authority??i.multisigAuthority,program=ix.programId;
  const decimals=checked?i.tokenAmount?.decimals:meta.preTokenBalances?.find(b=>keys[b.accountIndex]?.pubkey===i.source)?.uiTokenAmount?.decimals;
  if((checked?i.mint!==mint:i.mint!==undefined&&i.mint!==mint)||!uint(amount)||BigInt(amount)<=0n||!Number.isInteger(decimals)||decimals<0||decimals>255||i.source===i.destination||!keys.some(k=>k.pubkey===authority&&k.signer)||i.authority!==undefined&&i.multisigAuthority!==undefined)return null;
  if(i.multisigAuthority!==undefined&&(!Array.isArray(i.signers)||i.signers.length!==1||i.signers[0]!==authority))return null;
  const row=(name,address,optional=false)=>{if(!Array.isArray(meta[name]))throw Error();const rows=meta[name].filter(b=>keys[b.accountIndex]?.pubkey===address);if(optional&&rows.length===0)return null;if(rows.length!==1)throw Error();const b=rows[0];if(b.mint!==mint||b.programId!==program||b.uiTokenAmount?.decimals!==decimals||!uint(b.uiTokenAmount.amount))throw Error();return b;};
  const a=row('preTokenBalances',i.source),b=row('postTokenBalances',i.source),c=row('preTokenBalances',i.destination,true),d=row('postTokenBalances',i.destination);
  if(typeof d.owner!=='string')return null;new PublicKey(d.owner);
  if(a.owner!==authority||b.owner!==authority||c&&c.owner!==d.owner||authority===d.owner||BigInt(a.uiTokenAmount.amount)-BigInt(b.uiTokenAmount.amount)!==BigInt(amount)||BigInt(d.uiTokenAmount.amount)-BigInt(c?.uiTokenAmount.amount||'0')!==BigInt(amount))return null;
  const incoming=d.owner===creator,outgoing=authority===creator;if(incoming===outgoing)return null;
  // These are factual ancillary outflows, not a claim that a recipient is a tip
  // service. Native payment to either token party/custody account is excluded.
  // Distinct addresses do not prove economic independence or consideration.
  const native=outer.map((ix,index)=>({ix,index})).filter(p=>p.ix.programId===SYSTEM);
  if(native.length>2||native.length&&!outgoing)return null;
  const tokenAccounts=new Set([...meta.preTokenBalances,...meta.postTokenBalances].map(r=>keys[r.accountIndex]?.pubkey));
  const nativeRecipients=new Set();
  for(const p of native){const ni=p.ix.parsed?.info;
   if(p.index<=index||p.ix.parsed?.type!=='transfer'||ni?.source!==authority||!Number.isSafeInteger(ni.lamports)||ni.lamports<=0||typeof ni.destination!=='string'||[mint,authority,d.owner,i.source,i.destination].includes(ni.destination)||tokenAccounts.has(ni.destination)||nativeRecipients.has(ni.destination)||keys[idx(ni.destination)].signer)return null;
   nativeRecipients.add(ni.destination);
  }
  const balances=name=>{const map=new Map();for(const r of meta[name]){if(!Number.isInteger(r.accountIndex)||r.accountIndex<0||r.accountIndex>=keys.length||map.has(r.accountIndex)||!uint(r.uiTokenAmount?.amount))throw Error();map.set(r.accountIndex,r);}return map;};
  const pre=balances('preTokenBalances'),post=balances('postTokenBalances'),sourceIndex=idx(i.source),destinationIndex=idx(i.destination);
  for(const n of new Set([...pre.keys(),...post.keys()])){if(n===sourceIndex||n===destinationIndex)continue;const p=pre.get(n),q=post.get(n);if(!p||!q||p.mint!==q.mint||p.owner!==q.owner||p.programId!==q.programId||p.uiTokenAmount.decimals!==q.uiTokenAmount.decimals||p.uiTokenAmount.amount!==q.uiTokenAmount.amount)return null;}
  const creates=outer.map((ix,index)=>({ix,index})).filter(p=>p.ix.programId===ATA);
  if(creates.length>2||new Set(creates.map(p=>p.ix.parsed?.info?.account)).size!==creates.length)return null;
  const setup=new Map();
  for(const create of creates){const ci=create.ix.parsed?.info,target=ci?.account===i.source?{before:a,after:b,owner:authority}:ci?.account===i.destination?{before:c,after:d,owner:d.owner}:null;
   if(!target||create.index>=index||!['create','createIdempotent'].includes(create.ix.parsed?.type)||target.before&&create.ix.parsed.type!=='createIdempotent'||ci.wallet!==target.owner||ci.mint!==mint||ci.tokenProgram!==program||ci.systemProgram!==SYSTEM||!keys.some(k=>k.pubkey===ci.source&&k.signer))return null;
   const expected=PublicKey.findProgramAddressSync([new PublicKey(target.owner).toBuffer(),new PublicKey(program).toBuffer(),new PublicKey(mint).toBuffer()],new PublicKey(ATA))[0].toBase58();if(expected!==ci.account)return null;
   setup.set(create.index,{...create,ci,target,rent:0});
  }
  if(!c&&!creates.some(p=>p.ix.parsed.info.account===i.destination))return null;
  for(const g of meta.innerInstructions){if(!Number.isInteger(g.index)||g.index<0||g.index>=outer.length||!Array.isArray(g.instructions))return null;if(!g.instructions.length)continue;const create=setup.get(g.index);if(!create||create.target.before||g.instructions.length!==4)return null;
   const {ci,target}=create,[size,fund,immutable,init]=g.instructions;
   if(size.programId!==program||size.parsed?.type!=='getAccountDataSize'||size.parsed.info?.mint!==mint||JSON.stringify(size.parsed.info.extensionTypes)!==JSON.stringify(['immutableOwner'])||fund.programId!==SYSTEM||fund.parsed?.type!=='createAccount'||fund.parsed.info?.source!==ci.source||fund.parsed.info.newAccount!==ci.account||fund.parsed.info.owner!==program||!Number.isSafeInteger(fund.parsed.info.lamports)||fund.parsed.info.lamports<=0||!Number.isSafeInteger(fund.parsed.info.space)||fund.parsed.info.space<165||immutable.programId!==program||immutable.parsed?.type!=='initializeImmutableOwner'||immutable.parsed.info?.account!==ci.account||init.programId!==program||init.parsed?.type!=='initializeAccount3'||init.parsed.info?.account!==ci.account||init.parsed.info.owner!==target.owner||init.parsed.info.mint!==mint)return null;create.rent=fund.parsed.info.lamports;
  }
  if([...setup.values()].some(p=>!p.target.before&&p.rent===0))return null;
  if(!Number.isSafeInteger(meta.fee)||meta.fee<0||meta.preBalances?.length!==keys.length||meta.postBalances?.length!==keys.length||[...meta.preBalances,...meta.postBalances].some(n=>!Number.isSafeInteger(n)||n<0)||!keys[0].signer)return null;
  for(let n=0;n<keys.length;n++){let expected=n===0?-BigInt(meta.fee):0n;for(const p of setup.values()){if(n===idx(p.ci.source))expected-=BigInt(p.rent);if(n===idx(p.ci.account))expected+=BigInt(p.rent);}for(const p of native){const ni=p.ix.parsed.info;if(n===idx(ni.source))expected-=BigInt(ni.lamports);if(n===idx(ni.destination))expected+=BigInt(ni.lamports);}if(BigInt(meta.postBalances[n])-BigInt(meta.preBalances[n])!==expected)return null;}
  const compiled=layouts=>outer.map((p,n)=>{let data,accounts;
   if(p===ix){data=Buffer.alloc(checked?10:9);data[0]=checked?12:3;data.writeBigUInt64LE(BigInt(amount),1);if(checked)data[9]=decimals;accounts=[i.source,...(checked?[mint]:[]),i.destination,authority,...(i.multisigAuthority!==undefined?i.signers:[])].map(idx);}
   else if(setup.has(n)){const {ci,target}=setup.get(n),{includeRent,explicitCreate}=layouts.get(n);data=p.parsed.type==='createIdempotent'?Buffer.from([1]):explicitCreate?Buffer.from([0]):Buffer.alloc(0);accounts=[ci.source,ci.account,target.owner,mint,SYSTEM,program,...(includeRent?[RENT]:[])].map(idx);}
   else if(native.some(q=>q.index===n)){const ni=p.parsed.info;data=Buffer.alloc(12);data.writeUInt32LE(2,0);data.writeBigUInt64LE(BigInt(ni.lamports),4);accounts=[ni.source,ni.destination].map(idx);}
   else if(!p.parsed&&!TOKENS.has(p.programId)&&p.programId!==ATA&&p.programId!==SYSTEM&&Array.isArray(p.accounts)&&typeof p.data==='string'&&p.data.length<=4096){data=decodeBase58Bytes(p.data);accounts=p.accounts.map(idx);}
   else throw Error();return {programIdIndex:idx(p.programId),accountKeyIndexes:accounts,data};});
  // At most two ATA instructions: enumerate only the documented empty/zero
  // Create and six/seven-account layouts; accept solely a full signature match.
  let layouts=[new Map()];for(const [index,p] of setup){const variants=[false,...(keys.some(k=>k.pubkey===RENT)?[true]:[])].flatMap(includeRent=>(p.ix.parsed.type==='createIdempotent'?[false]:[false,true]).map(explicitCreate=>({includeRent,explicitCreate})));layouts=layouts.flatMap(previous=>variants.map(v=>new Map([...previous,[index,v]])));}
  const header={numRequiredSignatures:keys.filter(k=>k.signer).length,numReadonlySignedAccounts:keys.filter(k=>k.signer&&!k.writable).length,numReadonlyUnsignedAccounts:keys.filter(k=>!k.signer&&!k.writable).length};
  if(tx.transaction.signatures.length!==header.numRequiredSignatures)return null;
  const authenticated=layouts.some(layout=>{const instructions=compiled(layout),message=tx.version===0?new MessageV0({header,staticAccountKeys:keys.map(k=>new PublicKey(k.pubkey)),recentBlockhash:m.recentBlockhash,compiledInstructions:instructions,addressTableLookups:[]}):new Message({header,accountKeys:keys.map(k=>k.pubkey),recentBlockhash:m.recentBlockhash,instructions:instructions.map(p=>({programIdIndex:p.programIdIndex,accounts:p.accountKeyIndexes,data:p.data.length?encodeBase58Bytes(p.data):''}))});const bytes=message.serialize();return tx.transaction.signatures.every((s,n)=>{const key=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),new PublicKey(keys[n].pubkey).toBuffer()]),sig=decodeBase58Bytes(s);return sig.length===64&&verify(null,bytes,{key,format:'der',type:'spki'},sig);});});
  if(!authenticated)return null;
  return {signature,instructionIndex:index,innerInstructionIndex:null,mint,creator,type:incoming?'EXTERNAL_RECEIPT':'EXTERNAL_TRANSFER_OUT',timestamp:tx.blockTime,slot:tx.slot,amountRaw:amount,decimals,tokenProgram:program,sourceTokenAccount:i.source,destinationTokenAccount:i.destination,independentlyVerified:true,instructionVerified:true,signatureVerified:true,purchaseVerified:false,decoderVersion:'signed-token-transfer-boundary-v3',...(native.length?{nativeOutflows:native.map(p=>({instructionIndex:p.index,source:p.ix.parsed.info.source,destination:p.ix.parsed.info.destination,amountLamportsRaw:String(p.ix.parsed.info.lamports),economicRole:'unresolved'})),nativeOutflowEconomicRole:'unresolved'}:{}),...(incoming?{acquisitionMechanism:'direct_incoming_transfer'}:{})};
 }catch{return null;}
}
