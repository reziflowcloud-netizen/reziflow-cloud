import {z} from 'zod'

// Shared wire types. No ORM, credentials, CRM globals or free-form predicates.
const month=z.string().regex(/^(?:19|20)\d\d-(?:0[1-9]|1[0-2])$/)
export const source=z.enum(['manual','instagram','facebook','quiz','target','website','facebook_lead_ads','instagram_lead_ads','meta_lead_ads_unknown','other'])
const staff=z.string().regex(/^(?:all|mine|unassigned|employee:[1-9]\d{0,8})$/)
const worker=z.string().regex(/^(?:unassigned|(?:employee|user):[1-9]\d{0,9})$/)
const service=z.string().regex(/^(?:unassigned|service:[1-9]\d{0,9})$/)
const status=z.string().regex(/^(?:status:(?:[1-9]\d{0,9}|other)|open|done)$/)
const date=z.enum(['created','payment','contract','filing','decisionExpected','legalStayDeadline','workContractEnd','personalAppearance','pickup','conversion','leadDeadline','due'])
export const querySchema=z.strictObject({
  domain:z.enum(['cases','leads','tasks']),
  lang:z.enum(['ru','ua','uk','pl']).optional(),
  groupBy:z.enum(['none','employee','service','status','stage','source']).optional(),
  staff:staff.optional().describe('Case assignment prioritizes Employee, then linked User. Use unassigned for no responsible person.'),
  month:month.optional().describe('Warsaw calendar month. Current state of matching records, never historical balances.'),
  date:date.optional().describe('Defaults to created when month is given. payment counts receipts by Payment.date, not profit.'),
  service:service.optional(),status:status.optional(),
  active:z.boolean().optional(),contractSigned:z.boolean().optional(),
  documents:z.enum(['present','absent','ready','not_ready']).optional(),
  balance:z.enum(['debt','overpayment','settled']).optional(),
  source:source.optional(),converted:z.boolean().optional(),
  taskState:z.enum(['open','overdue','done']).optional(),
})
const n=z.number().int().nonnegative()
const money=z.string().regex(/^-?\d{1,17}\.\d{2}$/)
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const when=z.iso.datetime()
const safeLabel=z.string().min(1).max(80)
const details={status,statusLabel:safeLabel,employee:worker,employeeLabel:safeLabel,date:day.nullable()}
const caseMoney={contractValue:money,cost:money,paid:money,journalPaid:money,debt:money,overpayment:money,receipts:money}
const caseURL=z.string().regex(/^https:\/\/app\.legalhubcrm\.com\/cases\/[a-zA-Z0-9_-]{1,100}$/)
export const recordSchema=z.discriminatedUnion('domain',[
  z.strictObject({domain:z.literal('cases'),...details,url:caseURL,service,serviceLabel:safeLabel,paid:money,journalPaid:money,paidMismatch:z.boolean(),debt:money,overpayment:money,receipts:money}),
  z.strictObject({domain:z.literal('leads'),...details,url:z.string().regex(/^https:\/\/app\.legalhubcrm\.com\/leads\/[a-zA-Z0-9_-]{1,100}$/),source,converted:z.boolean(),linkedCases:n}),
  z.strictObject({domain:z.literal('tasks'),...details,url:z.string().regex(/^https:\/\/app\.legalhubcrm\.com\/tasks\?notificationTask=[a-zA-Z0-9_-]{1,100}$/),overdue:z.boolean()}),
])
const amounts={
  cases:{count:n,...caseMoney,signedContracts:n,active:n,closed:n,debtors:n,payments:n,paidMismatchCases:n,withDocuments:n,documentsReady:n},
  leads:{count:n,converted:n,conversionRate:z.number().min(0).max(1).nullable(),linkedCases:n},
  tasks:{count:n,open:n,overdue:n,withoutDueDate:n},
}
const groupInfo={key:z.union([source,service,status,worker]),label:z.string().min(1).max(80)}
const totals=grouped=>z.union(Object.values(amounts).map(fields=>z.strictObject(grouped?{...fields,...groupInfo}:fields)))
export const summarySchema=z.strictObject({
  asOf:when,timezone:z.literal('Europe/Warsaw'),currency:z.literal('PLN'),
  filters:querySchema,period:z.strictObject({date,from:when,toExclusive:when}).nullable(),
  state:z.enum(['current','no_matching_records','date_unavailable']),
  interpretation:z.literal('current_state_not_historical;payments_by_date_not_profit;paid_mismatch_compares_all_payments'),
  total:totals(false),groups:z.array(totals(true)).max(100),
})
export const maxRecords=10000
export const resultSchema=summarySchema.extend({records:z.array(recordSchema).max(maxRecords)})
