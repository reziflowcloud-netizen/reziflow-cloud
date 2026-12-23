import { z } from 'zod'
import { METRICS, SOURCES, STATUSES } from '../analytics/policy.ts'

const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const fields=keys=>z.strictObject(Object.fromEntries(keys.map(key=>[key,key==='rate'?z.number().min(0).max(1):count])))
const result=id=>z.discriminatedUnion('state',[
  z.strictObject({state:z.literal('suppressed'),value:z.null()}),
  z.strictObject({state:z.literal('unavailable'),value:z.null()}),
  z.strictObject({state:z.enum(['value','zero']),value:id==='leads_by_source'?fields(SOURCES):id==='leads_by_status'?fields(STATUSES):id==='lead_conversion'?fields(['converted','cohort','rate']):['documents_ready','current_documents_ready'].includes(id)?fields(['ready','active','rate']):count}),
])
export const catalogInput=z.strictObject({})
export const summaryInput=z.strictObject({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),metric:z.enum([...METRICS,'summary']).default('summary')})
export const catalogOutput=z.strictObject({schemaVersion:z.literal('2'),metrics:z.array(z.strictObject({id:z.enum(METRICS),unit:z.enum(['count','distribution','ratio']),period:z.enum(['inventory_at_organization_release','one_closed_calendar_month']),timezone:z.literal('Europe/Warsaw'),minimumCell:z.literal(5),population:z.string().max(256)})).length(METRICS.length)})
export const summaryOutput=z.strictObject({schemaVersion:z.literal('2'),month:z.string().regex(/^\d{4}-\d{2}$/),timezone:z.literal('Europe/Warsaw'),from:z.iso.datetime(),toExclusive:z.iso.datetime(),asOf:z.iso.datetime(),
  populations:z.strictObject({monthly:z.literal('records_created_in_selected_month_with_state_at_asOf'),current:z.literal('all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot')}),
  privacy:z.strictObject({minimumCell:z.literal(5),policyVersion:z.literal('2'),release:z.literal('immutable_organization_bundle'),limitations:z.literal('joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh')}),
  metrics:z.strictObject(Object.fromEntries(METRICS.map(id=>[id,result(id).optional()]))),
})
