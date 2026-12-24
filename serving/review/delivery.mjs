// Operator only. Each signer receives its own independently approved statement
// and private key handle. Neither key goes to the delivery account or handlers.
import {sign,verify,createHash} from 'node:crypto'
const hash=s=>createHash('sha256').update(JSON.stringify(s)).digest('hex')
function requireValid(ok){if(!ok)throw Error('delivery refused')}
export function issue(statement,key){
  const body=JSON.stringify(statement)
  requireValid(key.type==='private'&&key.asymmetricKeyType==='ed25519'&&
    Number.isSafeInteger(statement.epoch)&&statement.expires>statement.epoch*600000&&
    statement.expires<=(statement.epoch+1)*600000&&statement.issued<statement.expires&&
    statement.expires-statement.issued<=900000)
  return {body,signature:sign(null,Buffer.from(body),key).toString('base64url')}
}
export async function deliver(writer,pair,roots){
  requireValid(!roots.release.equals(roots.custody))
  const [a,b]=['release','custody'].map(k=>{
    const {body,signature}=pair[k],key=roots[k]
    requireValid(key.type==='public'&&key.asymmetricKeyType==='ed25519'&&
      verify(null,Buffer.from(body),key,Buffer.from(signature,'base64url')))
    return JSON.parse(body)
  })
  requireValid(b.releaseDigest===hash(pair.release.body)&&a.epoch===b.epoch&&a.mode===b.mode)
  const packet=JSON.stringify({release:pair.release,custody:pair.custody})
  // Parameter binding only. A second publication for this interval fails.
  return writer.$executeRaw`INSERT INTO pilot_control.receipt(project,deployment,epoch,packet)
    VALUES (${a.project},${a.deployment},${a.epoch},${packet})`
}
