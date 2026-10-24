// Tiny local server with two jobs: keep the user's own data in a file (when DATA_FILE
// is set), so every browser on this machine sees the same data, and read open roles
// from public job boards, which a browser page can't do directly. Vite proxies /api here.
import { serve } from '@hono/node-server'
import { config } from 'dotenv'
import { Hono } from 'hono'
import path from 'node:path'
import type { DataGetResponse, DataPutRequest, DataPutResponse, HealthResponse } from '../shared/storage.ts'
import { createDataFile } from './dataFile.ts'
import { createJobs, type BoardRef } from './jobs.ts'
import { createVcJobs } from './vcBoards.ts'

config({ path: 'server/.env', quiet: true })

const PORT = Number(process.env.API_PORT ?? 8797)
const ATS = ['greenhouse', 'lever', 'ashby', 'workable']

const app = new Hono()

// The data endpoints hand over the user's notes, so only this machine may ask: the server
// listens on 127.0.0.1 (see `serve` below), and a request must also name localhost as its
// host, which stops another website from reaching it through a look-alike domain.
app.use('*', async (c, next) => {
  const host = (c.req.header('host') ?? '').replace(/:\d+$/, '')
  if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) return c.text('Forbidden', 403)
  await next()
})

// ── Data file ────────────────────────────────────────────────────────────────

const DATA_FILE = process.env.DATA_FILE?.trim()
const dataFile = DATA_FILE ? createDataFile(path.resolve(DATA_FILE)) : null

app.get('/api/health', (c) => {
  const body: HealthResponse = { storage: dataFile ? 'file' : 'browser', dataFile: dataFile?.file ?? null }
  return c.json(body)
})

app.get('/api/data', async (c) => {
  const reply = (body: DataGetResponse, status: 200 | 404 | 500 = 200) => c.json(body as object, status)
  if (!dataFile) return reply({ ok: false, reason: 'off' }, 404)
  try {
    const saved = await dataFile.read()
    // Not an error: nothing has been saved yet.
    if (!saved) return reply({ ok: false, reason: 'empty' })
    return reply({ ok: true, rev: saved.rev, data: saved.data })
  } catch (err) {
    console.error('[data] could not read the data file', err)
    return reply({ ok: false, reason: 'unreadable' }, 500)
  }
})

app.put('/api/data', async (c) => {
  const reply = (body: DataPutResponse, status: 200 | 400 | 404 | 409 | 500 = 200) => c.json(body, status)
  if (!dataFile) return reply({ ok: false, reason: 'off' }, 404)
  const req = (await c.req.json().catch(() => null)) as DataPutRequest | null
  if (!req || typeof req.rev !== 'number' || !req.data || typeof req.data !== 'object') return reply({ ok: false, reason: 'error' }, 400)
  try {
    const result = await dataFile.write(req.rev, req.data)
    if (!result.ok) return reply({ ok: false, reason: 'conflict', rev: result.rev }, 409)
    return reply({ ok: true, rev: result.rev })
  } catch (err) {
    console.error('[data] could not write the data file', err)
    return reply({ ok: false, reason: 'error' }, 500)
  }
})

// ── Open roles ───────────────────────────────────────────────────────────────
// The cache sits beside the data file; without one it lasts only while the server runs.

const jobs = createJobs(dataFile ? path.join(path.dirname(dataFile.file), 'jobs-cache.json') : null)

app.get('/api/jobs', async (c) => c.json(await jobs.get()))

app.post('/api/jobs/refresh', async (c) => {
  const req = (await c.req.json().catch(() => null)) as { boards?: BoardRef[] } | null
  const boards = (req?.boards ?? []).filter(
    (b) => typeof b?.id === 'string' && ATS.includes(b.ats) && typeof b.board === 'string' && /^[\w. -]+$/.test(b.board),
  )
  if (!boards.length) return c.json(await jobs.get())
  const result = await jobs.refresh(boards)
  const failed = Object.values(result.boards).filter((b) => !b.ok).length
  console.log(`[jobs] read ${boards.length} board(s), ${failed} failed`)
  return c.json(result)
})

// ── Roles from investors' portfolio job boards (research/vc-boards.json) ─────

const vcJobs = createVcJobs(dataFile ? path.join(path.dirname(dataFile.file), 'vc-jobs-cache.json') : null)

app.get('/api/vc', async (c) => c.json(await vcJobs.get()))

app.post('/api/vc/refresh', async (c) => {
  const result = await vcJobs.refresh()
  const summary = Object.entries(result.boards).map(([id, b]) => `${id} ${b.ok ? b.jobs.length : 'failed'}`)
  console.log(`[vc] read ${summary.join(', ')}`)
  return c.json(result)
})

serve({ fetch: app.fetch, port: PORT, hostname: '127.0.0.1' }, () => {
  console.log(`[api] listening on http://127.0.0.1:${PORT}`)
  console.log(`[api] your data is stored in ${dataFile ? dataFile.file : 'the browser (set DATA_FILE in server/.env to use a file)'}`)
})
