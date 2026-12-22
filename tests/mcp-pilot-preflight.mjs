import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { hostedDiscovery } from '../src/lib/mcp/hostingConfig.mjs'
const hash = x => createHash('sha256').update(x).digest('hex')
const pilot = { organization:'synthetic-only-A', consentReference:'synthetic-consent-one',
  consentActorId:71, releaseHash:hash('release') }
const stores = {crmBinding:hash('crm'), privateBinding:hash('private'), crmRole:'qa_reader', privateRole:'qa_private'}
const clients = ['https://chatgpt.com/connector_platform_oauth_redirect','https://claude.ai/api/mcp/auth_callback']
  .map((url,i)=>({client_id:i?'synthetic-claude':'synthetic-chatgpt', redirect_uris:[url], response_types:['code'],
    grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))
const fixture = {version:1,projectId:'prj_gMUViebCat7Kp7c9WuvMZiiCNQFe',issuer:'https://legalhubcrm.com/api/legalhub',
  pilots:[pilot],clients,...stores}

test('reference discovery retains the issuer-identification contract of the real provider',()=>{
  const metadata=hostedDiscovery({issuer:fixture.issuer})
  assert.equal(metadata.authorization_response_iss_parameter_supported,true)
  assert.equal(metadata.issuer,fixture.issuer)
  assert.deepEqual(metadata.code_challenge_methods_supported,['S256'])
  assert.deepEqual(metadata.token_endpoint_auth_methods_supported,['none'])
})

function run(input,ok=false) {
  const r = spawnSync(process.execPath,['scripts/mcp-pilot-preflight.mjs'],{input,encoding:'utf8',timeout:10000})
  assert.equal(r.status,ok?0:1)
  assert.equal(r.stdout,ok?'PILOT_MANIFEST_MATCH offline only, one company, two client registrations. No activation.\n':'')
  assert.equal(r.stderr,ok?'':'PILOT_MANIFEST_REFUSED\n')
}
function input(change=()=>{},overrides={}) {
  const value=structuredClone(fixture)
  change(value)
  const raw=JSON.stringify(value)
  return JSON.stringify({raw,expected:{manifestSHA256:hash(raw),...pilot,...stores,ChatGPT:'synthetic-chatgpt',Claude:'synthetic-claude',...overrides}})
}
test('accepts matching single company in either client order',()=>{
  run(input(),true)
  run(input(m=>m.clients.reverse()),true)
})
test('refuses incorrect records even with recomputed digest',()=>{
  for (const change of [
    m=>m.pilots.push({...pilot,organization:'B'}),
    m=>m.pilots[0].organization='B',
    m=>m.pilots[0].consentActorId++,
    m=>m.pilots[0].consentReference='other-reference',
    m=>m.pilots[0].releaseHash=hash('replacement'),
    m=>m.clients[1].redirect_uris=m.clients[0].redirect_uris,
    m=>m.clients[0].redirect_uris.push(m.clients[1].redirect_uris[0]),
    m=>m.clients[0].client_id=m.clients[1].client_id,
    m=>m.clients.reverse().forEach((c,i)=>c.client_id=clients[i].client_id),
    m=>m.clients[0].redirect_uris[0]+='?extra',
    m=>m.issuer='https://invalid.example/api/legalhub',
    m=>m.privateBinding=m.crmBinding,
    m=>m.crmRole='postgres',
    m=>m.privateRole=m.crmRole,
    m=>m.crmBinding=hash('other CRM'),
    m=>m.privateBinding=hash('other private'),
    m=>m.password='DO_NOT_ECHO',
  ]) run(input(change))
})
test('refuses invalid digest, malformed, missing and oversized input with no private output',()=>{
  run(input(undefined,{manifestSHA256:hash('unrelated')}))
  run('DO_NOT_ECHO')
  run('{}')
  run('x'.repeat(66000))
})
