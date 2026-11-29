import {PublicKey} from '@solana/web3.js';
import bs58 from 'bs58';
/** Official SDK IDL, not a deployed-bytecode equivalence claim. Only V2 direct
 * create/claim with no transfer-hook remaining accounts is supported. */
export const JUPITER_LOCK_SOURCE=Object.freeze({repository:'jup-ag/lock-sdk',commit:'e8a407a08cdc8ba276150ce665e67b599bfa947e',path:'src/locker/idl.ts',idlVersion:'0.4.0'});
export const JUPITER_LOCK_PROGRAM='LocpQgucEQHbqNABEYvBvwoxCPsSbG91A1QaQhQQqjn';
const SYSTEM='11111111111111111111111111111111',ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',MEMO='MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',COMPUTE='ComputeBudget111111111111111111111111111111';
const TOKENS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const uint=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x)&&BigInt(x)<=18446744073709551615n;
const bytes=x=>Buffer.from(bs58.decode(x));
const pda=(seeds,program=JUPITER_LOCK_PROGRAM)=>PublicKey.findProgramAddressSync(seeds.map(s=>typeof s==='string'?Buffer.from(s):new PublicKey(s.key).toBuffer()),new PublicKey(program))[0].toBase58();
const ata=(owner,mint,program)=>pda([{key:owner},{key:program},{key:mint}],ATA);
const eventAuthority=pda(['__event_authority']);
function schedule(b){const names=['vestingStartTime','cliffTime','frequency','cliffUnlockAmount','amountPerPeriod','numberOfPeriod'];const s=Object.fromEntries(names.map((n,j)=>[n,b.readBigUInt64LE(8+j*8).toString()]));return {...s,updateRecipientMode:b[56],cancelMode:b[57]};}
function emptyRemaining(b,offset){return b.length===offset+1&&b[offset]===0||b.length===offset+5&&b[offset]===1&&b.readUInt32LE(offset+1)===0;}
/** Receipt-local strict proof. No historical funding amount is asserted to be
 * currently locked, and escrow creator is not beneficial recipient ownership. */
