import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const manifest=JSON.parse(readFileSync('tests/fixtures/mcp-reduction-source-blobs.json','utf8'))
// Composition only. Keep the #65 manifest intact and require the precise #66 delta.
const atomic66 = [
  {
    "path": "prisma/migrations/20261215000100_document_cleanup_outbox/migration.sql",
    "blob": "125c65036a2f5a70d02aad308d6cba51fdd9bc60"
  },
  {
    "path": "prisma/schema.prisma",
    "blob": "08bdcf650de612f01ec89aa9dfe22495fb8500db"
  },
  {
    "path": "scripts/document-cleanup-worker.mjs",
    "blob": "9e636b459336c3ecffd5f43e2767c8a3d2cef29f"
  },
  {
    "path": "scripts/security/cleanup-role-profile.sql",
    "blob": "03036c41d2777e4a71e7929722f7928894fb5cc4"
  },
  {
    "path": "src/app/api/cases/[id]/comments/[docId]/route.ts",
    "blob": "4c8d60dedb3f004d80aa83ff95a22c9dfc0835c6"
  },
  {
    "path": "src/app/api/cases/[id]/documents/[docId]/route.ts",
    "blob": "ee0203ca7aa9021ef0aadacd807484468d537a6e"
  },
  {
    "path": "src/app/api/cases/[id]/route.ts",
    "blob": "2446c258ce32f4f6c30c452c32ae11b04d6b2326"
  },
  {
    "path": "src/app/api/clients/[id]/route.ts",
    "blob": "5190b05de7976962b45fc9acc74694025095415f"
  },
  {
    "path": "src/app/api/organizations/[id]/route.ts",
    "blob": "92dbb2dba16a8de925dcbb4487e81afddb0cea03"
  },
  {
    "path": "src/lib/documentCleanup.ts",
    "blob": "b3b6e1773a33a6fa1824296e2e8d0e36e394879a"
  },
  {
    "path": "src/lib/documentCleanupLocal.ts",
    "blob": "3b1727f9e290a4913f0c48d71f0940a7c12ab499"
  },
  {
    "path": "src/lib/documentCleanupWorker.ts",
    "blob": "c3db96807398340cfc941fea723509ac9b613f8e"
  }
]
const schema = manifest.preservedBlobs.filter(row=>row.path==='prisma/schema.prisma')
assert.deepEqual(schema,[{path:'prisma/schema.prisma',source:'protected64',blob:'582b2b8890b8a7ec12f36b9c5703b879b33f7bf3'}])
const composition = [...manifest.preservedBlobs.filter(row=>row.path!=='prisma/schema.prisma'), ...atomic66]
assert.equal(new Set(composition.map(row=>row.path)).size,composition.length)
test('MCP preserves protected sources with only the exact atomic #66 schema and migration delta',()=>{
 assert.equal(manifest.analyticsUnchangedFiles,15)
 for(const row of composition){
  const actual=execFileSync('git',['hash-object','--path='+row.path,row.path],{encoding:'utf8'}).trim()
  assert.equal(actual,row.blob,'Exact source preservation: '+row.path)
 }
 const actualMigrations=readdirSync('prisma/migrations',{recursive:true}).map(x=>'prisma/migrations/'+x.replaceAll('\\','/')).filter(x=>x.endsWith('/migration.sql')).sort()
 const expected=composition.map(x=>x.path).filter(x=>x.startsWith('prisma/migrations/')&&x.endsWith('/migration.sql')).sort()
 assert.deepEqual(actualMigrations,expected)
})
