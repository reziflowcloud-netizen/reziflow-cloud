// Static evidence only. No database access or environment values.
import ts from 'typescript'
import path from 'node:path'
import {readFileSync, readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

const root = process.cwd()
const src = path.resolve('src') + path.sep
const config = ts.readConfigFile('tsconfig.json', ts.sys.readFile)
assert.ok(!config.error)
const {options} = ts.parseJsonConfigFileContent(config.config, ts.sys, root)
const modules = new Map()
const relative = f => path.relative(root,f).split(path.sep).join('/')

function inspect(file) {
  const edges = new Set(), signals = new Set()
  const ast = ts.createSourceFile(file,readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true)
  function add(spec) {
    if(!spec || !ts.isStringLiteral(spec))return
    if(['pg','postgres','@prisma/adapter-pg'].includes(spec.text)) signals.add('driver')
    if(!/^(?:@\/|\.)/.test(spec.text))return
    const resolved = ts.resolveModuleName(spec.text,file,options,ts.sys).resolvedModule?.resolvedFileName
    if(resolved?.startsWith(src)) edges.add(resolved)
  }
  function visit(n) {
    if(ts.isImportDeclaration(n) && !n.importClause?.isTypeOnly)add(n.moduleSpecifier)
    if(ts.isExportDeclaration(n) && !n.isTypeOnly)add(n.moduleSpecifier)
    if(ts.isCallExpression(n) && (n.expression.kind===ts.SyntaxKind.ImportKeyword ||
      (ts.isIdentifier(n.expression) && n.expression.text==='require')))add(n.arguments[0])
    if(ts.isNewExpression(n) && /(?:^|\.)PrismaClient$/.test(n.expression.getText(ast)))signals.add('PrismaClient')
    if(ts.isPropertyAccessExpression(n) && n.expression.getText(ast)==='process.env' &&
      /(?:DATABASE_URL|DIRECT_URL)$/.test(n.name.text))signals.add('url-reference')
    ts.forEachChild(n,visit)
  }
  visit(ast)
  modules.set(file,{edges,signals})
  if(signals.size) console.log('CLIENT_SOURCE',relative(file),[...signals].sort().join(','))
}
for(const entry of readdirSync(src,{recursive:true}).sort()){
  if(/\.[cm]?[jt]sx?$/.test(entry) && !entry.endsWith('.d.ts')) inspect(path.resolve(src,entry))
}
const singleton = path.resolve('src/lib/prisma.ts')
assert.ok(modules.get(singleton)?.signals.has('PrismaClient'))
const required = new Set(['auth/login','internal/notifications','notifications','leads','leads/bulk','cases','cases/bulk','clients'])
const cert = 'certs/supabase-prod-ca-2021.pem'
const bytes = readFileSync(cert)
const digest = createHash('sha256').update(bytes).digest('hex')
let total=0, shared=0
for(const file of modules.keys()){
  const route=relative(file).match(/^src\/app\/api\/(.+)\/route\.ts$/)?.[1]
  if(!route)continue
  total++
  const seen=new Set([file])
  for(const key of seen)for(const edge of modules.get(key)?.edges??[])seen.add(edge)
  if(required.has(route))assert.ok(seen.has(singleton),'Review Prisma dependency: '+route)
  if(!seen.has(singleton))continue
  shared++
  const traceFile = path.resolve('.next/server/app/api',route,'route.js.nft.json')
  const trace = JSON.parse(readFileSync(traceFile,'utf8'))
  const matches = trace.files.filter(f=>f.replaceAll('\\','/').endsWith('/'+cert))
  assert.equal(matches.length,1,'Missing or ambiguous certificate in '+route)
  const resolved = path.resolve(path.dirname(traceFile),matches[0])
  assert.deepEqual(readFileSync(resolved),bytes)
  if(required.delete(route))console.log('CRM_ROUTE_CA',route,'shared Prisma import path + matching CA')
}
assert.equal(required.size,0,'Missing required API routes: '+[...required].join(','))
console.log('CRM_CLIENT_INVENTORY',JSON.stringify({total,shared,caSha256:digest,scope:'Linux build only'}))
