// Same rules for the v3 route selector and the Node launcher. No request-body parser.
const prefix='/api/legalhub'
const metadata='/.well-known/'
const aliases=new Map([
  [metadata+'oauth-protected-resource'+prefix+'/mcp',prefix+metadata+'oauth-protected-resource'],
  ...['oauth-authorization-server','openid-configuration'].map(name=>[metadata+name+prefix,prefix+metadata+name])
])
for(const name of ['oauth-authorization-server','openid-configuration','oauth-protected-resource']){
  const path=prefix+'/organizations'
  aliases.set(metadata+name+path+(name==='oauth-protected-resource'?'/mcp':''),path+metadata+name)
}
const escape=s=>s.replaceAll('.','\\.')
export function selector(side){
  if(side==='crm')return '^/bridge$'
  if(side==='authority')return '^/(?:session|decision|current)$'
  if(side!=='mcp')throw Error('unknown service')
  return '^(?:'+prefix+'/.*|'+[...aliases.keys()].map(escape).join('|')+')$'
}
export function launch(side,handle){
  const accepted=new RegExp(selector(side))
  return function entry(req,res){
    res.setHeader('Cache-Control','no-store')
    const path=req.url.split('?',1)[0]
    if(!accepted.test(path)){
      res.writeHead(404)
      return res.end()
    }
    const canonical=aliases.get(path)
    if(canonical){
      if(req.method!=='GET'||path!==req.url){
        res.writeHead(404)
        return res.end()
      }
      req.url=canonical
    }
    return handle(req,res)
  }
}
