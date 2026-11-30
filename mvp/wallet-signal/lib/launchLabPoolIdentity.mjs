import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {LaunchpadPool} from '@raydium-io/raydium-sdk-v2';
import {decodeToken2022BinaryMint} from './token2022BinaryMint.mjs';

export const LAUNCHLAB_PROGRAM='LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj';
export const LAUNCHLAB_POOL_DECODER='raydium-launchlab-pool-vault-identity-sdk-0.2.87-alpha-v1';
const TOKENS=['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const discriminator=createHash('sha256').update('account:PoolState').digest().subarray(0,8);
const key=x=>typeof x==='string'?x:x?.toBase58?.();
/** Current pinned PoolState identity only. The global authority PDA does not
 * identify a vault by itself: pool and both vault PDAs must bind exact mints. */
export function verifyLaunchLabPoolIdentity({account,address,mint}={}){
 try{
  const data=account?.data;
  if(account?.executable!==false||key(account.owner)!==LAUNCHLAB_PROGRAM||!Buffer.isBuffer(data)||data.length!==LaunchpadPool.span||!data.subarray(0,8).equals(discriminator))return null;
  const p=LaunchpadPool.decode(data),program=new PublicKey(LAUNCHLAB_PROGRAM),base=p.mintA.toBase58(),quote=p.mintB.toBase58();
  if(base===quote||![base,quote].includes(mint)||p.status>2||p.migrateType>1||p.mintProgramFlag>3)return null;
  const [authority,bump]=PublicKey.findProgramAddressSync([Buffer.from('vault_auth_seed')],program);
  const [pool]=PublicKey.findProgramAddressSync([Buffer.from('pool'),p.mintA.toBuffer(),p.mintB.toBuffer()],program);
  if(pool.toBase58()!==address||p.bump!==bump)return null;
  const vaults=[p.vaultA.toBase58(),p.vaultB.toBase58()];
  for(const [i,m]of[p.mintA,p.mintB].entries())if(PublicKey.findProgramAddressSync([Buffer.from('pool_vault'),pool.toBuffer(),m.toBuffer()],program)[0].toBase58()!==vaults[i])return null;
  return {protocol:'raydium_launchlab',pool:address,authority:authority.toBase58(),baseMint:base,quoteMint:quote,vaults,mintPrograms:[TOKENS[p.mintProgramFlag&1],TOKENS[(p.mintProgramFlag>>1)&1]],mintDecimals:[p.mintDecimalsA,p.mintDecimalsB],poolStatus:p.status,decoder:LAUNCHLAB_POOL_DECODER,poolPdaVerified:true,vaultPdasVerified:true,withdrawalRightsVerified:false};
 }catch{return null;}
}
/** Mint state is from the same atomic read as the pool and vaults. Unknown
 * extension semantics do not become executable quote or withdrawal claims. */
export function verifyLaunchLabMintBindings(identity,accounts){
 try{
  if(!identity||accounts?.length!==2)return false;
  return accounts.every((a,i)=>{
   if(a?.executable!==false||key(a.owner)!==identity.mintPrograms[i]||!Buffer.isBuffer(a.data))return false;
   const data=a.data,mint=i===0?identity.baseMint:identity.quoteMint;
   if(identity.mintPrograms[i]===TOKENS[1]){
    const m=decodeToken2022BinaryMint(a,mint,{allowUnknownExtensions:true})?.data?.parsed?.info;
    return m?.isInitialized===true&&m.decimals===identity.mintDecimals[i];
   }
   return data.length===82&&data.readUInt32LE(0)<=1&&data.readUInt32LE(46)<=1&&data[45]===1&&data[44]===identity.mintDecimals[i];
  });
 }catch{return false;}
}
