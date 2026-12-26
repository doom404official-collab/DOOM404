const PROGRAMS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const WSOL='So11111111111111111111111111111111111111112',SYSTEM='11111111111111111111111111111111';
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Terminal closure of an already observed non-native token account. Rent is
 * native-account housekeeping, never token-sale consideration. Account birth,
 * recreation, authority changes and unknown mutations remain unsupported here. */
export function verifiedTargetTokenAccountRentRefund({tx,flat,keys,entry,targetMint,tokenProgram,actor,identity,custody}={}){
 try{
  const ix=entry.ix,p=ix.parsed?.info,a=p?.account,index=keys.indexOf(a),position=flat.indexOf(entry);
  // A duplicate of the direct signing owner in the extra signer position
  // is parsed as multisigOwner. Never admit distinct or additional signers.
  const singleOwner=p?.owner===actor&&!Object.hasOwn(p,'multisigOwner')&&!Object.hasOwn(p,'signers');
  const repeatedOwner=p&& !Object.hasOwn(p,'owner')&&p.multisigOwner===actor&&Array.isArray(p.signers)&&p.signers.length===1&&p.signers[0]===actor;
  if(!PROGRAMS.has(tokenProgram)||ix.programId!==tokenProgram||ix.parsed?.type!=='closeAccount'||!(singleOwner||repeatedOwner)||p.destination!==actor||!targetMint||targetMint===WSOL||index<0||keys.lastIndexOf(a)!==index||position<0||!tx.transaction.message.accountKeys.some(k=>k.pubkey===actor&&k.signer===true))return null;
  const id=identity(a),pre=tx.meta.preTokenBalances.filter(b=>b.accountIndex===index),post=tx.meta.postTokenBalances.filter(b=>b.accountIndex===index);
  if(id?.owner!==actor||id.mint!==targetMint||id.programId!==tokenProgram||pre.length!==1||post.length||pre[0].owner!==actor||pre[0].mint!==targetMint||pre[0].programId!==tokenProgram||!uint(pre[0].uiTokenAmount?.amount)||!Number.isSafeInteger(tx.meta.preBalances[index])||tx.meta.preBalances[index]<0||tx.meta.postBalances[index]!==0||custody?.verified!==true||custody.mint!==targetMint||custody.actor!==actor)return null;
  const touches=i=>{const z=i.parsed?.info;return (i.accounts||[]).includes(a)||z&&['account','source','destination','newAccount'].some(k=>z[k]===a);};
  if(flat.slice(position+1).some(t=>touches(t.ix))||flat.filter(t=>PROGRAMS.has(t.ix.programId)&&t.ix.parsed?.type==='closeAccount'&&t.ix.parsed.info.account===a).length!==1)return null;
  let tokens=BigInt(pre[0].uiTokenAmount.amount),lamports=BigInt(tx.meta.preBalances[index]);
  for(const t of flat.slice(0,position)){
   const i=t.ix,z=i.parsed?.info,type=i.parsed?.type;if(!touches(i))continue;
   if(i.programId===SYSTEM){if(type!=='transfer'||!Number.isSafeInteger(z.lamports)||z.lamports<0)return null;lamports+=(z.destination===a?1n:0n)*BigInt(z.lamports)-(z.source===a?1n:0n)*BigInt(z.lamports);continue;}
   if(!PROGRAMS.has(i.programId))continue; // The complete actor lamport equation still rejects unknown native credits.
   if(i.programId!==tokenProgram||!z)return null;
   if(['approve','approveChecked','revoke'].includes(type))continue;
   if(!['transfer','transferChecked','mintTo','mintToChecked','burn','burnChecked'].includes(type))return null;
   const source=z.source||(!type.startsWith('mintTo')?z.account:null),destination=z.destination||(type.startsWith('mintTo')?z.account:null),amount=z.tokenAmount?.amount??z.amount;
   if(!uint(amount)||z.mint!==undefined&&z.mint!==targetMint||z.tokenAmount&&z.tokenAmount.decimals!==pre[0].uiTokenAmount.decimals)return null;
   if(type.startsWith('transfer'))for(const address of [source,destination]){const other=identity(address);if(other?.mint!==targetMint||other.programId!==tokenProgram)return null;}
   tokens+=(destination===a?1n:0n)*BigInt(amount)-(source===a?1n:0n)*BigInt(amount);if(tokens<0n)return null;
  }
  if(tokens!==0n||lamports<0n)return null;
  return {account:a,mint:targetMint,authority:actor,tokenProgram,lamportsRaw:lamports.toString(),verification:'terminal_canonical_token_close_and_exact_zero_token_balance',economicConsideration:false};
 }catch{return null;}
}
