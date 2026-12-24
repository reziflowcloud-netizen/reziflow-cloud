// Run after an actual local/CI Next build. No credentials, transport or providers.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import identity from '../src/lib/mcp/generatedBuildIdentity.mjs';

if (identity === null) {
  console.log('MCP_BUILD_ARTIFACT_PASS ordinary_OFF_null_identity');
} else {
  const value = JSON.parse(identity.json);
  assert.equal(createHash('sha256').update(identity.json).digest('hex'),identity.sha256);
  assert.equal(value.enabled,false);
  assert.deepEqual(Object.keys(value).sort(),['deploymentId','enabled','environment','kind','policySha256','projectId','sourceCommit','version']);
  let serverHits=0, clientFiles=0;
  async function inspect(dir, client) {
    for (const entry of await readdir(dir,{withFileTypes:true})) {
      const path=join(dir,entry.name);
      if(entry.isDirectory())await inspect(path,client);
      else if(/\.(?:js|json|map)$/.test(entry.name)) {
        const text=await readFile(path,'utf8');
        if(client) {clientFiles++;assert.equal(text.includes(value.projectId)||text.includes(value.deploymentId),false,'Build identity must remain server/Edge-only');}
        else if(text.includes(value.projectId)&&text.includes(value.deploymentId))serverHits++;
      }
    }
  }
  await inspect('.next/static',true);await inspect('.next/server',false);
  assert.ok(serverHits>0,'Require actual Node/Edge server packaging');
  assert.ok(clientFiles>0,'Require actual client artifacts');
  console.log('MCP_BUILD_ARTIFACT_PASS bound_default_OFF; server_hits='+serverHits+'; client_files='+clientFiles+'; identity_absent_from_clients');
}
