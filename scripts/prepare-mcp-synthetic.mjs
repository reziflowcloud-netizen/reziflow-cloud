import { mkdirSync,writeFileSync } from 'node:fs'
import { generateKeyPairSync,randomBytes,randomUUID } from 'node:crypto'
// Test-only local key material. Refuses overwrite; never commits or prints it.
mkdirSync('.qa',{recursive:true})
const key=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'jwk'})
Object.assign(key,{kid:randomUUID(),use:'sig',alg:'RS256'})
const config={privateKey:randomBytes(32).toString('base64'),cookieKeys:[randomBytes(48).toString('base64url')],jwks:{keys:[key]},clients:['synthetic-chatgpt','synthetic-claude'].map(client_id=>({client_id,redirect_uris:['http://127.0.0.1:19091/callback'],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'}))}
writeFileSync('.qa/mcp-synthetic.json',JSON.stringify(config,null,2),{flag:'wx',mode:0o600})
console.log('Local synthetic configuration prepared; integration remains disabled')
