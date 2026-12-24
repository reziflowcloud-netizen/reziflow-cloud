// src/middleware.ts
import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from './lib/authToken'
import {
  isConferenceDemoApiBlocked,
  isConferenceDemoPageBlocked,
  isConferenceDemoSession,
} from './lib/conferenceDemo'
import {
  resolveConferenceAttribution,
  setConferenceAttributionCookie,
} from './lib/conferenceAttribution'
import { isSameOriginRequest, shouldEnforceSameOrigin } from './lib/requestSecurity'
import { safeNotificationReturn } from './lib/notificationPolicy'
import { mcpConsentReturn } from './lib/mcpConsentReturn'
import {isolatedPilotRequestAllowed} from './lib/mcp/isolatedPilotPolicy'
import {verifyIsolatedPilotProxy} from './lib/mcp/isolatedPilotProxy'
import {hostedProfileEdgeConfig,hostedProfileRequestAllowed,verifyHostedProfileIngress,hostedProfileRequestHeaders} from './lib/mcp/hostedProfileIngress'

const PUBLIC_PATHS = [
  '/',
  '/pricing',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/conference',
  '/conference/demo',
  '/contact',
  '/partner',
  '/privacy',
  '/data-deletion',
  '/delete-data',
  '/regulamin',
  '/favicon.svg',
  '/favicon.png',
  '/manifest.json',
  '/notification-sw.js',
  '/api/internal/notifications',
  '/api/internal/meta-lead-ads',
  '/api/webhooks/meta/lead-ads',
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/forgot-password',
  '/api/auth/reset-password',
  '/api/conference/events',
  '/api/conference/demo/exit',
  '/api/contact',
  '/api/partner/referrals',
  '/api/meta/data-deletion',
]
const PUBLIC_PREFIXES = ['/assets', '/api/webhooks/leads', '/api/webhooks/meta/leads', '/api/webhooks/meta/messages', '/api/webhooks/telegram/leads']

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl
  let hosted:Awaited<ReturnType<typeof hostedProfileEdgeConfig>>=null
  let hostedHeaders:Headers|undefined
  try{
    hosted=await hostedProfileEdgeConfig()
    if(hosted){
      const path=pathname+request.nextUrl.search
      if(!await verifyHostedProfileIngress(hosted,process.env,request.method,path,request.headers.get('host')||'',request.headers.get('x-forwarded-host')||'',request.headers.get('x-forwarded-proto')||'',request.headers.get('x-legalhub-transport-proof')||'',request.headers.get('x-legalhub-transport-stamp')||''))return new NextResponse(null,{status:403})
      if(!hostedProfileRequestAllowed(pathname))return new NextResponse(null,{status:404})
      hostedHeaders=await hostedProfileRequestHeaders(hosted,process.env,request.method,path,request.headers)
    }
  }catch{return new NextResponse(null,{status:403})}
  // Preserve the formerly excluded image route in both ordinary and77 modes.
  if(!hosted&&pathname==='/_next/image')return NextResponse.next()
  const next=()=>hostedHeaders?NextResponse.next({request:{headers:hostedHeaders}}):NextResponse.next()
  const redirectBase=hosted?.origin||request.url
  if(process.env.MCP_ISOLATED_PILOT_TLS){
    if(!await verifyIsolatedPilotProxy(process.env,request.method,pathname+request.nextUrl.search,request.headers.get('host')||'',request.headers.get('x-legalhub-local-proof')||'',request.headers.get('x-legalhub-local-stamp')||'',request.headers.get('x-forwarded-proto')||'',request.headers.get('x-forwarded-host')||''))return new NextResponse(null,{status:403})
  }
  // NextURL normalizes numeric loopback hostnames to "localhost". Validate the
  // actual Host header so the dedicated numeric-loopback listener is admitted.
  const isolatedHostname=/^127\.0\.0\.1:[0-9]+$/.test(request.headers.get('host')||'')?'127.0.0.1':request.nextUrl.hostname
  const isolated=isolatedPilotRequestAllowed(process.env.MCP_ISOLATED_PILOT_MODE,isolatedHostname,pathname)
  if(isolated===false)return new NextResponse(null,{status:404})
  // These API families were excluded by the original matcher.
  if(!hosted&&isolated===null&&/^\/api\/(?:auth(?:\/|$)|internal\/(?:notifications|meta-lead-ads)(?:\/|$)|webhooks\/(?:leads|meta\/(?:leads|lead-ads|messages)|telegram\/leads)(?:\/|$))/.test(pathname))return next()
  // Protocol endpoints authenticate in the isolated MCP/OAuth handler. They do
  // not accept CRM bearer-session substitutes; settings keep normal CRM guards.
  if(pathname==='/api/legalhub'||pathname.startsWith('/api/legalhub/')||pathname==='/.well-known/oauth-authorization-server/api/legalhub'||pathname==='/.well-known/oauth-protected-resource/api/legalhub/mcp')return next()
  if (shouldEnforceSameOrigin(pathname, request.method) && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  }
  const isPublic = PUBLIC_PATHS.some(p => pathname === p)
    || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))
  const token = request.cookies.get(hosted?'__Host-legalhub-mcp-session':'auth-token')?.value

  if (isPublic) {
    const addConferenceAttribution = async (response: NextResponse) => {
      if (pathname === '/conference/demo') return response
      const resolved = await resolveConferenceAttribution(request)
      if (resolved?.newToken) setConferenceAttributionCookie(response, resolved.newToken)
      return response
    }

    // If logged in and on public entry pages, continue to the app.
    if (token && (pathname === '/login' || pathname === '/register')) {
      const payload = await verifyToken(token)
      const consent=mcpConsentReturn(request.nextUrl.searchParams.get('next'))
      if(payload&&!isConferenceDemoSession(payload)&&consent)return addConferenceAttribution(NextResponse.redirect(new URL(consent,redirectBase)))
      // Public page reads (including prefetch, RSC and HEAD) must never end a demo session.
      if(payload&&!isConferenceDemoSession(payload)&&hosted)return addConferenceAttribution(NextResponse.redirect(new URL('/settings/ai-connections',redirectBase)))
      if (payload && !isConferenceDemoSession(payload) && safeNotificationReturn(request.nextUrl.searchParams.get('next')) === '/dashboard') return addConferenceAttribution(NextResponse.redirect(new URL('/dashboard', redirectBase)))
    }
    return addConferenceAttribution(next())
  }

  // Protected route
  const loginRedirect = () => {
    if (pathname.startsWith('/api/notifications')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const url = new URL('/login', redirectBase)
    if (safeNotificationReturn(pathname) !== '/dashboard') url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }
  if (!token) return loginRedirect()
  const payload = await verifyToken(token)
  if (!payload) return loginRedirect()

  if (payload.sharedDemo === true && pathname.startsWith('/api/') &&
      (request.method === 'DELETE' || pathname === '/api/mcp-connections' ||
       pathname.startsWith('/api/mcp-connections/'))) {
    return NextResponse.json({error:'Forbidden'}, {status:403})
  }
  if (isConferenceDemoSession(payload)) {
    if (isConferenceDemoPageBlocked(pathname)) {
      return NextResponse.redirect(new URL('/dashboard', redirectBase))
    }
    if (pathname.startsWith('/api/') && isConferenceDemoApiBlocked(pathname, request.method)) {
      return NextResponse.json({ error: 'This action is unavailable in the conference demo.' }, { status: 403 })
    }
  }

  return next()
}

export const config = {
  // Explicit API matcher closes original exclusions for the isolated mode;
  // normal CRM exclusions are retained by the early return above.
  matcher: ['/api/:path*', '/_next/image', '/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|manifest\\.json$|notification-sw\\.js$|assets(?:/|$)|api/auth(?:/|$)|api/webhooks/leads(?:/|$)|api/webhooks/meta/leads(?:/|$)|api/webhooks/meta/lead-ads(?:/|$)|api/webhooks/meta/messages(?:/|$)|api/webhooks/telegram/leads(?:/|$)|api/internal/notifications(?:/|$)|api/internal/meta-lead-ads(?:/|$)).*)'],
}
