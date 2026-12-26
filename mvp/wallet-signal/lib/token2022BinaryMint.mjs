import {PublicKey} from '@solana/web3.js';
const OWNER='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
// Strict, bounded subset. Unknown binary layouts remain Unknown, never absence.
export function decodeToken2022BinaryMint(account,mint,{allowUnknownExtensions=false}={}) {
 try {
  const key=x=>typeof x==='string'&&new PublicKey(x).toBase58()===x;
  const owner=account?.owner instanceof PublicKey?account.owner.toBase58():account?.owner;
  if(!key(mint)||owner!==OWNER||account.executable!==false)return null;
  const data=account.data;
  const sdkBuffer=Buffer.isBuffer(data);
  if(!sdkBuffer&&(!Array.isArray(data)||data.length!==2||data[1]!=='base64'||typeof data[0]!=='string'||data[0].length>16384))return null;
  const b=sdkBuffer?Buffer.from(data):Buffer.from(data[0],'base64');
  if(b.length>12288||(!sdkBuffer&&b.toString('base64')!==data[0])||b.length<82||b.length===355||account.space!==undefined&&account.space!==b.length)return null;
  // SPL Pack writes only the four-byte COption tag on revocation.
  // Residual body bytes are not an active key. Reject every tag except 0 and 1.
  const optional=(offset)=>{const flag=b.readUInt32LE(offset);if(flag>1)throw Error();const bytes=b.subarray(offset+4,offset+36);return flag?new PublicKey(bytes).toBase58():null;};
  const info={mintAuthority:optional(0),supply:b.readBigUInt64LE(36).toString(),decimals:b[44],isInitialized:b[45]===1,freezeAuthority:optional(46),extensions:[]};
  if(b[45]!==1)return null;
  if(b.length>82){
   if(b.length<166||b.subarray(82,165).some(x=>x!==0)||b[165]!==1)return null;
   const seen=new Set();let p=166;
   const address=v=>v.every(x=>x===0)?null:new PublicKey(v).toBase58();
   while(p<b.length){
    if(p+4>b.length)return null;
    const type=b.readUInt16LE(p),length=b.readUInt16LE(p+2);p+=4;
    if(seen.has(type)||p+length>b.length)return null;seen.add(type);
    const v=b.subarray(p,p+length);p+=length;
    if(type===1){
     if(length!==108)return null;
     const fee=o=>({epoch:v.readBigUInt64LE(o).toString(),maximumFee:v.readBigUInt64LE(o+8).toString(),transferFeeBasisPoints:v.readUInt16LE(o+16)});
     const older=fee(72),newer=fee(90);
     if(older.transferFeeBasisPoints>10000||newer.transferFeeBasisPoints>10000||BigInt(older.epoch)>BigInt(newer.epoch))return null;
     info.extensions.push({extension:'transferFeeConfig',state:{transferFeeConfigAuthority:address(v.subarray(0,32)),withdrawWithheldAuthority:address(v.subarray(32,64)),withheldAmount:v.readBigUInt64LE(64).toString(),olderTransferFee:older,newerTransferFee:newer}});
    }else if(type===4){
     if(length!==65||v[32]>1)return null;
     info.extensions.push({extension:'confidentialTransferMint',state:{authority:address(v.subarray(0,32)),autoApproveNewAccounts:v[32]===1}});
    }else if(type===16){
     if(length!==129||v[64]>1)return null;
     info.extensions.push({extension:'confidentialTransferFeeConfig',state:{authority:address(v.subarray(0,32)),harvestToMintEnabled:v[64]===1}});
    }else if(type===3||type===12){
     if(length!==32)return null;
     info.extensions.push({extension:type===3?'mintCloseAuthority':'permanentDelegate',state:type===3?{closeAuthority:address(v)}:{delegate:address(v)}});
    }else if(type===6){
     if(length!==1||![1,2].includes(v[0]))return null;
     info.extensions.push({extension:'defaultAccountState',state:{state:v[0]===2?'frozen':'initialized'}});
    }else if(type===9){
     if(length!==0)return null;
     info.extensions.push({extension:'nonTransferable',state:{}});
    }else if(type===14){
     if(length!==64)return null;
     info.extensions.push({extension:'transferHook',state:{authority:address(v.subarray(0,32)),programId:address(v.subarray(32,64))}});
    }else if(type===25){
     // SPL Token-2022 ScaledUiAmountConfig changes presentation only.
     if(length!==56)return null;
     const multiplier=v.readDoubleLE(32),newMultiplier=v.readDoubleLE(48);
     if(![multiplier,newMultiplier].every(x=>Number.isFinite(x)&&x>=2**-1022))return null;
     info.extensions.push({extension:'scaledUiAmountConfig',state:{
      authority:address(v.subarray(0,32)),multiplier,newMultiplier,
      newMultiplierEffectiveTimestamp:v.readBigInt64LE(40).toString()
     }});
    }else if(type===26){
     if(length!==33||v[32]>1)return null;
     info.extensions.push({extension:'pausableConfig',state:{authority:address(v.subarray(0,32)),paused:v[32]===1}});
    }else if(type===18){
     if(length!==64)return null;
     info.extensions.push({extension:'metadataPointer',state:{authority:address(v.subarray(0,32)),metadataAddress:address(v.subarray(32,64))}});
    }else if(type===19){
     if(length<80||new PublicKey(v.subarray(32,64)).toBase58()!==mint)return null;
     let q=64;const string=()=>{if(q+4>v.length)throw Error();const n=v.readUInt32LE(q);q+=4;if(q+n>v.length)throw Error();const s=new TextDecoder('utf-8',{fatal:true}).decode(v.subarray(q,q+n));q+=n;return s;};
     const state={updateAuthority:address(v.subarray(0,32)),mint,name:string(),symbol:string(),uri:string(),additionalMetadata:[]};
     if(q+4>v.length)return null;const count=v.readUInt32LE(q);q+=4;if(count>length/8)return null;
     for(let i=0;i<count;i++)state.additionalMetadata.push([string(),string()]);
     if(q!==v.length)return null;
     info.extensions.push({extension:'tokenMetadata',state});
    }else if(allowUnknownExtensions)info.extensions.push({extension:'unsupported_'+type,state:{}});else return null;
   }
  }
  return {...account,data:{program:'spl-token-2022',parsed:{type:'mint',info}}};
 }catch{return null;}
}
