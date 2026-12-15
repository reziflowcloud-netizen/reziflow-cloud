const fs=require('node:fs'),path=require('node:path'),{spawn}=require('node:child_process')
const dir=path.resolve('.qa/work-pilot-v2'),config=JSON.parse(fs.readFileSync(path.join(dir,'config.json'),'utf8')),stateFile=path.join(dir,'state.json')
if(config.provenance!=='fresh-work-pilot-v2-20261215'||config.crmUrl!=='postgresql://synthetic@127.0.0.1:55471/analytics_qa'||config.privateUrl!=='postgresql://synthetic@127.0.0.1:55471/analytics_release_qa')throw Error('Explicit fresh artificial DBs required')
if(fs.existsSync(stateFile)||fs.existsSync(path.join(dir,'public.json')))throw Error('One endpoint only; existing run must not restart')
function save(file,value){const temp=file+'.tmp';fs.writeFileSync(temp,JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(temp,file)}
const created=Date.now();save(stateFile,{phase:'armed',claimed:false,armExpiresAt:created+24*3600000,stop:false})
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>/^(path|systemroot|windir|temp|tmp)$/i.test(key)))
Object.assign(env,{NODE_ENV:'production',MCP_ENABLED:'true',MCP_DATA_MODE:'synthetic',JWT_SECRET:config.jwtSecret})
fs.writeFileSync(path.join(dir,'cloudflared-empty.yml'),'{}\n')
let stopping=false,publicUrl,gateway,tunnel
async function stop(reason){
  if(stopping)return;stopping=true;tunnel?.kill()
  let grantsRevoked=false
  try{
    const {PrismaClient}=require('@prisma/client'),db=new PrismaClient({datasourceUrl:config.privateUrl+'?connect_timeout=3&socket_timeout=3&pool_timeout=1'})
    try{
      await db.$transaction(async tx=>{await tx.$executeRawUnsafe("SET LOCAL statement_timeout='3000ms'");await tx.$executeRawUnsafe('UPDATE mcp_private."Organization" SET enabled=false');await tx.$executeRawUnsafe('UPDATE mcp_private."Connection" SET revoked=true')},{timeout:5000,maxWait:1000})
      const [row]=await db.$queryRawUnsafe('SELECT (SELECT count(*)::int FROM mcp_private."Connection" WHERE revoked=false) AS grants,(SELECT count(*)::int FROM mcp_private."Organization" WHERE enabled) AS organizations');grantsRevoked=row.grants===0&&row.organizations===0
    }finally{await db.$disconnect()}
  }catch{}
  gateway?.kill();save(path.join(dir,'supervisor-stopped.json'),{reason,stoppedAt:new Date().toISOString(),networkStopped:true,grantsRevoked,publicUrl:publicUrl||null});process.exit(0)
}
gateway=spawn(process.execPath,['scripts/work-pilot/gateway.mjs'],{cwd:process.cwd(),env,windowsHide:true,stdio:'ignore'})
tunnel=spawn(path.resolve('.qa/bin/cloudflared.exe'),['--config',path.join(dir,'cloudflared-empty.yml'),'tunnel','--url','http://127.0.0.1:3122','--no-autoupdate','--protocol','http2'],{cwd:process.cwd(),env,windowsHide:true,stdio:['ignore','ignore','pipe']})
tunnel.stderr.on('data',chunk=>{const match=chunk.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);if(match&&!publicUrl){
  publicUrl=match[0];save(stateFile,{...JSON.parse(fs.readFileSync(stateFile,'utf8')),issuer:publicUrl})
  save(path.join(dir,'public.json'),{url:publicUrl,mcp:publicUrl+'/mcp',handoff:publicUrl+'/work',armExpiresAt:new Date(created+24*3600000).toISOString(),activeHoursFromWorkStart:6,supervisorPid:process.pid,gatewayPid:gateway.pid,tunnelPid:tunnel.pid})
  console.log('WORK_PILOT_ARMED_WAITING_FOR_BROWSER_START')
}})
gateway.on('exit',()=>{if(!stopping)void stop('gateway_exit')});tunnel.on('exit',()=>{if(!stopping)void stop('tunnel_exit')})
setInterval(()=>{try{const current=JSON.parse(fs.readFileSync(stateFile,'utf8'));if(current.stop&&Date.now()>=(current.networkStopNotBefore||0))void stop('operator_or_gateway_stop');else if(current.phase==='armed'&&Date.now()>=current.armExpiresAt)void stop('arm_expiry');else if(current.activeExpiresAt&&Date.now()>=current.activeExpiresAt+10000)void stop('hard_active_expiry')}catch{void stop('invalid_control_state')}},1000)
setTimeout(()=>{if(!publicUrl)void stop('tunnel_start_timeout')},30000).unref()
setTimeout(()=>stop('absolute_30_hour_cap'),30*3600000)
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>stop(signal))
