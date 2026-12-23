// Native WebCrypto verifies a private proof from the owned loopback TLS gateway.
export async function verifyIsolatedPilotProxy(env:NodeJS.ProcessEnv,method:string,path:string,host:string,proof:string,stamp:string,proto:string,forwardedHost:string){
  if(env.MCP_ISOLATED_PILOT_TLS!=='true'||env.MCP_ISOLATED_PILOT_MODE!=='loopback-synthetic-v1'||env.MCP_DATA_MODE!=='synthetic'||env.VERCEL||env.MCP_LOCAL_TLS_PROXY_HOST!==host||!/^127\.0\.0\.1:[0-9]+$/.test(host)||!env.MCP_LOCAL_TLS_PROXY_SECRET||env.MCP_LOCAL_TLS_PROXY_SECRET.length<48||!/^\d{13}$/.test(stamp)||Math.abs(Date.now()-Number(stamp))>5000||!/^[-A-Za-z0-9_]{43}$/.test(proof))return false
  if(proto!=='https'||forwardedHost!==host)return false
  try{
    const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.MCP_LOCAL_TLS_PROXY_SECRET),{name:'HMAC',hash:'SHA-256'},false,['verify'])
    const signature=Uint8Array.from(atob(proof.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0))
    return await crypto.subtle.verify('HMAC',key,signature,new TextEncoder().encode([method,path,host,stamp].join('\n')))
  }catch{return false}
}
