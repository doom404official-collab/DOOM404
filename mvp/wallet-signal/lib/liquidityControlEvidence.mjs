// Local receipt and account facts. This module never authorizes a redemption or upgrades a pool to safe.
import {PublicKey} from '@solana/web3.js';
import {createHash} from 'node:crypto';
import {decodeInstructionBytes as bytes} from './liquidityInstructionBytes.mjs';
const pump='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',swap='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA',orca='whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc',dlmm='LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo';
const token='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',spl='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const key=x=>new PublicKey(x),addr=(b,o)=>key(b.subarray(o,o+32)).toBase58();
const derive=(p,seed,...ids)=>PublicKey.findProgramAddressSync([Buffer.from(seed),...ids.map(x=>key(x).toBuffer())],key(p))[0].toBase58();
const disc=s=>createHash('sha256').update(s).digest().subarray(0,8);
const valid=(v)=>{if(!v)throw Error('unverified')};
const name=(ix,n)=>bytes(ix.data)?.subarray(0,8).equals(disc('global:'+n));
const fact=(kind,body)=>({kind,...body,wholePoolSecurityVerified:false,scoreEligible:false});
function raw(a,p,size,type){
 valid(a?.owner===p&&a.executable===false&&a.data[1]==='base64');
 const b=Buffer.from(a.data[0],'base64');
 valid(b.length===a.space&&b.toString('base64')===a.data[0]&&(!size||b.length===size)&&(!type||b.subarray(0,8).equals(disc('account:'+type))));
 return b;
}
// Only the locked position, never the owner's other positions. Permanent has no expiry.
export function verifyWhirlpoolLock({addresses,response,commitment,lock}){
 try{
  valid(commitment==='finalized'&&Number.isSafeInteger(response.context.slot)&&response.context.slot>0&&addresses.length===response.value.length&&new Set(addresses).size===addresses.length);
  const get=k=>response.value[addresses.indexOf(k)];
  const c=raw(get(lock),orca,241,'LockConfig'),position=addr(c,8),owner=addr(c,40),pool=addr(c,72),since=c.readBigUInt64LE(104);
  valid(lock===derive(orca,'lock_config',position)&&c[112]===0&&since>0n);
  const p=raw(get(position),orca,216,'Position'),mint=addr(p,40);
  const a=raw(get(pool),orca,653,'Whirlpool'),lo=p.readInt32LE(88),hi=p.readInt32LE(92);
  const liquidity=p.readBigUInt64LE(72)+(p.readBigUInt64LE(80)<<64n);
  valid(position===derive(orca,'position',mint)&&addr(p,8)===pool&&lo<hi&&liquidity>0n);
  const spacing=a.readUInt16LE(41);valid(spacing>0&&lo%spacing===0&&hi%spacing===0&&lo>=-443636&&hi<=443636);
  const m=raw(get(mint),token);
  valid(m.length>=166&&m[165]===1&&m.readUInt32LE(0)===0&&m[45]===1&&m[44]===0&&m.readBigUInt64LE(36)===1n&&m.readUInt32LE(46)===1&&addr(m,50)===position);
  const ata=PublicKey.findProgramAddressSync([owner,token,mint].map(x=>key(x).toBuffer()),key('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))[0].toBase58();
  const t=raw(get(ata),token);
  valid(t.length>=166&&t[165]===2&&t[108]===2&&addr(t,0)===mint&&addr(t,32)===owner&&t.readBigUInt64LE(64)===1n);
  return fact('permanent_position_lock',{slot:response.context.slot,lock,pool,position,owner,mint,ata,lowerTick:lo,upperTick:hi,liquidity:liquidity.toString(),since:since.toString(),expires:null});
 }catch{return null}
}
function receipt(tx){
 const m=tx.transaction.message;
 valid(tx.meta.err===null&&tx.transaction.signatures[0]&&Number.isSafeInteger(tx.slot)&&tx.slot>0&&['legacy',0,1].includes(tx.version));
 valid(new Set(tx.meta.innerInstructions.map(g=>g.index)).size===tx.meta.innerInstructions.length);
 return m.instructions.map((ix,k)=>[ix,...(tx.meta.innerInstructions.find(g=>g.index===k)?.instructions||[])]);
}
export function verifyMigrationBurn(tx,lpMint){
 try{
  const findings=[];
  for(const [outer,group]of receipt(tx).entries())for(const [i,ix]of group.entries()){
   if(ix.programId!==pump||!(name(ix,'migrate')||name(ix,'migrate_v2')))continue;
   const a=ix.accounts,v2=name(ix,'migrate_v2'),d=ix.stackHeight;
   if(a[15]!==lpMint)continue;
   valid(d>=1&&bytes(ix.data).length===8&&a.length===(v2?29:25));
   const mint=a[2],pool=a[v2?10:9],authority=a[v2?11:10],holder=a[16];
   valid(a[v2?9:8]===swap&&a[v2?21:19]===token&&a[v2?4:3]===derive(pump,'bonding-curve',mint)&&authority===derive(pump,'pool-authority',mint));
   const sub=[];for(const y of group.slice(i+1)){if(y.stackHeight<=d)break;sub.push(y)}
   const creates=sub.filter(y=>y.stackHeight===d+1&&y.programId===swap&&name(y,'create_pool'));
   valid(creates.length===1);
   const h=creates[0].accounts;
   valid(h[0]===pool&&h[2]===authority&&h[3]===mint&&h[5]===lpMint&&h[8]===holder&&h[9]===a[17]&&h[10]===a[18]&&h[17]===swap);
   const children=[];for(const z of sub.slice(sub.indexOf(creates[0])+1)){if(z.stackHeight<=d+1)break;children.push(z)}
   const take=(k,parent)=>{const xs=sub.filter(z=>z.programId===token&&z.parsed?.info?.mint===lpMint&&z.parsed.type===k);valid(xs.length===1&&parent.includes(xs[0]));return xs[0]};
   const born=take('initializeMint2',children),open=take('initializeAccount3',children),issue=take('mintTo',children),burn=take('burn',sub);
   valid(born.parsed.info.mintAuthority===pool&&open.parsed.info.owner===authority&&open.parsed.info.account===holder&&burn.stackHeight===d+1&&sub.indexOf(issue)<sub.indexOf(burn));
   const z=issue.parsed.info,w=burn.parsed.info;
   valid(z.mintAuthority===pool&&w.authority===authority&&z.account===holder&&w.account===holder&&z.amount===w.amount&&/^[1-9][0-9]{0,19}$/.test(z.amount)&&BigInt(z.amount)<2n**64n);
   findings.push(fact('migration_issue_and_burn',{signature:tx.transaction.signatures[0],slot:tx.slot,outer,inner:i-1,pool,mint,lpMint,holder,authority,burnedRaw:z.amount,otherLpRights:null}));
  }
  return findings.length===1?findings[0]:null;
 }catch{return null}
}
export function observeDlmmPosition(tx){
 try{
  const out=[];
  for(const [outer,[ix,...inner]]of receipt(tx).entries()){
   if(ix.programId!==dlmm)continue;
   const k=name(ix,'remove_liquidity_by_range2')?'RemoveLiquidity':name(ix,'rebalance_liquidity')?'Rebalancing':name(ix,'initialize_position')?'PositionCreate':null;
   if(!k)continue;
   const a=ix.accounts,isNew=k==='PositionCreate',remove=k==='RemoveLiquidity',pool=a[isNew?2:1],position=a[isNew?1:0],signer=a[isNew?3:9];
   valid(tx.transaction.message.accountKeys.some(x=>x.signer===true&&x.pubkey===signer));
   const auth=derive(dlmm,'__event_authority');
   const matches=inner.filter(y=>y.programId===dlmm&&y.stackHeight===2&&y.accounts?.length===1&&y.accounts[0]===auth).map(y=>bytes(y.data)).filter(b=>b?.subarray(0,8).toString('hex')==='e445a52e51cb9a1d'&&b.subarray(8,16).equals(disc('event:'+k)));
   valid(matches.length===1);const e=matches[0];
   valid(addr(e,16)===pool&&addr(e,remove?48:80)===signer&&addr(e,remove?80:48)===position);
   let withdrawn=null;
   if(remove){
    const data=bytes(ix.data);
    valid(data.readInt32LE(8)<=data.readInt32LE(12)&&data.readUInt16LE(16)>0&&data.readUInt16LE(16)<=10000);
    withdrawn=[0,1].map(j=>{
     const amount=e.readBigUInt64LE(112+j*8).toString(),tokenProgram=a[10+j];
     const matching=inner.filter(z=>z.programId===tokenProgram&&[token,spl].includes(z.programId)&&z.stackHeight===2&&z.parsed?.type==='transferChecked'&&z.parsed.info.source===a[5+j]);
     valid(matching.length===1);
     const f=matching[0].parsed.info;
     valid(f.mint===a[7+j]&&f.authority===pool&&f.destination===a[3+j]&&f.tokenAmount.amount===amount);
     return {mint:f.mint,amount,destination:f.destination};
    });
    valid(withdrawn.some(z=>z.amount!=='0'));
   }
   out.push(fact(k,{signature:tx.transaction.signatures[0],slot:tx.slot,outer,pool,position,signer,withdrawn,currentAuthority:null,lockExpiry:null}));
  }
  return out;
 }catch{return []}
}
const damm='cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG';
const u128=(b,o)=>b.readBigUInt64LE(o)+(b.readBigUInt64LE(o+8)<<64n);
// DAMM v2 external Vesting accounts are per schedule. A position can have others.
export function observePositionVesting({addresses,response,commitment,vesting}){
 try{
  const slot=response.context.slot;
  valid(commitment==='finalized'&&Number.isSafeInteger(slot)&&slot>0&&addresses.length===response.value.length&&new Set(addresses).size===addresses.length);
  const get=k=>response.value[addresses.indexOf(k)];
  const v=raw(get(vesting),damm,184,'Vesting'),position=addr(v,8),p=raw(get(position),damm,408,'Position');
  const pool=addr(p,8),poolData=raw(get(pool),damm,1112,'Pool'),clock=raw(get('SysvarC1ock11111111111111111111111111111111'),'Sysvar1111111111111111111111111111111111111',40);
  valid(position===derive(damm,'position',addr(p,40))&&clock.readBigUInt64LE(0)===BigInt(slot)&&poolData[480]<=1);
  const point=poolData[480]?clock.readBigInt64LE(32):BigInt(slot);
  const cliff=v.readBigUInt64LE(40),period=v.readBigUInt64LE(48),initial=u128(v,56),each=u128(v,72),released=u128(v,88),count=BigInt(v.readUInt16LE(104));
  const finalPoint=cliff+period*count,total=initial+each*count,vested=u128(p,168);
  valid(point>0n&&finalPoint<2n**64n&&total>0n&&total<2n**128n&&(count===0n||period>0n&&each>0n));
  const elapsed=period>0n&&point>cliff?(point-cliff)/period:0n;
  const earned=point<cliff?0n:initial+each*(elapsed<count?elapsed:count);
  valid(released<=earned&&total-released<=vested);
  return fact('position_vesting',{slot,pool,position,vesting,units:poolData[480]?'unix_seconds':'slot',finalPoint:String(finalPoint),timeLockedRaw:String(total-earned),maturedUnreleasedRaw:String(earned-released),releasedRaw:String(released),scheduleExpired:point>=finalPoint,otherVestedRaw:String(vested-total+released),permanentRaw:String(u128(p,184)),unlockedRaw:String(u128(p,152)),positionMint:addr(p,40),timeProtectionRemaining:total>earned,authorityVerified:false,withdrawalRightsVerified:false});
 }catch{return null}
}


// Non-custodial observation. Amount one, mint linkage and position provenance
// identify the owner account required by the protocol. No signature is assumed.
export function observeDammPositionOwner(input,inventory=null){
 try{
  const state=observePositionVesting(input);valid(state);
  const {addresses,response}=input,read=k=>response.value[addresses.indexOf(k)];
  const position=raw(read(state.position),damm,408,'Position');
  const pool=raw(read(state.pool),damm,1112,'Pool');
  const nft=state.positionMint,m=raw(read(nft),token);
  valid(m.length>=166&&m[165]===1&&m[44]===0&&m[45]===1&&m.readBigUInt64LE(36)===1n&&
    m.readUInt32LE(0)===1&&addr(m,4)===derive(damm,'pool_authority')&&m.readUInt32LE(46)===1&&addr(m,50)===state.pool);
  const account=derive(damm,'position_nft_account',nft);
  let nftAccount=account,ownerSlot=state.slot,t=read(account);
  const decode=a=>{
   const bytes=raw(a,token);
   valid((bytes.length===165||bytes.length>=166&&bytes[165]===2)&&addr(bytes,0)===nft&&bytes[108]===1&&
     bytes.readUInt32LE(72)===0&&bytes.readBigUInt64LE(121)===0n&&bytes.readUInt32LE(129)===0);
   return bytes;
  };
  // An original address can be empty after transfer. Never carry forward its owner.
  if(inventory){
   const data=inventory.response;
   valid(inventory.commitment==='finalized'&&inventory.mint===nft&&Number.isSafeInteger(data.context.slot)&&
     data.context.slot>=state.slot&&Array.isArray(data.value)&&new Set(data.value.map(v=>v.pubkey)).size===data.value.length);
   const rows=data.value.filter(row=>{
    const b=decode(row.account);valid(key(row.pubkey).toBase58()===row.pubkey&&b.readBigUInt64LE(64)<=1n);
    return b.readBigUInt64LE(64)===1n;
   });
   valid(rows.length===1);nftAccount=rows[0].pubkey;t=rows[0].account;ownerSlot=data.context.slot;
   if(ownerSlot===state.slot)valid(read(nftAccount)?.data?.[0]===t.data[0]);
  }
  const b=decode(t);valid(b.readBigUInt64LE(64)===1n);
  const clock=raw(read('SysvarC1ock11111111111111111111111111111111'),'Sysvar1111111111111111111111111111111111111',40);
  const point=pool[480]===1?clock.readBigInt64LE(32):BigInt(state.slot);
  const poolActivated=point>=pool.readBigUInt64LE(472);
  const sameBank=ownerSlot===state.slot;
  return {...state,nft,nftAccount,recordedOwner:addr(b,32),ownerSlot,positionSlot:state.slot,sameBank,poolActivated,
   delegate:null,actualWithdrawalVerified:false,beneficialOwner:null,
   ownerRemovalPreconditions:sameBank&&poolActivated&&BigInt(state.unlockedRaw)>0n,
   scope:'Recorded position NFT authority only. Matured external vesting requires release. Current signing control, transfer restrictions, output amounts and successful withdrawal remain unverified.'};
 }catch{return null}
}
