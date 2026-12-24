// Run in a clean CI checkout after serving/build.mjs. Never use a CRM project root as output.
import { readFileSync, writeFileSync, mkdirSync, cpSync, readdirSync, lstatSync, rmSync, realpathSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'

const read = p => JSON.parse(readFileSync(p, 'utf8'))
const write = (p, value) => writeFileSync(p, JSON.stringify(value, null, 2), {flag:'wx'})
assert.equal(process.platform, 'linux')
assert.equal(process.arch, 'x64')
assert.equal(process.versions.node.split('.')[0], '24')
const root = realpathSync(process.argv[2])
assert(!root.startsWith(resolve('.')+sep) && root !== resolve('.'))
assert.deepEqual(readdirSync(root), [])
const out = join(root, '.vercel/output')
const fn = join(out, 'functions/mcp.func')
mkdirSync(fn, {recursive:true})
const src = 'serving/out/mcp'
const pkg = read(join(src,'package.json'))
assert(!pkg.scripts && !pkg.dependencies['@prisma/client'])
const lock = read('package-lock.json')
for (const [name,version] of Object.entries(pkg.dependencies)) {
  assert.equal(lock.packages['node_modules/'+name].version,version)
}
write(join(fn,'package.json'),pkg)
lock.packages[''] = pkg
write(join(fn,'package-lock.json'),lock)
// Trim the application lock to the worker dependency graph before installing.
execFileSync('npm',['install','--package-lock-only','--offline','--ignore-scripts','--no-audit','--no-fund'],{cwd:fn,stdio:'inherit'})
const pruned=read(join(fn,'package-lock.json'))
for(const [path,entry] of Object.entries(pruned.packages)){
  if(!path)continue
  assert(entry.integrity && entry.integrity===lock.packages[path]?.integrity,'unverified dependency: '+path)
}
execFileSync('npm',['ci','--ignore-scripts','--omit=dev','--no-bin-links','--no-audit','--no-fund'],{cwd:fn,stdio:'inherit'})
rmSync(join(fn,'package-lock.json'))
for(const name of ['index.mjs','generated-private']) cpSync(join(src,name),join(fn,name),{recursive:true})
const engines = readdirSync(join(fn,'generated-private')).filter(n=>n.endsWith('.node'))
assert(engines.includes('libquery_engine-rhel-openssl-3.0.x.so.node'))
for(const e of engines) if(e!=='libquery_engine-rhel-openssl-3.0.x.so.node') rmSync(join(fn,'generated-private',e))
// Preview-only entry: even accidental enablement must never reach live configuration.
writeFileSync(join(fn,'off.mjs'),`import handle from './index.mjs'
export default function off(req,res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-LegalHub-Pilot','off-v1')
  if (process.env.MCP_ENABLED || process.env.MCP_SERVING_CONFIG) {
    res.writeHead(404)
    return res.end()
  }
  return handle(req,res)
}
`,{flag:'wx'})
write(join(fn,'.vc-config.json'),{runtime:'nodejs24.x',handler:'off.mjs',launcherType:'Nodejs',shouldAddHelpers:false})
write(join(out,'config.json'),{version:3,routes:[{src:'^/api/legalhub(?:/.*)?$',dest:'/mcp',check:true},{src:'/.*',status:404}]})
const files = readdirSync(out,{recursive:true}).sort()
const digest=createHash('sha256')
let bytes=0
for(const file of files){
  const path=join(out,file), stat=lstatSync(path)
  assert(!stat.isSymbolicLink(), 'unexpected link: '+file)
  if(stat.isDirectory())continue
  assert(stat.isFile())
  assert(!/(^|\/)(\.env[^/]*|\.git|\.npmrc|@prisma\/client|crm\.mjs|[^/]*\.key)$/.test(file))
  assert(!file.includes('/node_modules/@prisma/client/'))
  const data=readFileSync(path)
  // PEM parsers contain header string constants. Fail on key material, including escaped JSON lines.
  if(data.includes('-----BEGIN ')){
    const pem=data.toString('utf8').replace(/\\+r|\\+n/g,'\n')
    assert(!/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{16,}/.test(pem),'private key payload: '+file)
    if(pem.includes('PRIVATE KEY-----')) console.log('PEM marker only:',file)
  }
  digest.update(JSON.stringify([file,data.length])).update(data)
  bytes+=data.length
}
assert(bytes<250*1024*1024)
console.log('PRIVATE_PACKAGE',bytes,digest.digest('hex'))
