import {spawnSync} from 'node:child_process';
// Vercel: exit 0 skips, exit 1 builds. A missing comparison base always builds.
// A controlled engineering preview can change deployment-only V2 configuration
// without changing source. Rebuild that exact existing lane when its activation
// flag is present; production and every other lane keep the normal diff policy.
const env=process.env;
if(env.VERCEL==='1'&&env.VERCEL_ENV==='preview'&&env.VERCEL_PROJECT_ID==='prj_AbsbiTw8Kc8axGpZ3FFpH9VvDS4e'&&env.VERCEL_GIT_COMMIT_REF==='integration/glitch-app-main-20261118'&&env.GLITCH_SCANNER_CAPACITY_MODE==='provider'&&env.GLITCH_SCANNER_CAPACITY_CHANNEL==='engineering'&&env.GLITCH_REFERENCE_V2_ENABLED==='1')process.exit(1);
const candidate=process.env.VERCEL_GIT_PREVIOUS_SHA;
const base=/^[0-9a-f]{40}$/.test(candidate??'')?candidate:'HEAD^';
const available=spawnSync('git',['rev-parse','--verify',base],{stdio:'ignore'});
if(available.status!==0)process.exit(1);
const diff=spawnSync('git',['diff','--quiet',base,'HEAD','--',':(top)mvp/wallet-signal'],{stdio:'ignore'});
process.exit(diff.status===0?0:1);
