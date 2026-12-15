// Shared bounded scheduler orchestration. No filesystem, CLI or environment access.
export async function runNotificationJob({ origin, secret, checkpoint, checkpointStore, initialCursor = null, fetchPage = fetch, maxPages = 200, maxRuntimeMs = 720000, maxAttempts = 3, requestTimeoutMs = 65000, pause = ms => new Promise(resolve => setTimeout(resolve, ms)) }) {
  if(!checkpointStore||typeof checkpointStore.read!=='function'||typeof checkpointStore.write!=='function')throw new Error('Checkpoint adapter required')
  const target = new URL(origin)
  if (target.protocol !== 'https:' && !(target.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(target.hostname))) throw new Error('HTTPS required')
  if (target.username || target.password || !secret || secret.length < 32) throw new Error('Valid origin and cron secret required')
  let state = { origin: target.origin, cursor: null, deliveryOnly: false }
  try {
    const saved = await checkpointStore.read()
    if (saved.origin === target.origin && (saved.cursor === null || /^(?:(task|case|lead):[a-zA-Z0-9_-]{0,100}|n\.[a-zA-Z0-9_-]{1,700})$/.test(saved.cursor)) && typeof saved.deliveryOnly === 'boolean') state = saved
  } catch (error) { if (error.code !== 'ENOENT') throw new Error('Invalid notification checkpoint') }
  if (!state.cursor && !state.deliveryOnly && initialCursor === 'case:') state.cursor = initialCursor
  const persist = async () => checkpointStore.write({ ...state })
  const started = Date.now()
  const metrics = { pages: 0, entitiesScanned: 0, notificationsCreated: 0, deliveriesCreated: 0, recipientsEvaluated: 0, skippedUnlinkedEmployees: 0, duplicatesPrevented: 0, pushProcessed: 0, pushDelivered: 0, complete: false }
  while (metrics.pages < maxPages && Date.now() - started < maxRuntimeMs) {
    const url = new URL('/api/internal/notifications', target)
    if (state.cursor) url.searchParams.set('cursor', state.cursor)
    if (state.deliveryOnly) url.searchParams.set('delivery', 'only')
    let response
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        response = await fetchPage(url, { headers: { Authorization: `Bearer ${secret}` }, redirect: 'error', signal: AbortSignal.timeout(requestTimeoutMs) })
        if (response.ok || (response.status < 500 && response.status !== 429)) break
      } catch { response = null }
      if (attempt < maxAttempts - 1) await pause(15000)
    }
    if (!response?.ok) throw new Error(`Notification job incomplete (HTTP ${response?.status || 'unavailable'}); checkpoint preserved`)
    const result = await response.json()
    if (result.nextCursor !== null && !/^(?:(task|case|lead):[a-zA-Z0-9_-]{0,100}|n\.[a-zA-Z0-9_-]{1,700})$/.test(result.nextCursor || '')) throw new Error('Invalid scheduler response')
    metrics.pages++; metrics.entitiesScanned += result.evaluated || 0; metrics.notificationsCreated += result.notificationsCreated || 0
    for (const key of ['deliveriesCreated', 'recipientsEvaluated', 'skippedUnlinkedEmployees', 'duplicatesPrevented']) metrics[key] += result[key] || 0
    metrics.pushProcessed += result.push.processed; metrics.pushDelivered += result.push.delivered
    state.cursor = result.nextCursor
    if (!state.cursor) {
      if (typeof result.push.more === 'boolean' ? !result.push.more : result.push.processed < 20) { metrics.complete = true; state.deliveryOnly = false }
      else state.deliveryOnly = true
    }
    await persist()
    if (metrics.complete) break
  }
  return { ...metrics, runtimeMs: Date.now() - started }
}
