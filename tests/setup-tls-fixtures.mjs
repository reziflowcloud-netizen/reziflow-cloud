import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

// Certificates and keys are disposable synthetic fixtures, never a service CA.
const dir=resolve('.qa/tls');mkdirSync(dir,{recursive:true})
const openssl=process.env.QA_OPENSSL||'openssl'
const run=(...args)=>execFileSync(openssl,args,{cwd:dir,stdio:'ignore',timeout:15000})
for(const name of ['ca','wrong-ca'])run('req','-x509','-newkey','rsa:2048','-nodes','-keyout',name+'.key','-out',name+'.crt','-days','2','-subj','/CN=LegalHub Synthetic '+name)
run('req','-newkey','rsa:2048','-nodes','-keyout','server.key','-out','server.csr','-subj','/CN=localhost')
writeFileSync(resolve(dir,'server.ext'),'subjectAltName=DNS:localhost\nextendedKeyUsage=serverAuth\n')
run('x509','-req','-in','server.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-out','server.crt','-days','2','-extfile','server.ext')
console.log('SYNTHETIC_TLS_FIXTURES_READY')
