import {PublicKey} from '@solana/web3.js';
const definitions=[
 ['raydium_cpmm','CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C','vault_and_lp_mint_auth_seed'],
 ['raydium_launchlab','LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj','vault_auth_seed'],
 ['meteora_dbc','dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN','pool_authority']
];
const authorities=new Map(definitions.map(([protocol,programId,seed])=>[PublicKey.findProgramAddressSync([new TextEncoder().encode(seed)],new PublicKey(programId))[0].toBase58(),{protocol,programId,seed}]));
/** An exact canonical signing PDA is a role fact, never a vault exclusion,
 * an economic creator identity, beneficial ownership or redemption proof. */
export function knownProtocolAuthority(authority){
 const p=authorities.get(authority);return p?{kind:'protocol_signing_authority',protocol:p.protocol,programId:p.programId,authority,controlVerified:true,poolBindingVerified:false,classificationBasis:'pinned_'+p.protocol+'_global_vault_authority_pda',releaseConditionsVerified:false,beneficialOwnershipVerified:false,scope:'Canonical program signing authority only. Account-specific mint/pool/vault binding and all release or redemption conditions require separate evidence.'}:null;
}
