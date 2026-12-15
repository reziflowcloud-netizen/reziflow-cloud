import assert from 'node:assert/strict'
import {X509Certificate} from 'node:crypto'
import {readdir,readFile} from 'node:fs/promises'
import path from 'node:path'
const root=process.cwd(),traces=[]
const forbidden=p=>{const rel=path.relative(root,p).replaceAll('\\','/');return rel==='.qa'||rel.startsWith('.qa/')||/^\.env(?:$|\.(?:local|production|development|test)(?:\.|$))/.test(rel)||p.replaceAll('\\','/').includes('/LegalHubMaintenance/')}
async function visit(dir){for(const e of await readdir(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isDirectory())await visit(p);else if(e.name.endsWith('.nft.json'))traces.push(p)}}
await visit(path.join(root,'.next'))
assert.ok(traces.length,'Require actual production build traces')
const caPath=path.join(root,'certs','supabase-prod-ca-2021.pem'),caBytes=await readFile(caPath,'utf8'),ca=new X509Certificate(caBytes)
assert.equal(ca.ca,true);assert.ok(!caBytes.includes('PRIVATE KEY'))
assert.equal(ca.fingerprint256,'80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA')
let files=0,apiCaProofs=0
for(const file of traces){const trace=JSON.parse(await readFile(file,'utf8'));if(file.replaceAll('\\','/').includes('/app/api/auth/login/route.js.nft.json')||file.replaceAll('\\','/').includes('/pages/api/legalhub/[[...mcp]].js.nft.json')){const entries=trace.files.filter(entry=>entry.replaceAll('\\','/').endsWith('certs/supabase-prod-ca-2021.pem'));assert.equal(entries.length,1,'Auth/MCP function trace must include exactly one approved public CA');assert.equal(await readFile(path.resolve(path.dirname(file),entries[0]),'utf8'),caBytes,'Standalone/source trace CA must match the pinned public certificate');apiCaProofs++}for(const entry of trace.files||[]){files++;assert.equal(forbidden(path.resolve(path.dirname(file),entry)),false,'Build must never package private QA/env/maintenance files')}}
assert.ok(apiCaProofs>0,'Require real API public-CA packaging proof')
const standalone=path.join(root,'.next','standalone')
async function inspect(dir){try{for(const e of await readdir(dir,{withFileTypes:true})){if(e.name==='node_modules'||e.name==='.next')continue;const p=path.join(dir,e.name);assert.ok(e.name!=='.qa'&&!/^\.env(?:$|\.(?:local|production|development|test)(?:\.|$))/.test(e.name),'Standalone output contains a private directory/environment file');if(e.isDirectory())await inspect(p)}}catch(e){if(e.code!=='ENOENT')throw e}}
await inspect(standalone)
console.log('FRAMEWORK_ARTIFACT_PASS traced_files='+files+'; approved public CA pinned/packaged; no private QA, secret environment or maintenance data packaged')
