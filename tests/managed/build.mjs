import {trusted} from '../../serving/protocol.mjs'
import {launcherNames} from '../../serving/platform.mjs'
import {generateKeyPairSync} from 'node:crypto'
import {writeFileSync,readFileSync,renameSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const dir=process.env.CONTROL_ROOT
assert.match(dir,/^\/tmp\/lh-control-[A-Za-z0-9]{6}$/)
const roots={}
for(const purpose of ['release','custody']){
  const pair=generateKeyPairSync('ed25519')
  writeFileSync(dir+'/'+purpose,pair.privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600})
  roots[purpose]=pair.publicKey.export({format:'pem',type:'spki'})
}
writeFileSync(dir+'/public.json',JSON.stringify(roots))
execFileSync(process.execPath,['serving/build.mjs'],{stdio:'inherit'})
for(const revision of ['crm','authority','mcp','replacement']){
  const file='serving/out/'+revision+'/index.mjs'
  assert.ok(!readFileSync(file,'utf8').includes(roots.release.split('\n')[1]))
}
renameSync('serving/out','serving/unprovisioned')
console.log('DEFAULT_OFF_BUILT')
execFileSync(process.execPath,['serving/build.mjs','--release-roots'],{input:JSON.stringify(roots)})
renameSync('serving/out','serving/candidate')
console.log('OFFLINE_PUBLIC_ROOTS_PASS')
execFileSync(process.execPath,['serving/build.mjs','--isolated-review'],{stdio:'inherit'})

{
  const old=process.env
  try {
    process.env={VERCEL:'1',LD_PRELOAD:'/opt/rust/connect_guard.so',SHLVL:'0',OPENSSL_CONF:'/tmp/fake'}
    const headers={host:'app.example','x-forwarded-host':'app.example','x-forwarded-proto':'https'}
    const valid='for=192.0.2.1;host=app.example;proto=https'
    const check=forwarded=>trusted({headers:{...headers,forwarded},socket:{}},'https://app.example')
    assert.ok(check(valid))
    for(const bad of [valid+', '+valid,valid+';host=app.example',valid.replace('https','http'),valid.replace('app.example','other.example')])assert.equal(check(bad),false)
    assert.deepEqual(launcherNames(),['LD_PRELOAD','SHLVL'])
    process.env.LD_PRELOAD='/tmp/fake'
    assert.deepEqual(launcherNames(),['SHLVL'])
    delete process.env.VERCEL
    assert.deepEqual(launcherNames(),[])
  } finally { process.env=old }
}
