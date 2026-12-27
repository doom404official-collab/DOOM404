import {PublicKey} from '@solana/web3.js';
import {getPdaPoolAuthority,getPdaVault} from '@raydium-io/raydium-sdk-v2';
import {decodeCpmmPool,RAYDIUM_CPMM_PROGRAM} from './raydiumCpmmAssessmentV2.mjs';
import {identifyCurrentPool} from './currentPoolIdentity.mjs';
import {inspectTokenVault} from './liquidityVaultEvidence.mjs';
import {verifiedPoolAccountFacts} from './verifiedPoolAccountFacts.mjs';
import {verifyLaunchLabMintBindings,LAUNCHLAB_POOL_DECODER,LAUNCHLAB_PROGRAM} from './launchLabPoolIdentity.mjs';
import {DBC_POOL_PROGRAM,DBC_POOL_DECODER,verifyDbcMintBindings,validDbcVaultLayout} from './dbcPoolIdentity.mjs';
import {RAYDIUM_AMM_PROGRAM,RAYDIUM_AMM_IDENTITY_DECODER,raydiumAmmMintObservations} from './raydiumAmmPoolIdentity.mjs';
/** Identity does not depend on quote support or on LP redemption verification.
 * All three accounts must come from the same finalized bank observation. */
export function verifyAtomicPoolVaultIdentity(raw,mint){
 try{
  if(raw?.schemaVersion!==1||raw.network!=='solana-mainnet'||raw.commitment!=='finalized'||!Number.isSafeInteger(raw.response?.context?.slot)||!Number.isFinite(Date.parse(raw.observedAt))||raw.addresses?.length<3||raw.response.value?.length!==raw.addresses.length||new Set(raw.addresses).size!==raw.addresses.length)return null;
  const accounts=raw.response.value.slice(0,raw.response.value[0]?.owner===DBC_POOL_PROGRAM?6:[LAUNCHLAB_PROGRAM,RAYDIUM_AMM_PROGRAM].includes(raw.response.value[0]?.owner)?5:3).map(a=>{if(!a||a.executable!==false||a.data?.[1]!=='base64')throw Error();const data=Buffer.from(a.data[0],'base64');if(data.length!==a.space||data.toString('base64')!==a.data[0])throw Error();return {...a,data,owner:new PublicKey(a.owner)};});
  const pool=raw.addresses[0],identity=identifyCurrentPool(accounts[0],mint,pool,{configAccount:accounts[5],configAddress:raw.addresses[5]});if(identity.status!=='pool_identity_verified')return null;
  let mints,vaults,authority,decoderVersion,mintObservations;
  if(identity.protocol==='raydium_cpmm'){
   const p=decodeCpmmPool(accounts[0]),program=new PublicKey(RAYDIUM_CPMM_PROGRAM);mints=[p.mintA.toBase58(),p.mintB.toBase58()];vaults=[p.vaultA.toBase58(),p.vaultB.toBase58()];authority=getPdaPoolAuthority(program).publicKey.toBase58();decoderVersion='@raydium-io/raydium-sdk-v2@0.2.87-alpha';
   if(accounts[1].owner.toBase58()!==p.mintProgramA.toBase58()||accounts[2].owner.toBase58()!==p.mintProgramB.toBase58())return null;
   for(let i=0;i<2;i++)if(getPdaVault(program,new PublicKey(pool),new PublicKey(mints[i])).publicKey.toBase58()!==vaults[i])return null;
  }else if(identity.protocol==='meteora_dlmm'){
   if(raw.addresses.length!==3||accounts.slice(1).some(a=>a.data.length!==165||a.owner.toBase58()!=='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'))return null;
   mints=[identity.baseMint,identity.quoteMint];vaults=identity.vaults;authority=pool;decoderVersion='meteora-dlmm-v2-pool-vault-identity-sdk-2.0.1-v1';
  }else if(identity.protocol==='meteora_dbc'){
   mints=[identity.baseMint,identity.quoteMint];vaults=identity.vaults;authority=identity.authority;decoderVersion=DBC_POOL_DECODER;
   if(raw.addresses.length!==6||raw.response.context.slot<0||raw.addresses[3]!==mints[0]||raw.addresses[4]!==mints[1]||raw.addresses[5]!==identity.config||!verifyDbcMintBindings(identity,accounts.slice(3,5)))return null;
   for(let i=0;i<2;i++)if(!validDbcVaultLayout(accounts[i+1],mints[i],identity.mintPrograms[i]))return null;
  }else if(identity.protocol==='raydium_launchlab'){
   mints=[identity.baseMint,identity.quoteMint];vaults=identity.vaults;authority=identity.authority;decoderVersion=LAUNCHLAB_POOL_DECODER;
   if(raw.addresses.length!==5||raw.addresses[3]!==mints[0]||raw.addresses[4]!==mints[1]||!verifyLaunchLabMintBindings(identity,accounts.slice(3)))return null;
   for(let i=0;i<2;i++)if(accounts[i+1].owner.toBase58()!==identity.mintPrograms[i])return null;
  }else if(identity.protocol==='raydium_amm'){
   mints=[identity.baseMint,identity.quoteMint];vaults=identity.vaults;authority=identity.authority;decoderVersion=RAYDIUM_AMM_IDENTITY_DECODER;
   if(raw.addresses.length!==5||raw.addresses[3]!==mints[0]||raw.addresses[4]!==mints[1])return null;
   mintObservations=raydiumAmmMintObservations(identity,accounts.slice(3));if(!mintObservations)return null;
   for(let i=0;i<2;i++){const a=accounts[i+1],d=a.data;if(a.owner.toBase58()!==identity.mintPrograms[i]||d.length!==165||d.readUInt32LE(72)>1||d.readUInt32LE(109)>1||d.readUInt32LE(129)>1||(d.readUInt32LE(109)===1)!==(mints[i]==='So11111111111111111111111111111111111111112'))return null;}
  }else if(['pump_amm','raydium_clmm','orca_whirlpool'].includes(identity.protocol)){
   mints=[identity.baseMint,identity.quoteMint];vaults=identity.vaults;authority=pool;decoderVersion=identity.protocol==='pump_amm'?'@pump-fun/pump-swap-sdk@2.1.0':identity.protocol==='raydium_clmm'?'raydium-clmm-pool-vault-identity-v1':'orca-whirlpool-pool-vault-identity-v1';
  }else return null;
  if(!mints?.includes(mint)||vaults?.length!==2||raw.addresses[1]!==vaults[0]||raw.addresses[2]!==vaults[1])return null;
  for(let i=0;i<2;i++){const v=inspectTokenVault(accounts[i+1],mints[i]);if(!v.verified||v.authority!==authority)return null;if(identity.protocol==='meteora_dbc'&&!identity.nativeMints[i]&&BigInt(v.rawAmount)>accounts[i+3].data.readBigUInt64LE(36))return null;}
  const accountEvidence=verifiedPoolAccountFacts(raw,{protocol:identity.protocol,decoderVersion,pool});
  if(identity.protocol==='raydium_amm')for(const fact of accountEvidence)fact.controlLimitations.push(identity.balanceScope);
  return {version:1,mint,pool,protocol:identity.protocol,slot:raw.response.context.slot,observedAt:raw.observedAt,accountEvidence,executableDepthVerified:false,withdrawalRightsVerified:false,...(mintObservations?{mintObservations:mintObservations.map(m=>({...m,slot:raw.response.context.slot,observedAt:raw.observedAt})),marketAccountVerified:false}:{} )};
 }catch{return null;}
}
