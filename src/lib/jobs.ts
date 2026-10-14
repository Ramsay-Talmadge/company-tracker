import { useEffect, useState } from 'react'
import { COMPANIES } from '../data/research.ts'
import type { JobsCache } from '../data/types.ts'

// Open roles, read by the local server from each company's public job board.

const EMPTY: JobsCache = { lastRun: null, boards: {} }
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000

/** Companies whose job board the server can read. */
export const readableBoards = () =>
  COMPANIES.flatMap((c) => (c.careers?.kind === 'ats' && c.careers.ats && c.careers.board ? [{ id: c.id, ats: c.careers.ats, board: c.careers.board }] : []))

async function call(path: string, init?: RequestInit): Promise<JobsCache | null> {
  try {
    const res = await fetch(path, init)
    return res.ok ? ((await res.json()) as JobsCache) : null
  } catch {
    return null
  }
}

/**
 * Loads the saved roles, and re-reads the job boards when the last read is over a day
 * old (or when a board has been added since). `refresh` re-reads on demand.
 */
export function useJobs() {
  const [cache, setCache] = useState<JobsCache>(EMPTY)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const refresh = async () => {
    const boards = readableBoards()
    if (!boards.length) return
    setBusy(true)
    const next = await call('/api/jobs/refresh', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ boards }),
    })
    setFailed(!next)
    if (next) setCache(next)
    setBusy(false)
  }

  useEffect(() => {
    let cancelled = false
    call('/api/jobs').then((saved) => {
      if (cancelled) return
      if (saved) setCache(saved)
      const boards = readableBoards()
      const stale = !saved?.lastRun || Date.now() - Date.parse(saved.lastRun) > REFRESH_AFTER_MS
      const unread = boards.some((b) => !saved?.boards[b.id])
      if (boards.length && (stale || unread)) refresh()
    })
    return () => {
      cancelled = true
    }
    // Runs once when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { cache, busy, failed, refresh }
}
