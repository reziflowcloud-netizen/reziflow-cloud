import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

test('reviewed803192 and803419 deltas are explicit and all other accepted79 application blobs remain unchanged', () => {
  const pin = JSON.parse(readFileSync('tests/fixtures/mcp-eligibility-source-blobs.json', 'utf8'));
  assert.equal(pin.baseline, 'e04c8150fe119f28cfe9cf2af47597fd80207311');
  const delta = JSON.parse(readFileSync('tests/fixtures/mcp-803192-application-deltas.json', 'utf8'));
  assert.equal(delta.dependencyHead, '13055d66970158fc9208be46f9e8ee1e2e192e51');
  assert.equal(delta.preservedApplicationBaseline, pin.baseline);
  assert.equal(Object.keys(pin.files).length, delta.originalCount);
  const expected = { ...pin.files };
  for (const [path, entry] of Object.entries(delta.changes)) {
    assert.equal(entry.before, expected[path], path);
    assert.match(entry.after, /^[a-f0-9]{40}$/);
    assert.ok(entry.reason.length > 30);
    expected[path] = entry.after;
  }
  for (const [path, entry] of Object.entries(delta.additions)) {
    assert.equal(expected[path], undefined, path);
    assert.match(entry.after, /^[a-f0-9]{40}$/);
    assert.ok(entry.reason.length > 30);
    expected[path] = entry.after;
  }
  const scoped = JSON.parse(readFileSync('tests/fixtures/mcp-803419-application-deltas.json', 'utf8'));
  assert.equal(scoped.dependencyHead, 'cab0e291d5c6ade773228280d32955ceb1b8bc35');
  assert.equal(scoped.preservedApplicationBaseline, scoped.dependencyHead);
  assert.equal(Object.keys(expected).length, scoped.originalCount);
  for (const [path, entry] of Object.entries(scoped.changes)) {
    assert.equal(entry.before, expected[path], path);
    assert.match(entry.after, /^[a-f0-9]{40}$/); assert.ok(entry.reason.length > 30);
    expected[path] = entry.after;
  }
  for (const [path, entry] of Object.entries(scoped.additions)) {
    assert.equal(expected[path], undefined, path);
    assert.match(entry.after, /^[a-f0-9]{40}$/); assert.ok(entry.reason.length > 30);
    expected[path] = entry.after;
  }
  // #83 67cca4b5cb39dee854ad2ae4a1a7474fd2ae150d -> 8038223521
  // Only the shared OAuth core gains an explicit loopback synthetic authority seam.
  const core = 'src/lib/mcp/server.mjs';
  assert.equal(expected[core], 'a9b881f5bf776f69aafca0af60bf7e5fb0674984');
  expected[core] = '06b90bf83796723150f7f15f881c7fe92de2bdc5';
  // 8038509428 builds on the exact #84 OAuth core and shares its eligibility check.
  assert.equal(expected['src/lib/mcp/runtime.ts'],'658ce9b6e72c1fd4b77e75e056f9aee890e34bb9')
  assert.equal(expected['src/lib/mcp/pilotEligibility.ts'],undefined)
  expected[core]='28c11c0e85c2deb63b8ce740c493c19f6e6d8017'
  expected['src/lib/mcp/runtime.ts']='7f740a78fbb1710efc87261ec88feb84138e4f1e'
  expected['src/lib/mcp/pilotEligibility.ts']='47ebe681bd8e160af0cf9c8a0921b0fce2a7db44'
  // 8041852969: loopback-only split adapter and shared private backend attestation.
  assert.equal(expected['src/lib/mcp/hostedProfileAttestation.ts'],'2261fd8ec707504f6689fab58252a6c0ea3525ce')
  expected['src/lib/mcp/hostedProfileAttestation.ts']='fb66fe5befca66fe1b3cf72de53242bb6bdb527f'
  expected[core]='e9dcc9c31250805b3c74b3def70229c06723fc1e'
  // 8043356535: distinct serving authority and private-only backend entry.
  expected[core]='0ea2fe8835eae53e2a98d494d16eef3df037b473'
  expected['src/lib/mcp/hostedProfileAttestation.ts']='db7520645464aac3f255415b3c43845c3b1b38d5'
  // 8044915754: review-only entry, normal callers still require zero memberships.
  expected['src/lib/mcp/hostedProfileAttestation.ts']='9bd31b8f79279f8d3b88c6ad8d53168619bf4fd7'
  // 8045541344: opt-in policy only with independently verified evidence.
  expected['src/lib/mcp/hostedProfileAttestation.ts']='483034dbbff161cdc150ca750dde8a8667865713'
  assert.equal(expected['src/lib/mcp/privateStore.mjs'],'361fca7704f8a9e5ec671de99091d2b84db39c70')
  expected['src/lib/mcp/privateStore.mjs']='b75eadf732a145da004687e0b86493b52c6d4fa6'
  assert.equal(expected['src/lib/mcp/hostedProfile.mjs'],'6ef3f458d06a72cd599636b20ebc0445bd4d2f0f')
  expected['src/lib/mcp/hostedProfile.mjs']='12f8c368d85ed6a2f50af810eff2d2d04e753129'
  assert.equal(expected['src/lib/mcpConsentReturn.ts'],'da5dc1a77f962c34a9720aa7c24b0a9868fca722')
  expected['src/lib/mcpConsentReturn.ts']='1ac5b82d10a89792b341cb90435d2943050c9f0c'
  expected[core]='493007d44966912539efcaab5567eb49a5ce568b'
  expected['src/lib/mcp/privateStore.mjs']='2c958aaabd3b80701fda6652ac3b6c37a8376547'
  // #92 case projection, serving tools and strict schemas.
  expected['src/lib/mcp/schemas.mjs']='65b394895599064272fa3d1ef650368521b631f7'
  expected['src/lib/mcp/server.mjs']='bba56a3b2627e12ad4f43059d0c4c0319f425d9f'
  expected['src/lib/analytics/caseBreakdown.ts']='a8b1d99010fe6b96fe1ab4b0a9972ccfddb65797'
  // 8092224534: opt-in 365/90-day rehearsal for the loopback client pair only.
  assert.equal(expected[core],'bba56a3b2627e12ad4f43059d0c4c0319f425d9f')
  expected[core]='df5559469ac910384d644e8b6ea27dc3ed401225'
  // 8098264086. Only the QA fixture can select the regular settings UI
  // and double-consent path. Keep hosted current reader and authority unchanged.
  assert.equal(expected[core],'df5559469ac910384d644e8b6ea27dc3ed401225')
  expected[core]='47662b55c03760aa2bbc423e3cf786aa8c9873bc'
  assert.equal(expected['src/app/settings/page.tsx'],'fd6764edea602f573aafca8790993c066bbd0d5d')
  expected['src/app/settings/page.tsx']='978c37f942eb36c99920aab35b8332c681e91dac'
  assert.equal(expected['src/app/settings/ai-connections/page.tsx'],'633d6c4e9abaf3715e54abbcf55d0c0777a8388b')
  expected['src/app/settings/ai-connections/page.tsx']='4fe170bc63d154f2698c7b9173fbb4ee18a960a3'
  expected['src/app/settings/tenantFixture.ts']='f3780a8d38bcb39c3c5aaf4c41054ff1d335fbf8'
  expected['src/app/settings/ai-connections/TenantConnections.tsx']='615e15db2cbd51d2a0ae6083052b53f73163007b'
  // 8099204882 adds a separate issuer for admitted organizations.
  assert.equal(expected[core],'47662b55c03760aa2bbc423e3cf786aa8c9873bc')
  expected[core]='5a4e4cba33f4822eaa2f2d0b14a0327f098966f2'
  const actual = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      assert.equal(entry.isSymbolicLink(), false);
      if (entry.isDirectory()) walk(path);
      else actual.push(path.replaceAll('\\', '/'));
    }
  }
  walk('src');
  assert.deepEqual(actual.sort(), Object.keys(expected).sort());
  // One Git process applies the clean filter for each input path, preserving
  // the reviewed blobs across Windows CRLF and Linux LF checkouts.
  const blobs = execFileSync('git', ['hash-object', '--stdin-paths'], {
    input: actual.join('\n') + '\n', encoding: 'utf8', windowsHide: true,
  }).trim().split(/\r?\n/);
  assert.equal(blobs.length, actual.length);
  for (let i = 0; i < actual.length; i++) assert.equal(blobs[i], expected[actual[i]], actual[i]);
  assert.equal(actual.length, scoped.expectedCount+4);
});
