import {PublicKey} from '@solana/web3.js';
const TOKEN_PROGRAMS=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const SYSTEM='11111111111111111111111111111111';
const BENIGN_TOKEN_TYPES=new Set(['initializeAccount','initializeAccount2','initializeAccount3','closeAccount','transfer','transferChecked','transferCheckedWithFee','syncNative','approve','approveChecked','revoke','freezeAccount','thawAccount','initializeImmutableOwner','getAccountDataSize']);
const address=value=>{try{return typeof value==='string'&&new PublicKey(value).toBase58()===value;}catch{return false;}};
const uint=value=>typeof value==='string'&&/^(0|[1-9][0-9]*)$/.test(value)&&BigInt(value)<=18446744073709551615n;
export const CREATOR_ACCOUNT_ASSOCIATION_EPOCH='creator-token-account-association-v2';

/** Receipt-local nominal ownership only. Exact canonical System birth, token
 * initialization and later closure are required. No ATA-label-only inference,
 * current ownership, beneficial control, economic event or completeness claim. */
export function discoverInitializedClosedTokenAccounts({transaction:tx,mint,creator}={}){
 const signature=tx?.transaction?.signatures?.[0];
 if(!address(mint)||!address(creator)||tx?.meta?.err!==null||!Number.isSafeInteger(tx.slot)||tx.slot<0||typeof signature!=='string'||!signature||signature.length>128)return [];
 const message=tx.transaction?.message||{},rawKeys=message.accountKeys??message.staticAccountKeys;
 if(!Array.isArray(rawKeys)||!rawKeys.length||rawKeys.length>256)return [];
 const keys=rawKeys.map(k=>typeof k==='string'?k:k?.pubkey);
 const parsedLookups=rawKeys.some(k=>typeof k==='object'&&k?.source==='lookupTable');
 const loaded=[];
 for(const name of ['writable','readonly']){const values=tx.meta.loadedAddresses?.[name]??[];if(!Array.isArray(values)||values.some(k=>!address(k)))return [];loaded.push(...values);}
 if(parsedLookups){if(loaded.length&&JSON.stringify(loaded)!==JSON.stringify(rawKeys.filter(k=>k?.source==='lookupTable').map(k=>k.pubkey)))return [];}
 else keys.push(...loaded);
 if(keys.length>256||keys.some(k=>!address(k))||new Set(keys).size!==keys.length||!keys.includes(mint)||!keys.includes(SYSTEM))return [];
 const outer=message.instructions??[],groups=tx.meta.innerInstructions??[];
 if(!Array.isArray(outer)||outer.length>1024||!Array.isArray(groups)||groups.length>outer.length)return [];
 const grouped=new Map();let count=outer.length;
 for(const group of groups){if(!Number.isInteger(group?.index)||group.index<0||group.index>=outer.length||grouped.has(group.index)||!Array.isArray(group.instructions))return [];count+=group.instructions.length;if(count>2048)return [];grouped.set(group.index,group.instructions);}
 const trace=[];
 for(let i=0;i<outer.length;i++){trace.push({ix:outer[i],outer:i,inner:null});for(const [j,ix]of(grouped.get(i)||[]).entries())trace.push({ix,outer:i,inner:j});}
 const program=ix=>typeof ix?.programId==='string'?ix.programId:Number.isInteger(ix?.programIdIndex)?keys[ix.programIdIndex]:null;
 const parsed=ix=>ix?.parsed&&typeof ix.parsed==='object'&&!Array.isArray(ix.parsed)?ix.parsed:null;
 const touches=(ix,account)=>{const a=ix?.accounts??ix?.accountKeyIndexes;return Array.isArray(a)&&a.some(k=>(Number.isInteger(k)?keys[k]:typeof k==='string'?k:k?.pubkey)===account);};
 for(const {ix}of trace){
  const pid=program(ix);if(!address(pid)||!keys.includes(pid))return [];
  const refs=ix?.accounts??ix?.accountKeyIndexes;
  if(refs!==undefined&&(!Array.isArray(refs)||refs.some(k=>Number.isInteger(k)?k<0||k>=keys.length:!address(typeof k==='string'?k:k?.pubkey)||!keys.includes(typeof k==='string'?k:k?.pubkey))))return [];
 }
 const candidates=new Set(trace.filter(({ix})=>TOKEN_PROGRAMS.has(program(ix))&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(parsed(ix)?.type)).map(({ix})=>parsed(ix)?.info?.account));
 const result=[];
 for(const account of candidates){
  if(result.length>=32)break;
  if(!address(account)||!keys.includes(account))continue;
  const births=[],inits=[],closes=[];let unsafe=false;
  for(const [order,row]of trace.entries()){
   const {ix}=row,p=parsed(ix),info=p?.info||{},pid=program(ix);
   if(pid===SYSTEM&&p?.type==='createAccount'&&info.newAccount===account)births.push({...row,order,info});
   if(pid===SYSTEM&&(!p&&touches(ix,account)||p&&['assign','assignWithSeed','allocate','allocateWithSeed','createAccountWithSeed'].includes(p.type)&&[info.account,info.newAccount].includes(account))){unsafe=true;break;}
   if(!TOKEN_PROGRAMS.has(pid))continue;
   if(!p&&touches(ix,account)){unsafe=true;break;}
   if(p&&!BENIGN_TOKEN_TYPES.has(p.type)&&(touches(ix,account)||Object.values(info).includes(account))){unsafe=true;break;}
   if(p?.type==='setAuthority'&&info.account===account){unsafe=true;break;}
   if(['initializeAccount','initializeAccount2','initializeAccount3'].includes(p?.type)&&info.account===account)inits.push({...row,order,info,program:pid});
   if(p?.type==='closeAccount'&&info.account===account)closes.push({...row,order,program:pid});
  }
  if(unsafe||births.length!==1||inits.length!==1||closes.length!==1)continue;
  const [birth]=births,[init]=inits,[close]=closes;
  if(!(birth.order<init.order&&init.order<close.order)||init.info.mint!==mint||init.info.owner!==creator||birth.info.owner!==init.program||close.program!==init.program||!keys.includes(init.program)||!address(birth.info.source)||!keys.includes(birth.info.source)||!Number.isSafeInteger(birth.info.space)||birth.info.space<165)continue;
  const balanceRows=[];
  for(const side of ['preTokenBalances','postTokenBalances']){
   const rows=tx.meta[side]??[];if(!Array.isArray(rows)){unsafe=true;break;}
   const matches=rows.filter(b=>Number.isInteger(b?.accountIndex)&&keys[b.accountIndex]===account);
   if(matches.length>1){unsafe=true;break;}balanceRows.push(...matches);
  }
  if(unsafe||balanceRows.some(b=>b.mint!==undefined&&b.mint!==mint||b.owner!==undefined&&b.owner!==creator||b.programId!==undefined&&b.programId!==init.program||b.uiTokenAmount?.amount!==undefined&&!uint(b.uiTokenAmount.amount)))continue;
  result.push({address:account,mint,owner:creator,slot:tx.slot,signature,source:'finalized_initialized_closed_token_account',decoderVersion:CREATOR_ACCOUNT_ASSOCIATION_EPOCH,tokenProgram:init.program,birthPoint:{instructionIndex:birth.outer,innerInstructionIndex:birth.inner},initializePoint:{instructionIndex:init.outer,innerInstructionIndex:init.inner},closePoint:{instructionIndex:close.outer,innerInstructionIndex:close.inner}});
 }
 return result;
}
