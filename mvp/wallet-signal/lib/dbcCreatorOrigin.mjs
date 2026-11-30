import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {decodeInstructionBytes} from './liquidityInstructionBytes.mjs';
export const DBC_PROGRAM_ID='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',TOKEN2022='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',SYSTEM='11111111111111111111111111111111',METADATA='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s';
const INIT=Buffer.from('8c55d7b06636684f','hex'),EVENT=Buffer.concat([Buffer.from('e445a52e51cb9a1d','hex'),createHash('sha256').update('event:EvtInitializePool').digest().subarray(0,8)]),key=x=>typeof x==='string'?x:x?.pubkey;
const pub=x=>new PublicKey(x),pda=(seeds,program=DBC_PROGRAM_ID)=>PublicKey.findProgramAddressSync(seeds,pub(program))[0].toBase58();
/** Meteora official source3bde880003183cdbf8ce7fd9444cd04d43ca29d1;
 * release IDL0.1.2/3/4/6 share this16-role classic-SPL initialize layout.
 * creator is an explicit signer role; payer is a separate role and may differ.
 * This proves the original assigned on-chain role, not current/off-chain control,
 * binary equivalence, DBC trades, Token-2022 issuance or allocation restrictions. */
export function verifyDbcCreatorOrigin(tx,mint){
 try{
  if(!['legacy',0].includes(tx?.version)||tx.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<0||!Number.isSafeInteger(tx.blockTime)||tx.blockTime<=0||typeof tx.transaction?.signatures?.[0]!=='string')return null;
  const m=tx.transaction.message,keys=m.accountKeys.map(key),outer=m.instructions,groups=tx.meta.innerInstructions;
  if(!Array.isArray(outer)||!Array.isArray(groups)||new Set(groups.map(g=>g.index)).size!==groups.length||groups.some(g=>!Number.isInteger(g.index)||g.index<0||g.index>=outer.length||!Array.isArray(g.instructions)))return null;
  const candidates=outer.map((ix,index)=>({ix,index,data:decodeInstructionBytes(ix.data)})).filter(p=>p.ix.programId===DBC_PROGRAM_ID&&p.ix.accounts?.[3]===mint&&p.data?.subarray(0,8).equals(INIT));
  if(candidates.length!==1)return null;const {ix,index,data}=candidates[0],a=ix.accounts.map(key);
  if(a.length!==16||a[3]!==mint||a[9]!==METADATA||a[12]!==TOKEN||![TOKEN,TOKEN2022].includes(a[11])||a[13]!==SYSTEM||a[15]!==DBC_PROGRAM_ID)return null;
  let offset=8;for(let n=0;n<3;n++){if(offset+4>data.length)return null;const len=data.readUInt32LE(offset);offset+=4;if(len>4096||offset+len>data.length)return null;const b=data.subarray(offset,offset+len);if(!Buffer.from(b.toString('utf8'),'utf8').equals(b))return null;offset+=len;}if(offset!==data.length)return null;
  const creator=a[2],payer=a[10];if(![creator,payer,mint].every(address=>m.accountKeys.some(k=>key(k)===address&&k.signer===true)))return null;
  const order=[pub(mint).toBuffer(),pub(a[4]).toBuffer()].sort(Buffer.compare);
  if(a[1]!==pda([Buffer.from('pool_authority')])||a[5]!==pda([Buffer.from('pool'),pub(a[0]).toBuffer(),order[1],order[0]])||a[6]!==pda([Buffer.from('token_vault'),pub(mint).toBuffer(),pub(a[5]).toBuffer()])||a[7]!==pda([Buffer.from('token_vault'),pub(a[4]).toBuffer(),pub(a[5]).toBuffer()])||a[8]!==pda([Buffer.from('metadata'),pub(METADATA).toBuffer(),pub(mint).toBuffer()],METADATA)||a[14]!==pda([Buffer.from('__event_authority')]))return null;
  const group=groups.find(g=>g.index===index)?.instructions;if(!Array.isArray(group))return null;
  const all=[...outer,...groups.flatMap(g=>g.instructions||[])];
  const born=(address,program)=>{const i=keys.indexOf(address),birth=group.filter(x=>x.programId===SYSTEM&&x.parsed?.type==='createAccount'&&x.parsed.info?.newAccount===address&&x.parsed.info.owner===program&&x.parsed.info.source===payer);return i>=0&&tx.meta.preBalances?.[i]===0&&Number.isSafeInteger(tx.meta.postBalances?.[i])&&tx.meta.postBalances[i]>0&&birth.length===1;};
  if(!born(mint,TOKEN)||!born(a[5],DBC_PROGRAM_ID)||!born(a[6],TOKEN)||!born(a[7],a[11]))return null;
  const init=all.filter(x=>x.programId===TOKEN&&['initializeMint','initializeMint2'].includes(x.parsed?.type)&&x.parsed.info?.mint===mint);
  if(init.length!==1||!group.includes(init[0])||init[0].parsed.info.mintAuthority!==a[1]||!Number.isInteger(init[0].parsed.info.decimals)||init[0].parsed.info.decimals<0||init[0].parsed.info.decimals>255)return null;
  for(const [vault,asset,program]of [[a[6],mint,TOKEN],[a[7],a[4],a[11]]]){const init=group.filter(x=>x.programId===program&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(x.parsed?.type)&&x.parsed.info?.account===vault&&x.parsed.info.mint===asset&&x.parsed.info.owner===a[1]);if(init.length!==1)return null;}
  if((tx.meta.preTokenBalances||[]).some(b=>b.mint===mint))return null;
  const events=group.filter(x=>x.programId===DBC_PROGRAM_ID&&x.stackHeight===2&&x.accounts?.length===1&&key(x.accounts[0])===a[14]).map(x=>decodeInstructionBytes(x.data)).filter(b=>b?.length===153&&b.subarray(0,16).equals(EVENT));
  if(events.length!==1)return null;const e=events[0],ep=o=>pub(e.subarray(o,o+32)).toBase58();
  if(ep(16)!==a[5]||ep(48)!==a[0]||ep(80)!==creator||ep(112)!==mint||e[144]!==0||e.readBigUInt64LE(145)===0n)return null;
  return {version:2,mint,creator,creationUser:creator,creationPayer:payer,role:'protocol_assigned_creator',verified:true,verification:'transaction_local_protocol_creator',creationSlot:tx.slot,creationTime:tx.blockTime,creationSignature:tx.transaction.signatures[0],decoderVersion:'meteora-dbc-spl-initialize-16-role-event-v1',programId:DBC_PROGRAM_ID,independentlyReviewed:false,attributionMethod:'decoded_launch_instruction_and_transaction_local_mint_birth',evidenceConfidence:'verified_transaction_local_protocol_role',initialMintAuthority:a[1],creationPoolCandidate:{network:'solana-mainnet',mint,protocol:'meteora_dbc',pool:a[5],config:a[0],baseMint:mint,quoteMint:a[4],vaults:[a[6],a[7]],authority:a[1],creationSignature:tx.transaction.signatures[0],creationSlot:tx.slot,source:'verified_transaction_local_creation_roles',currentIdentityVerified:false,currentBalanceVerified:false,withdrawalRightsVerified:false},observedAt:new Date(tx.blockTime*1000).toISOString(),scope:'Original DBC creator signer role corroborated by initialization event and mint/pool/vault PDAs; does not establish current or beneficial ownership, trades or allocation controls.'};
 }catch{return null;}
}
