import {PublicKey} from '@solana/web3.js';
import {sharedAccountEvidence} from './sharedAccountEvidence.mjs';
const PUMP='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P';
/** Documented protocol PDA discovery only. Never account identity or creator proof. */
export function pumpCurveCandidate({mint,excludePools=[],accountFacts=[],now=Date.now()}={}){
 try{
  const m=new PublicKey(mint);if(m.toBase58()!==mint||!Array.isArray(excludePools))return null;
  const pool=PublicKey.findProgramAddressSync([new TextEncoder().encode('bonding-curve'),m.toBytes()],new PublicKey(PUMP))[0].toBase58();
  const retained=sharedAccountEvidence({mint,accountFacts,now});
  if(excludePools.includes(pool)||retained.accounts.some(r=>r.pool===pool)||retained.conflicts.length)return null;
  return {mint,pool,protocol:'pump_bonding_curve',source:'documented_mint_bound_protocol_pda_candidate',currentIdentityVerified:false,currentBalanceVerified:false,creatorVerified:false,withdrawalRightsVerified:false};
 }catch{return null;}
}
