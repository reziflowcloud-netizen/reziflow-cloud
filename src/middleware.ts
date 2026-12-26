// src/middleware.ts
import { NextRequest, NextResponse } from 'next/server'
import { verifyToken } from './lib/authToken'
import {
  publicDemoRequestBlocked,
  passwordDemoSetting,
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
  '/api/tenant-bridge', // signed MCP decision or session-bound OAuth consent only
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
  if (shouldEnforceSameOrigin(pathname, request.method) && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  }
  const isPublic = PUBLIC_PATHS.some(p => pathname === p)
    || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))
  const token = request.cookies.get('auth-token')?.value

  // Apply the visitor policy even on otherwise public contact and registration
  // endpoints. Unauthenticated visitors and password sessions keep their flows.
  const checkPublic = pathname.startsWith('/api/') || pathname === '/bridge' ||
    pathname === '/login' || pathname === '/register'
  const payload = token && (!isPublic || checkPublic) ? await verifyToken(token) : null
  if (payload && payload.sharedDemo !== true && isConferenceDemoSession(payload) &&
      publicDemoRequestBlocked(pathname, request.method)) {
    return NextResponse.json({ error: 'Public demo is read-only' }, { status: 403 })
  }

  if (isPublic) {
    const addConferenceAttribution = async (response: NextResponse) => {
      if (pathname === '/conference/demo' || pathname === '/api/tenant-bridge') return response
      const resolved = await resolveConferenceAttribution(request)
      if (resolved?.newToken) setConferenceAttributionCookie(response, resolved.newToken)
      return response
    }

    // If logged in and on public entry pages, continue to the app.
    if (token && (pathname === '/login' || pathname === '/register')) {
      // Public page reads (including prefetch, RSC and HEAD) must never end a demo session.
      if (payload && !isConferenceDemoSession(payload) && safeNotificationReturn(request.nextUrl.searchParams.get('next')) === '/dashboard') return addConferenceAttribution(NextResponse.redirect(new URL('/dashboard', request.url)))
    }
    return addConferenceAttribution(NextResponse.next())
  }

  // Protected route
  const loginRedirect = () => {
    if (pathname.startsWith('/api/notifications')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const url = new URL('/login', request.url)
    if (safeNotificationReturn(pathname) !== '/dashboard') url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }
  if (!payload) return loginRedirect()

  if (payload.sharedDemo === true && pathname.startsWith('/api/') &&
      (request.method === 'DELETE' || pathname === '/api/mcp-connections' ||
       pathname.startsWith('/api/mcp-connections/'))) {
    return NextResponse.json({error:'Forbidden'}, {status:403})
  }
  if (isConferenceDemoSession(payload)) {
    const catalogue = payload.sharedDemo === true && payload.role === 'employee' &&
      ['GET', 'HEAD'].includes(request.method) && passwordDemoSetting(pathname)
    if (!catalogue && isConferenceDemoPageBlocked(pathname)) {
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
    if (pathname.startsWith('/api/') && isConferenceDemoApiBlocked(pathname, request.method)) {
      return NextResponse.json({ error: 'This action is unavailable in the conference demo.' }, { status: 403 })
    }
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|manifest\\.json$|notification-sw\\.js$|assets(?:/|$)|api/auth/(?:login|logout|me)(?:/|$)|api/webhooks/leads(?:/|$)|api/webhooks/meta/leads(?:/|$)|api/webhooks/meta/lead-ads(?:/|$)|api/webhooks/meta/messages(?:/|$)|api/webhooks/telegram/leads(?:/|$)|api/internal/notifications(?:/|$)|api/internal/meta-lead-ads(?:/|$)).*)'],
}
