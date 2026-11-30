const TOKEN_PROGRAMS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
/** Normalize physical token instructions independently of their economic class.
 * A balanced ledger is necessary, never sufficient, for calling a leg a sale.
 * Unknown instructions, mutable ownership and account recreation fail closed. */
export function reconcileTokenCustodyMovements({mint,actor,transaction:tx,identity}={}){
 try{
  if(tx?.meta?.err!==null||typeof identity!=='function')throw Error('invalid_custody_context');
  const keys=tx.transaction.message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey),groups=tx.meta.innerInstructions;
  if(new Set(keys).size!==keys.length||!Array.isArray(groups)||new Set(groups.map(g=>g.index)).size!==groups.length)throw Error('ambiguous_custody_context');
  const flat=[];tx.transaction.message.instructions.forEach((ix,outer)=>{flat.push({ix,outer,inner:null});(groups.find(g=>g.index===outer)?.instructions||[]).forEach((ix,inner)=>flat.push({ix,outer,inner}));});
  const accounts=new Set();let opening=0n,closing=0n;
  for(const name of ['preTokenBalances','postTokenBalances']){
   const seen=new Set();for(const b of tx.meta[name]){
    if(!Number.isInteger(b.accountIndex)||!keys[b.accountIndex]||seen.has(b.accountIndex))throw Error('duplicate_or_invalid_balance_index');seen.add(b.accountIndex);
    if(b.mint!==mint||b.owner!==actor)continue;
    if(!TOKEN_PROGRAMS.has(b.programId)||!uint(b.uiTokenAmount?.amount))throw Error('invalid_custody_balance');
    const address=keys[b.accountIndex],i=identity(address);if(!i||i.mint!==mint||i.owner!==actor||i.programId!==b.programId)throw Error('custody_identity_conflict');
    accounts.add(address);if(name==='preTokenBalances')opening+=BigInt(b.uiTokenAmount.amount);else closing+=BigInt(b.uiTokenAmount.amount);
   }
  }
  const movements=[];let flow=0n;
  for(const t of flat){
   const {ix}=t;if(!TOKEN_PROGRAMS.has(ix.programId))continue;
   const p=ix.parsed?.info,type=ix.parsed?.type;
   if(!p){if((ix.accounts||[]).some(a=>accounts.has(a)))throw Error('unparsed_custody_instruction');continue;}
   const source=p.source||(!['mintTo','mintToChecked'].includes(type)?p.account:null),destination=p.destination||(['mintTo','mintToChecked'].includes(type)?p.account:null);
   const s=source?identity(source):null,d=destination?identity(destination):null;
   const from=s?.mint===mint&&s.owner===actor,to=d?.mint===mint&&d.owner===actor;
   if(!from&&!to)continue;
   if(['initializeAccount','initializeAccount2','initializeAccount3'].includes(type)){
    if(flat.filter(t=>TOKEN_PROGRAMS.has(t.ix.programId)&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(t.ix.parsed?.type)&&t.ix.parsed.info?.account===p.account).length!==1)throw Error('recreated_custody_account');continue;
   }
   if(['closeAccount','initializeImmutableOwner'].includes(type))continue;
   if(['approve','approveChecked','revoke'].includes(type))continue;
   if(!['transfer','transferChecked','mintTo','mintToChecked','burn','burnChecked'].includes(type))throw Error('unsupported_custody_mutation');
   if(type.startsWith('transfer')&&(!s||!d||s.mint!==mint||d.mint!==mint||s.programId!==ix.programId||d.programId!==ix.programId))throw Error('movement_identity_unverified');
   if(p.mint!==undefined&&p.mint!==mint)throw Error('movement_mint_mismatch');
   const amount=p.tokenAmount?.amount??p.amount;if(!uint(amount)||p.tokenAmount&&p.tokenAmount.decimals!==(from?s:d).uiTokenAmount.decimals)throw Error('invalid_custody_amount');
   const signed=(to?1n:0n)-(from?1n:0n),n=BigInt(amount);flow+=signed*n;
   movements.push({instructionIndex:t.outer,innerInstructionIndex:t.inner,kind:type,source:source||null,destination:destination||null,amountRaw:amount,custodyDeltaRaw:(signed*n).toString(),authority:p.authority||p.mintAuthority||null,tokenProgram:ix.programId});
  }
  if(closing-opening!==flow)throw Error('custody_movements_do_not_reconcile');
  return {verified:true,version:1,decoderVersion:'exact-token-custody-movements-v1',mint,actor,openingRaw:opening.toString(),closingRaw:closing.toString(),netRaw:flow.toString(),movements,economicClassificationComplete:false};
 }catch(e){return {verified:false,reason:e.message||'custody_normalization_failed'};}
}
