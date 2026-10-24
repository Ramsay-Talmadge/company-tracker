import type { Application, BoardSnapshot, Company, Job, Mine, VcBoard, VcCache, VcJob } from '../data/types.ts'
import { daysSince, today } from './util.ts'

// The saved views and the "needs attention" rules. Pure functions, shared with the tests.

export const BLANK_MINE: Mine = { status: '', rolesThatFit: '', warmConnections: '', nextStep: '', notes: '', flagged: false }

export const isUs = (c: Company) => c.us?.value === 'us-hq' || c.us?.value === 'us-entity'
export const isNyTarget = (c: Company) => isUs(c) && (c.ny?.value === 1 || c.ny?.value === 2)

export type ViewId = 'nyc' | 'us' | 'pipeline' | 'flagged' | 'attention' | 'no-us' | 'pending' | 'all'

export const VIEWS: { id: ViewId; label: string; hint: string }[] = [
  { id: 'nyc', label: 'NYC targets', hint: 'US entity and a New York presence of level 1 or 2' },
  { id: 'us', label: 'All US', hint: 'Headquartered in the US, or foreign with a US entity or office' },
  { id: 'pipeline', label: 'My pipeline', hint: 'Companies you have given a status or applied to' },
  { id: 'flagged', label: 'Flagged', hint: 'Companies you flagged for funding and headcount research' },
  { id: 'attention', label: 'Needs attention', hint: 'Next steps, stalled applications, new roles, stale links' },
  { id: 'no-us', label: 'No US footprint', hint: 'Foreign companies with no US entity found; kept as stubs' },
  { id: 'pending', label: 'Not yet researched', hint: 'On the list but not looked at yet' },
  { id: 'all', label: 'Everything', hint: 'Every company on the list' },
]

const NYC_PLACES =
  /\bnyc\b|\bnew york city\b|\bbrooklyn\b|\bmanhattan\b|\bqueens\b|\bbronx\b|\bstaten island\b|\blong island\b|\bjersey city\b|\bhoboken\b|\bnewark\b|\bhackensack\b|\bwhite plains\b|\byonkers\b|\bstamford\b/i

/**
 * Whether a job-board location is in the New York City area. "New York" counts when it
 * names the city ("New York", "New York, NY"), not when it only names the state
 * ("Rome, NY", "Syracuse, New York"), since upstate is outside the area.
 */
