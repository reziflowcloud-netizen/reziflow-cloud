export const CONFERENCE_DEMO_SESSION_MODE = 'conference_demo'
export const CONFERENCE_DEMO_SESSION_SECONDS = 60 * 60 * 4
export const CONFERENCE_DEMO_SESSION_EXPIRES_IN = '4h'

const BLOCKED_PAGE_PREFIXES = [
  '/settings',
  '/employees',
]

const BLOCKED_API_PREFIXES = [
  '/api/billing',
  '/api/cloudinary',
  '/api/export',
  '/api/fix-sequences',
  '/api/import',
  '/api/import-leads',
  '/api/lead-webhook-logs',
  '/api/lead-webhook-settings',
  '/api/meta',
  '/api/notifications/meta-messages',
  '/api/organizations',
  '/api/partner',
  '/api/referrals',
  '/api/storage-settings',
]

const BLOCKED_WRITE_API_PREFIXES = [
  '/api/case-options',
  '/api/custom-fields',
  '/api/custom-sections',
  '/api/document-templates',
  '/api/employees',
  '/api/lead-sources',
  '/api/lead-statuses',
  '/api/organization-settings',
  '/api/services',
  '/api/statuses',
  '/api/task-priorities',
  '/api/ui-section-settings',
  '/api/users',
]

function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`)
}

export function isConferenceDemoSession(user: unknown): boolean {
  return Boolean(user && typeof user === 'object' && 'sessionMode' in user
    && (user as { sessionMode?: unknown }).sessionMode === CONFERENCE_DEMO_SESSION_MODE)
}

// Password demo exposes only catalogues whose writes are already denied below.
export function passwordDemoSetting(path: string) {
  return ['/settings', '/settings/statuses', '/settings/lead-sources', '/settings/services'].includes(path)
}

export function isConferenceDemoPageBlocked(pathname: string) {
  return BLOCKED_PAGE_PREFIXES.some(prefix => matchesPrefix(pathname, prefix))
}

export function isConferenceDemoApiBlocked(pathname: string, method: string) {
  if (BLOCKED_API_PREFIXES.some(prefix => matchesPrefix(pathname, prefix))) return true
  if (method.toUpperCase() === 'GET') return false
  if (BLOCKED_WRITE_API_PREFIXES.some(prefix => matchesPrefix(pathname, prefix))) return true

  return /^\/api\/cases\/[^/]+\/documents(?:\/|$)/.test(pathname)
}

// A public visitor can browse the isolated sample tenant. The password demo
// uses its separate existing policy. Keep new CRM APIs closed by default.
const PUBLIC_DEMO_READS = new Set([
  '/api/auth/me', '/api/case-options', '/api/custom-field-values', '/api/custom-sections',
  '/api/document-templates', '/api/employees', '/api/lead-sources', '/api/lead-statuses',
  '/api/notifications', '/api/notifications/preferences', '/api/organization-settings',
  '/api/services', '/api/staff-scope', '/api/statuses', '/api/task-priorities',
  '/api/ui-section-settings', '/api/user-preferences', '/api/users',
])

export function publicDemoRequestBlocked(pathname: string, method: string) {
  if (pathname === '/bridge') return true
  if (!pathname.startsWith('/api/')) return false
  if (method === 'POST') {
    // Existing login/exit flows and conference attribution, never CRM mutations.
    return !['/api/auth/login', '/api/auth/logout', '/api/conference/demo/exit', '/api/conference/events'].includes(pathname)
  }
  if (method !== 'GET' && method !== 'HEAD') return true
  return !PUBLIC_DEMO_READS.has(pathname)
    && !/^\/api\/(cases|clients|leads|tasks)(\/[\w-]+)?$/.test(pathname)
    && !/^\/api\/cases\/[\w-]+\/(checklist|documents)$/.test(pathname)
    && !/^\/api\/leads\/[\w-]+\/(contacts|reminders)$/.test(pathname)
}
