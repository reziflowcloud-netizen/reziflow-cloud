// CRM side only. A trusted login verifier produces the actor. No caller-supplied lookup.
import {createAnalyticsService} from '../../src/lib/analytics/service.ts'
import {isMcpDemo} from '../../src/lib/mcp/demoPolicy.ts'
import {deny,digest,nonce,pilotScope,read,request,seal} from './pilot-decision.mjs'

export function syntheticAuthority(config,db,verifyLogin,privateKey,pilotKey) {
  const scope=pilotScope(config),{pin,clients}=structuredClone(config)
  const tickets=new Map(), seen=new Map()
  const {catalog}=createAnalyticsService(db,null)
  function prune(map){
    for(const [key,item] of map) if(item.expires<Date.now()) map.delete(key)
    if(map.size>=1024) deny()
  }
  async function eligible(actor) {
    if(!actor||isMcpDemo(actor)||actor.id!==pin.id||actor.organizationId!==pin.organizationId) deny()
    await catalog(actor) // existing fresh read-only role/status/restriction/version decision
  }
  return {
    async login(proof,uid,client,post=false) {
      if(!clients.includes(client)) deny()
      const actor=await verifyLogin(proof)
      await eligible(actor)
      prune(tickets)
      const ticket=nonce()
      tickets.set(ticket,{binding:digest(uid),client,phase:post?'approve':'view',
        version:actor.sessionVersion,expires:Date.now()+30000})
      return ticket
    },
    async decide(packet) {
      try {
        const q=read(packet,pilotKey,request)
        prune(seen)
        if(q.scope!==scope||!clients.includes(q.client)||seen.has(q.nonce)) deny()
        seen.set(q.nonce,{expires:q.time+3000})
        let version
        if(q.phase==='grant'){
          if(q.version===null) deny()
          version=q.version
        }else{
          const t=tickets.get(q.handle)
          tickets.delete(q.handle)
          if(!t||t.expires<Date.now()||t.client!==q.client||t.phase!==q.phase||t.binding!==q.binding) deny()
          version=t.version
        }
        await eligible({...pin,sessionVersion:version})
        return seal({challenge:digest(q),version,time:Date.now()},privateKey)
      } catch {deny()}
    },
  }
}
