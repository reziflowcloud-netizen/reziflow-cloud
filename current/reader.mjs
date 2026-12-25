// Inside the CRM service. No full result sets or internal membership lists cross IPC.
import {createHash,randomBytes} from 'node:crypto'
import {authorize,query} from './engine.mjs'
import {resultSchema} from './schema.mjs'
import {commands,principal,pageResult,queryResult} from './contract.mjs'
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
export function createReader(db,clock=Date.now){
  const handles=new Map()
  function issue(data){
    for(const [k,v] of handles)if(v.until<=clock())handles.delete(k)
    if(handles.size>=1024)throw Error('CAPACITY')
    const key=randomBytes(32).toString('hex')
    handles.set(key,data)
    return key
  }
  return async function read(actor,message){
    const who=principal.parse(actor),cmd=commands.parse(message)
    await authorize(db,who)
    if(cmd.action==='authorize')return true
    const owner=digest([who,cmd.connection])
    if(cmd.action==='query'){
      const {records,...summary}=resultSchema.parse(await query(db,who,cmd.input))
      const selection=records.length?issue({owner,input:cmd.input,hash:digest(records),offset:0,until:clock()+180000}):null
      return queryResult.parse({...summary,selection})
    }
    const selected=handles.get(cmd.input.selection)
    if(!selected||selected.owner!==owner||selected.until<=clock())throw Error('STALE_SELECTION')
    const {records,total,groups,...meta}=resultSchema.parse(await query(db,who,selected.input))
    if(selected.hash!==digest(records)||selected.until<=clock())throw Error('STALE_SELECTION')
    const offset=selected.offset+(cmd.input.limit??10)
    return pageResult.parse({...meta,records:records.slice(selected.offset,offset),
      next:offset<records.length?issue({...selected,offset}):null})
  }
}
