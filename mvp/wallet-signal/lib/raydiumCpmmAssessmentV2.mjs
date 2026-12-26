import {verifiedPoolAccountFacts} from './verifiedPoolAccountFacts.mjs';
import {unpackMint,unpackAccount} from '@solana/spl-token';
import {PublicKey} from '@solana/web3.js';
import {createHash} from 'node:crypto';
import BN from 'bn.js';
import {CpmmPoolInfoLayout,CpmmConfigInfoLayout,CurveCalculator,getPdaPoolAuthority,getPdaVault,getPdaLpMint} from '@raydium-io/raydium-sdk-v2';
import {inspectTokenVault} from './liquidityVaultEvidence.mjs';
import {decodeToken2022BinaryMint} from './token2022BinaryMint.mjs';
export const RAYDIUM_CPMM_PROGRAM='CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C';
const SOL='So11111111111111111111111111111111111111112',USDC='EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',TOKEN='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const bn=x=>new BN(String(x));const pct=(n,d)=>Number(BigInt(n)*100000000n/BigInt(d))/1000000;
export function decodeCpmmPool(account){
 try{if(account?.owner.toBase58()!==RAYDIUM_CPMM_PROGRAM||account.executable!==false||!account.data.subarray(0,8).equals(createHash('sha256').update('account:PoolState').digest().subarray(0,8))||account.data.length!==CpmmPoolInfoLayout.span)return null;return CpmmPoolInfoLayout.decode(account.data);}catch{return null;}
}
export function projectRaydiumCpmmV2(raw,mint,{onReject,includeControlOnly=false}={}){
 const reject=reason=>{if(typeof onReject==='function')onReject(reason);return null;};
 try{
  if(raw?.schemaVersion!==1||raw.commitment!=='finalized'||!Number.isSafeInteger(raw.response?.context?.slot)||!Number.isFinite(Date.parse(raw.observedAt))||raw.addresses?.length<7)return null;
  const addresses=raw.addresses,accounts=raw.response.value.map(a=>{if(!a||a.executable!==false||a.data?.[1]!=='base64')throw Error();const d=Buffer.from(a.data[0],'base64');if(d.toString('base64')!==a.data[0]||d.length!==a.space)throw Error();return {...a,data:d,owner:new PublicKey(a.owner)};});
  const pool=decodeCpmmPool(accounts[0]);if(!pool||![pool.mintA.toBase58(),pool.mintB.toBase58()].includes(mint))return null;
  if(![0,1,2].includes(pool.feeOn)||(pool.status&~7)!==0)return reject('fee_or_status_configuration_unsupported');
  const isA=pool.mintA.toBase58()===mint,quoteMint=isA?pool.mintB:pool.mintA;
  const noQuote=![SOL,USDC].includes(quoteMint.toBase58());
  if(noQuote&&includeControlOnly!==true)return reject('quote_mint_unsupported');
  const protocol=new PublicKey(RAYDIUM_CPMM_PROGRAM),authority=getPdaPoolAuthority(protocol).publicKey.toBase58();
  if(addresses[1]!==pool.vaultA.toBase58()||addresses[2]!==pool.vaultB.toBase58()||addresses[3]!==pool.mintA.toBase58()||addresses[4]!==pool.mintB.toBase58()||addresses[5]!==pool.mintLp.toBase58()||addresses[6]!==pool.configId.toBase58()||accounts[6].owner.toBase58()!==RAYDIUM_CPMM_PROGRAM||!accounts[6].data.subarray(0,8).equals(createHash('sha256').update('account:AmmConfig').digest().subarray(0,8)))return null;
  if(getPdaVault(protocol,new PublicKey(addresses[0]),pool.mintA).publicKey.toBase58()!==addresses[1]||getPdaVault(protocol,new PublicKey(addresses[0]),pool.mintB).publicKey.toBase58()!==addresses[2]||getPdaLpMint(protocol,new PublicKey(addresses[0])).publicKey.toBase58()!==addresses[5])return null;
  const a=inspectTokenVault(accounts[1],addresses[3]),b=inspectTokenVault(accounts[2],addresses[4]);if(!a.verified||!b.verified||a.authority!==authority||b.authority!==authority||a.tokenProgram!==accounts[3].owner.toBase58()||b.tokenProgram!==accounts[4].owner.toBase58()||pool.mintProgramA.toBase58()!==a.tokenProgram||pool.mintProgramB.toBase58()!==b.tokenProgram||accounts[5].owner.toBase58()!==TOKEN)return null;
  const mintInfo=(i)=>{const account=accounts[i];if(account.owner.toBase58()===TOKEN&&account.data.length===82){if(account.data.readUInt32LE(0)>1||account.data.readUInt32LE(46)>1)return null;const m=unpackMint(new PublicKey(addresses[i]),account,new PublicKey(TOKEN));return m.isInitialized?{mintAuthority:m.mintAuthority?.toBase58()??null,freezeAuthority:m.freezeAuthority?.toBase58()??null,supply:m.supply.toString(),decimals:m.decimals}:null;}const decoded=decodeToken2022BinaryMint(account,addresses[i])?.data?.parsed?.info;if(decoded?.extensions?.some(e=>!['metadataPointer','tokenMetadata'].includes(e.extension)))return null;return decoded;};
  const ma=mintInfo(3),mb=mintInfo(4),lp=mintInfo(5);if(!ma||!mb||!lp||lp.mintAuthority!==authority||lp.freezeAuthority!==null||ma.decimals!==pool.mintDecimalA||mb.decimals!==pool.mintDecimalB||lp.decimals!==pool.lpDecimals)return reject('mint_layout_or_controls_unsupported');
  const ra=bn(a.rawAmount).sub(pool.protocolFeesMintA).sub(pool.fundFeesMintA).sub(pool.creatorFeesMintA),rb=bn(b.rawAmount).sub(pool.protocolFeesMintB).sub(pool.fundFeesMintB).sub(pool.creatorFeesMintB);
  const x=isA?ra:rb,y=isA?rb:ra,baseInfo=isA?ma:mb,quoteInfo=isA?mb:ma;if(x.lten(0)||y.lten(0)||pool.lpAmount.lten(0)||bn(lp.supply).gt(pool.lpAmount))return reject('reserve_or_lp_denominator_invalid');
  const config=CpmmConfigInfoLayout.decode(accounts[6].data);if(config.tradeFeeRate.gten(1000000)||config.creatorFeeRate.gten(1000000)||config.protocolFeeRate.add(config.fundFeeRate).gtn(1000000))return null;
  if(noQuote){
   // No price or scored withdrawal component. Preserve the validated LP upper bound.
   return {protocol:'raydium_cpmm',controlOnly:true,mint,pool:addresses[0],slot:raw.response.context.slot,observedAt:raw.observedAt,
    commitment:raw.commitment,withdrawal:{actualRightsVerified:false,lpClaimOnlyMaxPct:pct(lp.supply,pool.lpAmount.toString()),
    outstandingLpRaw:lp.supply,protocolLpDenominatorRaw:pool.lpAmount.toString(),withdrawalsEnabled:(pool.status&2)===0},
    limitations:['quote_mint_unsupported']};
  }
  const unit=quoteMint.toBase58()===SOL?'SOL':'USDC',sizes=unit==='SOL'?[1,10,100]:[100,1000,10000];
  const feeOnInput=pool.feeOn===0||pool.feeOn===1&&isA||pool.feeOn===2&&!isA;
  const saleBlocked=!!(pool.status&4)||pool.openTime.gt(bn(Math.floor(Date.parse(raw.observedAt)/1000)));
  const delegatedVault=[1,2].some(i=>{const d=accounts[i].data;return d.readUInt32LE(72)!==0&&d.readBigUInt64LE(121)>0n&&new PublicKey(d.subarray(76,108)).toBase58()!==authority;});
  const quotes=sizes.map(size=>{if(saleBlocked)return {referenceNotional:size,quoteSymbol:unit,quoteOutputRaw:null,impactIncludingFeesPct:null,executable:false,reason:"swaps_disabled_or_not_open"};const notional=bn(size).mul(bn(10).pow(bn(quoteInfo.decimals))),amount=notional.mul(x).div(y);if(amount.lten(0))throw Error();const r=CurveCalculator.swapBaseInput(amount,x,y,config.tradeFeeRate,pool.enableCreatorFee?config.creatorFeeRate:bn(0),config.protocolFeeRate,config.fundFeeRate,feeOnInput);const spot=amount.mul(y).div(x);return {referenceNotional:size,quoteSymbol:unit,baseInputRaw:amount.toString(),quoteOutputRaw:r.outputAmount.toString(),impactIncludingFeesPct:pct(spot.sub(r.outputAmount).toString(),spot.toString())};});
  const maxClaim=pct(lp.supply,pool.lpAmount.toString());
  const withdrawalsEnabled=(pool.status&2)===0;
  const flags=[{id:'protocol_upgrade_scope',severity:'information',detail:'Raydium CPMM current LP redemption rules verified; program upgrade authority and LP-lock program custody are separate evidence.'}];if(saleBlocked)flags.push({id:'selling_disabled',severity:'critical',detail:'Raydium CPMM swaps are currently disabled or their configured opening time has not been reached.'});if(!withdrawalsEnabled)flags.push({id:'withdrawals_disabled',severity:'high',detail:'Raydium CPMM pool state currently disables LP withdrawal; administrative changes and lock custody are separate evidence.'});if(delegatedVault)flags.push({id:"external_vault_delegate",severity:"critical",detail:"A pool vault retains an external spending delegate. LP claims alone do not bound withdrawal exposure."});if(maxClaim>20)flags.push({id:'outstanding_lp_withdrawal_upper_bound',severity:'high',detail:'Outstanding LP supply can potentially redeem a material reserve share; program locks may constrain individual holders and are not certified here.'});
  return {accountEvidence:verifiedPoolAccountFacts(raw,{protocol:'raydium_cpmm',decoderVersion:'@raydium-io/raydium-sdk-v2@0.2.87-alpha',pool:raw.addresses[0]}),evidenceId:createHash('sha256').update(JSON.stringify({slot:raw.response.context.slot,addresses:raw.addresses,accounts:raw.response.value.map(a=>a?.data)})).digest('hex'),version:2,mint,pool:addresses[0],protocol:'raydium_cpmm',decoder:'@raydium-io/raydium-sdk-v2@0.2.87-alpha',observedAt:raw.observedAt,slot:raw.response.context.slot,provider:raw.provider,commitment:'finalized',atomic:true,baseReserveRaw:x.toString(),quoteReserveRaw:y.toString(),baseDecimals:baseInfo.decimals,quoteDecimals:quoteInfo.decimals,mintSupplyRaw:baseInfo.supply,referenceQuotes:quotes,liquidityToMarketCapPct:BigInt(baseInfo.supply)>0n?pct(2n*BigInt(x.toString()),baseInfo.supply):null,valuationDefinition:'Two-sided CPMM liquidity / spot fully diluted valuation in the quote asset.',executableDepth:{verified:true,method:'protocol_state_calculation',transactionSimulation:false},withdrawal:{maxCurrentWithdrawalPct:delegatedVault?null:maxClaim,lpClaimOnlyMaxPct:maxClaim,maxQuoteClaimRaw:y.mul(bn(lp.supply)).div(pool.lpAmount).toString(),outstandingLpRaw:lp.supply,protocolLpDenominatorRaw:pool.lpAmount.toString(),lpHolders:[],currentInstructionRulesOnly:true,currentRedemptionRulesVerified:true,actualRightsVerified:false,custodyCoverageComplete:false,withdrawalsEnabled,withdrawalDisableFlagAssessed:true,adminOrProgramUpgradeRiskAssessed:false},flags,limitations:['Raydium CPMM calculations are not applied to AMM v4, CLMM, stable pools or unrelated architectures.','Token-2022 transfer fees and other unsupported transfer controls require separate quote handling.','LP locks and all-pool inventory are unverified; withdrawal exposure is a conservative upper bound.']};
 }catch{return reject('protocol_calculation_unavailable');}
}

