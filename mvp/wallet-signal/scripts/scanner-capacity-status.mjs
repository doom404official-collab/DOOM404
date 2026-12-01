import {createScannerQuotaStore,createScannerEngineeringQuotaStore} from '../lib/scannerQuotaStore.mjs';

// Server/operator entry point only. Never accepts a credential on the command
// line, where process listings and shell history could expose it.
try {
 const store=process.env.GITHUB_ACTIONS==='true'
  ?createScannerEngineeringQuotaStore():createScannerQuotaStore();
 if(typeof store.capacityStatus!=='function')throw Error('CAPACITY_NOT_ENABLED');
 const result=await store.capacityStatus();
 console.log(JSON.stringify(result,null,2));
 if(result.status!=='AVAILABLE')process.exitCode=2;
} catch {
 console.error(JSON.stringify({status:'CAPACITY_STATUS_UNAVAILABLE',message:'Verify server identity, protected credentials and capacity configuration.'}));
 process.exitCode=2;
}
