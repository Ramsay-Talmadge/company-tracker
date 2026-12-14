// Re-reads every readable job board: run weekly by the scheduled task (see CLAUDE.md), or
// by hand with `npm run roles:refresh`. If the app's local server is running, it asks the
// server to do the read, so the server's copy stays current; otherwise it reads the boards
// itself and updates the same cache file the server uses (beside DATA_FILE). It touches
// nothing else: the user's data file is never opened.
import { config } from 'dotenv'
import path from 'node:path'
import { createJobs, type BoardRef } from '../server/jobs.ts'
import { createVcJobs } from '../server/vcBoards.ts'
import { AREA } from '../src/lib/area.ts'
import type { JobsCache, VcCache } from '../src/data/types.ts'
import { loadResearch } from './check-research.ts'

config({ path: 'server/.env', quiet: true })

// The same boards the app sends, with the same check the server applies.
const boards: BoardRef[] = loadResearch().companies.flatMap((c) =>
  c.careers?.kind === 'ats' && c.careers.ats && c.careers.board && /^[\w. -]+$/.test(c.careers.board) ? [{ id: c.id, ats: c.careers.ats, board: c.careers.board }] : [],
)

const port = Number(process.env.API_PORT ?? 8797)
const api = `http://127.0.0.1:${port}`

async function serverIsUp(): Promise<boolean> {
  try {
    return (await fetch(`${api}/api/health`, { signal: AbortSignal.timeout(3000) })).ok
  } catch {
    return false
  }
}

async function viaServer(): Promise<JobsCache> {
  const res = await fetch(`${api}/api/jobs/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ boards }),
    signal: AbortSignal.timeout(20 * 60_000),
  })
  if (!res.ok) throw new Error(`The app's server answered ${res.status}`)
  return (await res.json()) as JobsCache
}

async function direct(): Promise<JobsCache> {
  const dataFile = process.env.DATA_FILE?.trim()
  if (!dataFile) throw new Error('DATA_FILE is not set in server/.env, so there is no cache file to update. Open the app instead; it reads the boards itself.')
  return createJobs(path.join(path.dirname(path.resolve(dataFile)), 'jobs-cache.json')).refresh(boards)
}

const started = new Date()
const up = await serverIsUp()
console.log(`[roles] ${started.toISOString()} reading ${boards.length} job boards ${up ? "through the app's server" : 'directly (the app is not running)'}`)
try {
  const cache = up ? await viaServer() : await direct()
  const snaps = Object.values(cache.boards)
  const today = (cache.lastRun ?? started.toISOString()).slice(0, 10)
  const fresh = snaps.reduce((n, s) => n + s.jobs.filter((j) => j.firstSeen === today).length, 0)
  console.log(`[roles] done: ${snaps.filter((s) => s.ok).length} read, ${snaps.filter((s) => !s.ok).length} failed, ${fresh} role(s) first seen today`)

  // Investors' portfolio boards (research/vc-boards.json): large, so read after the rest.
  const vc = up
    ? ((await (await fetch(`${api}/api/vc/refresh`, { method: 'POST', signal: AbortSignal.timeout(60 * 60_000) })).json()) as VcCache)
    : await createVcJobs(path.join(path.dirname(path.resolve(process.env.DATA_FILE!.trim())), 'vc-jobs-cache.json')).refresh()
  for (const [id, b] of Object.entries(vc.boards)) console.log(`[roles] investor board ${id}: ${b.ok ? `${b.jobs.length} ${AREA.short} or remote roles` : `failed (${b.error})`}`)
} catch (err) {
  console.error(`[roles] failed: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
}
