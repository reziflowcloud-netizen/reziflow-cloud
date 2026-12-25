import {PrismaClient} from '@prisma/client'
import assert from 'node:assert/strict'
import {recoverStripeFixture,reconcileStripeFixture} from '../src/lib/stripeLifecycle.ts'

const raw=process.env.DATABASE_URL??''
assert.match(raw,/^postgresql:\/\/stripe_qa_worker:[A-Za-z0-9-]+@127\.0\.0\.1:[0-9]{4,5}\/legalhub_webhook_qa$/)
assert.notEqual(new URL(raw).port,'5432')
assert.equal(process.env.VERCEL,undefined)
const db=new PrismaClient({datasourceUrl:raw,log:[]})
async function read(path){
  const res=await fetch('http://127.0.0.1:3187/v1/'+path,{redirect:'error',signal:AbortSignal.timeout(3000)})
  assert.equal(res.status,200)
  return res.json()
}
try {
  const result=process.argv[2]==='recover'?await recoverStripeFixture(db,read):
    await reconcileStripeFixture(db,read,process.argv[2])
  process.stdout.write(JSON.stringify(result))
}finally{await db.$disconnect()}
