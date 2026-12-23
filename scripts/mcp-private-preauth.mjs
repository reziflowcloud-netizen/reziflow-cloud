import net from 'node:net'
import tls from 'node:tls'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'

const ca=readFileSync(new URL('../certs/supabase-prod-ca-2021.pem',import.meta.url),'utf8')
const wrongCa=readFileSync(resolve('.qa/mcp-wrong-ca.pem'),'utf8')
function handshake(host,port,{trust=ca,identity=host}={}){
  return new Promise((resolveProbe,reject)=>{
    let active
    const raw=net.connect({host,port});active=raw
    const fail=error=>{active?.destroy();reject(error)}
    raw.setTimeout(3000,()=>fail(Object.assign(Error('timeout'),{code:'TCP_OR_TLS_TIMEOUT'})))
    raw.once('error',fail)
    raw.once('connect',()=>{const request=Buffer.alloc(8);request.writeInt32BE(8);request.writeInt32BE(80877103,4);raw.write(request)})
    raw.once('data',data=>{
      if(data[0]!==83){fail(Object.assign(Error('SSL required'),{code:'SSL_REQUEST_REFUSED'}));return}
      raw.removeAllListeners('error');raw.setTimeout(0)
      const secure=tls.connect({socket:raw,servername:host,ca:trust,rejectUnauthorized:true,checkServerIdentity:(_name,certificate)=>tls.checkServerIdentity(identity,certificate)})
      active=secure;secure.setTimeout(3000,()=>fail(Object.assign(Error('timeout'),{code:'TCP_OR_TLS_TIMEOUT'})));secure.once('error',fail)
      secure.once('secureConnect',()=>{const result={authorized:secure.authorized,protocol:secure.getProtocol()};secure.destroy();resolveProbe(result)})
    })
  })
}
const receipts=[]
for(const [kind,host,port] of [['direct','db.ubxqqhveaitnsdeicjva.supabase.co',5432],['session','aws-1-eu-west-1.pooler.supabase.com',5432],['transaction','aws-1-eu-west-1.pooler.supabase.com',6543]]){
  const row={kind,host,port,authenticationSent:false}
  try{
    row.strict=await handshake(host,port)
    for(const [name,options] of [['wrongCa',{trust:wrongCa}],['wrongHostname',{identity:'synthetic-hostname-mismatch.invalid'}]]){
      try{await handshake(host,port,options);throw Object.assign(Error('negative accepted'),{code:'NEGATIVE_ACCEPTED'})}
      catch(error){
        const allowed=name==='wrongCa'?['SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','UNABLE_TO_VERIFY_LEAF_SIGNATURE']:['ERR_TLS_CERT_ALTNAME_INVALID']
        if(!allowed.includes(error.code))throw error
        row[name]={denied:true,code:error.code}
      }
    }
    row.status='PREAUTH_PASS'
  }catch(error){row.status='NOT_READY';row.code=String(error.code||'PROBE_REFUSED')}
  receipts.push(row)
}
const proof={projectRef:'ubxqqhveaitnsdeicjva',utc:new Date().toISOString(),scope:'PostgreSQL SSLRequest and strict TLS only; NO startup/auth/SQL; not authenticated Prisma or backend-leg proof',receipts}
mkdirSync('.qa',{recursive:true});writeFileSync('.qa/private-preauth-20261221.json',JSON.stringify(proof,null,2)+'\n')
console.log(JSON.stringify(proof))
if(receipts.some(r=>r.code==='NEGATIVE_ACCEPTED'))process.exitCode=1
