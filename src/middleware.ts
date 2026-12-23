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
import { c1RequestAllowed } from './lib/c1RehearsalPolicy'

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
  if (!await c1RequestAllowed(process.env, pathname, request.method,
    request.headers.get('x-c1-rehearsal'))) {
    return new NextResponse(null, {status:404, headers:{'Cache-Control':'no-store'}})
  }
  // These paths bypassed the base middleware. Apply the private gate first,
  // then preserve their original route-level authentication/static behavior.
  if (pathname.startsWith('/api/auth/') || pathname.startsWith('/_next/static/') ||
      /^\/favicon\.(ico|png|svg)$/.test(pathname)) return NextResponse.next()
  if (shouldEnforceSameOrigin(pathname, request.method) && !isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  }
  const isPublic = PUBLIC_PATHS.some(p => pathname === p)
    || PUBLIC_PREFIXES.some(p => pathname.startsWith(p))
  const token = request.cookies.get('auth-token')?.value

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
      return NextResponse.redirect(new URL('/dashboard', request.url))
    }
    if (pathname.startsWith('/api/') && isConferenceDemoApiBlocked(pathname, request.method)) {
      return NextResponse.json({ error: 'This action is unavailable in the conference demo.' }, { status: 403 })
    }
  }

  return NextResponse.next()
}

export const config = { matcher: ['/:path*'] }
