import {PublicKey} from '@solana/web3.js';
export const DBC_LEGACY_TRADE_DECODER='meteora-dbc-legacy-two-event-exact-in-v1';
const raw=n=>typeof n==='string'&&/^(0|[1-9][0-9]*)$/.test(n)&&BigInt(n)<=18446744073709551615n;
const address=n=>{try{return typeof n==='string'&&new PublicKey(n).toBase58()===n;}catch{return false;}};
/** Runtime archive producer contract. Immutable archive provenance is checked
 * separately by the existing archive reader; a public object is not authority. */
export function validLegacyDbcTradeContract(e){try{
 if(e.decoderVersion!==DBC_LEGACY_TRADE_DECODER||!['PURCHASE','VERIFIED_SALE'].includes(e.type)||e.protocol!=='meteora_dbc'||e.protocolInstruction!=='swap'||e.settlementVerified!==true||e.instructionVerified!==true||e.independentlyVerified!==true||e.runtimeInvocationVerified!==true||e.historyComplete!==false||!/^[a-f0-9]{64}$/.test(e.receiptSha256)||!Number.isSafeInteger(e.slot)||e.slot<0||!Number.isSafeInteger(e.instructionIndex)||e.instructionIndex<0||!Number.isSafeInteger(e.innerInstructionIndex)||e.innerInstructionIndex<0)return false;
 if(![e.mint,e.creator,e.quoteMint,e.sourceTokenAccount,e.destinationTokenAccount,e.protocolInputMint,e.protocolOutputMint].every(address)||e.sourceTokenAccount===e.destinationTokenAccount||e.protocolInputMint===e.protocolOutputMint||![e.amountRaw,e.quoteAmountRaw,e.quoteDebitIncludingObservedFeesRaw,e.grossInputAmountRaw,e.inputAfterTradingFeesRaw].every(raw)||BigInt(e.amountRaw)<=0n||BigInt(e.quoteAmountRaw)<=0n||e.quoteDebitIncludingObservedFeesRaw!==e.quoteAmountRaw||BigInt(e.inputAfterTradingFeesRaw)>BigInt(e.grossInputAmountRaw))return false;
 const sale=e.type==='VERIFIED_SALE';if((sale?e.amountRaw:e.quoteAmountRaw)!==e.grossInputAmountRaw)return false;if(e.mint!==(sale?e.protocolInputMint:e.protocolOutputMint)||e.quoteMint!==(sale?e.protocolOutputMint:e.protocolInputMint)||e.targetBoundaryNetRaw!==(sale?'-':'')+e.amountRaw)return false;
 if(e.quoteSettlement!==(e.quoteMint==='So11111111111111111111111111111111111111112'?'verified_native_and_wrapped_sol_boundary':'verified_counter_asset_transfers'))return false;
 const fees=e.observedSwapFees;if(!fees||fees.denominationVerified!==false||fees.mint!==undefined||![fees.tradingFeeRaw,fees.protocolFeeRaw,fees.referralFeeRaw].every(raw)||fees.referralFeeRaw!=='0')return false;
 const s=e.normalizationScope;if(!s)return false;if(s.accountingBoundary==='whole_transaction')return Object.keys(s).length===1;
 return s.accountingBoundary==='after_verified_initialization_before_swap'&&Object.keys(s).length===5&&Number.isSafeInteger(s.initializationInstructionIndex)&&s.initializationInstructionIndex>=0&&s.initializationInstructionIndex<e.instructionIndex&&raw(s.creatorInitializationNativeDebitRaw)&&raw(s.mintIssuanceIntoPoolRaw)&&BigInt(s.mintIssuanceIntoPoolRaw)>0n&&s.metadataFundingDistinctFromSwap===true;
 }catch{return false;}}
