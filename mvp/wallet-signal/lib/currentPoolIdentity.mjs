import {verifyClmmPoolIdentity} from './allocationControlEvidence.mjs';
import {LAUNCHLAB_PROGRAM,verifyLaunchLabPoolIdentity} from './launchLabPoolIdentity.mjs';
import {DBC_POOL_PROGRAM,inspectDbcPoolHeader,verifyDbcPoolIdentity} from './dbcPoolIdentity.mjs';
import {RAYDIUM_AMM_PROGRAM,verifyRaydiumAmmPoolIdentity} from './raydiumAmmPoolIdentity.mjs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {CLMM_PROGRAM_ID} from '@raydium-io/raydium-sdk-v2';
import {PUMP_AMM_SDK,poolPda} from '@pump-fun/pump-swap-sdk';
import {RAYDIUM_CPMM_PROGRAM,decodeCpmmPool} from './raydiumCpmmAssessmentV2.mjs';
const DLMM='LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo';
// @meteora-ag/dlmm 2.0.1 getLbPairDecoder, deriveLbPairWithPresetParamWithIndexKey
// and deriveReserve. Restrict to permissionless V2, classic SPL, first 64 presets.
// A program owner or a market listing alone cannot establish pool identity.
const presets=[];
function verifyDlmmPair(d,mint,address){
 if(d.length!==904||!d.subarray(0,8).equals(disc('LbPair'))||d[75]!==3||d[880]!==0||d[881]!==0)return null;
 const program=new PublicKey(DLMM),pool=new PublicKey(address);
 const mints=[88,120].map(i=>new PublicKey(d.subarray(i,i+32)));
 if(mints[0].equals(mints[1])||mints.some(m=>m.equals(PublicKey.default))||!mints.some(m=>m.toBase58()===mint))return null;
 const derive=seeds=>PublicKey.findProgramAddressSync(seeds,program);
 const vaults=mints.map(m=>derive([pool.toBuffer(),m.toBuffer()])[0]);
 if(!vaults.every((v,i)=>v.toBuffer().equals(d.subarray(152+32*i,184+32*i))))return null;
 const sorted=mints.map(m=>m.toBuffer()).sort(Buffer.compare);
 for(let i=0;i<64;i++){
  const preset=presets[i]??=derive([Buffer.from('preset_parameter2'),Buffer.from([i,0])])[0].toBuffer();
  const [derived,bump]=derive([preset,...sorted]);
  if(derived.equals(pool)&&bump===d[72])return {baseMint:String(mints[0]),quoteMint:String(mints[1]),vaults:vaults.map(String),presetIndex:i};
 }
 return null;
}
const ORCA='whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc';
const disc=name=>createHash('sha256').update('account:'+name).digest().subarray(0,8);
/** Ownership alone is a hint. Mint binding additionally requires a known layout.
 * No concentrated-liquidity reserves or withdrawal rights are inferred here. */
export function identifyCurrentPool(account,mint,poolAddress,{configAccount,configAddress}={}){
 const owner=account?.owner?.toBase58?.()??null;
 const hint=({[RAYDIUM_CPMM_PROGRAM]:'raydium_cpmm',[RAYDIUM_AMM_PROGRAM]:'raydium_amm',[CLMM_PROGRAM_ID.toBase58()]:'raydium_clmm',[LAUNCHLAB_PROGRAM]:'raydium_launchlab',[DBC_POOL_PROGRAM]:'meteora_dbc',[DLMM]:'meteora_dlmm',[ORCA]:'orca_whirlpool',pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA:'pump_amm'})[owner]??null;
 const out={ownerProgram:owner,protocol:hint,status:hint?'known_program_layout_unverified':'unsupported_protocol',mintBindingVerified:false,reservesVerified:false,withdrawalControlsVerified:false};
 try{
  if(account.executable!==false||!Buffer.isBuffer(account.data))return out;
  if(hint==='meteora_dlmm'){
   const pair=verifyDlmmPair(account.data,mint,poolAddress);
   if(pair)return {...out,...pair,status:'pool_identity_verified',mintBindingVerified:true};
  }
  if(hint==='meteora_dbc'){
   const p=verifyDbcPoolIdentity({account,address:poolAddress,mint,configAccount,configAddress});
   if(p)return {...out,...p,status:'pool_identity_verified',mintBindingVerified:true};
   const h=inspectDbcPoolHeader(account);if(h)return {...out,...h};
  }
  if(hint==='raydium_launchlab'){const p=verifyLaunchLabPoolIdentity({account,address:poolAddress,mint});if(p)return {...out,...p,status:'pool_identity_verified',mintBindingVerified:true};}
  if(hint==='raydium_amm'){const p=verifyRaydiumAmmPoolIdentity({account,address:poolAddress,mint});if(p)return {...out,...p,status:'pool_identity_verified',mintBindingVerified:true};}
  if(hint==='pump_amm'&&account.data.length>=261&&account.data.subarray(0,8).equals(disc('Pool'))){
   const p=PUMP_AMM_SDK.decodePool(account);
   const derived=poolPda(p.index,p.creator,p.baseMint,p.quoteMint).toBase58();
   if(derived===poolAddress&&[p.baseMint.toBase58(),p.quoteMint.toBase58()].includes(mint))return {...out,status:'pool_identity_verified',mintBindingVerified:true,decoder:'@pump-fun/pump-swap-sdk@2.1.0',baseMint:p.baseMint.toBase58(),quoteMint:p.quoteMint.toBase58(),vaults:[p.poolBaseTokenAccount.toBase58(),p.poolQuoteTokenAccount.toBase58()]};
  }
  if(hint==='raydium_cpmm'){const p=decodeCpmmPool(account);if(p&&[p.mintA.toBase58(),p.mintB.toBase58()].includes(mint))return {...out,status:'pool_identity_verified',mintBindingVerified:true};}
  if(hint==='raydium_clmm'){const p=verifyClmmPoolIdentity({data:account.data,owner,address:poolAddress,mint});if(p)return {...out,status:'pool_identity_verified',mintBindingVerified:true,poolPdaVerified:true,vaultPdasVerified:true,seedIndex:p.seedIndex,baseMint:p.mintA,quoteMint:p.mintB,vaults:[p.vaultA,p.vaultB]};}
  // Official Orca Whirlpool state: programs/whirlpool/src/state/whirlpool.rs.
  // LEN=8+261+384. Token mints at 101 and 181; config at 8; fee-tier seed at 43.
  if(hint==='orca_whirlpool'&&account.data.length===653&&account.data.subarray(0,8).equals(disc('Whirlpool'))){
   const d=account.data,a=new PublicKey(d.subarray(101,133)),b=new PublicKey(d.subarray(181,213));
   const derived=PublicKey.findProgramAddressSync([Buffer.from('whirlpool'),d.subarray(8,40),a.toBuffer(),b.toBuffer(),d.subarray(43,45)],new PublicKey(ORCA))[0].toBase58();
   if(derived===poolAddress&&[a.toBase58(),b.toBase58()].includes(mint))return {...out,status:'pool_identity_verified',mintBindingVerified:true,baseMint:a.toBase58(),quoteMint:b.toBase58(),vaults:[new PublicKey(d.subarray(133,165)).toBase58(),new PublicKey(d.subarray(213,245)).toBase58()]};
  }
 }catch{}
 return out;
}
