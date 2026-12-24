export const config={api:{bodyParser:false,responseLimit:false,externalResolver:true}}
export default async function handler(req,res){
  const serve=process[Symbol.for('legalhub.split.fixture')]
  if(!serve||!req.socket.encrypted||req.socket.remoteAddress!=='127.0.0.1')return res.status(404).end()
  // The mTLS listener already rejected all supplied forwarding headers.
  // Remove only Next's synthesized proxy metadata before the OAuth core.
  for(const name of Object.keys(req.headers))if(name.startsWith('x-forwarded-'))delete req.headers[name]
  res.setHeader('X-Synthetic-Next',String(process.pid))
  return serve(req,res)
}
