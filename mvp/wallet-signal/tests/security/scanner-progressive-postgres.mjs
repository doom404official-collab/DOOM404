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
  console.log('PASS candidate pagination, traversal, expired lease selection, active lease exclusion and privileges');
  console.log('PASS progressive lease concurrency, cooldown, recovery, stale owner, retained observation and ceiling');
 }finally{a.release();b.release();}
}finally{await pool.end();}
