export const ISOLATED_PILOT_MODE='loopback-synthetic-v1'
// Deliberately local only; this is not a hosting or production enablement path.
export function isolatedPilotRequestAllowed(mode:string|undefined,hostname:string,path:string){
  if(!mode)return null
  if(mode!==ISOLATED_PILOT_MODE||hostname!=='127.0.0.1')return false
  return ['/login','/settings','/settings/ai-connections','/api/auth/login','/api/auth/me','/api/auth/logout','/api/mcp-connections',
    '/.well-known/oauth-authorization-server/api/legalhub','/.well-known/oauth-protected-resource/api/legalhub/mcp'].includes(path)
    ||path==='/api/legalhub'||path.startsWith('/api/legalhub/')
}
