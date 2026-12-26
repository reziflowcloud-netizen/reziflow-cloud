// Optional short-lived synthetic trial. No provider transport or real credential names.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const source='edge-out/supabase/functions/legalhub-sandbox/'
const out='lab-out/supabase/functions/legalhub-fixture/'
mkdirSync(out,{recursive:true})
const read=file=>readFileSync(file,'utf8').replace(/\r\n/g,'\n')
const isolate=code=>code.replaceAll('lh_sandbox_worker','lh_lab_worker')
  .replaceAll('stripe_qa','stripe_lab').replaceAll('stripe_crm','stripe_lab_crm')
  .replaceAll('legalhub-sandbox','legalhub-fixture')
const files=['core','billing','store','serve','service']
for(const name of files){
  let code=read(source+name+'.js')
  if(name==='service')code=code.slice(0,code.indexOf('export function transport'))+
    code.slice(code.indexOf('export async function account'))
  assert(!code.includes('api.stripe.com'))
  writeFileSync(out+name+'.js',isolate(code))
}
writeFileSync(out+'index.ts',read('test/lab.ts'))
writeFileSync(out+'provider.js',read('test/provider.mjs'))
writeFileSync('lab-out/supabase/config.toml',isolate(read('edge/config.toml')))
for(const file of ['schema.sql','crm.sql'])writeFileSync('lab-out/'+file,isolate(read(file)))
writeFileSync('lab-out/schedule.sql',isolate(read('schedule.sql'))
  .replaceAll('lh_sandbox_tick','lh_lab_tick').replace('*/15 * * * *','* * * * *'))
console.log('ISOLATED_FIXTURE_PACKAGE_PASS')
