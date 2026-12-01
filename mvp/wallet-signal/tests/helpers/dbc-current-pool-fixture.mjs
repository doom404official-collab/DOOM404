import {PublicKey} from '@solana/web3.js';
import {NATIVE_MINT,NATIVE_MINT_2022} from '@solana/spl-token';
export const DBC='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN';
export const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
export const pk=n=>new PublicKey(Buffer.alloc(32,n));
export const encoded=(data,owner)=>({owner:String(owner),executable:false,space:data.length,data:[data.toString('base64'),'base64']});
// Synthetic bytes independently encode the pinned MIT SDK IDL0.2.2 C layouts
// and public PDA seeds. They are not mainnet observations or blind qualification.
export function dbcFixture({baseType=0,quoteType=0,transferHook=false,quoteNative=false}={}){
 const base=pk(1),quote=quoteNative?(quoteType?NATIVE_MINT_2022:NATIVE_MINT):pk(2),config=pk(3),hook=pk(9),program=new PublicKey(DBC),order=[base.toBuffer(),quote.toBuffer()].sort(Buffer.compare);
 const pool=PublicKey.findProgramAddressSync([Buffer.from('pool'),config.toBuffer(),order[1],order[0]],program)[0];
 const authority=PublicKey.findProgramAddressSync([Buffer.from('pool_authority')],program)[0];
 const vaults=[base,quote].map(m=>PublicKey.findProgramAddressSync([Buffer.from('token_vault'),m.toBuffer(),pool.toBuffer()],program)[0]);
 const poolData=Buffer.alloc(424);Buffer.from(transferHook?[237,219,184,23,42,189,169,35]:[213,224,5,209,98,69,119,92]).copy(poolData);
 config.toBuffer().copy(poolData,72);pk(4).toBuffer().copy(poolData,104);base.toBuffer().copy(poolData,136);vaults[0].toBuffer().copy(poolData,168);vaults[1].toBuffer().copy(poolData,200);poolData[304]=baseType;
 const configData=Buffer.alloc(transferHook?1128:1048);Buffer.from(transferHook?[40,220,194,251,41,199,123,253]:[26,108,14,123,116,230,129,43]).copy(configData);
 quote.toBuffer().copy(configData,8);configData[235]=6;configData[237]=baseType;configData[238]=quoteType;if(transferHook)hook.toBuffer().copy(configData,1048);
 const programs=[baseType?TOKEN22:TOKEN,quoteType?TOKEN22:TOKEN],values=[encoded(poolData,DBC)];
 for(const [i,m]of[base,quote].entries()){
  const data=Buffer.alloc(165);m.toBuffer().copy(data);authority.toBuffer().copy(data,32);data.writeBigUInt64LE(i===0?600000n:100n,64);data[108]=1;if(i===1&&quoteNative)data.writeUInt32LE(1,109);values.push(encoded(data,programs[i]));
 }
 for(let i=0;i<2;i++){
  const data=Buffer.alloc(i===0&&transferHook?234:82);data.writeBigUInt64LE(i===0?1000000n:quoteNative?0n:1000000000n,36);data[44]=i===0?6:9;data[45]=1;
  if(i===0&&transferHook){data[165]=1;data.writeUInt16LE(14,166);data.writeUInt16LE(64,168);hook.toBuffer().copy(data,202);}
  values.push(encoded(data,programs[i]));
 }
 values.push(encoded(configData,DBC));
 return {mint:base.toBase58(),quoteMint:quote.toBase58(),pool:pool.toBase58(),authority:authority.toBase58(),hook:hook.toBase58(),raw:{schemaVersion:1,network:'solana-mainnet',provider:'alchemy',commitment:'finalized',observedAt:'2026-11-30T12:00:00.000Z',addresses:[pool,...vaults,base,quote,config].map(String),response:{context:{slot:1000},value:values}}};
}
export function editDbc(raw,index,fn){const a=raw.response.value[index],data=Buffer.from(a.data[0],'base64');fn(data);a.data[0]=data.toString('base64');a.space=data.length;}
export function accountInfo(a){return a?{...a,owner:new PublicKey(a.owner),data:Buffer.from(a.data[0],'base64')}:null;}
