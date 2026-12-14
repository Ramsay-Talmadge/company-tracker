import { useMemo, useState } from 'react'
import { LEVEL_LABEL } from '../data/labels.ts'
import { AREA, areaLevel } from '../lib/area.ts'
import { cx, formatDate } from '../lib/util.ts'
import { keywordPattern, myRoles, type VcRole } from '../lib/views.ts'
import { useStore } from '../store.ts'
import { TrackButton } from './Applications.tsx'
import type { Row } from './CompanyTable.tsx'

type Where = 'all' | 'local' | 'remote'

const PAGE = 300

/**
 * Roles for the user across the companies in the current view: home area or remote, with a
 * title that matches their keywords. The keywords are theirs to edit and are saved with
 * their other data.
 */
export function RolesList({
  rows,
  untracked,
  onSelect,
  newOnly,
  onNewOnly,
}: {
  rows: Row[]
  /** Portfolio-board roles at companies not in the tracker. */
  untracked: VcRole[]
  onSelect: (id: string) => void
  newOnly: boolean
  onNewOnly: (on: boolean) => void
}) {
  const keywords = useStore((s) => s.roleKeywords)
  const setKeywords = useStore((s) => s.setRoleKeywords)
  const [where, setWhere] = useState<Where>('all')
  const [withUntracked, setWithUntracked] = useState(true)
  // Investor boards can add thousands of roles; draw them in pages so the list stays quick.
  const [limit, setLimit] = useState(PAGE)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const all = useMemo(() => myRoles(rows, keywordPattern(keywords), undefined, withUntracked ? untracked : []), [rows, keywords, untracked, withUntracked])
  const shown = all.filter((r) => (where === 'all' || (where === 'local') === r.local) && (!newOnly || r.fresh))
  const boardsRead = rows.filter((r) => r.snap?.ok).length

  const startEdit = () => {
    setDraft(keywords.join(', '))
    setEditing(true)
  }
  const save = () => {
    setKeywords(
      draft
        .split(',')
        .map((k) => k.trim())
        .filter(Boolean),
    )
    setEditing(false)
  }

  return (
    <section aria-label="Roles for me" className="text-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2">
        <div className="flex gap-1" role="group" aria-label="Where">
          {(
            [
              ['all', `${AREA.short} or remote`],
              ['local', `${AREA.short} only`],
              ['remote', 'Remote only'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={cx('chip', where === id ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')} aria-pressed={where === id} onClick={() => setWhere(id)}>
              {label}
            </button>
          ))}
          <button className={cx('chip', newOnly ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')} aria-pressed={newOnly} onClick={() => onNewOnly(!newOnly)}>
            New this week
          </button>
          {untracked.length > 0 && (
            <button
              className={cx('chip', withUntracked ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}
              aria-pressed={withUntracked}
              title="Roles from investors' portfolio boards at companies that aren't in the tracker"
              onClick={() => setWithUntracked(!withUntracked)}
            >
              Include companies not in tracker
            </button>
          )}
        </div>
        <span className="text-xs text-muted">
          {shown.length} role{shown.length === 1 ? '' : 's'} from {boardsRead} company job board{boardsRead === 1 ? '' : 's'} in this view, plus investor boards
        </span>
        <button className="btn ml-auto py-1 text-xs" onClick={editing ? save : startEdit}>
          {editing ? 'Save keywords' : 'Edit keywords'}
        </button>
      </div>

      {editing ? (
        <div className="border-b border-line px-4 py-3">
          <label className="label" htmlFor="role-keywords">
            Title keywords (comma-separated, whole words, any case)
          </label>
          <textarea
            id="role-keywords"
            className="input min-h-20"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                save()
              }
            }}
          />
        </div>
      ) : (
        <p className="border-b border-line px-4 py-2 text-xs text-muted">Matching titles containing: {keywords.length ? keywords.join(', ') : 'nothing yet. Add keywords to see roles.'}</p>
      )}

      {shown.length === 0 ? (
        <p className="px-4 py-10 text-center text-muted">
          {boardsRead === 0 ? 'No job boards read for the companies in this view yet.' : 'No matching roles in this view. Try another view, such as All US, or change the filters or keywords.'}
        </p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-[1] bg-surface-2 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              {['Role', 'Company', 'Where', 'First seen', `Company in ${AREA.short}`].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2 font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.slice(0, limit).map(({ company: c, companyName, job, via, local, fresh }) => (
              <tr key={`${c?.id ?? companyName}:${via ?? ''}:${job.id}`} className="border-b border-line align-top">
                <td className="px-3 py-2">
                  <a className="font-medium text-accent hover:underline" href={job.url} target="_blank" rel="noreferrer">
                    {job.title}
                  </a>
                  {fresh && <span className="chip status-champion ml-1.5">new</span>}
                  <TrackButton companyId={c?.id} companyName={companyName} title={job.title} url={job.url} />
                  {via && <span className="mt-0.5 block text-xs text-muted">via {via}’s portfolio board</span>}
                </td>
                <td className="px-3 py-2">
                  {c ? (
                    <button className="text-left hover:underline" onClick={() => onSelect(c.id)}>
                      {c.name}
                    </button>
                  ) : (
                    <span>
                      {companyName}
                      <span className="block text-xs text-muted">Not in tracker</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-xs">
                  <span className={cx('chip mr-1', local ? 'status-champion' : 'status-introduced')}>{local ? AREA.short : 'Remote'}</span>
                  <span className="text-muted">{job.location}</span>
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap text-muted">{formatDate(job.firstSeen)}</td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{c && areaLevel(c)?.value ? <span title={LEVEL_LABEL[areaLevel(c)!.value!].long}>{LEVEL_LABEL[areaLevel(c)!.value!].short}</span> : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {shown.length > limit && (
        <div className="px-4 py-3 text-center">
          <button className="btn" onClick={() => setLimit(limit + PAGE)}>
            Show {Math.min(PAGE, shown.length - limit)} more ({shown.length - limit} not shown)
          </button>
        </div>
      )}
    </section>
  )
}
