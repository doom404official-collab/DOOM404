import hashlib,json,os,pathlib,runpy,tempfile,unittest
from unittest.mock import patch
SCRIPT=pathlib.Path(__file__).with_name('collect-alt-reference.py')
EXPECTED={'X-Glitch-Commit':'7d416b9398255d23b4a34d76b7e69233cc4f017c','X-Glitch-Deployment':'dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB','X-Glitch-Project':'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','X-Glitch-Branch':'integration/glitch-app-main-20261118'}
class R:
 def __init__(self,code,raw,headers):self.code,self.raw,self.headers=code,raw,headers
 def __enter__(self):return self
 def __exit__(self,*args):pass
 def read(self,n):return self.raw[:n]
class Capture(unittest.TestCase):
 def execute(self,mutation=None):
  calls=[];wire='{"jsonrpc":"2.0","id":1,"result":{"data":[],"paginationToken":null}}';program='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
  artifact={'kind':'independent_reference_transport','sourceSha':EXPECTED['X-Glitch-Commit'],'deploymentId':EXPECTED['X-Glitch-Deployment'],'items':[{'method':'getTransactionsForAddress','params':[program,{}],'rawRpcUtf8':wire,'sha256':hashlib.sha256(wire.encode()).hexdigest()}]};raw=json.dumps(artifact).encode()
  def request(req,timeout):
   calls.append(req);headers={**EXPECTED,'content-type':'application/json'}
   if len(calls)==1:
    if mutation=='identity':headers['X-Glitch-Commit']='wrong'
    return R(400,b'{"error":"INVALID_ADDRESS"}',headers)
   headers.update({'content-type':'application/octet-stream','x-glitch-reference-sha256':hashlib.sha256(raw).hexdigest()})
   if mutation=='digest':headers['x-glitch-reference-sha256']='wrong'
   return R(200,raw,headers)
  with tempfile.TemporaryDirectory() as folder:
   prior=os.getcwd();os.chdir(folder)
   try:
    with patch.dict(os.environ,{'PREVIEW_TOKEN':'synthetic-preview-token'}),patch('urllib.request.build_opener') as p:
     p.return_value.open.side_effect=request
     if mutation:
      with self.assertRaises(SystemExit):runpy.run_path(str(SCRIPT))
     else:runpy.run_path(str(SCRIPT))
    status=json.loads(pathlib.Path('qualification-alt-reference/capture-status.json').read_text())
    saved=pathlib.Path('qualification-alt-reference/native-reference.json');saved=saved.read_bytes() if saved.exists() else None
   finally:os.chdir(prior)
  return calls,status,saved,raw
 def test_exact_wire_octetstream_preserved(self):
  calls,status,saved,raw=self.execute();self.assertEqual(saved,raw);self.assertEqual(status['outcome'],'CAPTURED_UNCLASSIFIED');self.assertEqual(len(calls),2);self.assertTrue(all(r.get_method()=='GET' for r in calls));self.assertNotIn(b'synthetic-preview-token',saved)
 def test_identity_failure_prevents_reference_request(self):
  calls,status,saved,_=self.execute('identity');self.assertEqual(len(calls),1);self.assertEqual(status['outcome'],'RUNTIME_IDENTITY_MISMATCH');self.assertIsNone(saved)
 def test_digest_failure_not_retried_or_saved(self):
  calls,status,saved,_=self.execute('digest');self.assertEqual(len(calls),2);self.assertEqual(status['outcome'],'REFERENCE_TRANSPORT_DIGEST_MISMATCH');self.assertIsNone(saved)
if __name__=='__main__':unittest.main()