// Same-bank CPMM evidence. Required signer is a protocol account role, not
// proof that a person controls a key or that redemption will succeed.
export function observeCpmmRedemption(raw,mint,tokenAccounts){
 try{
  if(!Array.isArray(tokenAccounts)||!tokenAccounts.length||tokenAccounts.length>64||
    new Set(tokenAccounts).size!==tokenAccounts.length||new Set(raw.addresses).size!==raw.addresses.length||
    raw.addresses.length!==raw.response.value.length)return null;
  const addresses=raw.addresses.slice(0,7);
  const check=projectRaydiumCpmmV2({...raw,addresses,response:{context:raw.response.context,value:raw.response.value.slice(0,7)}},mint,{includeControlOnly:true});
  if(!check)return null;
  function get(k){
   const v=raw.response.value[raw.addresses.indexOf(k)];
   if(v?.executable!==false||v.data[1]!=='base64')throw Error();
   const data=Buffer.from(v.data[0],'base64');
   if(data.length!==v.space||data.toString('base64')!==v.data[0])throw Error();
   return {...v,data,owner:new PublicKey(v.owner)};
  }
  const pool=decodeCpmmPool(get(addresses[0]));
  const den=BigInt(pool.lpAmount.toString()),supply=BigInt(check.withdrawal.outstandingLpRaw);
  const reserves=['A','B'].map((key,i)=>{
   const v=get(addresses[i+1]);
   if(v.owner.toBase58()!==TOKEN||v.data[108]!==1||v.data.readUInt32LE(72)!==0)throw Error();
   return ['protocolFeesMint','fundFeesMint','creatorFeesMint'].reduce((n,f)=>n-BigInt(pool[f+key].toString()),v.data.readBigUInt64LE(64));
  });
  if(reserves.some(n=>n<=0n))return null;
  const rows=tokenAccounts.map(address=>{
   const info=get(address);
   const lp=unpackAccount(new PublicKey(address),info);
   if(!lp.isInitialized||lp.amount<=0n||!lp.mint.equals(pool.mintLp))throw Error();
   const owner=lp.owner.toBase58(),header=raw.response.value[raw.addresses.indexOf(owner)];
   const gross=reserves.map(n=>String(n*lp.amount/den));
   return {address,owner,requiredSigner:owner,raw:String(lp.amount),gross,
    frozen:lp.isFrozen,delegated:!!lp.delegate,poolCreator:pool.poolCreator.equals(lp.owner),
    systemHeader:header?.owner==='11111111111111111111111111111111'&&header.executable===false,onCurve:PublicKey.isOnCurve(lp.owner.toBytes()),
    passesBalanceAndStatus:check.withdrawal.withdrawalsEnabled&&!lp.isFrozen&&gross.every(n=>BigInt(n)>0n),
    actualRights:false,withdrawalObserved:false,beneficiary:null};
  });
  if(rows.reduce((n,r)=>n+BigInt(r.raw),0n)!==supply)return null;
  return {pool:addresses[0],mint,slot:raw.response.context.slot,supply:String(supply),denominator:String(den),enabled:check.withdrawal.withdrawalsEnabled,rows,
    scope:'Signer and gross pro-rata bound only. Beneficial custody, downstream program authority and successful redemption remain unverified.'};
 }catch{return null}
}

// Keep claim observations separate so a second pool or a routed quote can
// supply a price without granting or erasing any pool-specific control.
export function assessCpmmCandidate(raw,mint,controlObservations){
 let reason;
 const observation=projectRaydiumCpmmV2(raw,mint,{includeControlOnly:true,onReject:r=>{reason=r;}});
 if(observation?.controlOnly){
  if(controlObservations.length<2)controlObservations.push(observation);
  return {mint,status:'unsupported_or_incompatible_configuration',reason:'quote_mint_unsupported'};
 }
 return observation?{mint,status:'verified_protocol_calculation',observation}:
  {mint,status:'unsupported_or_incompatible_configuration',reason:reason||'pool_account_binding_or_vault_controls_unverified'};
}
