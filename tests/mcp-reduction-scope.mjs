import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const manifest=JSON.parse(readFileSync('tests/fixtures/mcp-reduction-source-blobs.json','utf8'))
test('MCP reduction preserves exact Analytics64 and scoped case/demo source blobs',()=>{
 assert.equal(manifest.analyticsUnchangedFiles,15)
 for(const row of manifest.preservedBlobs){
  const actual=execFileSync('git',['hash-object','--path='+row.path,row.path],{encoding:'utf8'}).trim()
  assert.equal(actual,row.blob,'Exact source preservation: '+row.path)
 }
 const actualMigrations=readdirSync('prisma/migrations',{recursive:true}).map(x=>'prisma/migrations/'+x.replaceAll('\\','/')).filter(x=>x.endsWith('/migration.sql')).sort()
 const expected=manifest.preservedBlobs.map(x=>x.path).filter(x=>x.startsWith('prisma/migrations/')&&x.endsWith('/migration.sql')).sort()
 assert.deepEqual(actualMigrations,expected)
})
