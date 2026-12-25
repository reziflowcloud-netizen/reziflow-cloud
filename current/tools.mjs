import {z} from 'zod'
import {guide,topics} from './help.mjs'
import {querySchema} from './schema.mjs'
import {queryResult,pageInput,pageResult} from './contract.mjs'

export function tools(read){
  return {
    descriptions:{
      crm_help:'What can LegalHub do? Чем CRM поможет легализатору? Як вести справи? Jak pilnować terminów? Use overview for benefits and setup or choose a topic. Explain practical steps in the user language. Link to the relevant section or its general tutorial. Product facts only. Never infer tenant settings, legal deadlines, agency actions or actual records. Never answer data questions with product facts.',
      crm_query:'Synthetic current CRM. Interpret RU/UA/PL in the user language. У кого больше всего задолженности? / У кого найбільший борг? / Kto ma największe zadłużenie? cases, groupBy employee, balance debt. Compare debt per case, not net totals. Converted channels: leads, converted true, groupBy source. Monthly receipts: cases, date payment, month YYYY-MM. Report currency, asOf and filters. When paidMismatchCases is positive, state its count and show paid (card) and journalPaid (all payments) separately even if totals coincide. Never infer the cause or silently correct balances. Debt and overpayment use card amounts. Receipts cover only the requested payment dates when filtered. Never infer past state. Use selection for follow-up. For a single group pass its exact key as group to crm_records. If the month or group is ambiguous ask first.',
      crm_records:'Покажи эти дела / Покажи ці справи / Pokaż te sprawy. Pass the exact selection returned by crm_query. Page using next. If stale run the original query again. Show only returned fields and CRM links. For paidMismatch show both paid (card) and journalPaid (all payments), separately from period receipts. Never infer a cause.',
    },
    register(add,details=true){
      add('crm_help',z.strictObject({
        topic:z.enum(topics).optional(),lang:z.enum(['ru','ua','uk','pl']).optional(),
      }),z.strictObject({
        kind:z.literal('product_guide'),lang:z.string(),
        cards:z.array(z.strictObject({topic:z.string(),section:z.string(),video:z.string(),text:z.string()})),
      }),(_p,input)=>guide(input))
      if(!details)return
      add('crm_query',querySchema,queryResult,(p,input,_tx,connection)=>read(p,{action:'query',input,connection}))
      add('crm_records',pageInput,pageResult,(p,input,_tx,connection)=>read(p,{action:'records',input,connection}))
    },
  }
}
