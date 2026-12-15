export function mcpConsentReturn(value:unknown):string|null {
  return typeof value==='string'&&/^(?:\/api\/legalhub)?\/consent\/[A-Za-z0-9_-]{20,128}$/.test(value)?value:null
}
