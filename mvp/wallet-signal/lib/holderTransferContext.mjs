import {createHash} from 'node:crypto';
// Keep the recovery runner install-free. Only accept canonical 32-byte account keys.
function accountBytes(value){
 if(typeof value!=='string'||value.length<32||value.length>44)throw Error('INVALID_ACCOUNT');
 const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
 let n=0n;
 for(const c of value){
  const digit=alphabet.indexOf(c);
  if(digit<0)throw Error('INVALID_ACCOUNT');
  n=n*58n+BigInt(digit);
 }
 const hex=n.toString(16);
 const size=n===0n?0:Math.ceil(hex.length/2);
 if(value.match(/^1*/)[0].length+size!==32)throw Error('INVALID_ACCOUNT');
 return Buffer.from(hex.padStart(64,'0'),'hex');
}
function seedMatches(info){
 try{
  if(typeof info.seed!=='string'||Buffer.byteLength(info.seed)>32)return false;
  const digest=createHash('sha256').update(accountBytes(info.base)).update(info.seed,'utf8').update(accountBytes(info.owner)).digest();
  return digest.equals(accountBytes(info.newAccount));
 }catch{return false}
}
// Conservative transaction-local ownership proof. No current-account lookup.
const TOKEN=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const SYSTEM='11111111111111111111111111111111';
const stableTypes=new Set(['transfer','transferChecked','approve','approveChecked','revoke','mintTo','mintToChecked','burn','burnChecked','freezeAccount','thawAccount','syncNative']);
// Pinned parser/layout contracts and deliberately narrow extension coverage:
// docs/HOLDER_TOKEN_LIFECYCLE_CONTRACT.md. This is not a general binary decoder.
const ancillaryTypes=new Set(['getAccountDataSize','initializeImmutableOwner']);
function ancillary(ix,keys,address){
 const info=ix.parsed?.info,type=ix.parsed?.type;
 let rawType=null,rawAccount=null,rawExtensions=null;
 if(Object.hasOwn(ix,'data')){
  if(typeof ix.data!=='string'||ix.data.length<1||ix.data.length>5)return null;
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';let n=0n;
  for(const c of ix.data){const v=alphabet.indexOf(c);if(v<0)return null;n=n*58n+BigInt(v);}
  const bytes=[];while(n){bytes.unshift(Number(n&255n));n>>=8n;}
  bytes.unshift(...Array(ix.data.length-ix.data.replace(/^1+/,'').length).fill(0));
  if(bytes.length===1&&bytes[0]===22)rawType='initializeImmutableOwner';
  else if(bytes[0]===21&&(bytes.length===1||(bytes.length===3&&bytes[1]===7&&bytes[2]===0))){
   rawType='getAccountDataSize';rawExtensions=bytes.length===3?['immutableOwner']:[];
  }else return null;
  if(!Array.isArray(ix.accounts)||ix.accounts.length!==1)return null;
  rawAccount=ix.accounts[0];
 }
 const kind=type??rawType;
 if(!ancillaryTypes.has(kind)||rawType&&rawType!==kind)return null;
 const field=kind==='getAccountDataSize'?'mint':'account';
 let account=rawAccount;
 if(ix.parsed!==undefined){
  if(!info||typeof info!=='object'||Array.isArray(info))return null;
  const allowed=kind==='getAccountDataSize'?['mint','extensionTypes']:['account'];
  if(Object.keys(info).some(k=>!allowed.includes(k)))return null;
  account=info[field];
  if(rawType&&rawAccount!==account)return null;
  if(kind==='getAccountDataSize'){
   const ext=info.extensionTypes??[];
   if(Object.hasOwn(info,'extensionTypes')&&!Array.isArray(info.extensionTypes))return null;
   if(!Array.isArray(ext)||!(ext.length===0||ext.length===1&&ext[0]==='immutableOwner'))return null;
   if(rawExtensions&&JSON.stringify(ext)!==JSON.stringify(rawExtensions))return null;
  }
 }
 if(!address(account)||!keys.includes(account))return null;
 // Existing address regex alone is insufficient for an exact public-key layout.
 let keyValue=0n;
 for(const c of account)keyValue=keyValue*58n+BigInt('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'.indexOf(c));
 let width=account.length-account.replace(/^1+/,'').length;
 while(keyValue){width++;keyValue>>=8n;}
 if(width!==32)return null;
 if(Object.hasOwn(ix,'accounts')&&(!Array.isArray(ix.accounts)||ix.accounts.length!==1||ix.accounts[0]!==account))return null;
 return {kind,account};
}
export function holderTransferContext(tx,signature,address){
 const message=tx.transaction.message, groups=new Map();
 for(const group of tx.meta.innerInstructions){
  if(!Number.isInteger(group.index)||group.index<0||group.index>=message.instructions.length||groups.has(group.index))return null;
  groups.set(group.index,group.instructions);
 }
 const instructions=[];
 message.instructions.forEach((ix,outerInstructionIndex)=>{
  const append=(instruction,innerInstructionIndex)=>instructions.push({ix:instruction,location:{outerInstructionIndex,innerInstructionIndex,
   instructionId:`${signature}:${outerInstructionIndex}:${innerInstructionIndex??'outer'}`,instructionOrder:instructions.length}});
  append(ix,null);(groups.get(outerInstructionIndex)??[]).forEach(append);
 });
 const keys=message.accountKeys.map(k=>typeof k==='string'?k:k?.pubkey),conflicts=new Set(),owners=new Map();
 const balances=name=>{
  const rows=tx.meta[name]??[];if(!Array.isArray(rows))return null;
  const result=new Map();
  for(const b of rows){
   if(!b||!Number.isInteger(b.accountIndex)||b.accountIndex<0||!address(keys[b.accountIndex]))return null;
   const account=keys[b.accountIndex];
   if(result.has(account)||!address(b.owner)||!address(b.mint)||(b.programId!==undefined&&!TOKEN.has(b.programId)))conflicts.add(account);
   result.set(account,b);
  }return result;
 };
 const pre=balances('preTokenBalances'),post=balances('postTokenBalances');if(!pre||!post)return null;
 for(const [account,before] of pre){
  const after=post.get(account);if(!after)continue;
  if(before.owner!==after.owner||before.mint!==after.mint||(before.programId&&after.programId&&before.programId!==after.programId))conflicts.add(account);
  else if(!conflicts.has(account))owners.set(account,{owner:before.owner,mint:before.mint,programId:before.programId??after.programId});
 }
 // Only accept a parsed System nonce advance with the canonical account roles.
 // It changes nonce state, not the owner of unrelated token accounts.
 const nonceOnly=ix=>{
  const v=ix.parsed?.info;
  return ix.program==='system'&&ix.parsed.type==='advanceNonce'&&
   !Object.hasOwn(ix,'data')&&!Object.hasOwn(ix,'accounts')&&v&&Object.keys(v).length===3&&
   v.recentBlockhashesSysvar==='SysvarRecentB1ockHashes11111111111111111111'&&
   address(v.nonceAccount)&&address(v.nonceAuthority)&&[v.nonceAccount,v.nonceAuthority,v.recentBlockhashesSysvar].every(k=>keys.includes(k))&&
   !pre.has(v.nonceAccount)&&!post.has(v.nonceAccount);
 };
 const invalidAtBoundary=new Set(conflicts);
 let opaqueOwnership=false;
 for(const {ix} of instructions){
  if(ancillaryTypes.has(ix?.parsed?.type)||TOKEN.has(ix?.programId)&&ix?.parsed===undefined){
   const known=TOKEN.has(ix?.programId)?ancillary(ix,keys,address):null;
   if(!known){opaqueOwnership=true;continue;}
   if(known.kind==='initializeImmutableOwner')conflicts.add(known.account);
   continue;
  }
  if(!TOKEN.has(ix?.programId)&&ix?.programId!==SYSTEM)continue;
  const type=ix?.parsed?.type,info=ix?.parsed?.info;
  if(typeof type!=='string'||!info){opaqueOwnership=true;continue;}
  // Token metadata and mint issuance are distinct from token-account ownership.
  if(ix.programId==='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'&&ix.program==='spl-token'&&
     type==='updateTokenMetadataAuthority'&&!Object.hasOwn(ix,'data')&&!Object.hasOwn(ix,'accounts')&&
     !Object.hasOwn(info,'account')&&address(info.metadata)&&keys.includes(info.metadata)&&
     !pre.has(info.metadata)&&!post.has(info.metadata)&&address(info.updateAuthority)&&
     (info.newAuthority===null||address(info.newAuthority)))continue;
  // A parsed initialization of a separate mint is not an account-owner change.
  if(ix.programId==='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'&&ix.program==='spl-token'&&
     !Object.hasOwn(ix,'data')&&!Object.hasOwn(ix,'accounts')&&address(info.mint)&&keys.includes(info.mint)&&
     !pre.has(info.mint)&&!post.has(info.mint)&&!Object.hasOwn(info,'account')&&(
     type==='initializeMetadataPointer'&&info.metadataAddress===info.mint&&(!Object.hasOwn(info,'authority')||address(info.authority))||
     type==='setAuthority'&&info.authorityType==='mintTokens'&&address(info.authority)&&(info.newAuthority===null||address(info.newAuthority))||
     type==='initializeMintCloseAuthority'&&address(info.newAuthority)||
     type==='initializeMint2'&&address(info.mintAuthority)&&Number.isInteger(info.decimals)&&info.decimals>=0&&info.decimals<=255||
     type==='initializeTokenMetadata'&&info.metadata===info.mint&&address(info.mintAuthority)&&address(info.updateAuthority)))continue;
  if(TOKEN.has(ix.programId)&&!stableTypes.has(type)){
   // Even matching endpoints cannot prove the owner during a lifecycle change.
   if(['setAuthority','closeAccount','initializeAccount','initializeAccount2','initializeAccount3','reallocate'].includes(type)&&address(info.account))conflicts.add(info.account);
   else opaqueOwnership=true;
  }
  if(ix.programId===SYSTEM&&type!=='transfer'){
   if(nonceOnly(ix))continue;
   const account=info.newAccount??info.account;
   if(['createAccount','createAccountWithSeed','assign','assignWithSeed','allocate','allocateWithSeed'].includes(type)&&address(account))conflicts.add(account);
   else opaqueOwnership=true;
  }
 }
 // Evidence ranges are open intervals. A close terminates the previous
 // identity even if a new account later reuses the same address.
 const created=new Map(),closing=new Map();
 if(!opaqueOwnership)for(const key of new Set([...pre.keys(),...post.keys()])){
  const before=pre.get(key),b=post.get(key),index=keys.indexOf(key);
  if(invalidAtBoundary.has(key)||index!==keys.lastIndexOf(key)||!conflicts.has(key))continue;
  if(before&&b&&(before.owner!==b.owner||before.mint!==b.mint||before.programId!==b.programId))continue;
  const lifecycle=instructions.filter(({ix})=>{
   const z=ix.parsed?.info;
   // Changing only the close authority does not change the owner. Unknown
   // authority classes and contradictory/raw encodings remain conflicts.
   if(ix.programId===b?.programId&&ix.parsed?.type==='setAuthority'&&z?.account===key&&
      z?.authorityType==='closeAccount'&&address(z.authority)&&(address(z.newAuthority)||z.newAuthority===null)&&
      !Object.hasOwn(ix,'data')&&!Object.hasOwn(ix,'accounts'))return false;
   if(ix.programId===SYSTEM)return ix.parsed?.type!=='transfer'&&(z?.newAccount===key||z?.account===key);
   return TOKEN.has(ix.programId)&&!stableTypes.has(ix.parsed?.type)&&(z?.account===key||(Array.isArray(ix.accounts)&&ix.accounts.includes(key)));
  });
  let priorRange;
  if(before){
   const close=lifecycle.shift(),ix=close?.ix,z=ix?.parsed?.info;
   // The parser may expose multisigOwner and signer metas. This is a
   // boundary proof only. Never label the signers as owners or controllers.
   const priorMatches=z?.owner===before.owner&&z.multisigOwner===undefined&&z.signers===undefined||
    z?.owner===undefined&&z?.multisigOwner===before.owner&&Array.isArray(z.signers)&&
    z.signers.length>0&&z.signers.every(k=>address(k)&&keys.includes(k));
   if(!TOKEN.has(before.programId)||ix?.programId!==before.programId||ix.parsed?.type!=='closeAccount'||
      ix.parsed?.info?.account!==key||Object.hasOwn(ix,'data')||Object.hasOwn(ix,'accounts')||
      !priorMatches||!address(z.destination)||z.destination===key||
      !(tx.meta.preBalances?.[index]>0))continue;
   priorRange={owner:before.owner,mint:before.mint,programId:before.programId,closedAt:close.location.instructionOrder};
   if(!b){
    if(!lifecycle.length&&tx.meta.postBalances?.[index]===0)
     closing.set(key,priorRange);
    continue;
   }
  }else if(tx.meta.preBalances?.[index]!==0)continue;
  if(!b||!TOKEN.has(b.programId))continue;
  // A base-size account under either token program can use the two-step layout. Require the
  // native create and initialize pair and check a seed-derived address if used.
  if(lifecycle.length===2&&TOKEN.has(b.programId)){
   const [{ix:c},{ix:init,location}]=lifecycle,ci=c.parsed?.info,ii=init.parsed?.info;
   if([c,init].some(x=>Object.hasOwn(x,'data')||Object.hasOwn(x,'accounts')))continue;
   if(c.programId!==SYSTEM||c.program!=='system'||ci.newAccount!==key||ci.owner!==b.programId||
      ci.space!==165||!address(ci.source)||!(c.parsed.type==='createAccount'||c.parsed.type==='createAccountWithSeed'&&
      keys.includes(ci.base)&&seedMatches(ci))||init.programId!==b.programId||init.parsed?.type!=='initializeAccount3'||
      ii.account!==key||ii.owner!==b.owner||ii.mint!==b.mint)continue;
   if(priorRange)closing.set(key,priorRange);
   created.set(key,{owner:b.owner,mint:b.mint,programId:b.programId,initializedAt:location.instructionOrder});
   continue;
  }
  if(lifecycle.length!==3)continue;
  const [{ix:c},{ix:imm},{ix:init,location}]=lifecycle;
  if([c,imm,init].some(x=>Object.hasOwn(x,'data')||Object.hasOwn(x,'accounts')))continue;
  const ci=c.parsed?.info,ii=init.parsed?.info;
  if(c.programId!==SYSTEM||c.program!=='system'||c.parsed?.type!=='createAccount'||ci.newAccount!==key||
     ci.owner!==b.programId||!Number.isSafeInteger(ci.space)||ci.space<165||!address(ci.source)||
     imm.programId!==b.programId||imm.parsed?.type!=='initializeImmutableOwner'||imm.parsed.info.account!==key||
     init.programId!==b.programId||init.parsed?.type!=='initializeAccount3'||ii.account!==key||
     ii.owner!==b.owner||ii.mint!==b.mint)continue;
  if(priorRange)closing.set(key,priorRange);
  created.set(key,{mint:b.mint,owner:b.owner,programId:b.programId,initializedAt:location.instructionOrder});
 }
 // Successful, short-lived SPL accounts can have neither boundary balance.
 // Accept only an exact native create -> initialize -> close interval.
 // Reuse of an address starts a new interval, never an owner carry-over.
 const temporary=new Map();
 if(!opaqueOwnership)for(const key of conflicts){
  const n=keys.indexOf(key);
  if(pre.has(key)||post.has(key)||n<0||n!==keys.lastIndexOf(key)||!address(key)||
     tx.meta.preBalances?.[n]!==0||tx.meta.postBalances?.[n]!==0)continue;
  const events=instructions.filter(({ix})=>{
   const f=ix.parsed?.info;
   if(ix.programId===SYSTEM)return ix.parsed?.type!=='transfer'&&(f?.newAccount===key||f?.account===key);
   return TOKEN.has(ix.programId)&&!stableTypes.has(ix.parsed?.type)&&(f?.account===key||ix.accounts?.includes?.(key));
  });
  const ranges=[];let ok=true;
  for(let i=0;i<events.length;){
   const open=events[i++]?.ix,f=open?.parsed?.info,kind=open?.parsed?.type;
   if(open?.programId!==SYSTEM||open.program!=='system'||!f||!TOKEN.has(f.owner)||
      !Number.isSafeInteger(f.space)||f.space<165||!['createAccount','createAccountWithSeed','allocateWithSeed'].includes(kind)||
      (kind==='allocateWithSeed'?f.account!==key:f.newAccount!==key||!address(f.source))||
      kind.endsWith('WithSeed')&&(!keys.includes(f.base)||!seedMatches({...f,newAccount:key}))) {ok=false;break}
   if(events[i]?.ix.parsed?.type==='initializeImmutableOwner'){
    if(events[i++].ix.programId!==f.owner){ok=false;break}
   }
   const init=events[i++],a=init?.ix.parsed?.info,close=events[i++],c=close?.ix.parsed?.info;
   if(!init||!close||init.ix.programId!==f.owner||close.ix.programId!==f.owner||
      !['initializeAccount','initializeAccount2','initializeAccount3'].includes(init.ix.parsed?.type)||
      init.ix.parsed.type==='initializeAccount'&&a?.rentSysvar!=='SysvarRent111111111111111111111111111111111'||
      !address(a?.owner)||!address(a?.mint)||a.account!==key||
      close.ix.parsed?.type!=='closeAccount'||c?.account!==key||!address(c.destination)||c.destination===key||
      [open,init.ix,close.ix].some(v=>Object.hasOwn(v,'data')||Object.hasOwn(v,'accounts'))) {ok=false;break}
   const direct=c.owner===a.owner&&c.multisigOwner===undefined&&c.signers===undefined;
   const multi=c.owner===undefined&&c.multisigOwner===a.owner&&Array.isArray(c.signers)&&c.signers.length>0&&c.signers.every(k=>address(k)&&keys.includes(k));
   if(!direct&&!multi){ok=false;break}
   ranges.push({mint:a.mint,owner:a.owner,programId:f.owner,initializedAt:init.location.instructionOrder,closedAt:close.location.instructionOrder});
  }
  if(ok&&ranges.length)temporary.set(key,ranges);
 }
 return {instructions,owners,conflicts,opaqueOwnership,created,closing,temporary};
}
