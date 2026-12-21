import { isSameOriginRequest } from '@/lib/requestSecurity'
import { NextRequest, NextResponse } from 'next/server'
import { unlink } from 'fs/promises'
import { prisma } from '@/lib/prisma'
import { getOrganizationId, getUser } from '@/lib/auth'
import { deleteCloudinaryDocumentResources } from '@/lib/cloudinary'
import { deleteDropboxFile, getDropboxSettings } from '@/lib/dropbox'
import { attachOrganizationUsageStats, isSystemAdmin, organizationInclude } from '@/lib/organizationProvisioning'
import { resolveLocalDocumentPath } from '@/lib/documentSecurity'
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

async function deleteLocalDocument(publicId: string | null | undefined) {
  if (!publicId || !String(publicId).startsWith('local:')) return false

  try {
    const filePath = resolveLocalDocumentPath(`${process.cwd()}/public`, publicId)
    await unlink(filePath)
    return true
  } catch {
    return false
  }
}

async function cleanupOrganizationDocumentFiles(organizationId: string, organizationSettings: unknown) {
  const documents = await (prisma as any).caseDocument.findMany({
    where: { case: { organizationId } },
    select: {
      publicId: true,
      fileType: true,
      storageProvider: true,
      storageId: true,
      storagePath: true,
      dropboxStorageId: true,
      dropboxPath: true,
    },
  })

  const [deletedCloudinaryFiles, localResults] = await Promise.all([
    deleteCloudinaryDocumentResources(documents),
    Promise.all(documents.map((doc: any) => deleteLocalDocument(doc.publicId))),
  ])

  const dropbox = getDropboxSettings(organizationSettings)
  let deletedDropboxFiles = 0
  if (dropbox.accessToken) {
    for (const doc of documents as any[]) {
      const isDropboxOnly = doc.storageProvider === 'dropbox'
      const dropboxPathOrId = doc.dropboxStorageId || doc.dropboxPath || doc.storageId || doc.storagePath || (isDropboxOnly ? doc.publicId : null)
      if (!dropboxPathOrId) continue
      try {
        await deleteDropboxFile(dropbox.accessToken, dropboxPathOrId)
        deletedDropboxFiles += 1
      } catch (error) {
        console.error('Dropbox organization document delete error:', error instanceof Error ? error.name : 'UnknownError')
      }
    }
  }

  return {
    documentsFound: documents.length,
    deletedCloudinaryFiles,
    deletedDropboxFiles,
    deletedLocalFiles: localResults.filter(Boolean).length,
  }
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
    const manualEdit = 'billingStatus' in body || 'currentPeriodEndsAt' in body
    if (manualEdit) {
      if (!canManageAll || !isSameOriginRequest(req)) return NextResponse.json({error:'Forbidden'}, {status:403})
      const invalid = () => NextResponse.json({error:'Invalid manual billing record'}, {status:400})
      const iso = (value:unknown) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value) &&
        Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value
      if (!['manual','active','past_due','canceled','expired','trialing'].includes(body.billingStatus) ||
          (body.currentPeriodEndsAt !== null && !iso(body.currentPeriodEndsAt)) ||
          (body.billingStatus === 'active' && !body.currentPeriodEndsAt) ||
          !iso(body.expectedBillingVersion)) return invalid()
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
        where: { id: params.id, ...(manualEdit ? {
          billingProvider:'manual', updatedAt:new Date(body.expectedBillingVersion),
        } : {}) },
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
    if (e?.code === 'P2025') return NextResponse.json({error:'Billing record changed'}, {status:409})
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
    const organization = await prisma.organization.findUnique({
      where: { id: params.id },
      select: { id: true, name: true, settings: true },
    })
    if (!organization) {
      return NextResponse.json({ error: 'Организация не найдена' }, { status: 404 })
    }

    const organizationCount = await prisma.organization.count()
    if (organizationCount <= 1) {
      return NextResponse.json({ error: 'Нельзя удалить последнюю организацию' }, { status: 400 })
    }

    const fileCleanup = await cleanupOrganizationDocumentFiles(params.id, organization.settings)

    await prisma.$transaction(async tx => {
      const cases = await tx.case.findMany({
        where: { organizationId: params.id },
        select: { id: true },
      })
      const caseIds = cases.map(item => item.id)

      if (caseIds.length) {
        await tx.caseCustomDate.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.docUpdate.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.caseDocument.deleteMany({ where: { caseId: { in: caseIds } } })
        await tx.statusHistory.deleteMany({ where: { caseId: { in: caseIds } } })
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
        await tx.leadContactHistory.deleteMany({ where: { organizationId: params.id } })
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
    })

    return NextResponse.json({ success: true, id: organization.id, name: organization.name, fileCleanup })
  } catch (e: any) {
    console.error('Organization delete error:', e)
    return NextResponse.json({ error: e.message || 'Ошибка удаления организации' }, { status: 500 })
  }
}
