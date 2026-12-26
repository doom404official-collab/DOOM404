// Observe the existing Node process only on the protected engineering Preview.
export async function register(){
  if(process.env.NEXT_RUNTIME==='nodejs' && process.env.VERCEL_ENV==='preview' &&
     process.env.GLITCH_PROVIDER_BINDING_ATTESTATION_ENABLED==='1'){
    const {startRuntimeWitness}=await import('./lib/bigintRuntimeWitness.mjs');
    startRuntimeWitness();
  }
}
