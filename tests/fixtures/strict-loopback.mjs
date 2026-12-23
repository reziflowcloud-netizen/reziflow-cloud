import assert from 'node:assert/strict'
import {readFileSync, realpathSync} from 'node:fs'
import {resolve, join} from 'node:path'

export function assertLoopbackFixture(url) {
  assert.equal(url.hostname,'127.0.0.1')
  assert.ok(Number(url.port)>1024 && url.port!=='5432')
  assert.equal(url.hash,'')
  if (!process.env.MCP_STRICT_TLS_FIXTURE) { assert.equal(url.search,'');return false }
  const root=realpathSync(process.env.MCP_STRICT_TLS_FIXTURE)
  assert.equal(readFileSync(join(root,'OWNED_SYNTHETIC_TEST.txt'),'utf8'),'readonly-pilot-8009095144')
  assert.equal(url.searchParams.get('sslmode'),'require')
  assert.equal(url.searchParams.get('sslaccept'),'strict')
  assert.equal(realpathSync(url.searchParams.get('sslcert')),resolve(root,'ca.crt'))
  assert.ok([...url.searchParams.keys()].every(k=>['sslmode','sslaccept','sslcert','connection_limit','connect_timeout','pool_timeout','socket_timeout'].includes(k)))
  assert.equal(url.searchParams.get('connection_limit'),'2')
  return true
}
