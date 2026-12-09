import { NextRequest, NextResponse } from 'next/server'
import { getOrganizationId, getUser } from '@/lib/auth'
import { BulkRequestError, parseBulkAction, parseBulkSelection, readBulkBody } from '@/lib/bulkActions'
import { executeLeadBulkAction } from '@/lib/bulkActionServices'
import { StaffScopeError } from '@/lib/staffScope'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const user = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const organizationId = getOrganizationId(user)

  try {
    const body = await readBulkBody(request)
    const input = {
      action: parseBulkAction(body.action),
      selection: parseBulkSelection(body.selection),
      employeeId: body.employeeId,
      statusId: body.statusId,
      statusReason: body.statusReason,
      statusReasonComment: body.statusReasonComment,
    }
    const result = await executeLeadBulkAction({
      organizationId,
      user,
      input,
      requestedStaffScope: body.staffScope,
    })
    return NextResponse.json(result)
  } catch (error) {
    if (error instanceof BulkRequestError || error instanceof StaffScopeError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    console.error('Lead bulk action failed', { code: (error as { code?: string })?.code ?? 'unknown' })
    return NextResponse.json({ error: 'Bulk update failed' }, { status: 500 })
  }
}
