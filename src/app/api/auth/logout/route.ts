import {hostedProfileAppIngress} from '@/lib/mcp/hostedProfileAuth'
import {hostedProfileSessionCookieName} from '@/lib/mcp/hostedProfileSession'
// src/app/api/auth/logout/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { isSameOriginRequest } from '@/lib/requestSecurity'

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  if(!await hostedProfileAppIngress(request))return NextResponse.json({error:'Forbidden'},{status:403})
  const cookieStore = await cookies()
  if(process.env.MCP_HOSTED_PROFILE_MODE)cookieStore.set(hostedProfileSessionCookieName(),'',{httpOnly:true,secure:true,sameSite:'lax',path:'/',maxAge:0})
  else cookieStore.delete('auth-token')
  return NextResponse.json({ success: true })
}
