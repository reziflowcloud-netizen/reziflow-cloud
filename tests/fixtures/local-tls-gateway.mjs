import https from 'node:https'
import http from 'node:http'
import {createHmac} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'

export function canonicalGatewayPath(raw,host){
  if(!raw?.startsWith('/')||raw.startsWith('//')||raw.includes('\\')||/%(?:2f|5c)/i.test(raw.split('?')[0]))return null
  try{const parsed=new URL(raw,'https://'+host);return parsed.origin==='https://'+host?parsed.pathname+parsed.search:null}catch{return null}
}

export async function startLocalTlsGateway(root,secret){
  const host='127.0.0.1:3144'
  const server=https.createServer({key:readFileSync(join(root,'server.key')),cert:readFileSync(join(root,'server.crt'))},(req,res)=>{
    const path=canonicalGatewayPath(req.url,host)
    if(req.headers.host!==host||!path){res.writeHead(403);res.end();return}
    const headers={...req.headers}
    for(const name of Object.keys(headers))if(name==='forwarded'||name.startsWith('x-forwarded-')||name.startsWith('x-legalhub-'))delete headers[name]
    const stamp=String(Date.now())
    Object.assign(headers,{host,'x-forwarded-host':host,'x-forwarded-proto':'https','x-legalhub-local-stamp':stamp,'x-legalhub-local-proof':createHmac('sha256',secret).update([req.method,path,host,stamp].join('\n')).digest('base64url')})
    const upstream=http.request({hostname:'127.0.0.1',port:3124,method:req.method,path,headers},answer=>{res.writeHead(answer.statusCode,answer.headers);answer.pipe(res)})
    upstream.setTimeout(10000,()=>upstream.destroy())
    upstream.on('error',()=>{if(!res.headersSent)res.writeHead(503);res.end()})
    req.on('error',()=>upstream.destroy());req.pipe(upstream)
  })
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(3144,'127.0.0.1',resolve)})
  return {close:()=>new Promise(resolve=>{server.closeAllConnections();server.close(resolve)})}
}
