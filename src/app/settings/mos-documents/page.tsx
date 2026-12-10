import { redirect } from 'next/navigation'
import { getUser, getOrganizationId } from '@/lib/auth'
import { isConferenceDemoSession } from '@/lib/conferenceDemo'
import { isSystemAdmin } from '@/lib/organizationProvisioning'
import { isOrganizationAdmin } from '@/lib/security'
import { prisma } from '@/lib/prisma'
import MosCatalogSettings from './MosCatalogSettings'

export default async function MosCatalogPage() {
  const session = await getUser()
  if (!session || isConferenceDemoSession(session)) redirect('/settings')
  const id = getOrganizationId(session)
  const actor = await prisma.user.findFirst({
    where: { id: Number(session.id), organizationId: id }, select: { role: true, email: true },
  })
  if (!actor) redirect('/settings')
  const canManageAll = isSystemAdmin(actor)
  if (!canManageAll && !isOrganizationAdmin(actor)) redirect('/settings')
  const organizations = canManageAll ? await prisma.organization.findMany({
    select: { id: true, name: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }],
  }) : []
  return <MosCatalogSettings ownId={id} organizations={organizations} canManageAll={canManageAll} />
}
