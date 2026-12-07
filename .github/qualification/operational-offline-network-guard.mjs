// Build/import harness only. Never part of the app source or deployed runtime.
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import dns from 'node:dns';
import {syncBuiltinESMExports} from 'node:module';
const local=host=>host==='localhost'||host==='127.0.0.1'||host==='::1'||host==='[::1]';
function denied(kind,host){
 const code='D1_PROVIDER_FREE_NETWORK_BLOCKED';
 if(process.env.D1_OFFLINE_EGRESS_LOG)fs.appendFileSync(process.env.D1_OFFLINE_EGRESS_LOG,JSON.stringify({kind,host:typeof host==='string'?host:'UNRESOLVED_HOST',code})+'\n');
 throw Object.assign(new Error(code),{code});
}
function check(kind,value){
 if(typeof value==='string'||value instanceof URL){
  if(typeof value==='string'&&value.startsWith('/'))return;
  let u;try{u=new URL(value);}catch{if(local(value))return;return denied(kind,value);}
  if(!local(u.hostname))denied(kind,u.hostname);return;
 }
 if(value&&typeof value==='object'){
  if(value.path&&!value.host&&!value.hostname)return;
  const host=value.hostname||value.host||'localhost';if(!local(host))denied(kind,host);return;
 }
 if(value===undefined)return;
 denied(kind,'UNRESOLVED_HOST');
}
const originalFetch=globalThis.fetch;
globalThis.fetch=async function(input,init){check('fetch',typeof input==='string'||input instanceof URL?input:input?.url);return originalFetch.call(this,input,init);};
for(const [module,name] of [[http,'request'],[http,'get'],[https,'request'],[https,'get']]){const original=module[name];module[name]=function(...args){check(name,args[0]);return original.apply(this,args);};}
for(const [module,name] of [[net,'connect'],[net,'createConnection'],[tls,'connect']]){const original=module[name];module[name]=function(...args){if(typeof args[0]==='number')check(name,args[1]||'localhost');else check(name,args[0]);return original.apply(this,args);};}
const socketConnect=net.Socket.prototype.connect;
net.Socket.prototype.connect=function(...args){const a=Array.isArray(args[0])?args[0]:args;if(typeof a[0]==='number')check('socket.connect',a[1]||'localhost');else check('socket.connect',a[0]);return socketConnect.apply(this,args);};
const lookup=dns.lookup;dns.lookup=function(host,...args){if(!local(host))denied('dns.lookup',host);return lookup.call(this,host,...args);};
syncBuiltinESMExports();
