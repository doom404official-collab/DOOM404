import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
/** A successful parsed System create-with-seed must bind its claimed address.
 * This is birth evidence only; token initialization and balance proofs remain
 * mandatory at the caller. No mint or actor identities are configured here. */
export function verifiedSeededSystemBirth(ix){
 try{
  const i=ix?.parsed?.info;
  if(ix?.programId!=='11111111111111111111111111111111'||ix.parsed.type!=='createAccountWithSeed'||typeof i.seed!=='string'||Buffer.byteLength(i.seed)>32||!Number.isSafeInteger(i.space)||i.space<165||!Number.isSafeInteger(i.lamports)||i.lamports<=0)return false;
  const owner=new PublicKey(i.owner).toBuffer();
  if(owner.subarray(-21).equals(Buffer.from('ProgramDerivedAddress')))return false;
  return new PublicKey(createHash('sha256').update(Buffer.concat([new PublicKey(i.base).toBuffer(),Buffer.from(i.seed),owner])).digest()).toBase58()===i.newAccount;
 }catch{return false;}
}