export function isNycArea(location: string): boolean {
  return location.split(/;|\||\bor\b|\//i).some((part) => NYC_PLACES.test(part) || /^\s*(?:hybrid|onsite|on-site|remote)?[\s\-–:(]*new york\b/i.test(part))
}

const FOREIGN =
  /\b(?:canada|toronto|montreal|vancouver|mexico|uruguay|brazil|uk|united kingdom|england|london|bristol|oxford|scotland|ireland|dublin|europe|emea|apac|germany|munich|berlin|frankfurt|hamburg|france|paris|grenoble|netherlands|delft|amsterdam|belgium|denmark|copenhagen|sweden|stockholm|norway|oslo|finland|espoo|helsinki|tampere|poland|warsaw|krak[oó]w|spain|valencia|madrid|italy|turin|rome, italy|switzerland|zurich|austria|vienna|ukraine|kyiv|lviv|israel|tel aviv|india|bengaluru|bangalore|hyderabad|singapore|japan|tokyo|korea|seoul|taiwan|taipei|china|shanghai|australia|sydney|melbourne|adelaide|new zealand|uae|dubai|saudi|riyadh)\b/i
const US_WORDS = /\b(?:us|usa|u\.s\.?|united states|america)\b/i
const US_STATES =
  /,\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b/

/** A location that names only places outside the US, so a remote role there isn't open to US-based people. */
export const isAbroadOnly = (location: string) => FOREIGN.test(location) && !US_WORDS.test(location) && !US_STATES.test(location)

/**
 * Roles in the New York City area, or remote from the US, judged from the location text the
 * job board gives. Remote roles placed only abroad (e.g. "Remote, Tokyo") don't count.
 */
export const isNyOrRemote = (j: Job) => isNycArea(j.location) || ((j.remote || /\bremote\b/i.test(j.location)) && !isAbroadOnly(j.location))

export const NEW_ROLE_DAYS = 7
export const isNewRole = (j: Job, now = today()) => daysSince(j.firstSeen, now) <= NEW_ROLE_DAYS

/** Title words for the kinds of role the user is after. They can edit the list in the app. */
export const DEFAULT_ROLE_KEYWORDS = [
  'business development',
  'BD',
  'capture',
  'growth',
  'partnerships',
  'government relations',
  'government affairs',
  'strategy',
  'strategic',
  'operations',
  'BizOps',
  'chief of staff',
  'program manager',
  'product manager',
  'product operations',
  'account executive',
  'account manager',
  'sales',
  'customer success',
]

/** One pattern for a keyword list: whole words, any case. Null when the list is empty. */
export function keywordPattern(keywords: string[]): RegExp | null {
  const words = keywords.map((k) => k.trim()).filter(Boolean)
  if (!words.length) return null
  return new RegExp(`\\b(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'i')
}

/** A role whose title matches the user's keywords. */
export const matchesMe = (j: Job, pattern: RegExp | null) => !!pattern && pattern.test(j.title)

export interface RoleCounts {
  total: number
  nyOrRemote: number
  fresh: number
  freshNyOrRemote: number
  /** New York or remote roles whose title matches the user's keywords. */
  forMe: number
}

/** `vc`: roles for this company found on investors' portfolio boards (already New York or remote). */
export function roleCounts(snap: BoardSnapshot | undefined, now = today(), pattern: RegExp | null = null, vc: VcRole[] = []): RoleCounts | null {
  if (!snap?.ok) return vc.length ? { total: 0, nyOrRemote: 0, fresh: 0, freshNyOrRemote: 0, forMe: vc.filter((j) => matchesMe(j, pattern)).length } : null
  const near = snap.jobs.filter(isNyOrRemote)
  return {
    total: snap.jobs.length,
    nyOrRemote: near.length,
    fresh: snap.jobs.filter((j) => isNewRole(j, now)).length,
    freshNyOrRemote: near.filter((j) => isNewRole(j, now)).length,
    forMe: near.filter((j) => matchesMe(j, pattern)).length + vc.filter((j) => matchesMe(j, pattern)).length,
  }
}

// ── Roles from investors' portfolio boards ──

/** A portfolio-board role, with the board it came from. */
export type VcRole = VcJob & { via: string }

const domainOf = (url: string | undefined) => {
  if (!url) return ''
  try {
    return new URL(url.includes('//') ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase()
  } catch {
    return ''
  }
}
const nameKey = (s: string) =>
  s
    .toLowerCase()
    .replace(/[,.]?\s+(inc|llc|corp|corporation|co|ltd|technologies|technology|labs)\.?$/g, '')
    .replace(/[^a-z0-9]/g, '')
const titleKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const stem = (domain: string) => domain.split('.')[0].replace(/[^a-z0-9]/g, '')
const unrelatedDomains = (a: string, b: string) => a !== b && !stem(a).includes(stem(b)) && !stem(b).includes(stem(a))

/** "ats:board" for a posting on a public job board, e.g. "ashby:rain"; '' otherwise. */
export function boardOf(url: string): string {
  for (const [ats, re] of [
    ['greenhouse', /^https?:\/\/(?:job-boards|boards)(?:\.eu)?\.greenhouse\.io\/([^/?#]+)/i],
    ['lever', /^https?:\/\/jobs\.lever\.co\/([^/?#]+)/i],
    ['ashby', /^https?:\/\/jobs\.ashbyhq\.com\/([^/?#]+)/i],
    ['workable', /^https?:\/\/apply\.workable\.com\/([^/?#]+)/i],
  ] as const) {
    const b = url.match(re)?.[1]
    if (b) return `${ats}:${decodeURIComponent(b).toLowerCase()}`
  }
  return ''
}

/** Whether a portfolio-board posting can't be this company's: a known look-alike board, or the company's own board on that system has another id. */
function otherCompanysBoard(c: Company, url: string): boolean {
  const b = boardOf(url)
  if (!b) return false
  if (c.careers?.notBoards?.some((n) => n.toLowerCase() === b)) return true
  const own = c.careers?.kind === 'ats' && c.careers.ats && c.careers.board ? `${c.careers.ats}:${c.careers.board.toLowerCase()}` : ''
  return !!own && own.split(':')[0] === b.split(':')[0] && own !== b
}

/**
 * Splits portfolio-board roles into those at tracked companies (matched by web domain,
 * then by name) and the rest. A role a tracked company's own job board already lists is
 * dropped, as is the same role listed by two investors.
 */
export function matchVcRoles(rows: { c: Company; snap: BoardSnapshot | undefined }[], cache: VcCache, boards: VcBoard[]) {
  const byDomain = new Map<string, Company>()
  const byName = new Map<string, Company>()
  for (const { c } of rows) {
    const d = domainOf(c.website)
    if (d) byDomain.set(d, c)
    byName.set(nameKey(c.name), c)
  }
  const own = new Map(rows.map(({ c, snap }) => [c.id, new Set((snap?.ok ? snap.jobs : []).map((j) => titleKey(j.title)))]))
  const seen = new Set<string>()
  const byCompany: Record<string, VcRole[]> = {}
  const untracked: VcRole[] = []
  for (const b of boards) {
    for (const j of cache.boards[b.id]?.jobs ?? []) {
      // A name match doesn't count when both sides have a web domain and the domains are
      // unrelated (flyzipline.com and zipline.com are related). Look-alikes that share a name
      // and a related domain are caught by careers.notBoards below.
      const jd = domainOf(j.companyDomain)
      const named = byName.get(nameKey(j.companyName))
      const matched = byDomain.get(jd) ?? (named && !(jd && domainOf(named.website) && unrelatedDomains(domainOf(named.website), jd)) ? named : undefined)
      const c = matched && !otherCompanysBoard(matched, j.url) ? matched : undefined
      const key = `${c?.id ?? nameKey(j.companyName)}|${titleKey(j.title)}|${j.location}`
      if (seen.has(key) || (c && own.get(c.id)?.has(titleKey(j.title)))) continue
      seen.add(key)
      const role = { ...j, via: b.name }
      if (c) (byCompany[c.id] ??= []).push(role)
      else untracked.push(role)
    }
  }
  return { byCompany, untracked }
}

export interface MyRole {
  /** Null for a company not in the tracker (found on a portfolio board). */
  company: Company | null
  companyName: string
  job: Job
  /** The investor board it came from; unset for the company's own job board. */
  via?: string
  /** In the New York City area (otherwise it is remote). */
  nyc: boolean
  fresh: boolean
}

/**
 * Roles for the user: New York or remote, title matching their keywords, across the given
 * companies (their own boards plus portfolio-board roles matched to them), and optionally
 * portfolio-board roles at companies not in the tracker. New first, then New York first.
 */
export function myRoles(
  rows: { c: Company; snap: BoardSnapshot | undefined; vc?: VcRole[] }[],
  pattern: RegExp | null,
  now = today(),
  untracked: VcRole[] = [],
): MyRole[] {
  if (!pattern) return []
  const out: MyRole[] = []
  const add = (company: Company | null, companyName: string, job: Job, via?: string) =>
    out.push({ company, companyName, job, via, nyc: isNycArea(job.location), fresh: isNewRole(job, now) })
  for (const { c, snap, vc } of rows) {
    if (snap?.ok) for (const job of snap.jobs) if (isNyOrRemote(job) && matchesMe(job, pattern)) add(c, c.name, job)
    for (const job of vc ?? []) if (matchesMe(job, pattern)) add(c, c.name, job, job.via)
  }
  for (const job of untracked) if (matchesMe(job, pattern)) add(null, job.companyName, job, job.via)
  // Tracked companies first (portfolio boards list thousands of roles elsewhere), then new, then New York.
  return out.sort(
    (a, b) =>
      Number(!!b.company) - Number(!!a.company) ||
      Number(b.fresh) - Number(a.fresh) ||
      Number(b.nyc) - Number(a.nyc) ||
      a.companyName.localeCompare(b.companyName) ||
      a.job.title.localeCompare(b.job.title),
  )
}

/** Statuses that mean an application is out and waiting on the company. */
const WAITING = ['applied', 'screen', 'interviewing']
export const STALLED_DAYS = 14
export const STALE_LINK_DAYS = 30

/** Applications still waiting on the company whose stage hasn't moved in STALLED_DAYS or more. */
export function stalledApplications(apps: Application[], now = today()): Application[] {
  return apps.filter((a) => WAITING.includes(a.stage.toLowerCase()) && daysSince(a.stageChangedOn, now) >= STALLED_DAYS)
}

/** Why a company needs a look. Empty when it doesn't. `apps` are the user's applications to this company. */
export function attention(c: Company, mine: Mine, snap: BoardSnapshot | undefined, now = today(), apps: Application[] = []): string[] {
  const out: string[] = []
  if (mine.nextStep.trim()) out.push(`Next step: ${mine.nextStep.trim()}`)
  for (const a of stalledApplications(apps, now)) out.push(`${a.title}: ${a.stage} ${daysSince(a.stageChangedOn, now)} days ago with no update`)
  const tracked = !!mine.status || mine.flagged
  if (!tracked) return out
  if (WAITING.includes(mine.status.toLowerCase()) && mine.statusChangedOn) {
    const days = daysSince(mine.statusChangedOn, now)
    if (days >= STALLED_DAYS) out.push(`${mine.status} ${days} days ago with no update`)
  }
  const counts = roleCounts(snap, now)
  if (counts?.freshNyOrRemote) out.push(`${counts.freshNyOrRemote} new New York or remote role${counts.freshNyOrRemote === 1 ? '' : 's'}`)
  if (c.careers && c.careers.kind !== 'ats' && daysSince(c.careers.checkedOn, now) >= STALE_LINK_DAYS) {
    out.push(`Careers link last checked ${daysSince(c.careers.checkedOn, now)} days ago`)
  }
  return out
}

export function inView(view: ViewId, c: Company, mine: Mine, snap: BoardSnapshot | undefined, now = today(), apps: Application[] = []): boolean {
  switch (view) {
    case 'nyc':
      return isNyTarget(c)
    case 'us':
      return isUs(c)
    case 'pipeline':
      return !!mine.status || apps.length > 0
    case 'flagged':
      return mine.flagged
    case 'attention':
      return attention(c, mine, snap, now, apps).length > 0
    case 'no-us':
      return c.us?.value === 'none-found'
    case 'pending':
      return c.depth === 'pending'
    case 'all':
      return true
  }
}

/** Researched facts on a company that are marked unverified. */
export function unverifiedFields(c: Company): string[] {
  const out: string[] = []
  const facts = { summary: c.summary, HQ: c.hq, 'US presence': c.us, 'New York level': c.ny, funding: c.funding, headcount: c.headcount }
  for (const [label, fact] of Object.entries(facts)) if (fact?.unverified) out.push(label)
  if (c.careers?.unverified) out.push('careers link')
  return out
}
