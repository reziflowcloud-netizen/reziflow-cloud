// Standalone OFFLINE preparation primitive, not a production launcher.
// The sole supervisor's protected, local, credential-set-wide root is the
// authority. No TTL, PID polling, role limit or stale-lock takeover frees a slot.
// Future application integration must provide reviewed credential custody,
// Windows Job containment, canonical HTTPS ingress and a real drain observer.
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import {
  closeSync, fstatSync, fsyncSync, ftruncateSync, lstatSync,
  openSync, readFileSync, realpathSync, unlinkSync, writeSync,
} from 'node:fs'
import { dirname, isAbsolute, join, resolve } from 'node:path'

const hex = /^[a-f0-9]{64}$/
const sha = value => createHash('sha256').update(value).digest('hex')
const identity = stat => `${stat.dev}:${stat.ino}`
const exactKeys = (value, names) => value && typeof value === 'object'
  && !Array.isArray(value) && Object.keys(value).sort().join(',') === names.sort().join(',')
function refused() { throw Error('MCP_SUPERVISED_ADMISSION_REFUSED') }

function canonicalDirectory(path) {
  if (typeof path !== 'string' || !isAbsolute(path) || path.startsWith('\\\\')
      || resolve(path) !== path || realpathSync.native(path) !== path) refused()
  for (let part = path; ; part = dirname(part)) {
    const stat = lstatSync(part)
    if (!stat.isDirectory() || stat.isSymbolicLink()) refused()
    if (dirname(part) === part) break
  }
  return identity(lstatSync(path))
}

function readManifest(root, expectedDigest, scope, revision) {
  if (![expectedDigest, scope, revision].every(value => typeof value === 'string' && hex.test(value))) refused()
  const file = join(root, 'global-admission-manifest.json')
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4096) refused()
  const raw = readFileSync(file, 'utf8')
  if (sha(raw) !== expectedDigest) refused()
  const value = JSON.parse(raw)
  if (!exactKeys(value, ['version', 'kind', 'scope', 'admissionScope', 'revisions'])
      || value.version !== 1 || value.kind !== 'single-supervised-isolate-v1'
      || value.scope !== scope || value.admissionScope !== 'credential-set-all-revisions'
      || !Array.isArray(value.revisions) || value.revisions.length < 1 || value.revisions.length > 3) refused()
  const seen = new Set()
  for (const entry of value.revisions) {
    if (!exactKeys(entry, ['revisionSha256', 'entrySha256'])
        || typeof entry.revisionSha256 !== 'string' || typeof entry.entrySha256 !== 'string'
        || !hex.test(entry.revisionSha256) || !hex.test(entry.entrySha256)
        || seen.has(entry.revisionSha256)) refused()
    seen.add(entry.revisionSha256)
  }
  const selected = value.revisions.find(entry => entry.revisionSha256 === revision)
  if (!selected) refused()
  return selected
}

