import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';

const workflow=readFileSync(new URL('../../../.github/workflows/scanner-historical-continuation-trigger.yml',import.meta.url),'utf8');
function scriptFor(name){
 const start=workflow.indexOf('      - name: '+name),run=workflow.indexOf('        run: |\n',start);
 assert.ok(start>=0&&run>start);
 const lines=workflow.slice(run+'        run: |\n'.length).split('\n'),selected=[];
 for(const line of lines){if(line.trim()&&!line.startsWith('          '))break;selected.push(line.slice(10));}
 return selected.join('\n');
}

for(const name of ['Invoke one authenticated bounded tick','Twelve bounded autonomous ticks without token scans'])test(name+' retains safe failure diagnostics with one POST and no credential leak',()=>{
 const script=scriptFor(name);
 const code=`import json,os,urllib.request,contextlib,io\n`+
 `os.environ.update(TARGET='https://doom404-wallet-signal-2rvq4a5qv-doom-404.vercel.app/api/token-investigation',WORKER_TOKEN='PRIVATE_WORKER_SENTINEL'.ljust(43,'x'),PREVIEW_TOKEN='PRIVATE_PREVIEW_SENTINEL')\n`+
 `headers={'X-Glitch-Commit':'7d416b9398255d23b4a34d76b7e69233cc4f017c','X-Glitch-Deployment':'dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB','X-Glitch-Project':'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','X-Glitch-Branch':'integration/glitch-app-main-20261118','Content-Type':'application/json','X-Glitch-Rpc-Requests':'0','X-Glitch-Rpc-Calls':'18','X-Glitch-Market-Requests':'-1','X-Glitch-Quote-Requests':'PRIVATE_HEADER_SENTINEL','X-Glitch-Provider-Http-Requests':'999999999'}\n`+
 `class Response:\n def __init__(self,method):self.code=400 if method=='GET' else 503;self.headers=headers;self.method=method\n def __enter__(self):return self\n def __exit__(self,*args):pass\n def read(self,limit):return json.dumps({'error':'INVALID_ADDRESS'} if self.method=='GET' else body).encode()\n`+
 `class Opener:\n def open(self,req,timeout):calls.append(req.method);return Response(req.method)\n`+
 `urllib.request.build_opener=lambda *args:Opener()\n`+
 `for body,expected in [({'error':'SERVER_AUTH_REQUIRED','secret':'PRIVATE_BODY_SENTINEL'},'SERVER_AUTH_REQUIRED'),({'error':'QUOTA_STORE_UNAVAILABLE'},'QUOTA_STORE_UNAVAILABLE'),({'error':'REQUEST_DEADLINE'},'REQUEST_DEADLINE'),({'error':'PRIVATE_BODY_SENTINEL'},'UNCLASSIFIED_503'),({'error':['PRIVATE_BODY_SENTINEL']},'UNCLASSIFIED_503'),({'error':{'secret':'PRIVATE_BODY_SENTINEL'}},'UNCLASSIFIED_503'),({},'UNCLASSIFIED_503')]:\n calls=[];output=io.StringIO()\n with contextlib.redirect_stdout(output):\n  try:exec(${JSON.stringify(script)}, {})\n  except SystemExit as exc:assert exc.code==1,exc.code\n  else:raise AssertionError('503 must halt')\n assert calls==['GET','POST'],calls\n text=output.getvalue();assert 'PRIVATE_' not in text,text\n rows=text.splitlines();assert rows[-1]=='DISABLED_OR_INFRASTRUCTURE_FAILURE',rows\n assert [json.loads(row) for row in rows if row.startswith('{')]==[{'httpStatus':503,'workerCode':expected,'Rpc-Requests':0,'Rpc-Calls':18}],rows\nprint('7 synthetic503 cases passed; GET1 POST1 each; no network')\n`;
 const r=spawnSync('python3',['-c',code],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
 assert.match(r.stdout,/7 synthetic503 cases passed/);
 assert.doesNotMatch(r.stdout+r.stderr,/PRIVATE_/);
});
