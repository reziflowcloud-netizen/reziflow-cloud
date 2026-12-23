export function unambiguousDatabaseUrl(raw){
  const url=new URL(raw),keys=[...url.searchParams.keys()]
  if(!['postgresql:','postgres:'].includes(url.protocol)||new Set(keys).size!==keys.length)throw Error('MCP_DATABASE_URL_REFUSED')
  return url
}
