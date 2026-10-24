import { hqText, NY_LABEL, US_LABEL } from '../data/labels.ts'
import { sectorName } from '../data/research.ts'
import type { BoardSnapshot, Company, Mine } from '../data/types.ts'
import { cx, today } from '../lib/util.ts'
import { keywordPattern, roleCounts } from '../lib/views.ts'
import { useStore } from '../store.ts'

export interface Row {
  c: Company
  mine: Mine
  snap: BoardSnapshot | undefined
}

export type SortKey = 'name' | 'sector' | 'ny' | 'roles'

const COLUMNS: { key?: SortKey; label: string; className?: string }[] = [
  { key: 'name', label: 'Company' },
  { key: 'sector', label: 'Sector' },
  { label: 'HQ' },
  { label: 'US' },
  { key: 'ny', label: 'New York' },
  { key: 'roles', label: 'Open roles' },
  { label: 'Status' },
  { label: 'Next step' },
]

export function CompanyTable({
  rows,
  sort,
  onSort,
  selectedId,
  onSelect,
}: {
  rows: Row[]
  sort: SortKey
  onSort: (key: SortKey) => void
  selectedId: string | null
  onSelect: (id: string) => void
}) {
  const keywords = useStore((s) => s.roleKeywords)
  const pattern = keywordPattern(keywords)
  return (
    <table className="w-full border-collapse text-sm">
      <thead className="sticky top-0 z-[1] bg-surface-2 text-left text-xs tracking-wide text-muted uppercase">
        <tr>
          {COLUMNS.map((col) => (
            <th key={col.label} className="border-b border-line px-3 py-2 font-medium whitespace-nowrap" aria-sort={col.key && sort === col.key ? 'ascending' : undefined}>
              {col.key ? (
                <button className={cx('uppercase hover:text-ink', sort === col.key && 'text-ink')} onClick={() => onSort(col.key!)}>
                  {col.label}
                  {sort === col.key && ' ↓'}
                </button>
              ) : (
                col.label
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ c, mine, snap }) => (
          <tr
            key={c.id}
            className={cx('cursor-pointer border-b border-line align-top hover:bg-surface-2/60', selectedId === c.id && 'bg-surface-2')}
            onClick={() => onSelect(c.id)}
          >
            <td className="max-w-72 px-3 py-2">
              <button className="text-left font-semibold hover:underline" onClick={() => onSelect(c.id)}>
                {c.name}
              </button>
              {mine.flagged && (
                <span className="ml-1.5 text-[var(--engaged)]" title="Flagged for funding and headcount research">
                  ⚑
                </span>
              )}
              {c.summary?.value && <div className="line-clamp-2 text-xs text-muted">{c.summary.value}</div>}
              {c.depth === 'pending' && <div className="text-xs text-muted">Not yet researched</div>}
            </td>
            <td className="px-3 py-2 text-xs text-muted">{sectorName(c.sector)}</td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{c.hq?.value ? hqText(c.hq.value) : <Dash />}</td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">
              {c.us?.value ? <span title={US_LABEL[c.us.value].long}>{US_LABEL[c.us.value].short}</span> : <Dash />}
            </td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">
              {c.ny?.value ? (
                <span className={cx('chip', c.ny.value === 1 ? 'status-champion' : c.ny.value === 2 ? 'status-introduced' : 'text-muted')} title={NY_LABEL[c.ny.value].long}>
                  {NY_LABEL[c.ny.value].short}
                </span>
              ) : (
                <Dash />
              )}
            </td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">
              <Roles c={c} snap={snap} pattern={pattern} />
            </td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{mine.status ? <span className="chip text-ink">{mine.status}</span> : <Dash />}</td>
            <td className="max-w-56 px-3 py-2 text-xs">{mine.nextStep ? <span className="line-clamp-2">{mine.nextStep}</span> : <Dash />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const Dash = () => <span className="text-muted">—</span>

/**
 * Open roles from the job board: total, how many are in New York or remote, how many are
 * new this week, and how many New York or remote roles match the user's keywords.
 */
function Roles({ c, snap, pattern }: { c: Company; snap: BoardSnapshot | undefined; pattern: RegExp | null }) {
  if (!c.careers) return <Dash />
  if (c.careers.kind === 'none') return <span className="text-muted">No careers page</span>
  if (c.careers.kind === 'page') return <span className="text-muted">Link only</span>
  const counts = roleCounts(snap, today(), pattern)
  if (!counts) return <span className="text-muted">{snap ? 'Board unreadable' : 'Not read yet'}</span>
  return (
    <span>
      <b>{counts.total}</b> open
      {counts.nyOrRemote > 0 && <span className="text-[var(--introduced)]"> · {counts.nyOrRemote} NY/remote</span>}
      {counts.fresh > 0 && <span className="text-[var(--champion)]"> · {counts.fresh} new</span>}
      {counts.forMe > 0 && (
        <span className="text-[var(--engaged)]" title="New York or remote roles whose title matches your keywords">
          {' '}
          · {counts.forMe} for you
        </span>
      )}
    </span>
  )
}
