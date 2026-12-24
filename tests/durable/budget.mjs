import {createServer,connect} from 'node:net'
import assert from 'node:assert/strict'

// Stand-in for a SINGLE upstream admission point. No TLS termination or waiting queue.
// A client socket does not consume a PostgreSQL connection until admitted.
export async function budget(){
  let open=0,peak=0,waiting=0,refused=0,clients=0,clientPeak=0
  const server=createServer(client=>{
    clients++;clientPeak=Math.max(clientPeak,clients)
    client.on('close',()=>clients--).on('error',()=>{})
    if(open>=2){refused++;client.destroy();return}
    open++;peak=Math.max(peak,open)
    const upstream=connect(25432,'127.0.0.1')
    upstream.once('close',()=>{open--;client.destroy()}).on('error',()=>{})
    client.once('close',()=>upstream.destroy())
    client.pipe(upstream).pipe(client)
  })
  await new Promise(ok=>server.listen(25433,'127.0.0.1',ok))
  return {server,stats:()=>({open,peak,refused,clients,clientPeak,waiting}),
    async expect(n){
      for(let i=0;i<100&&open!==n;i++)await new Promise(r=>setTimeout(r,20))
      assert.equal(open,n)
    }}
}
