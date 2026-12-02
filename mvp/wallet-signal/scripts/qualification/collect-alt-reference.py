"""One bounded native reference page through existing engineering admission.
No worker POST, RPC credential, scanner write, retry or event classification.
"""
import hashlib,json,os,pathlib,sys,time,urllib.request,urllib.error,urllib.parse
TARGET='https://doom404-wallet-signal-2rvq4a5qv-doom-404.vercel.app/api/token-investigation'
PROGRAM='TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
EXPECTED={'X-Glitch-Commit':'7d416b9398255d23b4a34d76b7e69233cc4f017c','X-Glitch-Deployment':'dpl_12KsTKn1fngZ2VtbrSgo19pCrVrB','X-Glitch-Project':'prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e','X-Glitch-Branch':'integration/glitch-app-main-20261118'}
OUT=pathlib.Path('qualification-alt-reference');OUT.mkdir(exist_ok=True)
status={'kind':'fresh_independent_receipt_capture','automaticExecutionEvidence':False,'classificationPerformed':False,'scannerEvidenceWrites':False,'referenceAttempts':0,'sourceCommit':os.getenv('GITHUB_SHA'),'runId':os.getenv('GITHUB_RUN_ID')}
def fail(code):
 status['outcome']=code;(OUT/'capture-status.json').write_text(json.dumps(status,indent=2));sys.exit(code)
preview=os.getenv('PREVIEW_TOKEN','')
if not preview or any(c in preview for c in '\r\n'):fail('CREDENTIAL_CONFIGURATION')
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args):return None
opener=urllib.request.build_opener(NoRedirect());deadline=time.monotonic()+65

def call(url,reference=False):
 remaining=deadline-time.monotonic()
 if remaining<=0:fail('DEADLINE')
 try:r=opener.open(urllib.request.Request(url,headers={'x-vercel-protection-bypass':preview,'sec-fetch-site':'same-origin'}),timeout=min(50,remaining))
 except urllib.error.HTTPError as e:r=e
 except Exception:fail('TRANSPORT_UNCERTAIN_NO_RETRY')
 with r:
  if 300<=r.code<400:fail('REDIRECT_REJECTED')
  if any(r.headers.get(k)!=v for k,v in EXPECTED.items()):fail('RUNTIME_IDENTITY_MISMATCH')
  raw=r.read(4500001)
  if len(raw)>4500000 or preview.encode() in raw:fail('UNSAFE_OR_OVERSIZE_RESPONSE')
  content_type=r.headers.get('content-type','')
  if 'application/json' not in content_type and not(reference and r.code==200 and content_type=='application/octet-stream'):fail('INVALID_CONTENT_TYPE')
  if reference and r.code==200 and r.headers.get('x-glitch-reference-sha256')!=hashlib.sha256(raw).hexdigest():fail('REFERENCE_TRANSPORT_DIGEST_MISMATCH')
  try:body=json.loads(raw)
  except Exception:fail('INVALID_JSON')
  return r.code,raw,body
code,_,preflight=call(TARGET)
if code!=400 or preflight.get('error')!='INVALID_ADDRESS':fail('PREFLIGHT_FAILED')
operations=[{'provider':'alchemy','method':'getTransactionsForAddress','params':[PROGRAM,{'limit':12,'sortOrder':'desc','transactionDetails':'full','encoding':'jsonParsed','commitment':'finalized','maxSupportedTransactionVersion':1,'filters':{'status':'succeeded'}}]}]
query=urllib.parse.urlencode({'mint':PROGRAM,'reference':'download-v1','operations':json.dumps(operations,separators=(',',':'))})
status['referenceAttempts']=1
code,raw,body=call(TARGET+'?'+query,reference=True)
if code!=200:status['httpStatus']=code;fail('REFERENCE_HTTP_FAILURE_NO_RETRY')
if body.get('kind')!='independent_reference_transport' or body.get('sourceSha')!=EXPECTED['X-Glitch-Commit'] or body.get('deploymentId')!=EXPECTED['X-Glitch-Deployment'] or len(body.get('items',[]))!=1:fail('REFERENCE_SCHEMA_MISMATCH')
item=body['items'][0]
if item.get('method')!='getTransactionsForAddress' or item.get('params',[None])[0]!=PROGRAM or hashlib.sha256(item.get('rawRpcUtf8','').encode()).hexdigest()!=item.get('sha256'):fail('RAW_REFERENCE_DIGEST_MISMATCH')
# Preserve exact wire artifact before any engine import or outcome filtering.
(OUT/'native-reference.json').write_bytes(raw)
status.update(outcome='CAPTURED_UNCLASSIFIED',sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),providerCallsAttempted=1,targetProgram=PROGRAM,denominatorRole='component receipt sample; never counted as100-token blind qualification')
(OUT/'capture-status.json').write_text(json.dumps(status,indent=2));print(json.dumps(status))
