// Reads open roles from investors' portfolio job boards (research/vc-boards.json). These
// list roles at every portfolio company, including ones whose own job system the tracker
// can't read, and ones not in the tracker at all. Only home-area (home-area.json) and
// US-remote roles are kept, which keeps the cache small (the boards list thousands of roles).
//   getro:    jobs.<investor>.com boards. The page names a collection id; jobs come from
//             Getro's public search feed.
//   consider: portfoliojobs.<investor>.com boards. The page sets a session cookie and a
//             token that the board's own search feed expects, as it does in a browser.
import fs from 'node:fs/promises'
import path from 'node:path'
import type { VcBoard, VcCache, VcJob, VcSnapshot } from '../src/data/types.ts'
import { AREA } from '../src/lib/area.ts'
import { isLocalOrRemote } from '../src/lib/views.ts'

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const text = (v: unknown) => (typeof v === 'string' ? v : '')
const day = (v: unknown) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : typeof v === 'number' ? new Date(v < 1e12 ? v * 1000 : v).toISOString().slice(0, 10) : undefined

type Raw = Omit<VcJob, 'firstSeen'> & { postedAt?: string }

/** fetch with a timeout, trying again after a pause on 429, 5xx or a timeout. */
async function request(url: string, init: RequestInit = {}): Promise<Response> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(45_000), headers: { 'user-agent': UA, ...(init.headers ?? {}) } })
      if (res.ok) return res
      if ((res.status !== 429 && res.status < 500) || attempt === 3) throw new Error(`The job board answered ${res.status}`)
    } catch (err) {
      const retryable = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'TypeError')
      if (!retryable || attempt === 3) throw err
    }
    await sleep(attempt * 4000)
  }
}

async function readGetro(board: VcBoard): Promise<Raw[]> {
  const html = await (await request(board.url)).text()
  const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
  const collection = next && JSON.parse(next[1]).props?.pageProps?.network?.id
  if (!collection) throw new Error('No board data found on the page')
  const origin = new URL(board.url).origin
  const out: Raw[] = []
  let count = Infinity
  for (let page = 0, seen = 0; seen < count && page < 400; page++) {
    const res = await request(`https://api.getro.com/api/v2/collections/${collection}/search/jobs`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', origin, referer: origin + '/' },
      body: JSON.stringify({ hitsPerPage: 100, page, filters: '', query: '' }),
    })
    const { results } = (await res.json()) as { results: { count: number; jobs: any[] } }
    count = results.count
    if (!results.jobs?.length) break
    seen += results.jobs.length
    for (const j of results.jobs)
      out.push({
        id: String(j.id),
        title: text(j.title),
        location: (j.locations ?? []).map(text).filter(Boolean).join('; '),
        remote: j.work_mode === 'remote',
        url: text(j.url),
        companyName: text(j.organization?.name),
        postedAt: day(j.created_at),
      })
    await sleep(200)
  }
  return out
}

async function readConsider(board: VcBoard): Promise<Raw[]> {
  const page = await request(board.url)
  const html = await page.text()
  const cookie = page.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
  const token = html.match(/"csrfToken":"([^"]+)"/)?.[1]
  const boardRef = html.match(/"board":\{"id":"([^"]+)","isParent":(true|false)/)
  if (!token || !boardRef) throw new Error('No board data found on the page')
  const origin = new URL(board.url).origin
  const byId = new Map<string, Raw>()
  // Two passes keep this to the roles that matter: the home area, and remote.
  const local = AREA.considerLocations.length ? [{ locations: AREA.considerLocations }] : []
  for (const query of [...local, { remoteOnly: true }]) {
    let sequence: string | undefined
    for (let n = 0; n < 150; n++) {
      const res = await request(`${origin}/api-boards/search-jobs`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf-token': token, cookie, origin, referer: board.url },
        body: JSON.stringify({ meta: { size: 100, ...(sequence ? { sequence } : {}) }, board: { id: boardRef[1], isParent: boardRef[2] === 'true' }, query, grouped: false }),
      })
      const body = (await res.json()) as { jobs?: any[]; meta?: { sequence?: string } }
      const jobs = body.jobs ?? []
      for (const j of jobs) {
        const id = text(j.jobId) || text(j.url)
        if (!id || byId.has(id)) continue
        byId.set(id, {
          id,
          title: text(j.title),
          location: (j.locations ?? []).map(text).filter(Boolean).join('; '),
          remote: j.remote === true,
          url: text(j.url) || text(j.applyUrl),
          companyName: text(j.companyName),
          companyDomain: text(j.companyDomain) || undefined,
          postedAt: day(j.timeStamp),
        })
      }
      if (jobs.length < 100 || !body.meta?.sequence) break
      sequence = body.meta.sequence
      await sleep(200)
    }
  }
  return [...byId.values()]
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, '&')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim()

