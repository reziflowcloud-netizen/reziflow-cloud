import { z } from 'zod'
import { METRICS, SOURCES, STATUSES } from '../analytics/policy.ts'

import {caseStatuses,caseServices} from '../analytics/caseBreakdown.ts'

const count=z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const fields=keys=>z.strictObject(Object.fromEntries(keys.map(key=>[key,key==='rate'?z.number().min(0).max(1):count])))
const result=id=>z.discriminatedUnion('state',[
  z.strictObject({state:z.literal('suppressed'),value:z.null()}),
  z.strictObject({state:z.literal('unavailable'),value:z.null()}),
  z.strictObject({state:z.enum(['value','zero']),value:id==='leads_by_source'?fields(SOURCES):id==='leads_by_status'?fields(STATUSES):id==='lead_conversion'?fields(['converted','cohort','rate']):['documents_ready','current_documents_ready'].includes(id)?fields(['ready','active','rate']):count}),
])
const safeCount=count.refine(n=>n===0||n>=5)
const safeDistribution=codes=>z.strictObject(Object.fromEntries(codes.map(k=>[k,safeCount])))
const protectedValue=shape=>z.discriminatedUnion('state',[
  z.strictObject({state:z.literal('suppressed'),value:z.null()}),
  z.strictObject({state:z.enum(['value','zero']),value:shape}),
])
const caseCounts=z.strictObject({
  total:protectedValue(safeCount),active:protectedValue(safeCount),closed:protectedValue(safeCount),
  byStatus:protectedValue(safeDistribution(caseStatuses)),byService:protectedValue(safeDistribution(caseServices)),
})
const month=z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)
const coverage=z.strictObject({
  availablePeriods:z.array(month).length(1),asOf:z.iso.datetime(),
  caseBreakdown:z.enum(['included','legacy_release_missing_case_breakdown','suppressed_k5','detail_suppressed_k5']),
  caseType:z.literal('service'),other:z.literal('unclassified_or_custom_labels'),
})
export const catalogInput=z.strictObject({})
export const summaryInput=z.strictObject({month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),metric:z.enum([...METRICS,'summary']).default('summary')})
export const catalogOutput=z.strictObject({schemaVersion:z.literal('2'),metrics:z.array(z.strictObject({id:z.enum(METRICS),unit:z.enum(['count','distribution','ratio']),period:z.enum(['inventory_at_organization_release','one_closed_calendar_month']),timezone:z.literal('Europe/Warsaw'),minimumCell:z.literal(5),population:z.string().max(256)})).length(METRICS.length)})
export const servingCatalog=catalogOutput.extend({coverage,caseFields:z.tuple([z.literal('total'),z.literal('active'),z.literal('closed'),z.literal('byStatus'),z.literal('byService')])})
export const summaryOutput=z.strictObject({schemaVersion:z.literal('2'),month:z.string().regex(/^\d{4}-\d{2}$/),timezone:z.literal('Europe/Warsaw'),from:z.iso.datetime(),toExclusive:z.iso.datetime(),asOf:z.iso.datetime(),
  cases:z.strictObject({atRelease:caseCounts,createdInMonth:caseCounts}).optional(),
  populations:z.strictObject({monthly:z.literal('records_created_in_selected_month_with_state_at_asOf'),current:z.literal('all_records_existing_at_asOf;frozen_inventory;not_historical_organization_snapshot')}),
  privacy:z.strictObject({minimumCell:z.literal(5),policyVersion:z.literal('2'),release:z.literal('immutable_organization_bundle'),limitations:z.literal('joint_month_and_outside_window_complement_suppression;not_formal_differential_privacy;no_automatic_refresh')}),
  metrics:z.strictObject(Object.fromEntries(METRICS.map(id=>[id,result(id).optional()]))),
})

export const servingSummary=summaryOutput.extend({
  coverage,requestedMonth:month,periodState:z.enum(['published','period_not_in_release']),
})
