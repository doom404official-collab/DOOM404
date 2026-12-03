import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {replayAltReference} from '../scripts/qualification/replay-alt-reference.mjs';
const hash = raw=>createHash('sha256').update(raw).digest('hex');
function fixture() {
  // Exercise the standalone Python labeler and engine independently on one
  // synthetic v0 closed-account receipt. This is a contract test, not accuracy.
  const program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', account='TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', owner='11111111111111111111111111111111', mint='So11111111111111111111111111111111111111112';
  const receipt={slot:5,transaction:{signatures:['synthetic'],message:{accountKeys:[owner],instructions:[{programId:program,parsed:{type:'closeAccount',info:{account}}}]}},meta:{err:null,loadedAddresses:{writable:[account],readonly:[]},preTokenBalances:[{accountIndex:1,mint,owner,programId:program,uiTokenAmount:{amount:'12'}}],postTokenBalances:[]}};
  const wire=JSON.stringify({result:{data:[receipt],paginationToken:null}}), raw=Buffer.from(JSON.stringify({kind:'independent_reference_transport',items:[{method:'getTransactionsForAddress',rawRpcUtf8:wire,sha256:hash(wire)}]}));
  const code="import importlib.util,sys,json; s=importlib.util.spec_from_file_location('labels',sys.argv[1]); m=importlib.util.module_from_spec(s); s.loader.exec_module(m); print(json.dumps(m.label_capture(sys.stdin.buffer.read())))";
  const p=spawnSync('python',['-c',code,new URL('../scripts/qualification/label-alt-reference.py',import.meta.url).pathname],{input:raw,encoding:'utf8'});
  assert.equal(p.status,0,p.stderr); return {raw,labels:JSON.parse(p.stdout)};
}
test('independent Python labels match engine ALT association on synthetic contract',()=>{
  const {raw,labels}=fixture(), r=replayAltReference(raw,labels);
  assert.equal(r.status,'COMPONENT_MATCH');assert.deepEqual(r.counts,{tp:1,fp:0,fn:0});
  assert.equal(r.closedLookupAssociationDenominator,1);assert.equal(r.releaseReady,false);
});
test('changed raw capture rejected before replay',()=>{
  const {raw,labels}=fixture();assert.throws(()=>replayAltReference(Buffer.concat([raw,Buffer.from(' ')]),labels),/IDENTITY/);
});
test('native getTransaction null receipt retained as unassessable',()=>{
  const wire=JSON.stringify({result:null}),raw=Buffer.from(JSON.stringify({kind:'independent_reference_transport',items:[{method:'getTransaction',params:['missing-signature'],rawRpcUtf8:wire,sha256:hash(wire)}]}));
  const labels={kind:'independent_historical_account_labels',captureSha256:hash(raw),allReceiptCount:1,cases:[{signature:null,slot:null,status:'UNASSESSABLE'}]};
  const r=replayAltReference(raw,labels);assert.equal(r.status,'INCOMPLETE');assert.equal(r.receiptCount,1);assert.equal(r.unassessableReceiptCount,1);assert.equal(r.recall,null);
});
test('native receipt request identity mismatch rejected',()=>{
  const wire=JSON.stringify({result:{transaction:{signatures:['other']}}}),raw=Buffer.from(JSON.stringify({kind:'independent_reference_transport',items:[{method:'getTransaction',params:['expected'],rawRpcUtf8:wire,sha256:hash(wire)}]}));
  assert.throws(()=>replayAltReference(raw,{kind:'independent_historical_account_labels',captureSha256:hash(raw)}),/SIGNATURE/);
});
test('frozen label mismatch remains false negative',()=>{
  const {raw,labels}=fixture();labels.cases[0].associations.push({address:'So11111111111111111111111111111111111111112',mint:'So11111111111111111111111111111111111111112',owner:'11111111111111111111111111111111'});
  const r=replayAltReference(raw,labels);assert.equal(r.status,'FAIL');assert.equal(r.counts.fn,1);assert.equal(r.recall,.5);
});
