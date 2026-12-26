// Inside the CRM service. Only an authenticated cursor and bounded pages leave it.
import {createHash,randomBytes,createCipheriv,createDecipheriv} from 'node:crypto'
import {authorize,query} from './engine.mjs'
import {resultSchema} from './schema.mjs'
import {commands,principal,pageResult,queryResult} from './contract.mjs'
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function createReader(db,clock=Date.now,{selectionKey,checkSource}={}){
  // Fixture-only default. Hosted replicas use an identical dedicated 256-bit key.
  if(!process.env.VERCEL&&selectionKey===undefined)selectionKey=randomBytes(32)
  if(!Buffer.isBuffer(selectionKey)||selectionKey.length!==32)throw Error('SELECTION_KEY_REQUIRED')
  const aad=owner=>Buffer.from('crm-selection-v1:'+owner)
  function issue(owner,data){
    const iv=randomBytes(12)
    const enc=createCipheriv('aes-256-gcm',selectionKey,iv)
    enc.setAAD(aad(owner))
    return Buffer.concat([iv,enc.update(JSON.stringify(data),'utf8'),enc.final(),enc.getAuthTag()]).toString('base64url')
  }
  function open(owner,token){
    try{
      const data=Buffer.from(token,'base64url')
      if(data.toString('base64url')!==token)throw Error()
      const dec=createDecipheriv('aes-256-gcm',selectionKey,data.subarray(0,12),{authTagLength:16})
      dec.setAAD(aad(owner))
      dec.setAuthTag(data.subarray(-16))
      return JSON.parse(Buffer.concat([dec.update(data.subarray(12,-16)),dec.final()]).toString('utf8'))
    }catch{throw Error('STALE_SELECTION')}
  }
  return async function read(actor,message){
    const who=principal.parse(actor),cmd=commands.parse(message)
    await authorize(db,who,checkSource)
    if(cmd.action==='authorize')return true
    const owner=digest([who,cmd.connection])
    if(cmd.action==='query'){
      const {records,...summary}=resultSchema.parse(await query(db,who,cmd.input,checkSource))
      const selection=records.length?issue(owner,{input:cmd.input,hash:digest([records,summary.total,summary.groups]),offset:0,until:clock()+180000}):null
      return queryResult.parse({...summary,selection})
    }
    const selected=open(owner,cmd.input.selection)
    if(selected.until<=clock())throw Error('STALE_SELECTION')
    const {records,total,groups,...meta}=resultSchema.parse(await query(db,who,selected.input,checkSource))
    if(selected.hash!==digest([records,total,groups])||selected.until<=clock())throw Error('STALE_SELECTION')
    if(selected.offset&&cmd.input.group!==undefined&&cmd.input.group!==selected.group)throw Error('STALE_SELECTION')
    const group=selected.group??cmd.input.group??null
    if(group!==null&&!groups.some(row=>row.key===group))throw Error('STALE_SELECTION')
    const by=meta.filters.groupBy==='stage'?'status':meta.filters.groupBy
    const visible=group===null?records:records.filter(row=>row[by]===group)
    const offset=selected.offset+(cmd.input.limit??10)
    return pageResult.parse({...meta,group,records:visible.slice(selected.offset,offset),
      next:offset<visible.length?issue(owner,{...selected,offset,group}):null})
  }
}
