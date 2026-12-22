import { getUser } from '@/lib/auth'
import { automaticFixture, begin, testOrigin } from '@/lib/stripeFixture'

export async function POST(request:Request) {
  const config=automaticFixture()
  if(!config || request.headers.get('host')!=='127.0.0.1:3119')return new Response(null,{status:404})
  if(request.headers.get('origin')!==testOrigin)return new Response(null,{status:403})
  try{
    const user=await getUser()
    const url=user && await begin(config,user)
    if(!url)return new Response(null,{status:403})
    return new Response(null,{status:303,headers:{Location:url,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}})
  }catch{return new Response(null,{status:503})}
}
