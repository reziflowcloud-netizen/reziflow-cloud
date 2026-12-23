import { isSharedDemo } from '@/lib/sharedDemo'
import { CONFERENCE_DEMO_SESSION_MODE, CONFERENCE_DEMO_SESSION_SECONDS, CONFERENCE_DEMO_SESSION_EXPIRES_IN } from '@/lib/conferenceDemo'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { signToken } from '@/lib/auth'
import { cookies } from 'next/headers'
import { isSameOriginRequest } from '@/lib/requestSecurity'
import { normalizeEmail } from '@/lib/identity'
import {isolatedPilotAuthRead,isolatedPilotAuthConfig} from '@/lib/mcp/isolatedPilotAuth'

export async function POST(request: NextRequest) {
  if (!isSameOriginRequest(request)) return NextResponse.json({ error: 'Cross-origin request blocked' }, { status: 403 })
  try {
    const { email, password } = await request.json()
    const normalizedEmail = normalizeEmail(email)

    const isolated=Boolean(isolatedPilotAuthConfig())
    const user = await isolatedPilotAuthRead(prisma,client=>client.user.findUnique({ where: { email: normalizedEmail },
      ...(isolated?{select:{id:true,password:true,email:true,name:true,role:true,restrictedAccess:true,avatarUrl:true,organizationId:true,sessionVersion:true}}:{}),
    }))
    let organization = null

    if (!user) {
      return NextResponse.json({ error: 'Неверный email или пароль' }, { status: 401 })
    }

    const valid = await bcrypt.compare(password, user.password)

    if (!valid) {
      return NextResponse.json({ error: 'Неверный email или пароль' }, { status: 401 })
    }

    if (!organization) {
      organization = user.organizationId
        ? await isolatedPilotAuthRead(prisma,client=>client.organization.findUnique({ where: { id: user.organizationId! },
          ...(isolated?{select:{id:true,name:true,status:true,plan:true,billingStatus:true,trialEndsAt:true,currentPeriodEndsAt:true}}:{}),
        }))
        : null
    }

    const shared = isSharedDemo(user)
    const ttl = shared ? CONFERENCE_DEMO_SESSION_SECONDS : 60 * 60 * 24 * 7
    const token = await signToken({
      id: user.id,
      email: shared ? null : user.email,
      name: user.name,
      role: shared ? 'employee' : user.role,
      ...(shared ? {sharedDemo: true, sessionMode: CONFERENCE_DEMO_SESSION_MODE} : {}),
      restrictedAccess: (user as any).restrictedAccess === true,
      avatarUrl: (user as any).avatarUrl || null,
      organizationId: user.organizationId || 'org_default',
      organizationName: organization?.name || 'LegalHub',
      organizationStatus: organization?.status || 'active',
      organizationPlan: organization?.plan || 'manual',
      billingStatus: (organization as any)?.billingStatus || 'manual',
      trialEndsAt: organization?.trialEndsAt ? organization.trialEndsAt.toISOString() : null,
      currentPeriodEndsAt: (organization as any)?.currentPeriodEndsAt ? (organization as any).currentPeriodEndsAt.toISOString() : null,
      sessionVersion: user.sessionVersion,
    }, shared ? CONFERENCE_DEMO_SESSION_EXPIRES_IN : '7d')

    const cookieStore = await cookies()
    cookieStore.set('auth-token', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: ttl,
    })

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        avatarUrl: (user as any).avatarUrl || null,
        organizationId: user.organizationId || 'org_default',
        organizationName: organization?.name || 'LegalHub',
        organizationStatus: organization?.status || 'active',
        organizationPlan: organization?.plan || 'manual',
        billingStatus: (organization as any)?.billingStatus || 'manual',
        trialEndsAt: organization?.trialEndsAt ? organization.trialEndsAt.toISOString() : null,
        currentPeriodEndsAt: (organization as any)?.currentPeriodEndsAt ? (organization as any).currentPeriodEndsAt.toISOString() : null,
      },
    })
  } catch (error) {
    console.error('Login error:', error instanceof Error ? error.name : 'UnknownError')
    return NextResponse.json({ error: 'Ошибка сервера' }, { status: 500 })
  }
}
