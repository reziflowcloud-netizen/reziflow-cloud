'use client'
import { useEffect, useState } from 'react'
import type { MosEntry } from '@/lib/mosCatalog'

export function useMosCatalog(enabled = true) {
  const [entries, setEntries] = useState<MosEntry[]>([])
  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    fetch('/api/mos-document-catalog', { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        if (response.ok && !controller.signal.aborted) {
          const data = await response.json()
          if (!controller.signal.aborted && Array.isArray(data.entries)) setEntries(data.entries)
        }
      }).catch(() => {})
    return () => controller.abort()
  }, [enabled])
  return entries
}
