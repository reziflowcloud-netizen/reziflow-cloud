export const HOSTED_PROFILE_MODE = 'dedicated-readonly-v1'
export const HOSTED_DEAD_DATABASE_URL = 'postgresql://synthetic@127.0.0.1:1/never_connect'

// A dedicated pilot process must never borrow the serving CRM's signing key.
// This helper stays Edge compatible; the complete Node input/target fence is
// evaluated by hostedProfileConfig before any datasource can be opened.
export function hostedProfileSessionSecret(env:NodeJS.ProcessEnv=process.env){
  if(!env.MCP_HOSTED_PROFILE_MODE)return null
  if(env.MCP_HOSTED_PROFILE_MODE!==HOSTED_PROFILE_MODE||env.JWT_SECRET||!env.MCP_HOSTED_SESSION_SECRET||env.MCP_HOSTED_SESSION_SECRET.length<48)throw Error('MCP_HOSTED_SESSION_CONFIGURATION_REFUSED')
  return env.MCP_HOSTED_SESSION_SECRET
}

export function hostedProfileSessionCookieName(env:NodeJS.ProcessEnv=process.env){
  return env.MCP_HOSTED_PROFILE_MODE ? '__Host-legalhub-mcp-session' : 'auth-token'
}
