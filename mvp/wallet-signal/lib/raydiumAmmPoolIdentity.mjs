import {PublicKey} from '@solana/web3.js';
import {AMM_V4,liquidityStateV4Layout,getLiquidityAssociatedAuthority,getLiquidityAssociatedId} from '@raydium-io/raydium-sdk-v2';

export const RAYDIUM_AMM_PROGRAM=AMM_V4.toBase58();
export const RAYDIUM_AMM_IDENTITY_DECODER='raydium-amm-v4-associated-pool-vault-identity-sdk-0.2.87-alpha-v1';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',NATIVE='So11111111111111111111111111111111111111112';
const key=x=>typeof x==='string'?x:x?.toBase58?.();
/** Pinned classic associated AMM V4 layout only; this is not an Anchor account.
 * SDK associated addresses bind the exact market-derived pool and vaults.
 * Vault balances omit OpenOrders balances and pending PnL; no depth, LP claim,
 * market-account validation or withdrawal authority is certified here. */
export function verifyRaydiumAmmPoolIdentity({account,address,mint}={}){
 try{
  if(account?.executable!==false||key(account.owner)!==RAYDIUM_AMM_PROGRAM||!Buffer.isBuffer(account.data)||account.data.length!==liquidityStateV4Layout.span)return null;
  const p=liquidityStateV4Layout.decode(account.data),base=p.baseMint.toBase58(),quote=p.quoteMint.toBase58();
  // Official AmmStatus::valid_status accepts initialized variants 1..7. Disabled,
  // withdraw-only and waiting pools retain identity without becoming executable.
  if(p.status.ltn(1)||p.status.gtn(7)||p.nonce.gtn(255)||p.baseDecimal.gtn(255)||p.quoteDecimal.gtn(255)||p.state.gtn(6)||p.resetFlag.gtn(1)||base===quote||![base,quote].includes(mint))return null;
  const associated=name=>getLiquidityAssociatedId({name,programId:AMM_V4,marketId:p.marketId}).toBase58();
  const canonical=getLiquidityAssociatedAuthority({programId:AMM_V4}),nonce=p.nonce.toNumber();
  const authority=PublicKey.createProgramAddressSync([Buffer.from('amm authority'),Buffer.from([nonce])],AMM_V4).toBase58();
  if(nonce!==canonical.nonce||authority!==canonical.publicKey.toBase58()||associated('amm_associated_seed')!==address||associated('coin_vault_associated_seed')!==p.baseVault.toBase58()||associated('pc_vault_associated_seed')!==p.quoteVault.toBase58()||associated('lp_mint_associated_seed')!==p.lpMint.toBase58()||associated('open_order_associated_seed')!==p.openOrders.toBase58()||associated('target_associated_seed')!==p.targetOrders.toBase58())return null;
  return {protocol:'raydium_amm',pool:address,authority,baseMint:base,quoteMint:quote,vaults:[p.baseVault.toBase58(),p.quoteVault.toBase58()],mintPrograms:[TOKEN,TOKEN],mintDecimals:[p.baseDecimal.toNumber(),p.quoteDecimal.toNumber()],poolStatus:p.status.toNumber(),authorityNonce:nonce,market:p.marketId.toBase58(),decoder:RAYDIUM_AMM_IDENTITY_DECODER,poolPdaVerified:true,vaultPdasVerified:true,marketAccountVerified:false,withdrawalRightsVerified:false,balanceScope:'Current SPL vault token balances only; OpenOrders, pending PnL, executable reserves, LP custody and withdrawal rights remain unassessed.'};
 }catch{return null;}
}
/** Exact classic SPL mint state in the same bank as the pool and vaults. Native
 * SOL mint supply does not measure the sum of wrapped SOL account balances. */
export function raydiumAmmMintObservations(identity,accounts){
 try{
  if(identity?.protocol!=='raydium_amm'||accounts?.length!==2)return null;
  return accounts.map((a,i)=>{
   if(a?.executable!==false||key(a.owner)!==TOKEN||!Buffer.isBuffer(a.data)||a.data.length!==82||a.data.readUInt32LE(0)>1||a.data.readUInt32LE(46)>1||a.data[45]!==1||a.data[44]!==identity.mintDecimals[i])throw Error('UNSUPPORTED_AMM_MINT');
   const mint=i===0?identity.baseMint:identity.quoteMint;
   return {mint,owningProgram:TOKEN,supplyRaw:a.data.readBigUInt64LE(36).toString(),decimals:a.data[44],initialized:true,supplyScope:mint===NATIVE?'Native mint supply is not a wrapped SOL balance denominator.':'Current raw SPL mint supply from the atomic account observation.'};
  });
 }catch{return null;}
}
