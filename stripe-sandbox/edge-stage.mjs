import {stripTypeScriptTypes} from 'node:module'
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const base='edge-out/supabase/'
const dest=base+'functions/legalhub-sandbox/'
mkdirSync(dest,{recursive:true})
copyFileSync('edge/config.toml',base+'config.toml')
copyFileSync('edge/index.ts',dest+'index.ts')
copyFileSync('edge/serve.js',dest+'serve.js')
const read=file=>readFileSync(file,'utf8').replace(/\r\n/g,'\n')
for(const name of ['core','service']){
  writeFileSync(dest+name+'.js',"import {Buffer} from 'node:buffer'\n"+read('bundle/lib/'+name+'.js'))
}
const version=JSON.parse(read('package.json')).dependencies.pg
// Supavisor serves a chain rooted in Supabase Root 2021, outside the system trust store.
const ca=read('../certs/supabase-prod-ca-2021.pem')
const driver=read('bundle/lib/store.js').replace("from 'pg'","from 'npm:pg@"+version+"'")
  .replace('ssl:{rejectUnauthorized:true}', 'ssl:{rejectUnauthorized:true,ca:'+JSON.stringify(ca)+'}')
if(!driver.includes('BEGIN CERTIFICATE'))throw Error('Missing pooler CA')
writeFileSync(dest+'store.js',driver)
const billing=read('../src/lib/billing.ts').replace("import { prisma } from '@/lib/prisma'","const prisma = undefined")
writeFileSync(dest+'billing.js',stripTypeScriptTypes(billing))
console.log('SANDBOX_EDGE_PACKAGE_PASS')
