import {PublicKey} from '@solana/web3.js';
import {decodeInstructionBytes} from './liquidityInstructionBytes.mjs';
const curve='6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P',amm='pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA';
const tokens=new Set(['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA','TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb']);
const key=b=>new PublicKey(b),address=(data,i)=>key(data.subarray(i,i+32)).toBase58();
const derived=(program,seeds)=>PublicKey.findProgramAddressSync(seeds,key(program))[0].toBase58();
// Report the protocol action, never the economic beneficiary or signer intent.
// Keep this evidence out of creator ledgers and direct wallet-trade counts.
export function observeProgramTrade({transaction:tx,mint,actor,signature}){
 try{
  const msg=tx.transaction.message,meta=tx.meta,keys=msg.accountKeys.map(k=>k.pubkey),out=[];
  if(!signature||tx.transaction.signatures[0]!==signature||meta.err!==null||!Number.isSafeInteger(tx.slot)||!Number.isSafeInteger(tx.blockTime)||new Set(keys).size!==keys.length||!msg.accountKeys.some(k=>k.pubkey===actor&&k.signer===false)||PublicKey.isOnCurve(key(actor).toBytes()))return [];
  const balances=[...meta.preTokenBalances,...meta.postTokenBalances];
  for(const {index:outer,instructions:g} of meta.innerInstructions)for(const [index,ix]of g.entries()){
   const p=ix.programId,a=ix.accounts,swap=p===amm,parent=msg.instructions[outer]?.programId;
   if(!parent||parent===p||ix.stackHeight!==2||(!swap&&p!==curve))continue;
   const op=decodeInstructionBytes(ix.data)?.subarray(0,8).toString('hex');
   const sale=op==='33e685a4017f83ad',v2=!swap&&op==='b817ee6167c5d33d';
   if(!sale&&!v2&&op!=='66063d1201daebea'&&op!==(swap?'c62e1552b4d9e870':'38fc74089edfcd5f'))continue;
   const [user,m,pool,vault,ata,token,authority]= (swap?[1,3,0,7,5,11,15]:v2?[13,1,10,11,14,3,25]:[6,2,3,4,5,sale?9:8,10]).map(i=>a[i]);
   if(user!==actor||m!==mint||!tokens.has(token)||authority!==derived(p,[Buffer.from('__event_authority')])||(!swap&&pool!==derived(p,[Buffer.from('bonding-curve'),key(mint).toBuffer()])))continue;
   if(!swap&&a[v2?26:11]!==p||swap&&a[16]!==p)continue;
   const valid=(account,owner)=>{
    const rows=balances.filter(q=>keys[q.accountIndex]===account);
    return rows.length>0&&rows.every(q=>q.programId===token&&q.mint===mint&&q.owner===owner);
   };
   if(!valid(vault,pool)||!valid(ata,user))continue;
   const children=[];
   for(let j=index+1;j<g.length&&g[j].stackHeight>2;j++)if(g[j].stackHeight===3)children.push([j,g[j]]);
   const ev=children.filter(([,z])=>z.programId===p&&z.accounts?.length===1&&z.accounts[0]===authority);
   if(ev.length!==1)continue;
   const b=decodeInstructionBytes(ev[0][1].data);
   const tag=swap?(sale?'3e2f370aa503dc2a':'67f4521f2cf57777'):'bddb7fd34ee661ee';
   if(b?.subarray(0,16).toString('hex')!=='e445a52e51cb9a1d'+tag)continue;
   if(swap?(address(b,128)!==pool||address(b,160)!==actor||address(b,192)!==ata||address(b,224)!==a[6]):(address(b,16)!==mint||address(b,65)!==actor||b[64]!==Number(!sale)))continue;
   if(b.readBigInt64LE(swap?16:97)!==BigInt(tx.blockTime))continue;
   const qty=b.readBigUInt64LE(swap?24:56);
   const moves=children.filter(([,z])=>z.programId===token&&z.parsed?.type==='transferChecked'&&z.parsed.info.mint===mint);
   if(qty===0n||moves.length!==1)continue;
   const [inner,move]=moves[0],f=move.parsed.info;
   if(f.authority!==(sale?actor:pool)||f.source!==(sale?ata:vault)||f.destination!==(sale?vault:ata)||f.tokenAmount.amount!==qty.toString())continue;
   out.push({mint,signature,slot:tx.slot,outer,inner,program:p,invokingProgram:parent,actor,pool,side:sale?'sell':'buy',amountRaw:qty.toString(),actorSigned:false,creatorAttribution:null,beneficialOwner:null,creatorScoreEligible:false});
  }
  return out;
 }catch{return []}
}
