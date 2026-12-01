import {normalizeDbcInitializationBoundary} from './dbcInitializationBoundary.mjs';
import {verifiedCpiInvocationCoordinates} from './tokenCpiInvocationEvidence.mjs';
import {verifiedSeededSystemBirth} from './seededSystemAccountBirth.mjs';
import {createHash} from 'node:crypto';
import {PublicKey} from '@solana/web3.js';
import {decodeInstructionBytes} from './liquidityInstructionBytes.mjs';
const DBC='dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',WSOL='So11111111111111111111111111111111111111112',SYSTEM='11111111111111111111111111111111',ATA='ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL',COMPUTE='ComputeBudget111111111111111111111111111111';
const SWAP=Buffer.from('f8c69e91e17587c8','hex'),CPI=Buffer.from('e445a52e51cb9a1d','hex'),EVENT=name=>Buffer.concat([CPI,createHash('sha256').update('event:'+name).digest().subarray(0,8)]);
const key=k=>typeof k==='string'?k:k?.pubkey,pk=s=>new PublicKey(s),pda=seeds=>PublicKey.findProgramAddressSync(seeds,pk(DBC))[0].toBase58();
const safe=n=>Number.isSafeInteger(n)&&n>=0,raw=n=>typeof n==='string'&&/^(0|[1-9][0-9]*)$/.test(n)&&n.length<=20&&BigInt(n)<=18446744073709551615n;
const address=s=>{try{return typeof s==='string'&&pk(s).toBase58()===s;}catch{return false;}};
const requireProof=(condition,reason)=>{if(!condition)throw Error(reason);};
/** Separate versioned classic-SPL, single direct swap boundary. Official retained
 * IDL0.1.6 SHA2562ec437f3b238fe514ac2f1846bfef02c5bbd4ed12ee3b23e8fd14ad888b204be
 * specifies EvtSwap/EvtSwap2. Both event quantities must agree with exact token,
 * custody and native settlement. Legacy events do not prove fee denomination;
 * authenticated component amounts are disclosed without an invented fee asset.
 * A separately authenticated initialization prefix may establish pool opening
 * balances. CPI swaps, multiple swaps, Token-2022/hooks and unknown layouts
 * remain unsupported. No creator attribution or lifetime completeness inferred.
 */
