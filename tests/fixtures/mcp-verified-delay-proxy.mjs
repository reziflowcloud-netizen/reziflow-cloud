// Owned synthetic TCP relay: encrypted PostgreSQL TLS bytes are never inspected.
// This does not terminate TLS, replace certificates, log bytes or contact providers.
import net from 'node:net';
import { readFileSync, writeFileSync, lstatSync, realpathSync } from 'node:fs';
import { join, resolve } from 'node:path';
const [rootArg,targetArg,listenArg,delayArg]=process.argv.slice(2);
const root=realpathSync.native(resolve(rootArg));
if(root!==rootArg||lstatSync(root).isSymbolicLink()||readFileSync(join(root,'MCP_VERIFIED_SYNTHETIC_8031920168'),'utf8')!=='synthetic-only-8031920168-v1')throw Error('SYNTHETIC_PROXY_ROOT_REFUSED');
const target=Number(targetArg),port=Number(listenArg),delay=Number(delayArg);
if(![target,port].every(p=>Number.isInteger(p)&&p>1024&&p<65536&&p!==5432)||target===port||!Number.isInteger(delay)||delay<1000||delay>2500)throw Error('SYNTHETIC_PROXY_PORT_REFUSED');
const sockets=new Set();
const server=net.createServer(client=>{
 sockets.add(client);client.pause();let upstream,timer;
 const close=()=>{clearTimeout(timer);sockets.delete(client);if(upstream){sockets.delete(upstream);upstream.destroy();}};
 client.on('close',close);client.on('error',()=>client.destroy());client.setTimeout(8000,()=>client.destroy());
 timer=setTimeout(()=>{
  if(client.destroyed)return;
  upstream=net.createConnection({host:'127.0.0.1',port:target});sockets.add(upstream);
  upstream.on('error',()=>client.destroy());upstream.on('close',()=>client.destroy());
  upstream.on('connect',()=>{client.pipe(upstream);upstream.pipe(client);client.resume();});
 },delay);
});
server.on('error',()=>{process.exitCode=2;for(const s of sockets)s.destroy();});
server.listen(port,'127.0.0.1',()=>writeFileSync(join(root,'delay-proxy-ready.json'),JSON.stringify({ready:true,port,target,delayMs:delay}),{flag:'wx',flush:true}));
