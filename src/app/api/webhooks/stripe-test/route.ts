import { automaticFixture, fulfill } from '@/lib/stripeFixture'

export async function POST(request:Request){
  const config=automaticFixture()
  if(!config || request.headers.get('host')!=='127.0.0.1:3119')return new Response(null,{status:404})
  const signature=request.headers.get('stripe-signature')
  if(!signature || !request.body)return new Response(null,{status:400})
  const reader=request.body.getReader()
  try{
    const chunks:Buffer[]=[]
    let size=0
    for(;;){
      const {value,done}=await reader.read()
      if(done)break
      size+=value.length
      if(size>262144){await reader.cancel();return new Response(null,{status:413})}
      chunks.push(Buffer.from(value))
    }
    const result=await fulfill(config,Buffer.concat(chunks),signature)
    return Response.json({result},{headers:{'Cache-Control':'no-store'}})
  }catch(error){
    const status=error instanceof Error && error.message==='STRIPE_TEST_REFUSED'?400:503
    return new Response(null,{status})
  }
}
