import {verifyDbcCreatorOrigin,DBC_PROGRAM_ID} from './dbcCreatorOrigin.mjs';
import {decodeInstructionBytes} from './liquidityInstructionBytes.mjs';
const TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',SYSTEM='11111111111111111111111111111111',METADATA='metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s',WSOL='So11111111111111111111111111111111111111112';
const safe=n=>Number.isSafeInteger(n)&&n>=0,raw=n=>typeof n==='string'&&/^(0|[1-9][0-9]*)$/.test(n)&&BigInt(n)<=18446744073709551615n;
const demand=(v,r)=>{if(!v)throw Error(r);};
/** A verified initialization prefix is an accounting boundary, never a new RPC
 * receipt. Original instruction identities and final observations are retained.
 * Only classic SPL pool birth with WSOL quote is currently supported. */
export function normalizeDbcInitializationBoundary({tx,mint,creator,swapIndex,flat}){
 const origin=verifyDbcCreatorOrigin(tx,mint);
 demand(origin&&origin.creator===creator&&origin.creationPayer===creator,'dbc_initialization_role_unverified');
 const outer=tx.transaction.message.instructions,indices=outer.map((ix,i)=>ix.programId===DBC_PROGRAM_ID&&decodeInstructionBytes(ix.data)?.subarray(0,8).toString('hex')==='8c55d7b06636684f'?i:-1).filter(i=>i>=0);
 demand(indices.length===1&&indices[0]<swapIndex,'dbc_initialization_order_unverified');
 const index=indices[0],a=outer[index].accounts;
 demand(a[4]===WSOL&&a[11]===TOKEN&&a[12]===TOKEN,'unsupported_dbc_initialization_token_program');
 demand(flat.filter(p=>p.outer<index).every(p=>p.inner===null&&p.ix.programId==='ComputeBudget111111111111111111111111111111'),'unsupported_preinitialization_effects');
 const prefix=flat.filter(p=>p.outer===index&&p.inner!==null),keys=tx.transaction.message.accountKeys.map(k=>typeof k==='string'?k:k.pubkey),native=tx.meta.preBalances.map(BigInt),states=new Map(),births=new Set(),mintInits=[];
 const account=n=>{const i=keys.indexOf(n);demand(i>=0,'initialization_account_not_bound');return i;};
 const transfer=(source,destination,n)=>{const s=account(source),d=account(destination);demand(native[s]>=n,'initialization_native_underflow');native[s]-=n;native[d]+=n;demand(native[d]<=BigInt(Number.MAX_SAFE_INTEGER),'initialization_native_overflow');};
 const allowedBirths=new Map([[mint,{owner:TOKEN,space:82}],[a[5],{owner:DBC_PROGRAM_ID,space:424}],[a[6],{owner:TOKEN,space:165}],[a[7],{owner:TOKEN,space:165}]]);
 const metadata=[];
 for(const p of prefix){const ix=p.ix,i=ix.parsed?.info,t=ix.parsed?.type;
  if(ix.programId===SYSTEM){
   if(t==='createAccount'){const expected=allowedBirths.get(i?.newAccount);demand(expected&&i.source===creator&&i.owner===expected.owner&&i.space===expected.space&&safe(i.lamports)&&native[account(i.newAccount)]===0n&&!births.has(i.newAccount),'initialization_native_birth_unverified');transfer(i.source,i.newAccount,BigInt(i.lamports));births.add(i.newAccount);}
   else if(t==='transfer'){demand(i.source===creator&&i.destination===a[8]&&safe(i.lamports),'initialization_metadata_funding_unverified');transfer(i.source,i.destination,BigInt(i.lamports));}
   else if(t==='allocate')demand(i.account===a[8]&&safe(i.space)&&i.space>0&&i.space<=4096,'initialization_metadata_allocate_unverified');
   else if(t==='assign')demand(i.account===a[8]&&i.owner===METADATA,'initialization_metadata_owner_unverified');
   else throw Error('unsupported_initialization_system_instruction');
  }else if(ix.programId===TOKEN){
   if(['initializeMint','initializeMint2'].includes(t)){demand(i.mint===mint&&i.mintAuthority===a[1]&&i.freezeAuthority==null&&Number.isInteger(i.decimals)&&i.decimals>=0&&i.decimals<=255&&births.has(mint),'initialization_mint_unverified');mintInits.push(i);}
   else if(['initializeAccount','initializeAccount2','initializeAccount3'].includes(t)){demand([a[6],a[7]].includes(i.account)&&i.mint===(i.account===a[6]?mint:WSOL)&&i.owner===a[1]&&births.has(i.account)&&!states.has(i.account),'initialization_vault_identity_unverified');states.set(i.account,{mint:i.mint,owner:i.owner,programId:TOKEN,amount:0n});}
   else if(['mintTo','mintToChecked'].includes(t)){const s=states.get(i.account??i.destination),n=i.amount??i.tokenAmount?.amount;demand(s&&s.mint===mint&&i.mint===mint&&i.mintAuthority===a[1]&&raw(n)&&mintInits.length===1&&(!i.tokenAmount||i.tokenAmount.decimals===mintInits[0].decimals),'initialization_issuance_unverified');s.amount+=BigInt(n);demand(s.amount<=18446744073709551615n,'initialization_token_overflow');}
   else if(t==='setAuthority')demand((i.mint??i.account)===mint&&i.authorityType==='mintTokens'&&i.authority===a[1]&&i.newAuthority===null,'initialization_authority_change_unsupported');
   else throw Error('unsupported_initialization_token_instruction');
  }else if(ix.programId===METADATA){const b=decodeInstructionBytes(ix.data);demand(b&&[15,33].includes(b[0])&&ix.accounts?.[0]===a[8]&&ix.accounts.every(x=>[a[8],mint,a[1],creator,SYSTEM].includes(x)),'initialization_metadata_instruction_unverified');metadata.push(b[0]);}
  else if(ix.programId===DBC_PROGRAM_ID)demand(ix.accounts?.length===1&&ix.accounts[0]===a[14],'initialization_event_unverified');
  else throw Error('unsupported_initialization_program');
 }
 demand(births.size===4&&mintInits.length===1&&states.size===2&&metadata.filter(n=>n===33).length===1,'incomplete_initialization_boundary');
 const pre=(tx.meta.preTokenBalances||[]).map(b=>({...b}));
 for(const [account,s]of states){demand(!pre.some(b=>b.accountIndex===keys.indexOf(account)),'initialization_preexisting_vault');pre.push({accountIndex:keys.indexOf(account),mint:s.mint,owner:s.owner,programId:TOKEN,uiTokenAmount:{amount:s.amount.toString(),decimals:s.mint===WSOL?9:mintInits[0].decimals}});}
 return {flat:flat.filter(p=>p.outer!==index),preTokenBalances:pre,nativePreBalances:native,scope:{initializationInstructionIndex:index,accountingBoundary:'after_verified_initialization_before_swap',creatorInitializationNativeDebitRaw:(BigInt(tx.meta.preBalances[account(creator)])-native[account(creator)]).toString(),mintIssuanceIntoPoolRaw:states.get(a[6]).amount.toString(),metadataFundingDistinctFromSwap:true}};
}
