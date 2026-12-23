// Standalone Vercel Node HTTP adapter. No import-time configuration or logging.
const path = require('node:path')
let probe
module.exports = async function handler(req,res) {
  const end = (status,event) => {res.statusCode=status;res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json');res.end(JSON.stringify({event}))}
  try {
    if(req.url!=='/tls-readiness' || req.method!=='GET' || req.headers['content-length'] || req.headers['transfer-encoding'])return end(405,'TLS_READINESS_REFUSED')
    const env=process.env
    if(env.VERCEL_ENV!=='preview' || !env.TLS_CANARY_NOT_BEFORE || !env.TLS_CANARY_EXPIRES_AT || !env.TLS_CANARY_TOKEN_SHA256 || !env.TLS_CANARY_EXPECTED_BINDING || !env.TLS_CANARY_APPROVED_HOST || !env.TLS_CANARY_APPROVED_USERNAME || !env.DATABASE_URL)return end(404,'TLS_READINESS_DISABLED')
    if(!probe){
      const config={environment:env.VERCEL_ENV,notBefore:env.TLS_CANARY_NOT_BEFORE,expiresAt:env.TLS_CANARY_EXPIRES_AT,
        tokenSHA256:env.TLS_CANARY_TOKEN_SHA256,expectedBinding:env.TLS_CANARY_EXPECTED_BINDING,approvedHost:env.TLS_CANARY_APPROVED_HOST,
        approvedUsername:env.TLS_CANARY_APPROVED_USERNAME,databaseUrl:env.DATABASE_URL}
      probe=(async()=>{
        const {readFile}=require('node:fs/promises'),root=path.resolve(__dirname,'../..')
        const receipt=JSON.parse(await readFile(path.join(root,'canary-source-receipt.json'),'utf8'))
        const {createTlsReadinessProbe}=await import('../../scripts/security/hosted-tls-readiness.mjs')
        return createTlsReadinessProbe({...config,runtimeRoot:root,sourceRevision:receipt.sourceRevision})
      })()
    }
    const headers=new Headers()
    if(typeof req.headers.authorization==='string')headers.set('authorization',req.headers.authorization)
    const result=await (await probe)(new Request('https://canary.invalid/tls-readiness',{method:'GET',headers}))
    res.statusCode=result.status
    for(const [key,value] of result.headers)res.setHeader(key,value)
    res.end(await result.text())
  }catch{return end(503,'TLS_READINESS_REFUSED')}
}