export function acquireSupervisedSlot({ root, manifestSha256, credentialScopeSha256, revisionSha256 }) {
  let fd
  try {
    const rootIdentity = canonicalDirectory(root)
    const selected = readManifest(root, manifestSha256, credentialScopeSha256, revisionSha256)
    if (canonicalDirectory(root) !== rootIdentity) refused()
    const claimFile = join(root, 'active-isolate.json')
    // Exclusive create is also the global admission decision. An incomplete
    // write after a crash remains occupied; nobody reconstructs or expires it.
    fd = openSync(claimFile, 'wx+', 0o600)
    const fileIdentity = identity(fstatSync(fd))
    let claim = {
      version: 1,
      scope: credentialScopeSha256,
      manifestSha256,
      revisionSha256,
      runId: randomUUID(),
      supervisorPid: process.pid,
      state: 'reserved',
    }
    let raw = ''
    let child
    let exitReceipt
    let exitPromise
    let releaseAttempted = false
    let closed = false

    function checkRoot() {
      if (closed || canonicalDirectory(root) !== rootIdentity) refused()
      readManifest(root, manifestSha256, credentialScopeSha256, revisionSha256)
    }
    function checkClaim() {
      checkRoot()
      const stat = lstatSync(claimFile)
      if (!stat.isFile() || stat.isSymbolicLink() || identity(stat) !== fileIdentity
          || identity(fstatSync(fd)) !== fileIdentity || stat.size > 2048
          || readFileSync(claimFile, 'utf8') !== raw) refused()
    }
    function writeClaim() {
      checkRoot()
      const stat = lstatSync(claimFile)
      if (!stat.isFile() || stat.isSymbolicLink() || identity(stat) !== fileIdentity) refused()
      const next = JSON.stringify(claim)
      const bytes = Buffer.from(next)
      if (bytes.length > 2048 || writeSync(fd, bytes, 0, bytes.length, 0) !== bytes.length) refused()
      ftruncateSync(fd, bytes.length)
      fsyncSync(fd)
      raw = next
      checkClaim()
    }
    writeClaim()
    const handle = {
      start() {
        checkClaim()
        if (child || claim.state !== 'reserved') refused()
        const releaseRoot = join(root, 'releases', revisionSha256)
        canonicalDirectory(releaseRoot)
        const entry = join(releaseRoot, 'pilot-entry.mjs')
        const entryStat = lstatSync(entry)
        if (!entryStat.isFile() || entryStat.isSymbolicLink()
            || realpathSync.native(entry) !== entry || entryStat.size > 65536
            || sha(readFileSync(entry)) !== selected.entrySha256) refused()
        const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
          ['PATH', 'SYSTEMROOT', 'WINDIR', 'TEMP', 'TMP', 'COMSPEC'].includes(key.toUpperCase())))
        // This narrow primitive deliberately supplies no keys, profiles or DB
        // credentials. Its synthetic entry has no application/provider access.
        child = spawn(process.execPath, [entry], {
          cwd: releaseRoot,
          env: childEnv,
          stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
          windowsHide: true,
        })
        exitPromise = new Promise((resolveExit, rejectExit) => {
          child.once('error', () => rejectExit(Error('MCP_SUPERVISED_CHILD_REFUSED')))
          child.once('exit', (code, signal) => {
            exitReceipt = Object.freeze({ childPid: child.pid, code, signal, observedAt: Date.now() })
            resolveExit(exitReceipt)
          })
        })
        // Attach a handler immediately; a spawn failure must preserve its slot.
        exitPromise.catch(() => {})
        if (!Number.isSafeInteger(child.pid) || child.pid <= 0) refused()
        claim = { ...claim, state: 'running', childPid: child.pid }
        writeClaim()
        return Object.freeze({
          pid: child.pid,
          stop: () => { if (!exitReceipt && child.connected) child.send({ command: 'stop' }) },
          exited: () => exitPromise,
        })
      },
      async releaseAfterDrain(observeDrain) {
        checkClaim()
        if (!child || !exitReceipt || releaseAttempted || typeof observeDrain !== 'function') refused()
        releaseAttempted = true
        claim = { ...claim, state: 'drain-check', exitObservedAt: exitReceipt.observedAt }
        writeClaim()
        const request = Object.freeze({
          runId: claim.runId,
          childPid: exitReceipt.childPid,
          exitObservedAt: exitReceipt.observedAt,
          scope: credentialScopeSha256,
          manifestSha256,
        })
        let proof
        let timer
        try {
          proof = await Promise.race([
            Promise.resolve().then(() => observeDrain(request)),
            new Promise((_, reject) => {
              timer = setTimeout(() => reject(Error('MCP_DRAIN_OBSERVER_TIMEOUT')), 5000)
            }),
          ])
        } catch { refused() }
        finally { clearTimeout(timer) }
        checkClaim()
        if (!exactKeys(proof, ['runId', 'childPid', 'exitObservedAt', 'scope', 'manifestSha256', 'auth', 'reader', 'private', 'publisher'])
            || Object.entries(request).some(([key, value]) => proof[key] !== value)
            || !['auth', 'reader', 'private', 'publisher'].every(role => proof[role] === 0)) refused()
        // Windows cannot unlink a file held by our own fd. Close only after
        // identity/content checks, then recheck the path before exact unlink.
        closeSync(fd)
        fd = undefined
        const stat = lstatSync(claimFile)
        if (stat.isSymbolicLink() || identity(stat) !== fileIdentity
            || readFileSync(claimFile, 'utf8') !== raw || canonicalDirectory(root) !== rootIdentity) refused()
        unlinkSync(claimFile)
        closed = true
        return Object.freeze({ released: true, processExited: true, drainBound: true })
      },
      close() {
        if (fd !== undefined) { closeSync(fd); fd = undefined }
        closed = true
        // Closing a handle never removes a persisted claim.
      },
    }
    return Object.freeze(handle)
  } catch {
    if (fd !== undefined) closeSync(fd)
    // Unknown or partial material is preserved, including an empty claim.
    refused()
  }
}
