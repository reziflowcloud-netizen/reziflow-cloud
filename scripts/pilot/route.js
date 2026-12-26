import handle from '../../lib/consent97.mjs'
export const runtime='nodejs'
export const dynamic='force-dynamic'
async function bridge(request){
  const u=new URL(request.url)
  if(u.pathname!=='/bridge')return new Response(null,{status:404})
  const headers=new Headers()
  let status=200,body=null
  const req={method:request.method,url:u.pathname+u.search,headers:Object.fromEntries(request.headers),socket:{encrypted:false},
    async *[Symbol.asyncIterator](){
      if(request.body)for await(const chunk of request.body)yield Buffer.from(chunk)
    }}
  const res={setHeader(k,v){headers.set(k,v)},writeHead(code,h){status=code;for(const [k,v] of Object.entries(h||{}))headers.set(k,v)},end(v){body=v??null}}
  await handle(req,res)
  return new Response(body,{status,headers})
}
export {bridge as GET,bridge as POST}
