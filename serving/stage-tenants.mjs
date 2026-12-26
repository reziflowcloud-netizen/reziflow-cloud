// Replace code and the route selector only. Preserve the released, verified
// private-only Linux engine, runtime manifest, CA and public verification roots.
import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,lstatSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {selector} from './entry-routes.mjs'
const [original,target]=process.argv.slice(2)
assert(original&&target)
const source=resolve(original,'.vercel/output')
const out=resolve(target,'.vercel/output')
const path='functions/lh-mcp.func'
const old=join(source,path)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const prior=readFileSync(join(old,'index.mjs'),'utf8')
assert.equal(sha(prior),'558736987ab3a44a256314ef464bac1f070595fd8b4d1f631168381961f539ab')
const [,release,custody]=prior.match(/define_PILOT_ANCHORS_default = \{ release: ("[^"]+"), custody: ("[^"]+") \};/)
const roots={release:JSON.parse(release),custody:JSON.parse(custody)}
execFileSync(process.execPath,['serving/build.mjs','--release-roots'],{input:JSON.stringify(roots)})
const index=readFileSync('serving/out/mcp/index.mjs')
const pkg=readFileSync(join(old,'package.json'))
assert.deepEqual(JSON.parse(pkg),JSON.parse(readFileSync('serving/out/mcp/package.json')))
const schema=readFileSync(join(old,'generated-private/schema.prisma'))
const launcher="import handle from './index.mjs'\nimport {launch} from './entry-routes.mjs'\nexport default launch('mcp',handle)\n"
for(const f of readdirSync(source,{recursive:true})){
  assert(!lstatSync(join(source,f)).isSymbolicLink())
  assert(!/(^|[\\/])(\.env.*|\.npmrc|\.git|.*\.key|project.json)$/.test(f))
}
if(process.argv[4]==='--refresh-reviewed-stage'){
  assert.notEqual(resolve(original),resolve(target))
  assert.equal(resolve(target),resolve('D:/LH920mcp'))
  assert.deepEqual(readFileSync(join(out,path,'package.json')),pkg)
  assert.deepEqual(readFileSync(join(out,path,'generated-private/schema.prisma')),schema)
}else{
  mkdirSync(target)
  cpSync(source,out,{recursive:true,errorOnExist:true,force:false})
}
writeFileSync(join(out,path,'index.mjs'),index)
writeFileSync(join(out,path,'entry.mjs'),launcher)
cpSync('serving/entry-routes.mjs',join(out,path,'entry-routes.mjs'))
const routes=JSON.parse(readFileSync(join(out,'config.json')))
assert.equal(routes.routes[0].dest,'/lh-mcp')
routes.routes[0].src=selector('mcp')
writeFileSync(join(out,'config.json'),JSON.stringify(routes,null,2))
console.log(JSON.stringify({index:sha(index),build:sha(Buffer.concat([index,pkg,schema])),selector:routes.routes[0].src}))
