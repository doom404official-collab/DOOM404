import test from 'node:test';import assert from 'node:assert/strict';import {Keypair} from '@solana/web3.js';
import {restoreTokenIssuanceArchiveRows} from '../lib/tokenFactArchiveRestore.mjs';
import {retainTokenIssuanceFacts} from '../lib/tokenIssuanceFacts.mjs';
import {createTokenInvestigationStore} from '../lib/tokenInvestigationStore.mjs';
import {investigateToken} from '../lib/boundedTokenInvestigation.mjs';
const address=()=>Keypair.generate().publicKey.toBase58(),mint=address(),destination=address(),authority=address(),owner=address(),now=Date.parse('2026-11-29T10:00:00Z');
function row(index=0,amount='9007199254740993',after=amount){
 const e={mint,signature:'4'.repeat(88),instructionIndex:index,innerInstructionIndex:null,slot:25,timestamp:1,evidenceType:'token_issuance',type:'TOKEN_ISSUANCE',amountRaw:amount,decimals:9,tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',destinationTokenAccount:destination,observedMintAuthority:authority,authorityRole:'mint_instruction_authority',authorityAuthorization:'direct_transaction_signer',recipientAuthorityAtTransaction:owner,allocationBalanceVerified:true,balanceBeforeRaw:'0',balanceAfterRaw:after,tokenProgramBinding:'instruction_and_explicit_balance_metadata',verificationStatus:'verified_instruction_and_destination_balance',instructionVerified:true,economicCreatorEstablished:false,issuerIdentityEstablished:false,beneficialOwnershipEstablished:false,decoderVersion:'direct-token-issuance-facts-v1',sourceProvider:'helius',sourceMethod:'getTransactionsForAddress',observedAt:'2026-11-28T12:00:00Z',historyComplete:false};
 return {namespace:'runtime',candidate_sha:'',mint,signature:e.signature,instruction_id:e.signature+':'+index+':outer',evidence_type:e.evidenceType,decoder_version:e.decoderVersion,amount_raw:amount,slot:'25',block_timestamp:'1',subject_token_account:destination,origin_signature:null,token_program:e.tokenProgram,source_provider:e.sourceProvider,source_method:e.sourceMethod,observed_at:e.observedAt,attribution_basis:'direct_token_issuance_instruction_no_creator_inference',verification_status:e.verificationStatus,evidence:e};
}
test('issuance archive restores exact integers and whole destination reconciliation groups without creator attribution',()=>{
 const out=restoreTokenIssuanceArchiveRows([row(0,'7','16'),row(1,'9','16')],{mint,now});assert.equal(out.groups.length,1);assert.deepEqual(out.groups[0].map(e=>e.amountRaw),['7','9']);assert.equal(out.groups[0][0].economicCreatorEstablished,false);
 assert.equal(restoreTokenIssuanceArchiveRows([row()],{mint,now}).groups[0][0].amountRaw,'9007199254740993');
});
test('partial destination groups, changed instruction variants and obsolete producers quarantine entire transactions',()=>{
 for(const rows of [[row(0,'7','16')],[row(),row(0,'7')]]){const out=restoreTokenIssuanceArchiveRows(rows,{mint,now});assert.equal(out.groups.length,0);assert.deepEqual(out.quarantinedSignatures,['4'.repeat(88)]);}
 const obsolete=row();obsolete.decoder_version=obsolete.evidence.decoderVersion='old-issuance-v0';const out=restoreTokenIssuanceArchiveRows([obsolete],{mint,now});assert.equal(out.groups.length,0);assert.equal(out.quarantinedSignatures.length,1);
});
test('archive identity, provenance and proof-boundary contamination fails closed',()=>{
 for(const change of [r=>r.namespace='qualification:1-1',r=>r.candidate_sha='a'.repeat(40),r=>r.mint=address(),r=>r.amount_raw='7',r=>r.subject_token_account=address(),r=>r.source_method='wrong',r=>r.evidence.observedAt='2099-01-01',r=>r.evidence_type='recipient_account_transfer']){const r=row();change(r);assert.throws(()=>restoreTokenIssuanceArchiveRows([r],{mint,now}),/INTEGRITY/);}
});
test('stronger archived balance proof replaces instruction-only evidence without changing economic roles',()=>{
 const strong=row(),weak=structuredClone(strong);weak.evidence.allocationBalanceVerified=false;weak.verification_status=weak.evidence.verificationStatus='verified_finalized_instruction_only';weak.evidence.balanceBeforeRaw=weak.evidence.balanceAfterRaw=weak.evidence.recipientAuthorityAtTransaction=null;
 const archive=restoreTokenIssuanceArchiveRows([weak,strong],{mint,now}),result=retainTokenIssuanceFacts({mint,recovered:archive.groups});assert.equal(result.evidence.facts.length,1);assert.equal(result.evidence.facts[0].allocationBalanceVerified,true);assert.equal(result.evidence.creatorIdentityInferred,false);
});
test('issuance restore reads only runtime issuance rows using text integers and bounded stream',async()=>{
 let url;const store=createTokenInvestigationStore({env:{SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'fixture'},now:()=>now,fetchImpl:async u=>{url=new URL(u);return Response.json([row()]);}});
 assert.equal((await store.readIssuanceFacts(mint)).groups.length,1);assert.equal(url.searchParams.get('namespace'),'eq.runtime');assert.equal(url.searchParams.get('candidate_sha'),'eq.');assert.equal(url.searchParams.get('evidence_type'),'eq.token_issuance');assert.equal(url.searchParams.get('mint'),'eq.'+mint);assert.equal(url.searchParams.get('limit'),'513');assert.match(url.searchParams.get('select'),/amount_raw::text,slot::text,block_timestamp::text/);
});
test('core restores issuance after total observation loss even when no creator can be established',async()=>{
 const out=await investigateToken({mint,now:()=>now,loadIssuanceFacts:async()=>restoreTokenIssuanceArchiveRows([row()],{mint,now}),rpc:async method=>method==='getTransactionsForAddress'?{data:[]}:{value:[]}});
 assert.equal(out.tokenIssuanceEvidence.facts[0].amountRaw,'9007199254740993');assert.equal(out.creator.creator,undefined);assert.equal(out.historyComplete,false);assert.equal(out.tokenIssuanceEvidence.creatorIdentityInferred,false);assert.equal(out.issuanceArchiveRestoration.status,'runtime_archive_restored');assert.ok(out.execution.requests<=18);
});
test('archived transaction quarantine cannot leave a conflicting previously retained issuance accepted',async()=>{
 const old=row(),bad=row(0,'7','16'),previous={mint,tokenIssuanceEvidence:{schemaVersion:1,mint,facts:[old.evidence]}};
 const out=await investigateToken({mint,previousObservation:previous,now:()=>now,loadIssuanceFacts:async()=>restoreTokenIssuanceArchiveRows([bad],{mint,now}),rpc:async method=>method==='getTransactionsForAddress'?{data:[]}:{value:[]}});
 assert.equal(out.tokenIssuanceEvidence.facts.length,0);assert.equal(out.issuanceArchiveRestoration.quarantinedTransactions,1);assert.ok(out.tokenIssuanceDiagnostics.some(d=>d.reason==='archived_issuance_transaction_quarantined'));
});
