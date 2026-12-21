const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const configPath=path.resolve('.qa/synthetic-pilot.json'),controlPath=path.resolve('.qa/synthetic-control.json')
const config=JSON.parse(fs.readFileSync(configPath,'utf8'))
if(config.provenance!=='fresh-empty-cluster-20261215'||config.crmUrl!=='postgresql://synthetic@127.0.0.1:55470/analytics_qa'||config.privateUrl!=='postgresql://synthetic@127.0.0.1:55470/analytics_release_qa')throw Error('Explicit fresh artificial environment required')
if(fs.existsSync('.qa/pilot-public.json'))throw Error('One public endpoint per pilot; existing record requires review')
config.clients=config.clients.filter(client=>client.redirect_uris.every(uri=>uri.startsWith('https://')))
config.expiresAt=new Date(Date.now()+90*60000).toISOString()
fs.writeFileSync(configPath,JSON.stringify(config,null,2));fs.writeFileSync(controlPath,JSON.stringify({ready:false,stop:false}))
fs.writeFileSync('.qa/cloudflared-empty.yml','{}\n')
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|systemroot|windir|temp|tmp)$/i.test(key)))
Object.assign(env,{NODE_ENV:'production',MCP_ENABLED:'true',MCP_DATA_MODE:'synthetic',JWT_SECRET:config.jwtSecret,MCP_SYNTHETIC_CONFIG_FILE:configPath})
let stopping=false,publicUrl,gateway,tunnel
async function stop(reason){
  if(stopping)return;stopping=true
  fs.writeFileSync(controlPath,JSON.stringify({ready:false,stop:true,...(publicUrl?{issuer:publicUrl}:{})}))
  tunnel?.kill()
  try{
    const {PrismaClient}=require('@prisma/client'),db=new PrismaClient({datasourceUrl:config.privateUrl+'?connect_timeout=3&socket_timeout=3'})
    try{await db.$executeRawUnsafe('UPDATE mcp_private."Organization" SET enabled=false');await db.$executeRawUnsafe('UPDATE mcp_private."Connection" SET revoked=true')}finally{await db.$disconnect()}
  }catch{}
  await new Promise(resolve=>setTimeout(resolve,1500));gateway?.kill()
  fs.writeFileSync('.qa/pilot-stopped.json',JSON.stringify({stoppedAt:new Date().toISOString(),reason,url:publicUrl||null}))
  process.exit(0)
}
gateway=spawn(process.execPath,['scripts/mcp-synthetic-gateway.mjs'],{cwd:process.cwd(),env,windowsHide:true,stdio:'ignore'})
tunnel=spawn(path.resolve('.qa/bin/cloudflared.exe'),['--config',path.resolve('.qa/cloudflared-empty.yml'),'tunnel','--url','http://127.0.0.1:3120','--no-autoupdate','--protocol','http2'],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','ignore','pipe']})
tunnel.stderr.on('data',chunk=>{
  // Only public URL is extracted; no request URLs/headers/body log is retained.
  const found=chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)
  if(found&&!publicUrl){
    publicUrl=found[0]
    fs.writeFileSync(controlPath,JSON.stringify({issuer:publicUrl,ready:false,stop:false}))
    fs.writeFileSync('.qa/pilot-public.json',JSON.stringify({url:publicUrl,expiresAt:config.expiresAt,supervisorPid:process.pid,gatewayPid:gateway.pid,tunnelPid:tunnel.pid,ready:false},null,2))
    console.log('SYNTHETIC_HTTPS_ENDPOINT_PREPARING')
  }
})
gateway.on('exit',()=>{if(!stopping)void stop('gateway_exit')});tunnel.on('exit',()=>{if(!stopping)void stop('tunnel_exit')})
fs.watchFile(controlPath,{interval:1000},()=>{try{if(JSON.parse(fs.readFileSync(controlPath,'utf8')).stop)void stop('manual_stop')}catch{void stop('invalid_control_file')}})
setTimeout(()=>stop('hard_expiry'),90*60000)
setTimeout(()=>{if(!publicUrl)void stop('tunnel_start_timeout')},30000).unref()
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stop(signal))
