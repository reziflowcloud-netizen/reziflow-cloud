// The existing Float columns remain in place. Calculate only in integer grosz.
// Reject amounts outside the range where adjacent cents can be distinguished.
const limit = 2 ** 45

export function paymentGrosz(input: unknown, persisted = false): number | null {
  if (typeof input !== 'string' && typeof input !== 'number') return null
  const text = String(input).trim().replace(',', '.')
  if (!persisted && !/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text)) return null
  const amount = Number(text)
  if (!Number.isFinite(amount) || Math.abs(amount) >= limit) return null
  const cents = Math.round(amount * 100)
  // Previous SUM(float8) values can contain tiny binary rounding artifacts.
  if (Math.abs(amount - cents / 100) > (persisted ? 1e-7 : 0)) return null
  return cents
}

export function importedMoney(raw: string): number | null {
  const clean = raw.trim().replace(/\s*(zł|pln)$/i, '').trim()
  if (!raw.trim()) return 0
  if (/\s/.test(clean) && !/^[+-]?\d{1,3}(?:\s\d{3})+(?:[.,]\d{1,2})?$/.test(clean)) return null
  const cents = paymentGrosz(clean.replace(/\s/g, ''))
  return cents === null ? null : cents / 100
}
