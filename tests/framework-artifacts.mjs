import assert from 'node:assert/strict'
import {readdir,readFile} from 'node:fs/promises'
import path from 'node:path'
const root=process.cwd(),traces=[]
const forbidden=p=>{const rel=path.relative(root,p).replaceAll('\\','/');return rel==='.qa'||rel.startsWith('.qa/')||/^\.env(?:$|\.(?:local|production|development|test)(?:\.|$))/.test(rel)||p.replaceAll('\\','/').includes('/LegalHubMaintenance/')}
async function visit(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())await visit(p);else if(e.name.endsWith('.nft.json'))traces.push(p)}}
await visit(path.join(root,'.next'))
assert.ok(traces.length,'Require actual production build traces')
let files=0
for(const file of traces){const trace=JSON.parse(await readFile(file,'utf8'));for(const entry of trace.files||[]){files++;assert.equal(forbidden(path.resolve(path.dirname(file),entry)),false,'Build must never package private QA/env/maintenance files')}}
const standalone=path.join(root,'.next','standalone')
async function inspect(dir){try{for(const e of await readdir(dir,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='.next')continue;const p=path.join(dir,e.name);assert.ok(e.name!=='.qa'&&!/^\.env(?:$|\.(?:local|production|development|test)(?:\.|$))/.test(e.name),'Standalone output contains a private directory/environment file');if(e.isDirectory())await inspect(p)}}catch(e){if(e.code!=='ENOENT')throw e}}
await inspect(standalone)
console.log('FRAMEWORK_ARTIFACT_PASS traced_files='+files+'; no private QA, secret environment or maintenance data packaged')
