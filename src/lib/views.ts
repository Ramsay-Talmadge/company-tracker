import type { BoardSnapshot, Company, Job, Mine } from '../data/types.ts'
import { daysSince, today } from './util.ts'

// The saved views and the "needs attention" rules. Pure functions, shared with the tests.

export const BLANK_MINE: Mine = { status: '', rolesThatFit: '', warmConnections: '', nextStep: '', notes: '', flagged: false }

export const isUs = (c: Company) => c.us?.value === 'us-hq' || c.us?.value === 'us-entity'
export const isNyTarget = (c: Company) => isUs(c) && (c.ny?.value === 1 || c.ny?.value === 2)

export type ViewId = 'nyc' | 'us' | 'pipeline' | 'flagged' | 'attention' | 'no-us' | 'pending' | 'all'

export const VIEWS: { id: ViewId; label: string; hint: string }[] = [
  { id: 'nyc', label: 'NYC targets', hint: 'US entity and a New York presence of level 1 or 2' },
  { id: 'us', label: 'All US', hint: 'Headquartered in the US, or foreign with a US entity or office' },
  { id: 'pipeline', label: 'My pipeline', hint: 'Companies you have given a status' },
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

/** Roles in the New York City area or remote, judged from the location text the job board gives. */
export const isNyOrRemote = (j: Job) => j.remote || /\bremote\b/i.test(j.location) || isNycArea(j.location)

export const NEW_ROLE_DAYS = 7
export const isNewRole = (j: Job, now = today()) => daysSince(j.firstSeen, now) <= NEW_ROLE_DAYS

export interface RoleCounts {
  total: number
  nyOrRemote: number
  fresh: number
  freshNyOrRemote: number
}

export function roleCounts(snap: BoardSnapshot | undefined, now = today()): RoleCounts | null {
  if (!snap?.ok) return null
  const near = snap.jobs.filter(isNyOrRemote)
  return {
    total: snap.jobs.length,
    nyOrRemote: near.length,
    fresh: snap.jobs.filter((j) => isNewRole(j, now)).length,
    freshNyOrRemote: near.filter((j) => isNewRole(j, now)).length,
  }
}

/** Statuses that mean an application is out and waiting on the company. */
const WAITING = ['applied', 'screen', 'interviewing']
export const STALLED_DAYS = 14
export const STALE_LINK_DAYS = 30

/** Why a company needs a look. Empty when it doesn't. */
export function attention(c: Company, mine: Mine, snap: BoardSnapshot | undefined, now = today()): string[] {
  const out: string[] = []
  if (mine.nextStep.trim()) out.push(`Next step: ${mine.nextStep.trim()}`)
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

export function inView(view: ViewId, c: Company, mine: Mine, snap: BoardSnapshot | undefined, now = today()): boolean {
  switch (view) {
    case 'nyc':
      return isNyTarget(c)
    case 'us':
      return isUs(c)
    case 'pipeline':
      return !!mine.status
    case 'flagged':
      return mine.flagged
    case 'attention':
      return attention(c, mine, snap, now).length > 0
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