/** "today", "1 day ago", "3 weeks ago" -> a date, so a board's first read can use it. */
function agoToDate(s: string): string | undefined {
  const m = s.match(/(\d+)\s+(day|week|month)s?\s+ago/i)
  const days = /today/i.test(s) ? 0 : m ? Number(m[1]) * { day: 1, week: 7, month: 30 }[m[2].toLowerCase() as 'day'] : undefined
  return days === undefined ? undefined : new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * Greylock's portfolio jobs page has no feed: it is plain HTML. Outside a browser it serves
 * only its first (newest) 60 roles whatever ?page= says, so this keeps up with new postings
 * through the daily re-read but doesn't hold Greylock's whole backlog. Each
 * card has a job link, title, company, a line of details (location, "Remote", salary, age)
 * and the apply link on the company's own job board.
 */
async function readGreylockHtml(board: VcBoard): Promise<Raw[]> {
  const card = /\?job=([0-9a-f]+)">([^<]+)<\/a><span[^>]*>([^<]+)<\/span><div[^>]*>([\s\S]*?)<\/div><\/div><a href="([^"]+)"/g
  const byId = new Map<string, Raw>()
  for (let page = 1; page <= 60; page++) {
    const html = await (await request(page === 1 ? board.url : `${board.url}?page=${page}`)).text()
    const before = byId.size
    for (const [, id, title, company, details, apply] of html.matchAll(card)) {
      const parts = [...details.matchAll(/<span class="flex items-start gap-3">(?:<span[^>]*><\/span>)?([^<]*)<\/span>/g)].map((m) => decode(m[1])).filter(Boolean)
      const remote = parts.some((p) => /^remote$/i.test(p))
      byId.set(id, {
        id,
        title: decode(title),
        // The first detail is the location; the rest are workplace, salary, team and age.
        location: (parts[0] ?? '') + (remote ? '; Remote' : ''),
        remote,
        url: decode(apply).replace(/[?&]utm_source=jobs\.greylock\.com$/, ''),
        companyName: decode(company),
        postedAt: agoToDate(parts.find((p) => /ago$|^today$/i.test(p)) ?? ''),
      })
    }
    if (byId.size === before) break
    await sleep(300)
  }
  if (!byId.size) throw new Error('No jobs found on the page; its layout may have changed')
  return [...byId.values()]
}

const READERS: Record<VcBoard['kind'], (b: VcBoard) => Promise<Raw[]>> = { getro: readGetro, consider: readConsider, 'greylock-html': readGreylockHtml }

async function readBoard(board: VcBoard, previous: VcSnapshot | undefined, now: Date): Promise<VcSnapshot> {
  const checkedAt = now.toISOString()
  try {
    const raw = await READERS[board.kind](board)
    // Same rule as company boards: a role keeps the date first seen; on a board's first read
    // the posting date stands in, so the whole board doesn't show up as new.
    const seen = new Map((previous?.jobs ?? []).map((j) => [j.id, j.firstSeen]))
    const firstRead = !previous?.ok
    const today = checkedAt.slice(0, 10)
    const jobs: VcJob[] = raw
      .filter((j) => j.id && j.title && j.companyName && isLocalOrRemote({ ...j, firstSeen: today }))
      .map(({ postedAt, ...j }) => ({ ...j, firstSeen: seen.get(j.id) ?? (firstRead ? (postedAt ?? today) : today) }))
    return { checkedAt, ok: true, jobs }
  } catch (err) {
    return { checkedAt, ok: false, error: err instanceof Error ? err.message : 'Could not read the board', jobs: previous?.jobs ?? [] }
  }
}

export async function loadVcBoards(file = 'research/vc-boards.json'): Promise<VcBoard[]> {
  return JSON.parse(await fs.readFile(file, 'utf8')) as VcBoard[]
}

export function createVcJobs(cacheFile: string | null) {
  let cache: VcCache = { lastRun: null, boards: {} }
  let loaded = false
  let running: Promise<VcCache> | null = null

  async function load() {
    if (loaded || !cacheFile) return
    loaded = true
    try {
      const saved = JSON.parse(await fs.readFile(cacheFile, 'utf8')) as VcCache
      // Roles kept for another home area don't count; the app reads the boards again.
      if ((saved.area ?? 'nyc') === AREA.id) cache = saved
    } catch {
      // no cache yet
    }
  }

  async function get(): Promise<VcCache> {
    await load()
    return cache
  }

  /** Re-reads every board in research/vc-boards.json (or just `only`), one at a time (they are large). */
  function refresh(only?: VcBoard[]): Promise<VcCache> {
    running ??= (async () => {
      try {
        await load()
        const now = new Date()
        const boards: VcCache['boards'] = {}
        for (const b of only ?? (await loadVcBoards())) boards[b.id] = await readBoard(b, cache.boards[b.id], now)
        cache = { lastRun: now.toISOString(), area: AREA.id, boards }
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
