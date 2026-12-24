import {mcpConsentReturn} from './mcpConsentReturn.ts'
import {safeNotificationReturn} from './notificationPolicy.ts'
// A successful server may select only this one dedicated control page.
// A validated consent continuation always has priority over the default.
export function loginReturnAfterAuthentication(next:string|null,serverTarget:unknown){
  const consent=mcpConsentReturn(next)
  return consent?{consent:true,path:consent}:{consent:false,path:serverTarget==='/settings/ai-connections'?serverTarget:safeNotificationReturn(next)}
}