export function verifyJupiterLockCreatorMovements({mint,creator,transaction:tx}={}){
 const fail=reason=>({verified:false,reason,events:[]});
 try{
  if(!['legacy',0,1].includes(tx?.version)||tx.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<=0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0)return fail('invalid_transaction');
  const m=tx.transaction.message,keys=m.accountKeys.map(k=>typeof k==='string'?k:k.pubkey),signature=tx.transaction.signatures[0],outer=m.instructions,groups=tx.meta.innerInstructions;
  if(!/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(signature)||!Array.isArray(groups)||new Set(groups.map(g=>g.index)).size!==groups.length||groups.some(g=>!Number.isSafeInteger(g.index)||g.index<0||g.index>=outer.length||!Array.isArray(g.instructions)))return fail('invalid_instruction_identity');
  const signer=k=>m.accountKeys.some(x=>x.pubkey===k&&x.signer===true);
  const candidates=outer.map((ix,index)=>({ix,index})).filter(({ix})=>ix.programId===JUPITER_LOCK_PROGRAM&&['b59b68b7b680232f','e5572ea2159de772'].includes(bytes(ix.data).subarray(0,8).toString('hex')));
  if(candidates.length!==1)return fail('unsupported_lock_context');
  const {ix,index}=candidates[0],b=bytes(ix.data),a=ix.accounts,deposit=b.subarray(0,8).toString('hex')==='b59b68b7b680232f';
  if(!Array.isArray(a)||a.length!==(deposit?11:9)||!emptyRemaining(b,deposit?58:16))return fail('unsupported_instruction_layout');
  const escrow=a[deposit?1:0],tokenMint=a[deposit?2:1],escrowToken=a[deposit?3:2],actor=a[deposit?4:3],userToken=a[deposit?5:4],program=a[deposit?7:6];
  if(tokenMint!==mint||actor!==creator||!signer(actor)||!TOKENS.has(program)||a[deposit?9:7]!==eventAuthority||a[deposit?10:8]!==JUPITER_LOCK_PROGRAM||escrowToken!==ata(escrow,mint,program)||deposit&&(a[8]!==SYSTEM||!signer(a[0])||escrow!==pda(['escrow',{key:a[0]}]))||!deposit&&a[5]!==MEMO)return fail('role_or_pda_mismatch');
  for(const [j,o]of outer.entries())if(o.programId===ATA){const z=o.parsed?.info;if(j>=index||!['create','createIdempotent'].includes(o.parsed?.type)||z?.mint!==mint||z.source!==creator||!(deposit&&z.wallet===escrow&&z.account===escrowToken||z.wallet===creator&&z.account===userToken&&userToken===ata(creator,mint,program))||z.tokenProgram!==program||z.systemProgram!==SYSTEM)return fail('unsupported_ata_context');}
  const supportedOuter=new Set([SYSTEM,ATA,COMPUTE,JUPITER_LOCK_PROGRAM]);
  if(outer.some(o=>!supportedOuter.has(o.programId)))return fail('unsupported_outer_program');
  // Other Lock instructions may only attach metadata. They cannot hide a second
  // claim, cancellation, recipient update or token movement in the same receipt.
  for(const [j,o]of outer.entries())if(j!==index&&o.programId===JUPITER_LOCK_PROGRAM){const d=bytes(o.data),z=o.accounts;
   if(!deposit||d.subarray(0,8).toString('hex')!=='5d4e2167ad7d4600'||z?.length!==5||z[0]!==escrow||z[1]!==creator||!signer(z[1])||!signer(z[3])||z[2]!==pda(['escrow_metadata',{key:escrow}])||z[4]!==SYSTEM)return fail('unsupported_other_lock_instruction');
   let at=8;for(let n=0;n<4;n++){if(at+4>d.length)return fail('invalid_metadata_arguments');const length=d.readUInt32LE(at);at+=4;if(length>d.length-at)return fail('invalid_metadata_arguments');at+=length;}if(at!==d.length)return fail('invalid_metadata_arguments');
   const group=groups.find(g=>g.index===j)?.instructions;if(group?.length!==1||group[0].programId!==SYSTEM||group[0].parsed?.type!=='createAccount'||group[0].parsed.info.newAccount!==z[2]||group[0].parsed.info.source!==z[3]||group[0].parsed.info.owner!==JUPITER_LOCK_PROGRAM)return fail('metadata_birth_mismatch');
  }
  const ins=groups.find(g=>g.index===index)?.instructions;if(!ins||ins.length!==(deposit?3:2)||ins.some(z=>z.stackHeight!==2))return fail('unsupported_cpi_layout');
  const move=ins[deposit?1:0],i=move.parsed?.info,ev=ins[deposit?2:1],e=bytes(ev.data);
  if(move.programId!==program||move.parsed?.type!=='transferChecked'||i?.mint!==mint||i.source!==(deposit?userToken:escrowToken)||i.destination!==(deposit?escrowToken:userToken)||i.authority!==(deposit?creator:escrow)||!uint(i.tokenAmount?.amount)||BigInt(i.tokenAmount.amount)===0n||!Number.isInteger(i.tokenAmount.decimals)||i.tokenAmount.decimals<0||i.tokenAmount.decimals>255)return fail('transfer_binding_mismatch');
  if(ev.programId!==JUPITER_LOCK_PROGRAM||ev.accounts?.length!==1||ev.accounts[0]!==eventAuthority||e.subarray(0,8).toString('hex')!=='e445a52e51cb9a1d')return fail('self_cpi_event_binding_mismatch');
  let historicalSchedule=null;
  if(deposit){
   historicalSchedule=schedule(b);const s=historicalSchedule,total=BigInt(s.cliffUnlockAmount)+BigInt(s.amountPerPeriod)*BigInt(s.numberOfPeriod);
   if(s.updateRecipientMode>3||s.cancelMode>3||BigInt(s.frequency)===0n||BigInt(s.cliffTime)<BigInt(s.vestingStartTime)||total>18446744073709551615n||total!==BigInt(i.tokenAmount.amount))return fail('invalid_schedule');
   if(e.length!==130||e.subarray(8,16).toString('hex')!=='f8de593daad08375'||!e.subarray(16,66).equals(b.subarray(8,58))||new PublicKey(e.subarray(66,98)).toBase58()!==a[6]||new PublicKey(e.subarray(98,130)).toBase58()!==escrow)return fail('creation_event_mismatch');
   const birth=ins[0];if(birth.programId!==SYSTEM||birth.parsed?.type!=='createAccount'||birth.parsed.info.newAccount!==escrow||birth.parsed.info.source!==creator||birth.parsed.info.owner!==JUPITER_LOCK_PROGRAM||birth.parsed.info.space!==296)return fail('escrow_birth_mismatch');
  }else if(e.length!==64||e.subarray(8,16).toString('hex')!=='ab9001bd78c8260b'||e.readBigUInt64LE(16)!==BigInt(i.tokenAmount.amount)||e.readBigUInt64LE(24)!==BigInt(tx.blockTime)||new PublicKey(e.subarray(32,64)).toBase58()!==escrow||BigInt(i.tokenAmount.amount)>b.readBigUInt64LE(8))return fail('claim_event_mismatch');
  const row=(name,address)=>{const xs=tx.meta[name]?.filter(r=>keys[r.accountIndex]===address);if(xs?.length!==1)return null;const r=xs[0];return r.mint===mint&&r.programId===program&&r.uiTokenAmount?.decimals===i.tokenAmount.decimals&&uint(r.uiTokenAmount.amount)?r:null;};
  const upre=row('preTokenBalances',userToken),upost=row('postTokenBalances',userToken),epre=row('preTokenBalances',escrowToken),epost=row('postTokenBalances',escrowToken),amount=BigInt(i.tokenAmount.amount);
  if(!upre||!upost||!epost||upre.owner!==creator||upost.owner!==creator||epost.owner!==escrow||epre&&epre.owner!==escrow)return fail('account_owner_mismatch');
  if(!epre){const init=groups.filter(g=>g.index<index).flatMap(g=>g.instructions).filter(z=>z.programId===program&&z.parsed?.type==='initializeAccount3'&&z.parsed.info.account===escrowToken&&z.parsed.info.owner===escrow&&z.parsed.info.mint===mint);if(!deposit||init.length!==1||tx.meta.preTokenBalances.some(r=>keys[r.accountIndex]===escrowToken))return fail('escrow_token_birth_unverified');}
  const userDelta=BigInt(upost.uiTokenAmount.amount)-BigInt(upre.uiTokenAmount.amount),escrowDelta=BigInt(epost.uiTokenAmount.amount)-BigInt(epre?.uiTokenAmount.amount||'0');
  if(userDelta!==(deposit?-amount:amount)||escrowDelta!==-userDelta)return fail('account_delta_mismatch');
  const own=name=>tx.meta[name].filter(r=>r.mint===mint&&r.owner===creator);if([...own('preTokenBalances'),...own('postTokenBalances')].some(r=>r.programId!==program||!uint(r.uiTokenAmount?.amount)||r.uiTokenAmount.decimals!==i.tokenAmount.decimals))return fail('ambiguous_creator_balances');
  const sum=name=>own(name).reduce((n,r)=>n+BigInt(r.uiTokenAmount.amount),0n);if(sum('postTokenBalances')-sum('preTokenBalances')!==userDelta)return fail('creator_delta_mismatch');
  // Only the single target movement is allowed anywhere in this transaction.
  const all=outer.flatMap((o,j)=>[o,...(groups.find(g=>g.index===j)?.instructions||[])]);
  const allowedTokenTypes=new Set(['transferChecked','initializeAccount3','initializeImmutableOwner','getAccountDataSize']);
  if(all.some(o=>TOKENS.has(o.programId)&&(o.programId!==program||!allowedTokenTypes.has(o.parsed?.type)))||groups.flatMap(g=>g.instructions).some(o=>![SYSTEM,program,JUPITER_LOCK_PROGRAM].includes(o.programId)))return fail('unsupported_cpi_program_or_instruction');
  if(all.filter(o=>TOKENS.has(o.programId)&&['transfer','transferChecked','mintTo','mintToChecked','burn','burnChecked'].includes(o.parsed?.type)).length!==1)return fail('ambiguous_token_movements');
  const event={signature,instructionIndex:index,innerInstructionIndex:deposit?1:0,mint,creator,type:deposit?'ESCROW_DEPOSIT':'ESCROW_WITHDRAWAL',timestamp:tx.blockTime,slot:tx.slot,amountRaw:i.tokenAmount.amount,independentlyVerified:true,instructionVerified:true,escrowInstructionVerified:true,protocol:'JupiterLock',decoderVersion:'jupiter-lock-v2-escrow-boundary-v1',escrow,escrowTokenAccount:escrowToken,sourceTokenAccount:i.source,destinationTokenAccount:i.destination,tokenProgram:program,decimals:i.tokenAmount.decimals,...(deposit?{escrowBase:a[0],escrowRecipientAtCreation:a[6],historicalSchedule}:{})};
  return {verified:true,events:[event],source:JUPITER_LOCK_SOURCE,currentStateVerified:false,programUpgradeAuthorityVerified:false,beneficialOwnershipEstablished:false};
 }catch{return fail('malformed_transaction');}
}