export function inspectLegacyDbcTrade({mint,creator,signature,transaction:tx}={}){
 const result={event:null,status:'unsupported_or_unresolved_dbc_trade',reason:'supported_direct_dbc_swap_not_found',historyComplete:false};
 try{
  requireProof(address(mint)&&address(creator)&&mint!==WSOL&&['legacy',0].includes(tx?.version)&&tx.meta?.err===null&&typeof signature==='string'&&signature.length>0&&tx.transaction?.signatures?.[0]===signature&&safe(tx.slot)&&Number.isSafeInteger(tx.blockTime)&&tx.blockTime>0,'invalid_transaction_identity');
  const m=tx.transaction.message,keys=m.accountKeys?.map(key),outer=m.instructions,groups=tx.meta.innerInstructions;
  requireProof(Array.isArray(keys)&&keys.length<=256&&keys.every(address)&&new Set(keys).size===keys.length&&Array.isArray(outer)&&outer.length<=128&&Array.isArray(groups)&&groups.length<=128&&new Set(groups.map(g=>g.index)).size===groups.length&&groups.every(g=>safe(g.index)&&g.index<outer.length&&Array.isArray(g.instructions)&&g.instructions.length<=1024),'invalid_instruction_context');
  requireProof(m.accountKeys.some(k=>key(k)===creator&&k.signer===true),'creator_swap_signer_unverified');
  requireProof(Array.isArray(tx.meta.preBalances)&&Array.isArray(tx.meta.postBalances)&&tx.meta.preBalances.length===keys.length&&tx.meta.postBalances.length===keys.length&&tx.meta.preBalances.every(safe)&&tx.meta.postBalances.every(safe)&&safe(tx.meta.fee),'native_balance_metadata_unavailable');
  let flat=[];outer.forEach((ix,index)=>{flat.push({ix,outer:index,inner:null,pos:index*2048});for(const [inner,child]of(groups.find(g=>g.index===index)?.instructions||[]).entries())flat.push({ix:child,outer:index,inner,pos:index*2048+inner+1});});
  requireProof(flat.length<=2048,'instruction_bound_exceeded');
  const invocation=verifiedCpiInvocationCoordinates(tx,flat.map(p=>({ix:p.ix,instructionIndex:p.outer,innerInstructionIndex:p.inner})));
  requireProof(invocation.size===flat.filter(p=>p.inner!==null).length&&invocation.size>0,'complete_successful_runtime_invocation_unverified');
  const candidates=outer.map((ix,index)=>({ix,index,bytes:decodeInstructionBytes(ix.data)})).filter(p=>p.ix.programId===DBC&&p.bytes?.subarray(0,8).equals(SWAP));
  if(!candidates.length)return result;
  requireProof(candidates.length===1,'ambiguous_direct_dbc_swap_count');
  const {ix,index,bytes}=candidates[0],a=ix.accounts?.map(key);
  let initialization=null;
  const otherDbc=outer.map((p,i)=>({p,i})).filter(({p,i})=>p.programId===DBC&&i!==index);
  requireProof(otherDbc.length<=1,'unsupported_additional_dbc_instruction');
  if(otherDbc.length){initialization=normalizeDbcInitializationBoundary({tx,mint,creator,swapIndex:index,flat});flat=initialization.flat;}
  requireProof(bytes?.length===24&&bytes.subarray(0,8).equals(SWAP)&&a?.length===15&&a.every(x=>address(x)&&keys.includes(x))&&a[9]===creator&&a[0]!==creator&&a[10]===TOKEN&&a[11]===TOKEN&&a[12]===DBC&&a[14]===DBC&&a[3]!==a[4]&&a[7]!==a[8]&&[a[7],a[8]].includes(mint),'unsupported_dbc_layout_or_asset');
  const order=[pk(a[7]).toBuffer(),pk(a[8]).toBuffer()].sort(Buffer.compare);
  requireProof(a[0]===pda([Buffer.from('pool_authority')])&&a[2]===pda([Buffer.from('pool'),pk(a[1]).toBuffer(),order[1],order[0]])&&a[5]===pda([Buffer.from('token_vault'),pk(a[7]).toBuffer(),pk(a[2]).toBuffer()])&&a[6]===pda([Buffer.from('token_vault'),pk(a[8]).toBuffer(),pk(a[2]).toBuffer()])&&a[13]===pda([Buffer.from('__event_authority')]),'dbc_pool_vault_or_event_pda_mismatch');
  requireProof(outer.every(p=>[DBC,TOKEN,SYSTEM,ATA,COMPUTE].includes(p.programId)),'unsupported_outer_program');
  const group=groups.find(g=>g.index===index)?.instructions;
  requireProof(Array.isArray(group)&&group.every(p=>p.stackHeight===2&&[TOKEN,DBC].includes(p.programId)),'unsupported_dbc_cpi_context');
  const readEvent=(name,length)=>{const rows=group.filter(p=>p.programId===DBC).map(p=>({ix:p,b:decodeInstructionBytes(p.data)})).filter(p=>p.b?.subarray(0,16).equals(EVENT(name)));requireProof(rows.length===1&&rows[0].b.length===length&&rows[0].ix.accounts?.length===1&&key(rows[0].ix.accounts[0])===a[13],'dbc_typed_event_unverified');return rows[0].b;};
  const e1=readEvent('EvtSwap',170),e2=readEvent('EvtSwap2',195),u=(b,o)=>b.readBigUInt64LE(o),pub=(b,o)=>pk(b.subarray(o,o+32)).toBase58();
  requireProof(group.filter(p=>p.programId===DBC).length===2&&[e1,e2].every(e=>pub(e,16)===a[2]&&pub(e,48)===a[1]),'dbc_event_context_mismatch');
  // Retained official IDL0.1.6 EvtSwap + EvtSwap2. No synthetic EvtSwap3.
  const direction=e2[80],amountIn=bytes.readBigUInt64LE(8),minimumOut=bytes.readBigUInt64LE(16),amountOut=u(e2,123),trading=u(e2,147),protocol=u(e2,155),referral=u(e2,163),fees=trading+protocol+referral,clock=u(e2,187),inputMint=direction===1?a[8]:a[7],outputMint=direction===1?a[7]:a[8],inputVault=direction===1?a[6]:a[5],outputVault=direction===1?a[5]:a[6];
  requireProof([0,1].includes(direction)&&e2[81]===0&&e2[98]===0&&e1[80]===direction&&e1[81]===0&&amountIn>0n&&amountOut>0n&&amountOut>=minimumOut&&referral===0n&&clock>0n&&clock<=253402300799n,'unsupported_dbc_fee_mode_or_swap_parameters');
  const netInput=u(e2,107);
  requireProof(netInput>0n&&fees<=18446744073709551615n&&u(e2,82)===amountIn&&u(e2,90)===minimumOut&&u(e2,99)===amountIn&&u(e2,115)===0n&&(netInput===amountIn||netInput===amountIn-fees),'dbc_event_amounts_or_fees_disagree');
  requireProof(u(e1,82)===amountIn&&u(e1,90)===minimumOut&&u(e1,98)===netInput&&u(e1,106)===amountOut&&e1.subarray(114,130).equals(e2.subarray(131,147))&&u(e1,130)===trading&&u(e1,138)===protocol&&u(e1,146)===referral&&u(e1,154)===amountIn&&u(e1,162)===clock,'dbc_legacy_event_disagrees');
  const balances={};for(const name of ['preTokenBalances','postTokenBalances']){const balanceRows=name==='preTokenBalances'&&initialization?initialization.preTokenBalances:tx.meta[name];requireProof(Array.isArray(balanceRows),'token_balance_metadata_unavailable');const map=new Map();for(const b of balanceRows){requireProof(safe(b.accountIndex)&&b.accountIndex<keys.length&&!map.has(keys[b.accountIndex])&&b.programId===TOKEN&&address(b.mint)&&address(b.owner)&&raw(b.uiTokenAmount?.amount)&&Number.isInteger(b.uiTokenAmount.decimals)&&b.uiTokenAmount.decimals>=0&&b.uiTokenAmount.decimals<=255,'invalid_token_balance_identity');map.set(keys[b.accountIndex],b);}balances[name]=map;}
  const pre=balances.preTokenBalances,post=balances.postTokenBalances,identities=new Map();for(const account of new Set([...pre.keys(),...post.keys()])){const b=pre.get(account),c=post.get(account);requireProof(!b||!c||b.mint===c.mint&&b.owner===c.owner&&b.programId===c.programId&&b.uiTokenAmount.decimals===c.uiTokenAmount.decimals,'mutable_token_account_identity');identities.set(account,c||b);}
  const nativeAt=(name,account)=>name==='preBalances'&&initialization?initialization.nativePreBalances[keys.indexOf(account)]:BigInt(tx.meta[name][keys.indexOf(account)]),knownUsers=new Map([[a[3],inputMint],[a[4],outputMint]]),births=new Map(),closures=new Map();
  for(const [account,asset]of knownUsers){
   const initializers=flat.filter(p=>p.pos<index*2048&&p.ix.programId===TOKEN&&['initializeAccount','initializeAccount2','initializeAccount3'].includes(p.ix.parsed?.type)&&p.ix.parsed.info?.account===account);
   const born=flat.filter(p=>p.pos<index*2048&&p.ix.programId===SYSTEM&&(p.ix.parsed?.type==='createAccount'||verifiedSeededSystemBirth(p.ix))&&p.ix.parsed.info?.newAccount===account);
   const closed=flat.filter(p=>p.pos>index*2048&&p.ix.programId===TOKEN&&p.ix.parsed?.type==='closeAccount'&&p.ix.parsed.info?.account===account);
   if(born.length||initializers.length){requireProof(born.length===1&&initializers.length===1&&born[0].pos<initializers[0].pos&&born[0].ix.parsed.info.source===creator&&born[0].ix.parsed.info.owner===TOKEN&&born[0].ix.parsed.info.space===165&&safe(born[0].ix.parsed.info.lamports)&&nativeAt('preBalances',account)===0n&&initializers[0].ix.parsed.info.mint===asset&&initializers[0].ix.parsed.info.owner===creator,'user_account_birth_unverified');births.set(account,BigInt(born[0].ix.parsed.info.lamports));}
   if(closed.length){requireProof(asset===WSOL&&closed.length===1&&closed[0].ix.parsed.info.owner===creator&&closed[0].ix.parsed.info.destination===creator&&nativeAt('postBalances',account)===0n,'unsupported_user_account_closure');closures.set(account,closed[0]);}
   let identity=identities.get(account);if(!identity){requireProof(asset===WSOL&&births.has(account)&&closures.has(account),'user_token_identity_missing');identity={mint:asset,owner:creator,programId:TOKEN,uiTokenAmount:{amount:'0',decimals:9}};identities.set(account,identity);}
   requireProof(identity.mint===asset&&identity.owner===creator&&identity.programId===TOKEN&&(!pre.has(account)?births.has(account):true)&&(!post.has(account)?closures.has(account):true),'user_token_identity_unverified');
  }
  for(const [vault,asset]of [[a[5],a[7]],[a[6],a[8]]])requireProof(pre.get(vault)?.mint===asset&&post.get(vault)?.mint===asset&&pre.get(vault).owner===a[0]&&post.get(vault).owner===a[0],'pool_vault_balance_identity_unverified');
  const transfers=flat.filter(p=>p.ix.programId===TOKEN&&['transfer','transferChecked'].includes(p.ix.parsed?.type));requireProof(transfers.length===2,'additional_or_missing_token_movements');
  const transfer=(source,destination,asset,authority,amount)=>{const rows=transfers.filter(p=>p.outer===index&&p.inner!==null&&p.ix.stackHeight===2&&p.ix.parsed.type==='transferChecked'&&p.ix.parsed.info?.source===source&&p.ix.parsed.info.destination===destination);requireProof(rows.length===1,'dbc_settlement_transfer_missing');const i=rows[0].ix.parsed.info,id=identities.get(source),dest=identities.get(destination);requireProof(i.mint===asset&&i.authority===authority&&raw(i.tokenAmount?.amount)&&BigInt(i.tokenAmount.amount)===amount&&id?.mint===asset&&dest?.mint===asset&&i.tokenAmount.decimals===id.uiTokenAmount.decimals&&i.tokenAmount.decimals===dest.uiTokenAmount.decimals,'dbc_settlement_amount_or_authority_mismatch');return rows[0];};
  const input=transfer(a[3],inputVault,inputMint,creator,amountIn),output=transfer(outputVault,a[4],outputMint,a[0],amountOut),tokenDelta=account=>BigInt(post.get(account)?.uiTokenAmount.amount||'0')-BigInt(pre.get(account)?.uiTokenAmount.amount||'0');
  requireProof(tokenDelta(inputVault)===amountIn&&tokenDelta(outputVault)===-amountOut,'dbc_vault_deltas_do_not_reconcile');
  for(const [account,asset]of knownUsers){if(asset!==WSOL||!closures.has(account))requireProof(tokenDelta(account)===(account===a[3]?-amountIn:amountOut),'user_token_delta_does_not_reconcile');}
  for(const p of flat){const i=p.ix.parsed?.info,type=p.ix.parsed?.type;if(p.ix.programId===TOKEN){const valid=transfers.includes(p)||type==='getAccountDataSize'&&[a[7],a[8]].includes(i?.mint)||['initializeAccount','initializeAccount2','initializeAccount3','initializeImmutableOwner'].includes(type)&&births.has(i?.account)||type==='syncNative'&&knownUsers.get(i?.account)===WSOL&&p.pos<index*2048||type==='closeAccount'&&closures.has(i?.account);requireProof(valid,'unsupported_token_instruction');}
   if(p.ix.programId===ATA)requireProof(['create','createIdempotent'].includes(type)&&knownUsers.get(i?.account)===i?.mint&&i.source===creator&&i.wallet===creator&&i.tokenProgram===TOKEN&&i.systemProgram===SYSTEM,'associated_account_instruction_unverified');
  }
  let explicitNative=0n,nonNativeRent=0n;const nativeFunding=new Map();
  for(const p of flat){if(p.ix.programId!==SYSTEM)continue;const i=p.ix.parsed?.info,type=p.ix.parsed?.type;requireProof(i&&safe(i.lamports),'unsupported_system_instruction');const n=BigInt(i.lamports);
   if(type==='createAccount'||verifiedSeededSystemBirth(p.ix)){requireProof(i.source===creator&&births.has(i.newAccount)&&births.get(i.newAccount)===n,'unsupported_native_account_birth');explicitNative-=n;if(knownUsers.get(i.newAccount)!==WSOL)nonNativeRent+=n;else nativeFunding.set(i.newAccount,(nativeFunding.get(i.newAccount)||0n)+n);}
   else if(type==='transfer'){requireProof(i.source===creator&&knownUsers.get(i.destination)===WSOL&&p.pos<index*2048,'unsupported_native_transfer');explicitNative-=n;nativeFunding.set(i.destination,(nativeFunding.get(i.destination)||0n)+n);}
   else throw Error('unsupported_system_instruction');
  }
  let refunds=0n;for(const [account,asset]of knownUsers){if(asset!==WSOL)continue;const reserve=pre.has(account)?nativeAt('preBalances',account)-BigInt(pre.get(account).uiTokenAmount.amount):births.get(account);requireProof(typeof reserve==='bigint'&&reserve>=0n,'wrapped_native_reserve_unverified');
   if(closures.has(account)){requireProof(!post.has(account),'closed_wrapped_native_balance_present');const flow=account===a[3]?-amountIn:amountOut,refund=nativeAt('preBalances',account)+(nativeFunding.get(account)||0n)+flow-nativeAt('postBalances',account);requireProof(refund>=reserve,'native_refund_or_funding_unreconciled');refunds+=refund;}
   else requireProof(post.has(account)&&nativeAt('postBalances',account)-BigInt(post.get(account).uiTokenAmount.amount)===reserve,'wrapped_native_reserve_changed');
  }
  const fee=keys[0]===creator?BigInt(tx.meta.fee):0n,actualNative=nativeAt('postBalances',creator)-nativeAt('preBalances',creator);requireProof(actualNative===explicitNative+refunds-fee,'creator_native_fee_rent_boundary_mismatch');
  const creatorAssetDeltas=new Map();for(const account of new Set([...pre.keys(),...post.keys()])){const id=identities.get(account);if(id?.owner===creator)creatorAssetDeltas.set(id.mint,(creatorAssetDeltas.get(id.mint)||0n)+tokenDelta(account));}
  for(const [asset,delta]of creatorAssetDeltas)if(![inputMint,outputMint].includes(asset))requireProof(delta===0n,'additional_actor_asset_delta');
  for(const [asset,expected]of [[inputMint,-amountIn],[outputMint,amountOut]]){const actual=asset===WSOL?actualNative+fee+nonNativeRent+(creatorAssetDeltas.get(WSOL)||0n):(creatorAssetDeltas.get(asset)||0n);requireProof(actual===expected,'whole_creator_asset_boundary_mismatch');}
  if(![inputMint,outputMint].includes(WSOL))requireProof(actualNative+fee+nonNativeRent===0n,'unexplained_creator_native_delta');
  for(const vault of [a[5],a[6]])if(identities.get(vault)?.mint===WSOL)requireProof(nativeAt('postBalances',vault)-nativeAt('preBalances',vault)===tokenDelta(vault),'wrapped_native_vault_lamports_mismatch');
  const sale=inputMint===mint,target=sale?input:output,amount=sale?amountIn:amountOut,counterAsset=sale?outputMint:inputMint,counterAmount=sale?amountOut:amountIn;
  return {...result,status:'verified_target_trade',reason:null,event:{mint,creator,signature,slot:tx.slot,instructionIndex:index,innerInstructionIndex:target.inner,timestamp:tx.blockTime,protocolClockTimestamp:Number(clock),type:sale?'VERIFIED_SALE':'PURCHASE',amountRaw:amount.toString(),independentlyVerified:true,instructionVerified:true,settlementVerified:true,decoderVersion:'meteora-dbc-legacy-two-event-exact-in-v1',protocol:'meteora_dbc',protocolInstruction:'swap',quoteMint:counterAsset,quoteAmountRaw:counterAmount.toString(),quoteDebitIncludingObservedFeesRaw:counterAmount.toString(),quoteSettlement:counterAsset===WSOL?'verified_native_and_wrapped_sol_boundary':'verified_counter_asset_transfers',sourceTokenAccount:target.ix.parsed.info.source,destinationTokenAccount:target.ix.parsed.info.destination,routerProgram:DBC,targetBoundaryNetRaw:(sale?-amount:amount).toString(),protocolInputMint:inputMint,protocolOutputMint:outputMint,grossInputAmountRaw:amountIn.toString(),inputAfterTradingFeesRaw:netInput.toString(),observedSwapFees:{tradingFeeRaw:trading.toString(),protocolFeeRaw:protocol.toString(),referralFeeRaw:'0',denominationVerified:false,scope:'Authenticated event quantities; fee asset is not assigned from legacy events alone. Actual settlement amounts are separately verified.'},historyComplete:false,normalizationScope:initialization?.scope||{accountingBoundary:'whole_transaction'},receiptSha256:createHash('sha256').update(JSON.stringify(tx)).digest('hex'),runtimeInvocationVerified:true}};
 }catch(error){return {...result,reason:/^[a-z_]{1,90}$/.test(error.message||'')?error.message:'malformed_or_unsupported_dbc_trade'};}
}
