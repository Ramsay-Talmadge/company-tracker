import { AREA, areaLevel } from '../lib/area.ts'
import { hqText, LEVEL_LABEL, US_LABEL } from '../data/labels.ts'
import { sectorName } from '../data/research.ts'
import type { BoardSnapshot, Company, Mine } from '../data/types.ts'
import { cx, today } from '../lib/util.ts'
import { keywordPattern, matchesMe, roleCounts, type VcRole } from '../lib/views.ts'
import { useStore } from '../store.ts'

export interface Row {
  c: Company
  mine: Mine
  snap: BoardSnapshot | undefined
  /** Roles at this company found on investors' portfolio boards. */
  vc?: VcRole[]
}

export type SortKey = 'name' | 'sector' | 'level' | 'roles'

const COLUMNS: { key?: SortKey; label: string; className?: string }[] = [
  { key: 'name', label: 'Company' },
  { key: 'sector', label: 'Sector' },
  { label: 'HQ' },
  { label: 'US' },
  { key: 'level', label: AREA.short },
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
        {rows.map(({ c, mine, snap, vc }) => {
          const level = areaLevel(c)?.value
          return (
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
              {level ? (
                <span className={cx('chip', level === 1 ? 'status-champion' : level === 2 ? 'status-introduced' : 'text-muted')} title={LEVEL_LABEL[level].long}>
                  {LEVEL_LABEL[level].short}
                </span>
              ) : (
                <Dash />
              )}
            </td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">
              <Roles c={c} snap={snap} vc={vc} pattern={pattern} />
            </td>
            <td className="px-3 py-2 text-xs whitespace-nowrap">{mine.status ? <span className="chip text-ink">{mine.status}</span> : <Dash />}</td>
            <td className="max-w-56 px-3 py-2 text-xs">{mine.nextStep ? <span className="line-clamp-2">{mine.nextStep}</span> : <Dash />}</td>
          </tr>
          )
        })}
      </tbody>
    </table>
  )
}

const Dash = () => <span className="text-muted">—</span>

/**
 * Open roles from the job board: total, how many are in the home area or remote, how many are
 * new this week, and how many home-area or remote roles match the user's keywords.
 */
function Roles({ c, snap, vc, pattern }: { c: Company; snap: BoardSnapshot | undefined; vc?: VcRole[]; pattern: RegExp | null }) {
  const fromVc = vc?.length ? (
    <span className="text-[var(--introduced)]" title={`${AREA.short} or remote roles listed on ${[...new Set(vc.map((j) => j.via))].join(' and ')}'s portfolio board`}>
      {vc.length} via investor board{vc.length === 1 ? '' : 's'}
      {vc.some((j) => matchesMe(j, pattern)) && <span className="text-[var(--engaged)]"> · {vc.filter((j) => matchesMe(j, pattern)).length} for you</span>}
    </span>
  ) : null
  if (!c.careers || c.careers.kind !== 'ats') {
    if (fromVc) return fromVc
    if (!c.careers) return <Dash />
    return <span className="text-muted">{c.careers.kind === 'none' ? 'No careers page' : 'Link only'}</span>
  }
  const counts = roleCounts(snap, today(), pattern, vc)
  if (!counts) return <span className="text-muted">{snap ? 'Board unreadable' : 'Not read yet'}</span>
  return (
    <span>
      <b>{counts.total}</b> open
      {counts.localOrRemote > 0 && <span className="text-[var(--introduced)]"> · {counts.localOrRemote} {AREA.short}/remote</span>}
      {counts.fresh > 0 && <span className="text-[var(--champion)]"> · {counts.fresh} new</span>}
      {counts.forMe > 0 && (
        <span className="text-[var(--engaged)]" title={`${AREA.short} or remote roles whose title matches your keywords`}>
          {' '}
          · {counts.forMe} for you
        </span>
      )}
    </span>
  )
}
