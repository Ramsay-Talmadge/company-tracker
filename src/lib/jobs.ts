import { useEffect, useState } from 'react'
import vcBoards from '../../research/vc-boards.json'
import { COMPANIES } from '../data/research.ts'
import type { JobsCache, VcBoard, VcCache } from '../data/types.ts'

/** Investors' portfolio job boards the app reads (research/vc-boards.json). */
export const VC_BOARDS = vcBoards as VcBoard[]

// Open roles, read by the local server from each company's public job board.

const EMPTY: JobsCache = { lastRun: null, boards: {} }
const REFRESH_AFTER_MS = 24 * 60 * 60 * 1000

/** Companies whose job board the server can read. */
export const readableBoards = () =>
  COMPANIES.flatMap((c) => (c.careers?.kind === 'ats' && c.careers.ats && c.careers.board ? [{ id: c.id, ats: c.careers.ats, board: c.careers.board }] : []))

async function call<T = JobsCache>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(path, init)
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  }
}

const EMPTY_VC: VcCache = { lastRun: null, boards: {} }

/**
 * Roles from investors' portfolio boards. Re-read when the last read is over a day old or a
 * board was added. The read takes a few minutes, so it runs in the background.
 */
export function useVcJobs() {
  const [cache, setCache] = useState<VcCache>(EMPTY_VC)
  const [busy, setBusy] = useState(false)

  const refresh = async () => {
    if (!VC_BOARDS.length) return
    setBusy(true)
    const next = await call<VcCache>('/api/vc/refresh', { method: 'POST' })
    if (next) setCache(next)
    setBusy(false)
  }

  useEffect(() => {
    let cancelled = false
    call<VcCache>('/api/vc').then((saved) => {
      if (cancelled) return
      if (saved) setCache(saved)
      const stale = !saved?.lastRun || Date.now() - Date.parse(saved.lastRun) > REFRESH_AFTER_MS
      const unread = VC_BOARDS.some((b) => !saved?.boards[b.id])
      if (VC_BOARDS.length && (stale || unread)) refresh()
    })
    return () => {
      cancelled = true
    }
    // Runs once when the app opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { cache, busy, refresh }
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
