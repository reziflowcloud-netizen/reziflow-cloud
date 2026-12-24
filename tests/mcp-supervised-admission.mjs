// Actual owned fake-process admission tests only. No DB, TLS, providers,
// credentials, application startup or external ingress.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, rmdirSync, unlinkSync, writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { acquireSupervisedSlot } from '../scripts/security/mcp-supervised-admission.mjs'

const sha = value => createHash('sha256').update(value).digest('hex')
const moduleUrl = pathToFileURL(resolve('scripts/security/mcp-supervised-admission.mjs')).href
const refused = run => assert.throws(run, /^Error: MCP_SUPERVISED_ADMISSION_REFUSED$/)
const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  ['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'COMSPEC'].includes(key.toUpperCase())))
const worker = "process.on('message', value => { if (value?.command === 'stop') process.exit(0) });\n"

let aliasRefusalReported = false
function fixture() {
  // Windows may expose TEMP through an existing 8.3 alias. Resolve only the
  // just-created owned fixture before using it as an approved canonical root.
  const createdRoot = mkdtempSync(join(tmpdir(), 'lh-offline-admission-'))
  const root = realpathSync.native(createdRoot)
  const revisions = ['a'.repeat(64), 'b'.repeat(64)]
  const releases = join(root, 'releases')
  const manifestFile = join(root, 'global-admission-manifest.json')
  const claimFile = join(root, 'active-isolate.json')
  mkdirSync(releases)
  for (const revision of revisions) {
    mkdirSync(join(releases, revision))
    writeFileSync(join(releases, revision, 'pilot-entry.mjs'), worker, { flag: 'wx' })
  }
  const manifest = JSON.stringify({
    version: 1,
    kind: 'single-supervised-isolate-v1',
    scope: 'c'.repeat(64),
    admissionScope: 'credential-set-all-revisions',
    revisions: revisions.map(revisionSha256 => ({ revisionSha256, entrySha256: sha(worker) })),
  })
  writeFileSync(manifestFile, manifest, { flag: 'wx' })
  const options = revisionSha256 => ({
    root,
    manifestSha256: sha(manifest),
    credentialScopeSha256: 'c'.repeat(64),
    revisionSha256,
  })
  if (createdRoot !== root) {
    // The primitive's strict policy is retained: the original alias must still
    // refuse before creating a claim. This is a fixture-input correction only.
    refused(() => acquireSupervisedSlot({ ...options(revisions[0]), root: createdRoot }))
    assert.equal(existsSync(claimFile), false)
    if (!aliasRefusalReported) {
      console.log('SYNTHETIC_NONCANONICAL_TEMP_ALIAS_REFUSED canonical owned fixture used; no path values emitted')
      aliasRefusalReported = true
    }
  }
  const helperFile = join(root, 'synthetic-contender.mjs')
  writeFileSync(helperFile, `import { acquireSupervisedSlot } from ${JSON.stringify(moduleUrl)};
const options=JSON.parse(process.env.OFFLINE_TEST_OPTIONS);
try { const lease=acquireSupervisedSlot(options); console.log('CLAIMED'); lease.close(); }
catch(error) { if(error.message!=='MCP_SUPERVISED_ADMISSION_REFUSED')process.exit(8); console.log('REFUSED'); }
`, { flag: 'wx' })
  const handles = []
  const children = []
  return {
    root, revisions, options, manifestFile, claimFile, manifest, helperFile,
    acquire(revision = revisions[0]) {
      const handle = acquireSupervisedSlot(options(revision))
      handles.push(handle)
      return handle
    },
    start(handle) {
      const child = handle.start()
      children.push(child)
      return child
    },
    contender(revision = revisions[1]) {
      return execFileSync(process.execPath, [helperFile], {
        cwd: root,
        env: { ...childEnv, OFFLINE_TEST_OPTIONS: JSON.stringify(options(revision)) },
        timeout: 5000,
        windowsHide: true,
        encoding: 'utf8',
      }).trim()
    },
    async cleanup() {
      for (const child of children) {
        child.stop()
        await Promise.race([child.exited(), new Promise((_, reject) => {
          const timer = setTimeout(() => reject(Error('OWNED_FAKE_CHILD_STOP_TIMEOUT')), 5000)
          timer.unref()
        })])
      }
      for (const handle of handles) handle.close()
      // Synthetic owner cleanup only: every entry is known, all fake children
      // exited, and this fixture has no DB credentials or DB code at any time.
      assert.equal(readFileSync(manifestFile, 'utf8'), manifest)
      assert.equal(lstatSync(root).isSymbolicLink(), false)
      assert.equal(resolve(root), root)
      for (const file of [helperFile, claimFile, manifestFile]) if (existsSync(file)) {
        assert.equal(lstatSync(file).isSymbolicLink(), false)
        unlinkSync(file)
      }
      for (const revision of revisions) {
        unlinkSync(join(releases, revision, 'pilot-entry.mjs'))
        assert.deepEqual(readdirSync(join(releases, revision)), [])
        rmdirSync(join(releases, revision))
      }
      rmdirSync(releases)
      assert.deepEqual(readdirSync(root), [])
      rmdirSync(root)
    },
  }
}
const drained = request => ({ ...request, auth: 0, reader: 0, private: 0, publisher: 0 })

test('one actual fake process occupies a credential-set slot across revisions until its own exit and bound drain', async () => {
  const f = fixture()
  try {
    const lease = f.acquire()
    const child = f.start(lease)
    assert.equal(f.contender(), 'REFUSED')
    await assert.rejects(lease.releaseAfterDrain(drained), /MCP_SUPERVISED_ADMISSION_REFUSED/)
    child.stop()
    const exit = await child.exited()
    assert.equal(exit.childPid, child.pid)
    assert.equal(exit.code, 0)
    assert.equal(f.contender(), 'REFUSED')
    assert.deepEqual(await lease.releaseAfterDrain(drained), { released: true, processExited: true, drainBound: true })
    assert.equal(existsSync(f.claimFile), false)
    const next = f.acquire(f.revisions[1])
    const replacement = f.start(next)
    replacement.stop()
    await replacement.exited()
    await next.releaseAfterDrain(drained)
  } finally { await f.cleanup() }
})

test('unknown or nonzero drain preserves a durable slot and cannot be retried into release', async () => {
  const f = fixture()
  try {
    const lease = f.acquire()
    const child = f.start(lease)
    child.stop()
    await child.exited()
    await assert.rejects(lease.releaseAfterDrain(request => ({ ...drained(request), reader: 1 })), /MCP_SUPERVISED_ADMISSION_REFUSED/)
    assert.equal(existsSync(f.claimFile), true)
    assert.equal(f.contender(), 'REFUSED')
    await assert.rejects(lease.releaseAfterDrain(drained), /MCP_SUPERVISED_ADMISSION_REFUSED/)
  } finally { await f.cleanup() }
})

test('a stale or foreign drain receipt cannot release an exited owned process', async () => {
  const f = fixture()
  try {
    const lease = f.acquire()
    const child = f.start(lease)
    child.stop()
    await child.exited()
    await assert.rejects(lease.releaseAfterDrain(request => ({ ...drained(request), runId: 'foreign-synthetic-run' })), /MCP_SUPERVISED_ADMISSION_REFUSED/)
    assert.equal(f.contender(), 'REFUSED')
  } finally { await f.cleanup() }
})

test('a separate supervisor exit before startup leaves its claim occupied without TTL or PID takeover', async () => {
  const f = fixture()
  try {
    assert.equal(f.contender(f.revisions[0]), 'CLAIMED')
    const before = readFileSync(f.claimFile, 'utf8')
    assert.equal(f.contender(f.revisions[1]), 'REFUSED')
    refused(() => acquireSupervisedSlot(f.options(f.revisions[0])))
    assert.equal(readFileSync(f.claimFile, 'utf8'), before)
  } finally { await f.cleanup() }
})

test('wrong scope, manifest, revision and altered entry refuse before child startup', async () => {
  const f = fixture()
  try {
    const base = f.options(f.revisions[0])
    for (const patch of [
      { credentialScopeSha256: 'd'.repeat(64) },
      { manifestSha256: 'd'.repeat(64) },
      { revisionSha256: 'd'.repeat(64) },
      { root: join(f.root, '..') },
    ]) refused(() => acquireSupervisedSlot({ ...base, ...patch }))
    assert.equal(existsSync(f.claimFile), false)
    const lease = f.acquire()
    const entry = join(f.root, 'releases', f.revisions[0], 'pilot-entry.mjs')
    writeFileSync(entry, '// synthetic tamper')
    refused(() => lease.start())
    assert.equal(f.contender(), 'REFUSED')
    writeFileSync(entry, worker)
  } finally { await f.cleanup() }
})


test('a timed-out drain observer and its late completion cannot release a persisted claim', async () => {
  const f = fixture()
  try {
    const lease = f.acquire()
    const child = f.start(lease)
    child.stop()
    await child.exited()
    let completeLate
    await assert.rejects(lease.releaseAfterDrain(request => new Promise(resolveDrain => {
      completeLate = () => resolveDrain(drained(request))
    })), /MCP_SUPERVISED_ADMISSION_REFUSED/)
    assert.equal(existsSync(f.claimFile), true)
    completeLate()
    await new Promise(resolveTurn => setImmediate(resolveTurn))
    assert.equal(existsSync(f.claimFile), true)
    assert.equal(f.contender(), 'REFUSED')
  } finally { await f.cleanup() }
})
