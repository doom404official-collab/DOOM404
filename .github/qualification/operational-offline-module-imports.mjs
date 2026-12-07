// Qualification harness only; no route handler, provider or database is invoked.
import {pathToFileURL} from 'node:url';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import path from 'node:path';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const app=path.join(repo,'mvp/wallet-signal');
const targets=[
 ['qualification/reference-scan/server-transport.mjs','createEngineeringScanTransport'],
 ['qualification/reference-scan/download.mjs','createEngineeringScanDownload'],
 ['qualification/reference-layout/server-transport.mjs','createEngineeringLayoutTransport'],
 ['qualification/reference-layout/download.mjs','createEngineeringLayoutDownload'],
 ['qualification/reference-scan/mint-birth.mjs','extractScanMintBirthLeads'],
 ['lib/engineeringScanContract.mjs','createScanAdmissionDebit'],
 ['lib/engineeringLayoutContract.mjs','createLayoutAdmissionDebit'],
 ['lib/scannerQuotaStore.mjs','createScannerHostedEngineeringQuotaStore'],
 ['lib/providerBindingAttestation.mjs','providerBindingResponse']
];
for(const [file,name] of targets){const m=await import(pathToFileURL(path.join(app,file)));assert.equal(typeof m[name],'function',file);}
const scan=await import(pathToFileURL(path.join(app,targets[0][0]))),layout=await import(pathToFileURL(path.join(app,targets[2][0])));
assert.equal(scan.engineeringScanEnabled({}),false);assert.equal(layout.engineeringLayoutEnabled({}),false);
const binding=await import(pathToFileURL(path.join(app,'lib/providerBindingAttestation.mjs')));assert.equal(binding.providerBindingEnabled({}),false);
const require=createRequire(path.join(app,'package.json')),compiled=require(path.join(app,'.next/server/app/api/token-investigation/route.js'));
assert.equal(typeof compiled.routeModule?.userland?.GET,'function');assert.equal(typeof compiled.routeModule?.userland?.POST,'function');
console.log(JSON.stringify({status:'PASS',loadedModules:targets.map(([file,name])=>({file,export:name})),defaultScanEnabled:false,defaultLayoutEnabled:false,defaultAttestationEnabled:false,compiledExistingGETAndPOSTLoaded:true,handlerInvocations:0,providerRequests:0,metadataRPCs:0,hostedWrites:0}));
