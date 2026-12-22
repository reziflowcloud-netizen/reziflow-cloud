import {createHash} from 'node:crypto'
function canonical(value:unknown):string{
  if(value===null||typeof value!=='object')return JSON.stringify(value)
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
  return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical((value as Record<string,unknown>)[key])).join(',')+'}'
}
// Server-private recovery anchor, never part of MCP output or a public manifest.
export const releaseDigest=(organization:string,release:string,payload:unknown)=>createHash('sha256').update(canonical({organization,release,payload})).digest('hex')
