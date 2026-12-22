// Static evidence only. No database access or environment values.
import ts from 'typescript'
import path from 'node:path'
import {readFileSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {inspectClientSource} from './crm-client-source-graph.mjs'

const root = process.cwd()
const src = path.resolve('src') + path.sep
const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile)
assert.ok(!config.error)
const {options} = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const modules = new Map()
const relative = f => path.relative(root,f).split(path.sep).join('/')
// Reviewed non-database dynamic keys: entity compatibility flag, page token,
// and organization allowlist. Any new computed key needs explicit review.
const reviewedDynamicEnv=new Map([
  ['src/lib/entityWrite.ts','`${entity.toUpperCase()}_LEGACY_PATCH_COMPAT`'],
  ['src/lib/metaLeadAds.ts','`META_LEAD_ADS_PAGE_TOKEN_${pageId}`'],
  ['src/lib/metaLeadAdsAuthorization.ts','name'],
])

function inspect(file) {
  const inspected=inspectClientSource(file,readFileSync(file,'utf8'),spec=>{
    const raw=ts.resolveModuleName(spec,file,options,ts.sys).resolvedModule?.resolvedFileName
    const resolved=raw?path.resolve(raw):undefined
    return resolved?.startsWith(src)?resolved:undefined
  })
  const {signals}=inspected
  if(inspected.unclassified.has('computed-environment-key') && reviewedDynamicEnv.has(relative(file))){
    assert.deepEqual([...inspected.computedEnv],[reviewedDynamicEnv.get(relative(file))],'Review changed dynamic key expression')
    reviewedDynamicEnv.delete(relative(file))
    inspected.unclassified.delete('computed-environment-key')
    console.log('REVIEWED_DYNAMIC_ENV',relative(file),'non-database key only')
  }
  modules.set(file,inspected)
  assert.equal(inspected.unclassified.size,0,'Review unclassified source: '+relative(file)+' '+[...inspected.unclassified].join(','))
  if(signals.size) console.log('CLIENT_SOURCE',relative(file),[...signals].sort().join(','))
}
for(const entry of readdirSync(src,{recursive:true}).sort()){
  if(/\.[cm]?[jt]sx?$/.test(entry) && !entry.endsWith('.d.ts')) inspect(path.resolve(src,entry))
}
assert.equal(reviewedDynamicEnv.size,0,'Review changed dynamic environment inventory')
const singleton = path.resolve('src/lib/prisma.ts')
assert.ok(modules.get(singleton)?.signals.has('PrismaClient'))
assert.deepEqual([...modules].filter(([,v])=>v.signals.has('PrismaClient')).map(([f])=>relative(f)),['src/lib/prisma.ts'],'Review additional database client construction')
assert.equal([...modules.values()].filter(v=>v.signals.has('driver')).length,0,'Review alternate database driver')
const required = new Set(['auth/login','internal/notifications','notifications','leads','leads/bulk','cases','cases/bulk','clients'])
const cert = 'certs/supabase-prod-ca-2021.pem'
const bytes = readFileSync(cert)
const digest = createHash('sha256').update(bytes).digest('hex')
const sourceOnly=process.argv.includes('--source-only')
const nonDatabaseRoutes=new Set(['api/auth/logout','api/conference/demo/exit','api/meta/data-deletion'])
let total=0, shared=0
for(const file of modules.keys()){
  const route=relative(file).match(/^src\/app\/(.+)\/route\.ts$/)?.[1]
  if(!route)continue
  total++
  const seen=new Set([file])
  for(const key of seen)for(const edge of modules.get(key)?.edges??[])seen.add(edge)
  const apiRoute=route.replace(/^api\//,'')
  if(required.has(apiRoute))assert.ok(seen.has(singleton),'Review Prisma dependency: '+route)
  if(!seen.has(singleton)){
    assert.ok(nonDatabaseRoutes.delete(route),'Review route without shared Prisma: '+route)
    console.log('NON_DATABASE_ROUTE',route)
    continue
  }
  shared++
  if(required.delete(apiRoute))console.log('CRM_ROUTE_CA',route,'shared Prisma import path'+(sourceOnly?' (source only)':' + matching CA'))
  if(sourceOnly)continue
  const traceFile = path.resolve('.next/server/app',route,'route.js.nft.json')
  const trace = JSON.parse(readFileSync(traceFile,'utf8'))
  const matches = trace.files.filter(f=>f.replaceAll('\\','/').endsWith('/'+cert))
  assert.equal(matches.length,1,'Missing or ambiguous certificate in '+route)
  const resolved = path.resolve(path.dirname(traceFile),matches[0])
  assert.deepEqual(readFileSync(resolved),bytes)
}
assert.equal(required.size,0,'Missing required API routes: '+[...required].join(','))
assert.equal(nonDatabaseRoutes.size,0,'Review removed non-database routes: '+[...nonDatabaseRoutes].join(','))
console.log('CRM_CLIENT_INVENTORY',JSON.stringify({total,shared,caSha256:digest,scope:sourceOnly?'source only, no trace or runtime proof':'build traces only, no runtime proof'}))
