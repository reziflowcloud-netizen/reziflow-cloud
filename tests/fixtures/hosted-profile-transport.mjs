// Owned synthetic transport only. Production admission is external and separately attested.
import https from 'node:https'
import http from 'node:http'
import {createHmac,randomUUID} from 'node:crypto'
import {readFileSync,writeFileSync,openSync,closeSync,fsyncSync,unlinkSync,existsSync,lstatSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {canonicalHostedPath,hostedProfileEdgeConfig} from '../../src/lib/mcp/hostedProfileIngress.ts'

function writeNew(file,value){const fd=openSync(file,'wx',0o600);try{writeFileSync(fd,JSON.stringify(value));fsyncSync(fd)}finally{closeSync(fd)}}
export class SyntheticInstanceGate{
  constructor(root,scope,limit){
    if(!/^[-a-f0-9]{64}$/.test(scope)||!Number.isInteger(limit)||limit<1||limit>4||resolve(root)!==root||lstatSync(root).isSymbolicLink()||readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8')!=='hosted-profile-synthetic-only-v1')throw Error('TEST_GATE_SCOPE_REFUSED')
    this.root=root;this.scope=scope;this.limit=limit
    const file=join(root,'credential-set-instance-gate.json')
    if(existsSync(file)){if(lstatSync(file).isSymbolicLink())throw Error('TEST_GATE_SCOPE_REFUSED');const record=JSON.parse(readFileSync(file,'utf8'));if(record.scope!==scope||record.limit!==limit||record.admissionScope!=='credential-set-all-revisions')throw Error('TEST_GATE_SCOPE_REFUSED')}
    else writeNew(file,{scope,limit,admissionScope:'credential-set-all-revisions'})
  }
  reserve(revision){
    if(!/^dpl_[A-Za-z0-9]{8,100}$/.test(revision))throw Error('TEST_GATE_REVISION_REFUSED')
    for(let slot=0;slot<this.limit;slot++){
      const record={scope:this.scope,slot,token:randomUUID(),revision,created:Date.now()},file=join(this.root,'instance-slot-'+slot+'.json')
      try{writeNew(file,record);return record}catch(error){if(error.code!=='EEXIST')throw error}
    }
    throw Error('TEST_INSTANCE_CAPACITY_REFUSED')
  }
  release(record,stopped){
    if(!stopped)throw Error('TEST_GATE_UNKNOWN_PROCESS_REFUSED')
    const file=join(this.root,'instance-slot-'+record.slot+'.json'),stored=lstatSync(file).isSymbolicLink()?null:JSON.parse(readFileSync(file,'utf8'))
    if(!stored||stored.token!==record.token||stored.scope!==this.scope||stored.revision!==record.revision)throw Error('TEST_GATE_OWNERSHIP_REFUSED')
    unlinkSync(file)
  }
}
export async function startHostedTestTransport(root){
  if(lstatSync(root).isSymbolicLink()||readFileSync(join(root,'HOSTED_PROFILE_SYNTHETIC_8027132641'),'utf8')!=='hosted-profile-synthetic-only-v1')throw Error('TEST_TRANSPORT_ROOT_REFUSED')
  const entries=new Map();let sequence=0,preferred=null
  const host='127.0.0.1:3244',origin='https://'+host
  const server=https.createServer({key:readFileSync(join(root,'server.key')),cert:readFileSync(join(root,'server.crt'))},(req,res)=>{
    const path=canonicalHostedPath(req.url||'',origin)
    if(req.headers.host!==host||!path){res.writeHead(403);res.end();return}
    const active=[...entries.values()]
    if(!active.length){res.writeHead(503);res.end();return}
    const entry=preferred&&entries.get(preferred)||active[sequence++%active.length],headers={...req.headers},stamp=String(Date.now())
    for(const name of Object.keys(headers))if(name==='forwarded'||name.startsWith('x-forwarded-')||name.startsWith('x-legalhub-'))delete headers[name]
    const payload=['test-transport',entry.config.digest,entry.config.ingress.deploymentId,req.method,path,host,stamp].join('\n')
    Object.assign(headers,{host,'x-forwarded-host':host,'x-forwarded-proto':'https','x-legalhub-transport-stamp':stamp,'x-legalhub-transport-proof':createHmac('sha256',entry.env.MCP_HOSTED_TEST_TRANSPORT_SECRET).update(payload).digest('base64url')})
    const upstream=http.request({hostname:'127.0.0.1',port:entry.port,method:req.method,path,headers},answer=>{res.writeHead(answer.statusCode,answer.headers);answer.pipe(res)})
    upstream.setTimeout(15000,()=>upstream.destroy())
    upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end()})
    req.on('error',()=>upstream.destroy());req.pipe(upstream)
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3244,'127.0.0.1',resolve)})
  return {
    async register(id,port,env){const config=await hostedProfileEdgeConfig(env);if(!config?.testTransport||config.host!==host||entries.has(id)||![3224,3225].includes(port))throw Error('TEST_TRANSPORT_INSTANCE_REFUSED');entries.set(id,{port,env,config})},
    prefer(id){preferred=id},
    remove(id){entries.delete(id);if(preferred===id)preferred=null},
    close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)})
  }
}
