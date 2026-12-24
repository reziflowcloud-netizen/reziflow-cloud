import {HostedLoginBodyError} from './hostedProfileLoginBody.ts'

// Next App Router and Pages bundles can hold different Error constructors while
// sharing one process-global runtime. Recognize only the trusted quota contract;
// do not widen unknown failures or accept arbitrary status-shaped body errors.
export function hostedLoginFailureStatus(error:unknown){
  if(error instanceof HostedLoginBodyError)return error.status
  if(error&&typeof error==='object'&&'status' in error&&error.status===429&&'code' in error&&error.code==='RATE_LIMITED')return 429
  return 503
}
