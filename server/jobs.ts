// Reads open roles from public job boards. Greenhouse, Lever, Ashby and Workable each
// publish a company's postings as JSON with no account or key, which is what lets the
// tracker keep this part of itself fresh.
import fs from 'node:fs/promises'
import path from 'node:path'
import type { Ats, BoardSnapshot, Job, JobsCache } from '../src/data/types.ts'

export interface BoardRef {
  /** Company id in the tracker. */
  id: string
  ats: Ats
  /** The company's id on the job board. */
  board: string
}

type Raw = Omit<Job, 'firstSeen'> & { postedAt?: string }

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const day = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : typeof v === 'number' ? new Date(v).toISOString().slice(0, 10) : undefined)

// One reader per job-board system: where to fetch, and how to turn its postings into ours.
const READERS: Record<Ats, { url: (board: string) => string; read: (body: any) => Raw[] }> = {
  greenhouse: {
    url: (b) => `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b)}/jobs`,
    read: (body) =>
      (body.jobs ?? []).map((j: any) => ({
        id: String(j.id),
        title: text(j.title),
        location: text(j.location?.name),
        remote: /remote/i.test(text(j.location?.name)),
        url: text(j.absolute_url),
        postedAt: day(j.first_published ?? j.updated_at),
      })),
  },
  lever: {
    url: (b) => `https://api.lever.co/v0/postings/${encodeURIComponent(b)}?mode=json`,
    read: (body) =>
      (Array.isArray(body) ? body : []).map((j: any) => {
        const all: string[] = j.categories?.allLocations ?? []
        const location = all.length ? all.join('; ') : text(j.categories?.location)
        return {
          id: String(j.id),
          title: text(j.text),
          location,
          remote: j.workplaceType === 'remote' || /remote/i.test(location),
          url: text(j.hostedUrl),
          postedAt: day(j.createdAt),
        }
      }),
  },
  ashby: {
    url: (b) => `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b)}`,
    read: (body) =>
      (body.jobs ?? [])
        .filter((j: any) => j.isListed !== false)
        .map((j: any) => {
          const more: string[] = (j.secondaryLocations ?? []).map((s: any) => text(s.location)).filter(Boolean)
          return {
            id: String(j.id),
            title: text(j.title),
            location: [text(j.location), ...more].filter(Boolean).join('; '),
            remote: j.isRemote === true || j.workplaceType === 'Remote',
            url: text(j.jobUrl),
            postedAt: day(j.publishedAt),
          }
        }),
  },
  workable: {
    url: (b) => `https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(b)}`,
    read: (body) =>
      (body.jobs ?? []).map((j: any) => ({
        id: text(j.shortcode) || text(j.url),
        title: text(j.title),
        location: [j.city, j.state, j.country].map(text).filter(Boolean).join(', '),
        remote: j.telecommuting === true,
        url: text(j.url),
        postedAt: day(j.published_on),
      })),
  },
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Fetches one board, trying again after a pause when the board is slow or asks us to
 * slow down. Large boards (thousands of roles) can take tens of seconds.
 */
async function fetchBoard(url: string): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(45_000), headers: { accept: 'application/json' } })
      if (res.ok) return await res.json()
      if (res.status !== 429 && res.status < 500) throw new Error(`The job board answered ${res.status}`)
      if (attempt === 3) throw new Error(`The job board answered ${res.status}`)
    } catch (err) {
      const retryable = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || err.name === 'TypeError')
      if (!retryable || attempt === 3) throw err instanceof Error && err.name === 'TimeoutError' ? new Error('The job board took too long to answer') : err
    }
    await sleep(attempt * 4000)
  }
}

async function readBoard(ref: BoardRef, previous: BoardSnapshot | undefined, now: Date): Promise<BoardSnapshot> {
  const checkedAt = now.toISOString()
  const reader = READERS[ref.ats]
  try {
    const raw = reader.read(await fetchBoard(reader.url(ref.board)))
    // A role keeps the date it was first seen. On the very first read of a board the
    // posting date stands in, so a company's whole board doesn't show up as "new".
    const seen = new Map((previous?.jobs ?? []).map((j) => [j.id, j.firstSeen]))
    const firstRead = !previous?.ok
    const today = checkedAt.slice(0, 10)
    const jobs: Job[] = raw
      .filter((j) => j.id && j.title)
      .map(({ postedAt, ...j }) => ({ ...j, firstSeen: seen.get(j.id) ?? (firstRead ? (postedAt ?? today) : today) }))
    return { checkedAt, ok: true, jobs }
  } catch (err) {
    // Keep the last good list, so a board that is briefly down doesn't blank the company.
    return { checkedAt, ok: false, error: err instanceof Error ? err.message : 'Could not read the job board', jobs: previous?.jobs ?? [] }
  }
}

const CONCURRENCY = 6

export function createJobs(cacheFile: string | null) {
  let cache: JobsCache = { lastRun: null, boards: {} }
  let loaded = false
  let running: Promise<JobsCache> | null = null

  async function load() {
    if (loaded || !cacheFile) return
    loaded = true
    try {
      cache = JSON.parse(await fs.readFile(cacheFile, 'utf8')) as JobsCache
    } catch {
      // no cache yet
    }
  }

  async function get(): Promise<JobsCache> {
    await load()
    return cache
  }

  /** Re-reads the given boards. Calls that arrive while one is running share its result. */
  function refresh(refs: BoardRef[]): Promise<JobsCache> {
    running ??= (async () => {
      try {
        await load()
        const now = new Date()
        const boards: JobsCache['boards'] = {}
        const queue = [...refs]
        await Promise.all(
          Array.from({ length: CONCURRENCY }, async () => {
            for (let ref = queue.shift(); ref; ref = queue.shift()) boards[ref.id] = await readBoard(ref, cache.boards[ref.id], now)
          }),
        )
        // Only companies still on the list are kept.
        cache = { lastRun: now.toISOString(), boards }
        if (cacheFile) {
          await fs.mkdir(path.dirname(cacheFile), { recursive: true })
          await fs.writeFile(cacheFile, JSON.stringify(cache), 'utf8')
        }
        return cache
      } finally {
        running = null
      }
    })()
    return running
  }

  return { get, refresh }
}
