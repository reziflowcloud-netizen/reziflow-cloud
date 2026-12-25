import {z} from 'zod'
import {querySchema,summarySchema,recordSchema} from './schema.mjs'
const cursor=z.string().regex(/^[a-f0-9]{64}$/)
export const queryResult=summarySchema.extend({selection:cursor.nullable()})
export const pageInput=z.strictObject({selection:cursor,limit:z.number().int().min(1).max(10).optional()})
export const pageResult=summarySchema.pick({asOf:true,filters:true,period:true,timezone:true,currency:true,state:true,interpretation:true}).extend({
  records:z.array(recordSchema).max(10),next:cursor.nullable(),
})
export const commands=z.discriminatedUnion('action',[
  z.strictObject({action:z.literal('authorize')}),
  z.strictObject({action:z.literal('query'),input:querySchema,connection:z.uuid()}),
  z.strictObject({action:z.literal('records'),input:pageInput,connection:z.uuid()}),
])
export const principal=z.strictObject({id:z.number().int().positive(),organizationId:z.string().min(1).max(128),sessionVersion:z.number().int().nonnegative()})
