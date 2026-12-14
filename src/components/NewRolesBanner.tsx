import { AREA } from '../lib/area.ts'
import { useMemo, useState } from 'react'
import type { BoardSnapshot, Company } from '../data/types.ts'
import { daysSince, today } from '../lib/util.ts'
import { isUs, keywordPattern, myRoles, type VcRole } from '../lib/views.ts'
import { useStore } from '../store.ts'

const KEY = 'company-tracker:new-roles-dismissed'

/** The Monday of the week `iso` falls in, so a dismissal lasts until the next week starts. */
function weekOf(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return d.toISOString().slice(0, 10)
}

function readDismissed(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}

/**
 * Says how many roles for the user (their keywords, home area or remote, at US companies)
 * were first seen in the last week, after the weekly refresh or any other read. Dismissing
 * hides it until next week; this is remembered per browser only.
 */
export function NewRolesBanner({
  rows,
  untracked = [],
  onShow,
}: {
  rows: { c: Company; snap: BoardSnapshot | undefined; vc?: VcRole[] }[]
  /** Portfolio-board roles at companies not in the tracker; counted too. */
  untracked?: VcRole[]
  onShow: () => void
}) {
  const keywords = useStore((s) => s.roleKeywords)
  const now = today()
  const week = weekOf(now)
  const [dismissed, setDismissed] = useState(readDismissed)
  const fresh = useMemo(
    () =>
      myRoles(
        rows.filter((r) => isUs(r.c)),
        keywordPattern(keywords),
        now,
        untracked,
      ).filter((r) => r.fresh),
    [rows, untracked, keywords, now],
  )

  if (!fresh.length || dismissed === week) return null
  // The headline counts companies in the tracker; investor boards add many roles elsewhere.
  const inside = fresh.filter((r) => r.company)
  const outside = fresh.length - inside.length
  const companies = new Set(inside.map((r) => r.companyName)).size
  const latest = fresh.reduce((d, r) => (r.job.firstSeen > d ? r.job.firstSeen : d), '')
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, week)
    } catch {
      // Storage unavailable: it just shows again next time.
    }
    setDismissed(week)
  }

  return (
    <div role="status" aria-label="New roles for you" className="flex flex-wrap items-center gap-3 border-b border-line bg-surface-2 px-4 py-1.5 text-sm">
      <span>
        {inside.length > 0 ? (
          <>
            <b>
              {inside.length} new role{inside.length === 1 ? '' : 's'} for you this week
            </b>{' '}
            <span className="text-muted">
              at {companies} compan{companies === 1 ? 'y' : 'ies'} in your tracker, {AREA.short} or remote
              {latest && daysSince(latest, now) === 0 ? ', some first seen today' : ''}
              {outside > 0 && `. Plus ${outside} at other portfolio companies on investor boards.`}
            </span>
          </>
        ) : (
          <b>
            {outside} new role{outside === 1 ? '' : 's'} for you at portfolio companies not in your tracker
          </b>
        )}
      </span>
      <button className="btn py-0.5 text-xs" onClick={onShow}>
        Show them
      </button>
      <button className="ml-auto text-xs text-muted hover:text-ink hover:underline" onClick={dismiss}>
        Hide until next week
      </button>
    </div>
  )
}
