// Server-only binding. Never use the public conference sign-in configuration
// to point at a password-protected sales demo.
export function isSharedDemo(user: {id?: unknown; organizationId?: unknown}) {
  const id = Number(user.id)
  return Number.isSafeInteger(id) && id > 0 &&
    typeof user.organizationId === 'string' && user.organizationId.length > 0 &&
    process.env.SHARED_DEMO_BINDING === user.organizationId + ':' + id
}
