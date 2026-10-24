import { useMemo, useState } from 'react'
import type { BoardSnapshot, Company } from '../data/types.ts'
import { daysSince, today } from '../lib/util.ts'
import { isUs, keywordPattern, myRoles } from '../lib/views.ts'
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
 * Says how many roles for the user (their keywords, New York or remote, at US companies)
 * were first seen in the last week, after the weekly refresh or any other read. Dismissing
 * hides it until next week; this is remembered per browser only.
 */
export function NewRolesBanner({ rows, onShow }: { rows: { c: Company; snap: BoardSnapshot | undefined }[]; onShow: () => void }) {
  const keywords = useStore((s) => s.roleKeywords)
  const now = today()
  const week = weekOf(now)
  const [dismissed, setDismissed] = useState(readDismissed)
  const fresh = useMemo(() => myRoles(rows.filter((r) => isUs(r.c)), keywordPattern(keywords), now).filter((r) => r.fresh), [rows, keywords, now])

  if (!fresh.length || dismissed === week) return null
  const companies = new Set(fresh.map((r) => r.company.id)).size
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
        <b>
          {fresh.length} new role{fresh.length === 1 ? '' : 's'} for you this week
        </b>{' '}
        <span className="text-muted">
          at {companies} compan{companies === 1 ? 'y' : 'ies'}, NYC or remote{latest && daysSince(latest, now) === 0 ? ', some first seen today' : ''}
        </span>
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
