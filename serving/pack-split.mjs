// Separate empty staging roots only. Never publish or replace the CRM output here.
import {readFileSync,writeFileSync,mkdirSync,cpSync,readdirSync,lstatSync,realpathSync} from 'node:fs'
import {join,resolve,sep,basename} from 'node:path'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {selector} from './entry-routes.mjs'

const read=p=>JSON.parse(readFileSync(p,'utf8'))
const write=(p,v)=>writeFileSync(p,JSON.stringify(v,null,2),{flag:'wx'})
const engine='libquery_engine-rhel-openssl-3.0.x.so.node'

export function pack(root,source,side,publicCA){
  assert(['linux','win32'].includes(process.platform)&&process.arch==='x64'&&process.versions.node.startsWith('24.'))
  assert(['crm','authority','mcp'].includes(side))
  root=realpathSync(root)
  assert(!root.startsWith(resolve('.')+sep)&&root!==resolve('.'))
  assert.deepEqual(readdirSync(root),[])
  const out=join(root,'.vercel/output')
  const fn=join(out,'functions/lh-'+side+'.func')
  mkdirSync(fn,{recursive:true})
  if(publicCA&&side!=='crm'){
    const ca=readFileSync(publicCA,'utf8')
    assert(/^-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\r\n]+-----END CERTIFICATE-----\s*$/.test(ca))
    writeFileSync(join(fn,'database-ca.pem'),ca,{flag:'wx'})
  }
  const src=join(source,side)
  const pkg=read(join(src,'package.json'))
  const privateSide=side==='mcp'
  assert(!pkg.scripts&&Boolean(pkg.dependencies['@prisma/client'])===(side==='authority'))
  const lock=read('package-lock.json')
  for(const [name,version] of Object.entries(pkg.dependencies)){
    assert.equal(lock.packages['node_modules/'+name].version,version)
  }
  write(join(fn,'package.json'),pkg)
  lock.packages['']=pkg
  write(join(fn,'package-lock.json'),lock)
  const options={cwd:fn,stdio:'pipe',timeout:60000}
  const flags=['--offline','--ignore-scripts','--no-audit','--no-fund','--no-bin-links']
  const npm=args=>process.platform==='win32'
    ?execFileSync(process.execPath,[join(process.execPath,'..','node_modules/npm/bin/npm-cli.js'),...args,'--os=linux','--cpu=x64'],options)
    :execFileSync('npm',args,options)
  npm(['install','--package-lock-only',...flags])
  for(const [path,entry] of Object.entries(read(join(fn,'package-lock.json')).packages)){
    if(path)assert(entry.integrity&&entry.integrity===lock.packages[path]?.integrity,'unverified dependency')
  }
  npm(['ci','--omit=dev',...flags])
  if(side!=='crm'){
  const driver=privateSide?'generated-private':'node_modules/.prisma/client'
  const from=privateSide?join(src,driver):driver
  assert(readdirSync(from).includes(engine),'generate Prisma for Linux x64 RHEL OpenSSL 3')
  cpSync(from,join(fn,driver),{recursive:true,filter:f=>!f.endsWith('.node')||basename(f)===engine})
  }
  cpSync(join(src,'index.mjs'),join(fn,'index.mjs'))
  cpSync('serving/entry-routes.mjs',join(fn,'entry-routes.mjs'))
  writeFileSync(join(fn,'entry.mjs'),"import handle from './index.mjs'\nimport {launch} from './entry-routes.mjs'\nexport default launch('"+side+"',handle)\n",{flag:'wx'})
  write(join(fn,'.vc-config.json'),{runtime:'nodejs24.x',handler:'entry.mjs',launcherType:'Nodejs',
    architecture:'x86_64',supportsResponseStreaming:true,shouldAddHelpers:false})
  const routes=[{src:selector(side),dest:'/lh-'+side,check:true}]
  if(side!=='crm')routes.push({src:'/.*',status:404})
  // CRM is a fragment for the existing login origin, never an independent replacement.
  write(join(out,'config.json'),{version:3,routes})
  const digest=createHash('sha256')
  let bytes=0
  for(const file of readdirSync(out,{recursive:true}).map(f=>f.split(sep).join('/')).sort()){
    const path=join(out,file),stat=lstatSync(path)
    assert(!stat.isSymbolicLink())
    if(stat.isDirectory())continue
    assert(stat.isFile()&&!/(^|\/)(\.env[^/]*|\.git|\.npmrc|[^/]*\.key)$/.test(file))
    if(side!=='authority')assert(!/\/node_modules\/(@prisma\/client|\.prisma\/client)\//.test(file))
    if(!privateSide)assert(!file.includes('/generated-private/'))
    const data=readFileSync(path)
    if(data.includes('-----BEGIN ')){
      assert(!/-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----\s*[A-Za-z0-9+/=]{16,}/.test(data.toString().replace(/\\+r|\\+n/g,'\n')))
    }
    digest.update(JSON.stringify([file,data.length])).update(data)
    bytes+=data.length
  }
  assert(bytes<250*1024*1024)
  console.log('SPLIT_PACKAGE',side,bytes,digest.digest('hex'))
  return out
}
