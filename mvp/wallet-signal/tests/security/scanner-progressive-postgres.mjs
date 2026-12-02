import pg from 'pg';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
const url=new URL(process.env.SCANNER_TEST_DATABASE_URL||'');
if(url.hostname!=='127.0.0.1'||url.port!=='5432'||url.pathname!=='/scanner_security_test'||url.username!=='scanner_fixture')throw Error('ISOLATED_LOCAL_DATABASE_REQUIRED');
const pool=new pg.Pool({connectionString:url.toString(),max:4});
const mint='Z'.repeat(32),owner=randomUUID(),next=randomUUID();
const obs={mint,status:'investigation_completed',observedAt:new Date().toISOString(),adaptiveCreator:{paginationRemaining:true},creator:{events:[]}};
const claim=(c,id)=>c.query('select public.scanner_claim_progressive_investigation_v1($1,$2) r',[mint,id]).then(x=>x.rows[0].r.status);
try{
 await pool.query(await readFile(new URL('../../db/migrations/20261201040000_scanner_progressive_attempt_ledger.sql',import.meta.url),'utf8'));
 await pool.query("insert into public.scanner_token_investigations(mint,status,observation,updated_at,expires_at) values($1,'complete',$2,clock_timestamp()-interval '2 minutes',clock_timestamp()-interval '1 minute')",[mint,obs]);
 const a=await pool.connect(),b=await pool.connect();
 try{
  const results=await Promise.all([claim(a,owner),claim(b,next)]);
  assert.deepEqual(results.sort(),['assessment_in_progress','claimed']);
  const ledger=()=>pool.query('select attempts,last_owner from public.scanner_continuation_attempts where mint=$1',[mint]).then(x=>x.rows[0]);
  const retained=()=>pool.query('select observation from public.scanner_token_investigations where mint=$1',[mint]).then(x=>x.rows[0].observation);
  assert.equal((await ledger()).attempts,1);assert.deepEqual(await retained(),obs);
  await pool.query("update public.scanner_token_investigations set lease_until=clock_timestamp()-interval '1 second' where mint=$1",[mint]);
  assert.equal(await claim(a,randomUUID()),'cached');assert.equal((await ledger()).attempts,1);
  await pool.query("update public.scanner_token_investigations set updated_at=clock_timestamp()-interval '2 minutes' where mint=$1",[mint]);
  await pool.query("update public.scanner_continuation_attempts set last_attempt_at=clock_timestamp()-interval '2 minutes' where mint=$1",[mint]);
  const old=(await ledger()).last_owner, fresh=randomUUID();
  assert.equal(await claim(b,fresh),'claimed');assert.equal((await ledger()).attempts,2);
  assert.equal((await pool.query('select public.scanner_finish_investigation_v1($1,$2,$3) r',[mint,old,obs])).rows[0].r,false);
  assert.deepEqual(await retained(),obs);
  assert.equal((await pool.query('select public.scanner_finish_investigation_v1($1,$2,$3) r',[mint,fresh,obs])).rows[0].r,true);
  assert.equal((await ledger()).attempts,2);
  assert.deepEqual(await retained(),obs);
  await pool.query("update public.scanner_continuation_attempts set attempts=64 where mint=$1",[mint]);
  assert.equal(await claim(a,randomUUID()),'cached');
  assert.equal((await ledger()).attempts,64);
  assert.equal((await pool.query("select has_function_privilege('anon','public.scanner_claim_progressive_investigation_v1(text,uuid)','EXECUTE') allowed")).rows[0].allowed,false);
  await pool.query(await readFile(new URL('../../db/migrations/20261201041000_scanner_progressive_candidates.sql',import.meta.url),'utf8'));
  const alphabet='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
  const candidates=[];
  for(let i=0;i<3;i++){
   const bytes=Buffer.from(randomUUID().replaceAll('-',''),'hex');
   const m='P'+Array.from(bytes,b=>alphabet[b%alphabet.length]+alphabet[Math.floor(b/alphabet.length)]).join('');
   assert.equal((await pool.query('select count(*)::int n from public.scanner_token_investigations where mint=$1',[m])).rows[0].n,0,'fixture mint must be unused');
   candidates.push(m);
  }
  for(const m of candidates)await pool.query("insert into public.scanner_token_investigations(mint,status,observation,updated_at,expires_at) values($1,'complete',$2,clock_timestamp()-interval '2 minutes',clock_timestamp()-interval '1 minute')",[m,{...obs,mint:m}]);
  await pool.query("update public.scanner_token_investigations set status='running',lease_owner=$2,lease_until=clock_timestamp()-interval '1 second' where mint=$1",[candidates[1],randomUUID()]);
  const page=async after=>(await pool.query('select mint from public.scanner_select_progressive_candidates_v1($1,1)',[after])).rows.map(x=>x.mint);
  // Traverse pages even when earlier candidates remain eligible.
  let after='',found=[];for(let i=0;i<64;i++){const p=await page(after);if(!p.length)break;assert.ok(p[0]>after);found.push(p[0]);after=p[0];}
  for(const m of candidates)assert.ok(found.includes(m));
  assert.ok(!found.includes(mint),'exhausted attempt ledger excluded');
  await pool.query("update public.scanner_token_investigations set lease_until=clock_timestamp()+interval '1 minute' where mint=$1",[candidates[1]]);
  assert.ok(!(await pool.query("select mint from public.scanner_select_progressive_candidates_v1('',64)")).rows.some(x=>x.mint===candidates[1]));
  for(const role of ['anon','authenticated'])assert.equal((await pool.query("select has_function_privilege($1,'public.scanner_select_progressive_candidates_v1(text,integer)','EXECUTE') allowed",[role])).rows[0].allowed,false);
  await assert.rejects(pool.query("select * from public.scanner_select_progressive_candidates_v1('',65)"),/INVALID_CANDIDATE_PAGE/);
  await pool.query(await readFile(new URL('../../db/migrations/20261201042000_scanner_historical_scheduler_cursor.sql',import.meta.url),'utf8'));
  const eligible=async()=> (await pool.query("select mint from public.scanner_select_progressive_candidates_v1('',64)")).rows.map(x=>x.mint);
  const tick=async c=>(await c.query('select public.scanner_next_progressive_candidate_v1() r')).rows[0].r;
  const expected=await eligible();assert.ok(expected.length>=2&&expected.length<64);
  const first=await Promise.all([tick(a),tick(b)]);
  assert.deepEqual(first.map(x=>x.mint).sort(),expected.slice(0,2).sort());
  const restart=new pg.Client({connectionString:url.toString()});await restart.connect();
  try{
   const observed=[];
   for(let i=0;i<expected.length*2;i++)observed.push((await tick(restart)).mint);
   const rotated=[...expected.slice(2),...expected.slice(0,2)];
   assert.deepEqual(observed,[...rotated,...rotated]);
   const cooled=expected[0];
   await pool.query('update public.scanner_token_investigations set updated_at=clock_timestamp() where mint=$1',[cooled]);
   const remaining=await eligible();assert.ok(!remaining.includes(cooled));
   const round=[];for(let i=0;i<remaining.length;i++)round.push((await tick(restart)).mint);
   assert.deepEqual(round.sort(),remaining.slice().sort());
   for(const role of ['anon','authenticated'])assert.equal((await pool.query("select has_function_privilege($1,'public.scanner_next_progressive_candidate_v1()','EXECUTE') allowed",[role])).rows[0].allowed,false);
  }finally{await restart.end();}
  await pool.query(await readFile(new URL('../../db/migrations/20261201043000_scanner_unify_continuation_claims.sql',import.meta.url),'utf8'));
  const beforeRollback=await retained();
  const beforeAttempts=await ledger();
  const legacy=(await pool.query('select public.scanner_claim_investigation_v1($1,$2) r',[mint,randomUUID()])).rows[0].r;
  assert.equal(legacy.status,'cached','legacy claim cannot bypass exhausted continuation budget');
  assert.deepEqual(await ledger(),beforeAttempts);
  assert.deepEqual(await retained(),beforeRollback);
  // Existing immutable archives must survive mixed-version execution.
  const archive=async()=>Promise.all(['scanner_creator_evidence','scanner_token_fact_evidence'].map(table=>pool.query('select to_jsonb(t) as row from public.'+table+' t order by to_jsonb(t)::text').then(x=>x.rows)));
  const archived=await archive();assert.ok(archived.every(x=>x.length>0),'existing immutable fixtures required');
  const mixedMint=candidates[2], mixedObs={...obs,mint:mixedMint};
  await pool.query("update public.scanner_token_investigations set updated_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute' where mint=$1",[mixedMint]);
  const mixedClaim=async(c,legacy,id)=>(await c.query('select public.'+(legacy?'scanner_claim_investigation_v1':'scanner_claim_progressive_investigation_v1')+'($1,$2) r',[mixedMint,id])).rows[0].r.status;
  const ids=[randomUUID(),randomUUID()];
  const mixed=await Promise.all([mixedClaim(a,true,ids[0]),mixedClaim(b,false,ids[1])]);
  assert.deepEqual(mixed.slice().sort(),['assessment_in_progress','claimed']);
  const mixedLedger=async()=> (await pool.query('select attempts,last_owner from public.scanner_continuation_attempts where mint=$1',[mixedMint])).rows[0];
  assert.equal((await mixedLedger()).attempts,1);
  const stale=(await mixedLedger()).last_owner;
  await pool.query("update public.scanner_token_investigations set lease_until=clock_timestamp()-interval '1 second' where mint=$1",[mixedMint]);
  assert.equal(await mixedClaim(a,true,randomUUID()),'cached');
  assert.equal(await mixedClaim(b,false,randomUUID()),'cached');
  assert.equal((await mixedLedger()).attempts,1);
  assert.deepEqual(await archive(),archived);
  await pool.query("update public.scanner_token_investigations set updated_at=clock_timestamp()-interval '2 minutes' where mint=$1",[mixedMint]);
  await pool.query("update public.scanner_continuation_attempts set last_attempt_at=clock_timestamp()-interval '2 minutes' where mint=$1",[mixedMint]);
  const recovered=randomUUID();
  assert.equal(await mixedClaim(a,true,recovered),'claimed');
  assert.equal((await mixedLedger()).attempts,2);
  assert.equal((await pool.query('select public.scanner_finish_investigation_v1($1,$2,$3) r',[mixedMint,stale,mixedObs])).rows[0].r,false);
  assert.equal((await pool.query('select public.scanner_finish_investigation_v1($1,$2,$3) r',[mixedMint,recovered,mixedObs])).rows[0].r,true);
  assert.deepEqual(await archive(),archived);
  const cursorBefore=(await pool.query('select * from public.scanner_historical_scheduler_cursor')).rows;
  // Simulate old application using only legacy RPC after worker shutdown.
  assert.equal(await mixedClaim(a,true,randomUUID()),'cached');
  assert.equal((await mixedLedger()).attempts,2);
  assert.deepEqual((await pool.query('select * from public.scanner_historical_scheduler_cursor')).rows,cursorBefore);
  assert.deepEqual(await archive(),archived);
  // Hosted regression: paginationRemaining alone selected exhausted/null cursors.
  // Keep every original fixture and archive; only scheduling eligibility changes.
  await pool.query(await readFile(new URL('../../db/migrations/20261202073444_scanner_require_verified_pending_cursor.sql',import.meta.url),'utf8'));
  const cursorObservation=m=>({...obs,mint:m,creator:{creator:'creator'},adaptiveCreator:{paginationRemaining:true,checkpoint:{mint:m,creator:'creator',historyComplete:false,targetAddress:'account',paginationToken:'page-2'}}});
  const fixture=candidates[0], baselineArchive=await archive();
  const setCandidate=async observation=>pool.query("update public.scanner_token_investigations set status='complete',observation=$2,updated_at=clock_timestamp()-interval '20 minutes',expires_at=clock_timestamp()-interval '1 minute',lease_owner=null,lease_until=null where mint=$1",[fixture,observation]);
  const selected=async()=> (await eligible()).includes(fixture);
  for(const [label,change] of [
   ['null cursor',o=>{o.adaptiveCreator.checkpoint.paginationToken=null;}],
   ['empty cursor',o=>{o.adaptiveCreator.checkpoint.paginationToken='';}],
   ['object cursor',o=>{o.adaptiveCreator.checkpoint.paginationToken={page:2};}],
   ['wrong mint',o=>{o.adaptiveCreator.checkpoint.mint=mint;}],
   ['wrong creator',o=>{o.adaptiveCreator.checkpoint.creator='other';}],
   ['complete history',o=>{o.adaptiveCreator.checkpoint.historyComplete=true;}],
   ['unverified completion',o=>{delete o.adaptiveCreator.checkpoint.historyComplete;}],
   ['missing target',o=>{delete o.adaptiveCreator.checkpoint.targetAddress;}],
   ['exhausted pagination',o=>{o.adaptiveCreator.paginationRemaining=false;}],
  ]){
   const o=cursorObservation(fixture);change(o);await setCandidate(o);
   assert.equal(await selected(),false,label+' excluded without a claim');
   assert.deepEqual((await pool.query('select observation from public.scanner_token_investigations where mint=$1',[fixture])).rows[0].observation,o,'selector cannot rewrite observation');
  }
  await setCandidate(cursorObservation(fixture));
  assert.equal(await selected(),true,'verified pending cursor remains eligible');
  const other=candidates[1];
  await pool.query("update public.scanner_token_investigations set status='complete',observation=$2,updated_at=clock_timestamp()-interval '20 minutes',lease_owner=null,lease_until=null where mint=$1",[other,cursorObservation(other)]);
  const remaining=await eligible();assert.equal(remaining.length,2);
  const rotated=[];for(let i=0;i<4;i++)rotated.push((await tick(a)).mint);
  assert.deepEqual(rotated.slice(0,2).sort(),remaining.slice().sort());
  assert.deepEqual(rotated.slice(2,4),rotated.slice(0,2),'fair round robin survives eligibility correction');
  assert.deepEqual(await archive(),baselineArchive,'eligibility correction preserves immutable evidence');
  for(const role of ['anon','authenticated'])assert.equal((await pool.query("select has_function_privilege($1,'public.scanner_select_progressive_candidates_v1(text,integer)','EXECUTE') allowed",[role])).rows[0].allowed,false);
  console.log('PASS verified pending cursor selector: nine invalid shapes excluded, valid cursor retained, round-robin fairness, evidence preservation and privileges');
  console.log('PASS mixed-version concurrency, both cooldown paths, legacy recovery, immutable archive retention and legacy-only rollback simulation');
  console.log('PASS legacy claim ceiling and retained state after entry-point unification');
  console.log('PASS scheduler concurrent selection, new connection persistence, two complete rotations, cooldown exclusion and restricted access');
  console.log('PASS candidate pagination, traversal, expired lease selection, active lease exclusion and privileges');
  console.log('PASS progressive lease concurrency, cooldown, recovery, stale owner, retained observation and ceiling');
 }finally{a.release();b.release();}
}finally{await pool.end();}