/** Only service-owned verified events are supplied by the worker. Historical
 * flows are deduplicated by instruction and grouped by canonical escrow, never
 * added to current exposure. An old deposit plus its claim is one allocation. */
export function projectJupiterLockHistoricalAllocations({mint,creator,events=[]}={}){
 const byId=new Map(),conflicts=new Set();
 for(const e of events){if(e?.mint!==mint||e.creator!==creator||e.protocol!=='JupiterLock'||e.decoderVersion!=='jupiter-lock-v2-escrow-boundary-v1'||e.escrowInstructionVerified!==true||e.independentlyVerified!==true||e.instructionVerified!==true||!['ESCROW_DEPOSIT','ESCROW_WITHDRAWAL'].includes(e.type)||!uint(e.amountRaw))continue;const id=e.signature+':'+e.instructionIndex+':'+e.innerInstructionIndex,old=byId.get(id);if(old&&(old.amountRaw!==e.amountRaw||old.type!==e.type||old.escrow!==e.escrow)){conflicts.add(id);byId.delete(id);}else if(!conflicts.has(id))byId.set(id,e);}
 const grouped=new Map();for(const e of byId.values()){let row=grouped.get(e.escrow);if(!row){row={version:1,mint,creator,protocol:'JupiterLock',escrow:e.escrow,tokenAccount:e.escrowTokenAccount,tokenProgram:e.tokenProgram,decimals:e.decimals,historicalDepositedRaw:'0',observedWithdrawnRaw:'0',creationProofs:[],withdrawalProofs:[],currentBalanceRaw:null,remainingBalanceVerified:false,currentStateVerified:false,programUpgradeAuthorityVerified:false,beneficialOwnershipEstablished:false,historyComplete:false,source:JUPITER_LOCK_SOURCE,limitations:['Creation schedule and observed movements are historical evidence; current escrow state, remaining balance and program upgrade authority remain unverified.']};grouped.set(e.escrow,row);}const k=e.type==='ESCROW_DEPOSIT'?'historicalDepositedRaw':'observedWithdrawnRaw';row[k]=(BigInt(row[k])+BigInt(e.amountRaw)).toString();const proof={signature:e.signature,instructionIndex:e.instructionIndex,innerInstructionIndex:e.innerInstructionIndex,slot:e.slot,timestamp:e.timestamp,amountRaw:e.amountRaw};if(e.type==='ESCROW_DEPOSIT')row.creationProofs.push({...proof,base:e.escrowBase,recipientAtCreation:e.escrowRecipientAtCreation,schedule:e.historicalSchedule});else row.withdrawalProofs.push(proof);}
 return [...grouped.values()];
}
