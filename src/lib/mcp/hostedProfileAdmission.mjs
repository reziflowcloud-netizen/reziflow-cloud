import {McpPrivateStore} from './privateStore.mjs'
import {AnalyticsError} from '../analytics/policy.ts'

// A process may hold one outer advisory transaction, leaving the other private
// connection free for the nested immutable-ledger transaction. A timed-out
// waiter is removed before rejection; its callback can never start later.
export class HostedOuterAdmission {
  constructor(){this.active=false;this.waiters=[]}
  async take(){
    if(!this.active){this.active=true;return this.releaseHandle()}
    if(this.waiters.length>=2)throw new AnalyticsError(503,'ANALYTICS_UNAVAILABLE')
    return new Promise((resolve,reject)=>{
      const ticket={resolve,reject,timer:undefined,settled:false}
      ticket.timer=setTimeout(()=>{if(ticket.settled)return;ticket.settled=true;this.waiters.splice(this.waiters.indexOf(ticket),1);reject(new AnalyticsError(503,'ANALYTICS_UNAVAILABLE'))},500)
      this.waiters.push(ticket)
    })
  }
  releaseHandle(){let released=false;return()=>{if(released)return;released=true;this.release()}}
  release(){
    const next=this.waiters.shift()
    if(next){next.settled=true;clearTimeout(next.timer);next.resolve(this.releaseHandle())}
    else this.active=false
  }
  async run(fn){const release=await this.take();try{return await fn()}finally{release()}}
}
export class HostedMcpPrivateStore extends McpPrivateStore {
  constructor(...args){super(...args);this.outerAdmission=new HostedOuterAdmission()}
  async locked(org,fn){return this.outerAdmission.run(()=>super.locked(org,fn))}
}
