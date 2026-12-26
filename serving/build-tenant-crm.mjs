import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
const outfile=process.argv[2]||'serving/out/tenantBridge.mjs'
const result=await build({entryPoints:['serving/tenant-crm.mjs'],platform:'node',target:'node24',format:'esm',
  bundle:true,external:['jose','@prisma/client'],outfile,metafile:true,minify:true,legalComments:'none'})
for(const value of Object.values(result.metafile.outputs))
  for(const entry of value.imports)if(!['jose','@prisma/client'].includes(entry.path)&&!entry.path.startsWith('node:'))throw Error('CRM import boundary')
console.log('TENANT_BRIDGE',createHash('sha256').update(readFileSync(outfile)).digest('hex'))

