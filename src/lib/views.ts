import type { Application, BoardSnapshot, Company, Job, Mine } from '../data/types.ts'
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

export function roleCounts(snap: BoardSnapshot | undefined, now = today(), pattern: RegExp | null = null): RoleCounts | null {
  if (!snap?.ok) return null
  const near = snap.jobs.filter(isNyOrRemote)
  return {
    total: snap.jobs.length,
    nyOrRemote: near.length,
    fresh: snap.jobs.filter((j) => isNewRole(j, now)).length,
    freshNyOrRemote: near.filter((j) => isNewRole(j, now)).length,
    forMe: near.filter((j) => matchesMe(j, pattern)).length,
  }
}

export interface MyRole {
  company: Company
  job: Job
  /** In the New York City area (otherwise it is remote). */
  nyc: boolean
  fresh: boolean
}

/**
 * Roles for the user: New York or remote, title matching their keywords, across the
 * given companies. New roles first, then New York before remote.
 */
export function myRoles(rows: { c: Company; snap: BoardSnapshot | undefined }[], pattern: RegExp | null, now = today()): MyRole[] {
  if (!pattern) return []
  const out: MyRole[] = []
  for (const { c, snap } of rows) {
    if (!snap?.ok) continue
    for (const job of snap.jobs) if (isNyOrRemote(job) && matchesMe(job, pattern)) out.push({ company: c, job, nyc: isNycArea(job.location), fresh: isNewRole(job, now) })
  }
  return out.sort(
    (a, b) => Number(b.fresh) - Number(a.fresh) || Number(b.nyc) - Number(a.nyc) || a.company.name.localeCompare(b.company.name) || a.job.title.localeCompare(b.job.title),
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
