import {PublicKey} from '@solana/web3.js';
const key=x=>{try{return typeof x==='string'&&new PublicKey(x).toBase58()===x;}catch{return false;}};
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const tokenPrograms=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
export const POOL_ACCOUNT_DECODERS=Object.freeze(Object.fromEntries([['pump_amm','@pump-fun/pump-swap-sdk@2.1.0'],['raydium_cpmm','@raydium-io/raydium-sdk-v2@0.2.87-alpha'],['raydium_clmm','raydium-clmm-pool-vault-identity-v1'],['orca_whirlpool','orca-whirlpool-pool-vault-identity-v1'],['raydium_launchlab','raydium-launchlab-pool-vault-identity-sdk-0.2.87-alpha-v1']]));
export function validPoolAccountFact(r,{mint,now=Date.now()}={}){
 if(typeof r?.protocol!=='string'||!Object.hasOwn(POOL_ACCOUNT_DECODERS,r.protocol)||typeof r.decoderVersion!=='string'||r.decoderVersion.length===0)return false;
 const at=Date.parse(r?.observedAt);
 return r?.version===1&&r.network==='solana-mainnet'&&r.mint===mint&&key(mint)&&key(r.tokenAccount)&&key(r.authority)&&key(r.pool)&&tokenPrograms.has(r.owningProgram)&&uint(r.rawBalance)&&r.economicRole==='liquidity_pool_vault'&&r.verificationStatus==='verified_atomic_pool_vault_binding'&&r.commitment==='finalized'&&r.decoderVersion===POOL_ACCOUNT_DECODERS[r.protocol]&&Number.isSafeInteger(r.slot)&&r.slot>=0&&Number.isFinite(at)&&at<=now&&now-at<60000&&/^[a-f0-9]{64}$/.test(r.evidenceHash||'')&&/^[a-f0-9]{64}$/.test(r.accountDataHash||'')&&['alchemy','helius','configured_rpc'].includes(r.evidenceSource)&&Array.isArray(r.controlLimitations)&&r.beneficialOwnershipVerified===false&&r.withdrawalConditions===null&&r.releaseConditions===null;
}
