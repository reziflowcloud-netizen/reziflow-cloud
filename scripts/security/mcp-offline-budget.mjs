import {z} from 'zod'
import {hostedProfileV4Schema,hostedCapacityBudget} from '../../src/lib/mcp/hostedProfile.mjs'

const count=z.number().int().min(0).max(100000)
const digest=z.string().regex(/^[a-f0-9]{64}$/)
const side=z.strictObject({
  cluster:digest, route:digest, serverMax:count, reserved:count,
  otherPeak:count, helpers:count, routeAvailable:count,
})
const inventory=z.strictObject({
  scope:digest, reference:z.string().min(8), allRevisions:z.literal(true),
  publisherOverlap:z.literal(false), enforcedMax:count, oldPeak:count, newPeak:count,
  crm:side, private:side,
})

// Cross-check supplied ceilings. Never issue a receipt, infer enforcement or enable serving.
export function checkOfflineBudget(template,evidence,now=Date.now()) {
  try {
    if (!Number.isSafeInteger(now)) return 'TIME_REFUSED'
    const p=hostedProfileV4Schema.parse(template), c=p.capacity
    const e=inventory.parse(evidence)
    hostedCapacityBudget(p,now)
    if(e.reference!==c.reference || e.scope!==c.credentialScopeSha256 ||
       e.enforcedMax!==c.hardMaxInstances || e.newPeak<1 ||
       e.oldPeak+e.newPeak>e.enforcedMax) return 'ADMISSION_REFUSED'
    const totals=new Map()
    for(const k of ['crm','private']){
      const v=e[k]
      if(v.cluster!==c[k+'ClusterHash']||v.route!==c[k+'RouteHash']||
         v.serverMax!==c[k+'ServerMaxConnections']||v.reserved!==c[k+'ReservedConnections'])
        return 'TARGET_REFUSED'
      const load=c[k+'Allocation']+v.helpers
      if(load>v.routeAvailable) return 'ROUTE_REFUSED'
      // For shared clusters require identical cluster-wide non-pilot peak and count it once.
      const prior=totals.get(v.cluster)
      if(prior && prior.otherPeak!==v.otherPeak) return 'INVENTORY_REFUSED'
      const peak=(prior?.peak??v.otherPeak)+load+c[k+'Headroom']
      if(peak>v.serverMax-v.reserved) return 'HEADROOM_REFUSED'
      totals.set(v.cluster,{peak,otherPeak:v.otherPeak})
    }
    if(e.crm.route===e.private.route) return 'ROUTE_REFUSED'
    return 'MODEL_FITS_ONLY'
  } catch { return 'EVIDENCE_REFUSED' }
}
