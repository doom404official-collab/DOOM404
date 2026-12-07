// Pure shared selectors. Preserve the existing precedence and raw-string
// inequality used by the actual transports; this module performs no network IO.
export function investigationProviderEndpoints(env=process.env){
 const primary=env.ALCHEMY_RPC_URL||env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL||env.SOLANA_RPC_URL||env.HELIUS_RPC_URL;
 const secondary=env.HELIUS_RPC_URL&&env.HELIUS_RPC_URL!==primary?env.HELIUS_RPC_URL:null;
 return {primary,secondary};
}
export function reliableConnectionDefaults(env=process.env){
 return {primary:env.SOLANA_RPC_URL||env.ALCHEMY_RPC_URL||env.HELIUS_RPC_URL||'https://api.mainnet-beta.solana.com',fallbacks:env.SOLANA_RPC_FALLBACK_URLS||env.ALCHEMY_RPC_URL||env.ALCHEMY_SOLANA_ARCHIVE_RPC_URL||''};
}
export function reliableConnectionEndpoints(primary,fallbacks){
 return [...new Set([primary,...fallbacks.split(',').map(x=>x.trim())].filter(Boolean))];
}
