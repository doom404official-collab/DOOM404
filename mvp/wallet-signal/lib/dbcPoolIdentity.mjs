import {PublicKey} from '@solana/web3.js';
import {NATIVE_MINT,NATIVE_MINT_2022} from '@solana/spl-token';
import {decodeToken2022BinaryMint} from './token2022BinaryMint.mjs';

export const DBC_POOL_PROGRAM='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN';
export const DBC_POOL_DECODER='meteora-dbc-pool-vault-identity-sdk-2.0.1-v1';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',program=new PublicKey(DBC_POOL_PROGRAM);
const POOL=Buffer.from([213,224,5,209,98,69,119,92]),HOOK_POOL=Buffer.from([237,219,184,23,42,189,169,35]);
const CONFIG=Buffer.from([26,108,14,123,116,230,129,43]),HOOK_CONFIG=Buffer.from([40,220,194,251,41,199,123,253]);
const nativeMintFor=tokenProgram=>tokenProgram===TOKEN?NATIVE_MINT.toBase58():tokenProgram===TOKEN22?NATIVE_MINT_2022.toBase58():null;
const key=x=>typeof x==='string'?x:x?.toBase58?.();
const pub=(data,offset)=>new PublicKey(data.subarray(offset,offset+32)).toBase58();
// MIT SDK 2.0.1, commit cb789c05b152c6aef575a73ff5c391ff1b6dc25b:
// packages/dynamic-bonding-curve/src/idl/dynamic-bonding-curve/idl.json
// (blob 5a2589a932b420c090664fc4150417d58025b289), helpers/pda.ts
// (fa9c5d9de9026cd21d6c02facc1870e6fa0d126f), helpers/token.ts
// (9f242361a3df6affc25e6c65bc86d33d885c0ff3) and types.ts
// (37523bff841f7fc427c4d5415771742f06fbe879).
// Only published layout/PDA facts are used. No program implementation, pricing,
// reserve arithmetic, transfer-hook execution or withdrawal logic is copied.
export function inspectDbcPoolHeader(account){
 try{
  const data=account?.data;
  if(account.executable!==false||key(account.owner)!==DBC_POOL_PROGRAM||!Buffer.isBuffer(data)||data.length!==424)return null;
  const transferHook=data.subarray(0,8).equals(HOOK_POOL);
  if(!transferHook&&!data.subarray(0,8).equals(POOL)||![0,1].includes(data[304])||transferHook&&data[304]!==1)return null;
  return {config:pub(data,72),baseMint:pub(data,136),vaults:[pub(data,168),pub(data,200)],tokenType:data[304],transferHook,poolHeaderLayoutVerified:true};
 }catch{return null;}
}
export function inspectDbcConfigHeader(account,{transferHook=false}={}){
 try{
  const data=account?.data;
  if(account.executable!==false||key(account.owner)!==DBC_POOL_PROGRAM||!Buffer.isBuffer(data)||data.length!==(transferHook?1128:1048)||!data.subarray(0,8).equals(transferHook?HOOK_CONFIG:CONFIG)||![0,1].includes(data[237])||![0,1].includes(data[238])||transferHook&&data[237]!==1)return null;
  return {quoteMint:pub(data,8),baseDecimals:data[235],tokenType:data[237],quoteTokenFlag:data[238],transferHookProgram:transferHook?pub(data,1048):null};
 }catch{return null;}
}
/** Pool + config identity only. An independently fetched config is a discovery
 * hint until this verifier is rerun within the final atomic pool/vault/mint read. */
