import {PublicKey} from '@solana/web3.js';
import {createHash} from 'node:crypto';
import {inspectTokenVault} from './liquidityVaultEvidence.mjs';
export const PUMP_CURVE_PROGRAM='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
export const PUMP_CURVE_DECODER='pump-curve-identity-sdk-4.3.1-v1';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN22='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const disc=Buffer.from([23,183,248,55,96,216,172,96]);
// Layout facts from MIT @pump-fun/pump-sdk4.3.1, gitHead9841177110c786ff1b01c1b95ac7a253f033603b.
// Deliberately narrower than its zero-padding reader; unknown/truncated layouts abstain.
const lengths=new Set([49,81,82,83,115,124,125,141,151,166]);
const key=x=>typeof x==='string'?x:x?.toBase58?.();
export function derivePumpCurveIdentity(mint,tokenProgram=TOKEN){
 if(![TOKEN,TOKEN22].includes(tokenProgram))throw Error('UNSUPPORTED_TOKEN_PROGRAM');
 const m=new PublicKey(mint),curve=PublicKey.findProgramAddressSync([Buffer.from('bonding-curve'),m.toBuffer()],new PublicKey(PUMP_CURVE_PROGRAM))[0];
 const vault=PublicKey.findProgramAddressSync([curve.toBuffer(),new PublicKey(tokenProgram).toBuffer(),m.toBuffer()],new PublicKey('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'))[0];
 return {curve:curve.toBase58(),vault:vault.toBase58(),tokenProgram};
}
export function validPumpCurveHeader(account){
 const d=account?.data;
 return account?.executable===false&&key(account.owner)===PUMP_CURVE_PROGRAM&&Buffer.isBuffer(d)&&lengths.has(d.length)&&d.subarray(0,8).equals(disc)&&[48,81,82,123,124].filter(i=>i<d.length).every(i=>d[i]===0||d[i]===1);
}
// Token-2022 base layouts retain their account type byte and bounded TLV framing.
function validExtensions(data,kind){
 if(data.length===(kind===1?82:165))return true;
 if(data.length<166||data[165]!==kind||kind===1&&data.subarray(82,165).some(x=>x!==0))return false;
 const seen=new Set();let offset=166;
 while(offset<data.length){
  if(data.subarray(offset).every(x=>x===0))return true;
  if(offset+4>data.length)return false;
  const type=data.readUInt16LE(offset),size=data.readUInt16LE(offset+2);offset+=4;
  if(type===0||seen.has(type)||offset+size>data.length)return false;
  seen.add(type);offset+=size;
 }
 return true;
}
/** Exact current base-vault identity only. No quote, creator role or release rights. */
export function verifyAtomicPumpCurveIdentity(raw,mint){
 try{
  const slot=raw?.response?.context?.slot;
  if(raw?.schemaVersion!==1||raw.network!=='solana-mainnet'||raw.commitment!=='finalized'||!Number.isSafeInteger(slot)||slot<0||!Number.isFinite(Date.parse(raw.observedAt))||raw.addresses?.length!==3||raw.response.value?.length!==3||new Set(raw.addresses).size!==3)return null;
  const a=raw.response.value.map(x=>{if(!x||x.executable!==false||x.data?.[1]!=='base64')throw Error();const data=Buffer.from(x.data[0],'base64');if(data.length!==x.space||data.toString('base64')!==x.data[0])throw Error();return {...x,data,owner:new PublicKey(x.owner)};});
  const program=a[2].owner.toBase58(),binding=derivePumpCurveIdentity(mint,program);
  if(raw.addresses[0]!==binding.curve||raw.addresses[1]!==binding.vault||raw.addresses[2]!==mint||!validPumpCurveHeader(a[0]))return null;
  // Mint/account extension semantics are retained as unknown control limitations.
  if([0,46].some(i=>a[2].data.length>=i+4&&![0,1].includes(a[2].data.readUInt32LE(i))))return null;
  if(a[2].data.length<82||a[2].data[45]!==1||program===TOKEN&&a[2].data.length!==82||program===TOKEN22&&!validExtensions(a[2].data,1))return null;
  if(a[1].owner.toBase58()!==program||program===TOKEN&&a[1].data.length!==165||program===TOKEN22&&!validExtensions(a[1].data,2))return null;
  const v=inspectTokenVault(a[1],mint);if(!v.verified||v.authority!==binding.curve||BigInt(v.rawAmount)>a[2].data.readBigUInt64LE(36))return null;
  // Reject malformed COption tags, while retaining valid delegates/close authorities.
  if([72,109,129].some(i=>![0,1].includes(a[1].data.readUInt32LE(i))))return null;
  const hash=x=>createHash('sha256').update(x).digest('hex');
  const fact={version:1,network:'solana-mainnet',mint,tokenAccount:binding.vault,authority:binding.curve,owningProgram:program,protocol:'pump_bonding_curve',economicRole:'bonding_curve_account',pool:binding.curve,rawBalance:v.rawAmount,slot,observedAt:raw.observedAt,evidenceSource:raw.provider||'configured_rpc',evidenceHash:hash(JSON.stringify({slot,addresses:raw.addresses,accounts:raw.response.value})),accountDataHash:hash(a[1].data),decoderVersion:PUMP_CURVE_DECODER,verificationStatus:'verified_account_identity',commitment:'finalized',withdrawalConditions:null,releaseConditions:null,beneficialOwnershipVerified:false,controlLimitations:['Base bonding-curve vault identity only; quote reserves, executable depth, creator attribution, migration, withdrawal rights and permanent locks remain unverified.','Token extensions, delegates and close authorities do not establish unrestricted or beneficial control.'],freshness:{observedAt:raw.observedAt,maxAgeMs:60000}};
  return {version:1,mint,pool:binding.curve,protocol:'pump_bonding_curve',slot,observedAt:raw.observedAt,accountEvidence:[fact],executableDepthVerified:false,withdrawalRightsVerified:false};
 }catch{return null;}
}
/** Bounded candidate-only retrieval; caller owns existing deadline/provider guard. */
export async function readAtomicPumpCurveIdentity(connection,mint,pool,{provider='configured_rpc',now=Date.now}={}){
 if(pool!==derivePumpCurveIdentity(mint).curve)return null;
 const header=await connection.getAccountInfo(new PublicKey(mint),'finalized');
 if(!header||header.executable!==false)return null;
 const binding=derivePumpCurveIdentity(mint,key(header.owner)),addresses=[binding.curve,binding.vault,mint];
 const batch=await connection.getMultipleAccountsInfoAndContext(addresses.map(x=>new PublicKey(x)),{commitment:'finalized'});
 return {schemaVersion:1,network:'solana-mainnet',provider:typeof provider==='function'?provider():provider,commitment:'finalized',observedAt:new Date(now()).toISOString(),addresses,response:{context:batch.context,value:batch.value.map(a=>a?{owner:key(a.owner),executable:a.executable,space:a.data.length,data:[a.data.toString('base64'),'base64']}:null)}};
}
