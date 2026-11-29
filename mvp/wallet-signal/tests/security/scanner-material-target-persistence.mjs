import assert from 'node:assert/strict';
/** Actual SQL assertions, only in the already validated disposable CI database. */
export async function verifyMaterialTargetPersistence(db){
 const c=db.connectionParameters;if(!['127.0.0.1','localhost'].includes(c.host)||Number(c.port)!==5432||c.database!=='scanner_security_test')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
 const mint='D'.repeat(32),creator='E'.repeat(32),source='F'.repeat(32),destination='G'.repeat(32),recipient='H'.repeat(32),signature='J'.repeat(88),observedAt=new Date().toISOString(),owner='d2ce718a-96db-44ab-8d75-457bd245db5c';
 const sourceEvent={mint,creator,signature,instructionIndex:2,innerInstructionIndex:null,slot:500,timestamp:1795881600,amountRaw:'9007199254740993',type:'EXTERNAL_TRANSFER_OUT',sourceTokenAccount:source,destinationTokenAccount:destination,independentlyVerified:true,instructionVerified:true,materialTargetProofVerified:true,decoderVersion:'material-transfer-target-v1',evidenceProvenance:{mint,transactionSignature:signature,instructionIdentifier:signature+':2:outer',slot:500,amountRaw:'9007199254740993',decoderVersion:'material-transfer-target-v1',sourceProvider:'fixture',sourceMethod:'getTransactionsForAddress',observedAt}};
 const fact={mint,creator,signature,instructionIndex:2,innerInstructionIndex:null,slot:500,timestamp:1795881600,amountRaw:sourceEvent.amountRaw,decimals:6,sourceTokenAccount:source,destinationTokenAccount:destination,recipientAuthorityAtTransfer:recipient,tokenProgram:'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',classification:'verified_external_transfer',saleEstablished:false,recipientCreatorControlEstablished:false,evidenceType:'material_transfer_target',decoderVersion:'material-transfer-target-v1',verificationStatus:'verified_material_transfer_target',supplyRawAtObservation:'10000000000000000',sourceProvider:'fixture',sourceMethod:'getTransactionsForAddress',observedAt,sourceEvent,historyComplete:false};
 const observation={mint,status:'investigation_completed',creator:{creator,events:[]},materialTransferTargetFacts:[fact],adaptiveCreator:{paginationRemaining:true}};
 await db.query('set role service_role');
 assert.equal((await db.query('select public.scanner_claim_investigation_v1($1,$2) as r',[mint,owner])).rows[0].r.status,'claimed');
 assert.equal((await db.query('select public.scanner_finish_investigation_v1($1,$2,$3) as r',[mint,owner,observation])).rows[0].r,true);
 assert.equal((await db.query("select amount_raw::text from public.scanner_token_fact_evidence where mint=$1 and evidence_type='material_transfer_target'",[mint])).rows[0].amount_raw,fact.amountRaw);
 assert.equal((await db.query("select public.scanner_retain_material_targets_v1('runtime','',$1) as n",[observation])).rows[0].n,0);
 const conflict=structuredClone(observation);conflict.materialTransferTargetFacts[0].recipientAuthorityAtTransfer='K'.repeat(32);
 assert.equal((await db.query("select public.scanner_retain_material_targets_v1('runtime','',$1) as n",[conflict])).rows[0].n,1,'immutable authority conflicts must append for quarantine');
 assert.equal((await db.query("select count(*)::int n from public.scanner_token_fact_evidence where mint=$1 and namespace='runtime'",[mint])).rows[0].n,2);
 await db.query('insert into public.scanner_qualification_observations(run_id,candidate_sha,mint,phase,observation,metrics) values($1,$2,$3,$4,$5,$6)',['2-1','c'.repeat(40),mint,'cold',observation,{}]);
 assert.equal((await db.query("select count(*)::int n from public.scanner_token_fact_evidence where mint=$1 and namespace='qualification:2-1' and candidate_sha=$2",[mint,'c'.repeat(40)])).rows[0].n,1);
 const malformed=structuredClone(observation);malformed.materialTransferTargetFacts[0].sourceEvent.amountRaw='7';
 await db.query("update public.scanner_token_investigations set expires_at=clock_timestamp()-interval '1 second' where mint=$1",[mint]);
 assert.equal((await db.query('select public.scanner_claim_investigation_v1($1,$2) as r',[mint,owner])).rows[0].r.status,'claimed');
 await assert.rejects(db.query('select public.scanner_finish_investigation_v1($1,$2,$3)',[mint,owner,malformed]),/MATERIAL_TARGET_SOURCE_EVENT_INVALID/);
 assert.equal((await db.query('select status from public.scanner_token_investigations where mint=$1',[mint])).rows[0].status,'running','archive rejection must roll CAS update back');
 const wrong=structuredClone(observation);wrong.materialTransferTargetFacts[0].mint='L'.repeat(32);await assert.rejects(db.query("select public.scanner_retain_material_targets_v1('runtime','',$1)",[wrong]),/MATERIAL_TARGET_IDENTITY_MISMATCH/);
 await assert.rejects(db.query('delete from public.scanner_token_fact_evidence where mint=$1',[mint]),/permission denied/);
 for(const role of ['anon','authenticated']){await db.query('reset role');await db.query('set role '+role);await assert.rejects(db.query("select public.scanner_retain_material_targets_v1('runtime','',$1)",[observation]),/permission denied/);}
 await db.query('reset role');
 assert.equal((await db.query("select bool_and(not prosecdef) as ok from pg_proc where oid in ('public.scanner_retain_material_targets_v1(text,text,jsonb)'::regprocedure,'public.scanner_archive_material_targets_v1()'::regprocedure)")).rows[0].ok,true);
 return {materialTargetAtomicPersistence:true,targetConflictVariantsPreserved:true,targetQualificationIsolation:true,targetArchiveFailureRollback:true,targetServiceOnlyAccess:true};
}