export function verifyDbcPoolIdentity({account,address,mint,configAccount,configAddress}={}){
 try{
  const p=inspectDbcPoolHeader(account),c=inspectDbcConfigHeader(configAccount,{transferHook:p?.transferHook});
  if(!p||!c||p.config!==configAddress||p.tokenType!==c.tokenType||p.baseMint===c.quoteMint||![p.baseMint,c.quoteMint].includes(mint))return null;
  const base=new PublicKey(p.baseMint),quote=new PublicKey(c.quoteMint),config=new PublicKey(p.config),order=[base.toBuffer(),quote.toBuffer()].sort(Buffer.compare);
  const pool=PublicKey.findProgramAddressSync([Buffer.from('pool'),config.toBuffer(),order[1],order[0]],program)[0];
  if(pool.toBase58()!==address)return null;
  for(const [i,m]of[base,quote].entries())if(PublicKey.findProgramAddressSync([Buffer.from('token_vault'),m.toBuffer(),pool.toBuffer()],program)[0].toBase58()!==p.vaults[i])return null;
  const mintPrograms=[p.tokenType?TOKEN22:TOKEN,c.quoteTokenFlag?TOKEN22:TOKEN];
  return {protocol:'meteora_dbc',pool:address,config:p.config,baseMint:p.baseMint,quoteMint:c.quoteMint,vaults:p.vaults,authority:PublicKey.findProgramAddressSync([Buffer.from('pool_authority')],program)[0].toBase58(),mintPrograms,nativeMints:[p.baseMint===nativeMintFor(mintPrograms[0]),c.quoteMint===nativeMintFor(mintPrograms[1])],baseDecimals:c.baseDecimals,transferHook:p.transferHook,transferHookProgram:c.transferHookProgram,poolPdaVerified:true,vaultPdasVerified:true,decoder:DBC_POOL_DECODER,withdrawalRightsVerified:false};
 }catch{return null;}
}
/** Token-program-owned bytes must still match an account, not a mint/multisig
 * or malformed TLV buffer. Unknown well-framed extensions establish no rights. */
export function validDbcVaultLayout(account,mint,tokenProgram){
 try{
  const d=account?.data;
  if(account?.executable!==false||key(account.owner)!==tokenProgram||![TOKEN,TOKEN22].includes(tokenProgram)||!Buffer.isBuffer(d)||d.length<165||d.length>12288||[72,109,129].some(i=>![0,1].includes(d.readUInt32LE(i)))||(d.readUInt32LE(109)===1)!==(mint===nativeMintFor(tokenProgram)))return false;
  if(tokenProgram===TOKEN)return d.length===165;
  if(d.length===165)return true;
  if(d.length<166||d.length===355||d[165]!==2)return false;
  let offset=166;const seen=new Set();
  while(offset<d.length){
   if(d.subarray(offset).every(x=>x===0))return true;
   if(offset+4>d.length||seen.size>=64)return false;
   const type=d.readUInt16LE(offset),length=d.readUInt16LE(offset+2);offset+=4;
   if(type===0||seen.has(type)||offset+length>d.length)return false;
   seen.add(type);offset+=length;
  }
  return true;
 }catch{return false;}
}
export function verifyDbcMintBindings(identity,accounts){
 try{
  if(identity?.protocol!=='meteora_dbc'||accounts?.length!==2)return false;
  return accounts.every((a,i)=>{
   if(a?.executable!==false||key(a.owner)!==identity.mintPrograms[i]||!Buffer.isBuffer(a.data))return false;
   let info;
   if(identity.mintPrograms[i]===TOKEN22){
    info=decodeToken2022BinaryMint(a,i===0?identity.baseMint:identity.quoteMint,{allowUnknownExtensions:true})?.data?.parsed?.info;
    if(info?.isInitialized!==true)return false;
   }else{
    const b=a.data;
    if(b.length!==82||b.readUInt32LE(0)>1||b.readUInt32LE(46)>1||b[45]!==1)return false;
    info={decimals:b[44],extensions:[]};
   }
   if(i===0&&info.decimals!==identity.baseDecimals)return false;
   if(i===0&&identity.transferHook){
    const hooks=(info.extensions||[]).filter(e=>e.extension==='transferHook');
    if(hooks.length!==1||hooks[0].state?.programId!==identity.transferHookProgram)return false;
   }
   return true;
  });
 }catch{return false;}
}
