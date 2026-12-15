import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { queueDocumentCleanup,queuedDocumentCleanup } from '@/lib/documentCleanup'
import { attachOrganizationUsageStats, isSystemAdmin, organizationInclude } from '@/lib/organizationProvisioning'
import { normalizeEmail } from '@/lib/identity'
import { hasOrganizationEditCredentialFields } from '@/lib/adminPasswordReset'

const BILLING_LIMIT_KEYS = ['users', 'clients', 'cases', 'leads'] as const
type BillingLimitKey = typeof BILLING_LIMIT_KEYS[number]

function plainObject(value: unknown): Record<string, any> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return { ...(value as Record<string, any>) }
}

function normalizeBillingLimits(value: unknown) {
  const source = plainObject(value)
  const limits: Partial<Record<BillingLimitKey, number | null>> = {}

  for (const key of BILLING_LIMIT_KEYS) {
    if (!(key in source)) continue
    const raw = source[key]
    if (raw === null || raw === 'unlimited') {
      limits[key] = null
      continue
    }

    const numeric = Number(raw)
    if (Number.isFinite(numeric) && numeric > 0) {
      limits[key] = Math.floor(numeric)
    }
  }

  return limits
}

export async function PATCH(req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!(user.role === 'admin' || user.role === 'owner')) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const canManageAll = isSystemAdmin(user)
  if (!canManageAll && params.id !== getOrganizationId(user)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  try {
    const body = await req.json()
    if (hasOrganizationEditCredentialFields(body)) {
      return NextResponse.json({ error: 'Пароль администратора изменяется только отдельным действием' }, { status: 400 })
    }
    const data: any = {}
    if (typeof body.name === 'string') data.name = body.name.trim()
    if (canManageAll) {
      if (typeof body.status === 'string') data.status = body.status
      if (typeof body.plan === 'string') data.plan = body.plan
      if (typeof body.billingStatus === 'string') data.billingStatus = body.billingStatus
      if ('trialEndsAt' in body) data.trialEndsAt = body.trialEndsAt ? new Date(body.trialEndsAt) : null
      if ('currentPeriodEndsAt' in body) data.currentPeriodEndsAt = body.currentPeriodEndsAt ? new Date(body.currentPeriodEndsAt) : null
      if ('graceEndsAt' in body) data.graceEndsAt = body.graceEndsAt ? new Date(body.graceEndsAt) : null
    }

    const adminName = typeof body.adminName === 'string' ? body.adminName.trim() : ''
    const adminEmail = typeof body.adminEmail === 'string' ? normalizeEmail(body.adminEmail) : ''

    const result = await prisma.$transaction(async tx => {
      const organizationData = { ...data }
      const targetOrganization = await tx.organization.findUnique({
        where: { id: params.id },
        select: { id: true, name: true, slug: true, settings: true },
      })
      if (!targetOrganization) throw new Error('Организация не найдена')

      if (canManageAll && 'billingLimits' in body) {
        const settings = plainObject(targetOrganization.settings)

        if ('billingLimits' in body) {
          const billingLimits = normalizeBillingLimits(body.billingLimits)
          if (Object.keys(billingLimits).length) {
            settings.billingLimits = billingLimits
          } else {
            delete settings.billingLimits
          }
        }
        organizationData.settings = settings
      }

      await tx.organization.update({
        where: { id: params.id },
        data: organizationData,
      })

      if (canManageAll && (adminName || adminEmail)) {
        const primaryAdmin = await tx.user.findFirst({
          where: { organizationId: params.id, role: 'admin' },
          orderBy: { createdAt: 'asc' },
        })

        if (!primaryAdmin) {
          throw new Error('У этой фирмы пока нет администратора')
        }

        const userData: any = {}
        if (adminName) userData.name = adminName
        if (adminEmail && adminEmail !== primaryAdmin.email) {
          const existingEmail = await tx.user.findUnique({ where: { email: adminEmail } })
          if (existingEmail && existingEmail.id !== primaryAdmin.id) {
            throw new Error('Пользователь с таким email уже есть')
          }
          userData.email = adminEmail
        }
        if (Object.keys(userData).length) {
          await tx.user.update({
            where: { id: primaryAdmin.id },
            data: userData,
          })
        }
      }

      return tx.organization.findUniqueOrThrow({
        where: { id: params.id },
        include: organizationInclude,
      })
    })

    return NextResponse.json(await attachOrganizationUsageStats(result))
  } catch (e: any) {
    return NextResponse.json({ error: e.message || 'Ошибка сохранения фирмы' }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!isSystemAdmin(user)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const currentOrganizationId = getOrganizationId(user)
  if (params.id === currentOrganizationId) {
    return NextResponse.json({ error: 'Нельзя удалить организацию, в которой вы сейчас работаете' }, { status: 400 })
  }

  try {
    const outcome=await prisma.$transaction(async tx=>{
      await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended('legalhub-organization-delete',0))`
      await tx.$queryRaw`SELECT id FROM "Organization" WHERE id=${params.id} FOR UPDATE`
      const organization=await tx.organization.findUnique({where:{id:params.id},select:{id:true,name:true,settings:true}})
      if(!organization)return {error:'Организация не найдена',status:404} as const
      if(await tx.organization.count()<=1)return {error:'Нельзя удалить последнюю организацию',status:400} as const
      await tx.$queryRaw`SELECT id FROM "Client" WHERE "organizationId"=${params.id} FOR UPDATE`
      await tx.$queryRaw`SELECT c.id FROM "Case" c LEFT JOIN "Client" cl ON cl.id=c."clientId" WHERE c."organizationId"=${params.id} OR cl."organizationId"=${params.id} FOR UPDATE OF c`
      if(await tx.case.count({where:{client:{organizationId:params.id},OR:[{organizationId:{not:params.id}},{organizationId:null}]}}))throw new Error('TENANT_LINK_CONFLICT')
      await tx.$queryRaw`SELECT d.id FROM "CaseDocument" d JOIN "Case" c ON c.id=d."caseId" WHERE c."organizationId"=${params.id} FOR UPDATE OF d`
      const documents=await tx.caseDocument.findMany({where:{case:{organizationId:params.id}},select:{publicId:true,fileType:true,storageProvider:true,storageId:true,storagePath:true,dropboxStorageId:true,dropboxPath:true}})
      const cleanupJobs=await queueDocumentCleanup(tx,params.id,documents,organization.settings,'organization')
      const cases = await tx.case.findMany({
        where: { organizationId: params.id },
        select: { id: true },
      })
      const caseIds = cases.map(item => item.id)

      if (caseIds.length) {
        await tx.caseCustomDate.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.docUpdate.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.caseDocument.deleteMany({ where: { caseId: { in: caseIds } } })
        // History keeps its existing parent-delete cascade policy; no direct DELETE.
        await tx.comment.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.document.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.payment.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.case.deleteMany({ where: { id: { in: caseIds } } })
      }

      const clients = await tx.client.findMany({
        where: { organizationId: params.id },
        select: { id: true },
      })
      const clientIds = clients.map(item => item.id)

      if (clientIds.length) {
        await tx.travelHistory.deleteMany({ where: { clientId: { in: clientIds } } })
        await tx.previousPolandStay.deleteMany({ where: { clientId: { in: clientIds } } })
        await tx.clientFamilyLink.deleteMany({
          where: {
            OR: [
              { organizationId: params.id },
              { clientId: { in: clientIds } },
              { relativeClientId: { in: clientIds } },
            ],
          },
        })
        await tx.clientPhone.deleteMany({ where: { organizationId: params.id } })
        await tx.client.deleteMany({ where: { id: { in: clientIds } } })
      }

      const leads = await tx.lead.findMany({
        where: { organizationId: params.id },
        select: { id: true },
      })
      const leadIds = leads.map(item => item.id)

      if (leadIds.length) {
        await tx.leadPhone.deleteMany({ where: { organizationId: params.id } })
        // Existing Lead/Organization FK cascades retain the same deletion result.
        await tx.leadMessage.deleteMany({ where: { organizationId: params.id } })
        await tx.leadWebhookLog.deleteMany({ where: { organizationId: params.id } })
        await tx.lead.deleteMany({ where: { id: { in: leadIds } } })
      } else {
        await tx.leadWebhookLog.deleteMany({ where: { organizationId: params.id } })
      }

      const customSections = await tx.customSection.findMany({
        where: { organizationId: params.id },
        select: { id: true },
      })
      const customSectionIds = customSections.map(item => item.id)

      await tx.customFieldValue.deleteMany({ where: { organizationId: params.id } })
      if (customSectionIds.length) {
        await tx.customField.deleteMany({ where: { sectionId: { in: customSectionIds } } })
        await tx.customSection.deleteMany({ where: { id: { in: customSectionIds } } })
      }

      await tx.task.deleteMany({ where: { organizationId: params.id } })
      await tx.documentTemplate.deleteMany({ where: { organizationId: params.id } })
      await tx.uiSectionSetting.deleteMany({ where: { organizationId: params.id } })
      await tx.leadStatus.deleteMany({ where: { organizationId: params.id } })
      await tx.caseStatus.deleteMany({ where: { organizationId: params.id } })
      await tx.taskPriority.deleteMany({ where: { organizationId: params.id } })
      await tx.service.deleteMany({ where: { organizationId: params.id } })
      await tx.caseOption.deleteMany({ where: { organizationId: params.id } })
      await tx.employee.deleteMany({ where: { organizationId: params.id } })
      await tx.referralCommission.deleteMany({ where: { organizationId: params.id } })
      await tx.referralAttribution.deleteMany({ where: { organizationId: params.id } })
      await tx.user.deleteMany({ where: { organizationId: params.id } })
      await tx.organization.delete({ where: { id: params.id } })
      return {id:organization.id,name:organization.name,cleanupJobs}
    },{timeout:60000,maxWait:1000})
    if('error' in outcome)return NextResponse.json({error:outcome.error},{status:outcome.status})
    const fileCleanup=queuedDocumentCleanup(outcome.cleanupJobs)
    return NextResponse.json({success:true,id:outcome.id,name:outcome.name,fileCleanup})
  }catch{return NextResponse.json({error:'ORGANIZATION_DELETE_FAILED'},{status:500})}
}
