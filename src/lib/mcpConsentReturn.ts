export function mcpConsentReturn(value:unknown):string|null {
  if(typeof value==='string'&&/^\/bridge\?uid=[A-Za-z0-9_-]{20,128}&client=[A-Za-z0-9_.-]{1,128}$/.test(value))return value
  return typeof value==='string'&&/^(?:\/api\/legalhub)?\/consent\/[A-Za-z0-9_-]{20,128}$/.test(value)?value:null
}
