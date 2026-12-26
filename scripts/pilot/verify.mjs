import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
export const pins={
  crm:'406b30733e9e46288c4cdd87a4ae4e9ceee224a8',
  authority:'17a41ffeeec407a70b3b049b57350e045dddb8fb',
  mcp:'fbc3e2d2777bc3969d612a16d79eb9119e8fefcf',
  adapter:'25fed204b1da319302d2541edd200d346cbb745dc32c5bd825123b8c4e51909d',
  route:'8041cd0ac7f752331183104c76fec4be58442638cde03df5b804fa0f1997e5a2',
  middleware:'636f071ab28e3cb8aa031091856454a0533beee1f5ec346a652aea0f4ec92275',
  ca:'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7',
  authorityJS:'ecdd14654d67acafdb58a5b443beb7f9cb5ae3d7b4f43ecc1161b233737e3130',
  mcpJS:'a1f3a7984039dcab05ec132653e039acea518258264138db06bafeaa3efc2474',
  mcpSynthetic:'cef467a5ccaacd3b8b256073bd486cea12729241866304a9c332053be08d5183'
}
export const check=(bytes,pin)=>assert.equal(createHash('sha256').update(bytes).digest('hex'),pin)


import {readFileSync, readdirSync, lstatSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {join, resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

const packagePins={
  authority:{
    manifest:'8f999e6fa98a2e4123deafe090835b4c2a1342dd9b096790303a3cabe18b2f78',
    routes:'13434ac22bba73025ae38888be8b3cdca6c690bf75660ff5ddaee361756156fa',
    schema:'3e8659a713e2019a0c5f22b03b4a5da442f790b8db5a18b430f08c6286d27011',
    launcher:'b0551a59639c52e9cdcc928211fcbbd076493a91d831117516d501f7f54e5617'
  },
  mcp:{
    manifest:'837ae66aa18900caa5147510cf27640b06a19c9cab99916d8689479de50de389',
    routes:'df29843ea0914d4e64a494ed5ea89e178e792e97120ac7929736c23ec2febc26',
    schema:'c48f62fbe06c34eeabab30cd52b9aca8d2d1a697c971e2e0c0af2d1b0c31efe4',
    // Plain launcher from pack-split. Never revive the expired /release-check.
    launcher:'92ea66271b86064aab2e0e06042018b69ff87edc4c9595916a0fddf64b4f669d'
  }
}

export function verifyCrm(crm,source=pins){
  const read=p=>readFileSync(join(crm,p))
  check(read('src/lib/consent97.mjs'),source.adapter)
  check(read('src/app/bridge/route.js'),pins.route)
  check(read('src/middleware.ts').toString().replaceAll('\r\n','\n'),source.middleware??pins.middleware)
  // Check every tracked CRM source blob, including demo, PATCH, filters, lists and scheduler.
  const paths=['src','public','prisma','certs','package-lock.json','package.json','next.config.js','vercel.json']
  const blobs=execFileSync('git',['ls-tree','-rz',source.crm,'--',...paths]).toString().split('\0').filter(Boolean)
  const expected=new Set(['src/lib/consent97.mjs','src/app/bridge/route.js'])
  for(const entry of blobs){
    const [,id,name]=entry.match(/^100\d+ blob (\w+)\t(.+)$/)
    expected.add(name)
    if(name==='src/middleware.ts')continue
    const bytes=read(name)
    const blob=data=>createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex')
    if(blob(bytes)!==id){
      assert(!bytes.includes(0),name)
      assert.equal(blob(Buffer.from(bytes.toString().replaceAll('\r\n','\n'))),id,name)
    }
  }
  for(const path of readdirSync(join(crm,'src'),{recursive:true})){
    const name='src/'+path.replaceAll('\\','/')
    const stat=lstatSync(join(crm,name))
    assert(stat.isDirectory()||stat.isFile()&&expected.has(name),name)
  }
  assert.deepEqual(JSON.parse(read('vercel.json')).regions,['dub1'])
}
export function verifyStage(root,exact,source=pins){
  verifyCrm(join(root,'crm'),source)
  for(const [side,p] of Object.entries(packagePins)){
    const out=join(root,side,'.vercel/output')
    const fn=join(out,'functions','lh-'+side+'.func')
    const text=file=>readFileSync(join(fn,file),'utf8').replaceAll('\r\n','\n')
    check(text('../../config.json'),p.routes)
    check(text('.vc-config.json'),'b66315b4ed6c45490fe94c964e6fd5ffd1a409c3ec5e2622a8717e149af049b8')
    check(text('entry-routes.mjs'),'b50789832ddc27190fc243cab8c7220e90c6e7407ef7faa3adee6bab8094480c')
    check(text('entry.mjs'),p.launcher)
    check(text('package.json'),p.manifest)
    check(readFileSync(join(fn,'database-ca.pem')),pins.ca)
    const driver=side==='authority'?'node_modules/.prisma/client':'generated-private'
    check(text(driver+'/schema.prisma'),p.schema)
    check(readFileSync(join(fn,driver,'libquery_engine-rhel-openssl-3.0.x.so.node')),
      '35860a5c0fb2f79e7b38c40747c4d212318d97e1910ca528b133c802716de0b8')
    const code=readFileSync(join(fn,'index.mjs'),'utf8')
    if(side==='authority'||exact)check(code,source[side+'JS'])
    else{
      const keys=/-----BEGIN PUBLIC KEY-----.*?-----END PUBLIC KEY-----/g
      assert.equal(code.match(keys)?.length,2)
      check(code.replace(keys,'PUBLIC_KEY'),source.mcpSynthetic)
    }
  }
  console.log(exact?'PINNED_COMPONENTS_PASS':'ISOLATED_COMPONENTS_PASS')
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  assert(['exact','isolated'].includes(process.argv[3]))
  verifyStage(resolve(process.argv[2]),process.argv[3]==='exact')
}
