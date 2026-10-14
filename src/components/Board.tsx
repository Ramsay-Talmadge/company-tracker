import { sectorName } from '../data/research.ts'
import { useStore } from '../store.ts'
import type { Row } from './CompanyTable.tsx'

/** Companies you have given a status, one column per status, in your status order. */
export function Board({ rows, onSelect }: { rows: Row[]; onSelect: (id: string) => void }) {
  const statuses = useStore((s) => s.statuses)
  const withStatus = rows.filter((r) => r.mine.status)
  // A status that was removed from the list still gets a column while companies hold it.
  const columns = [...statuses, ...new Set(withStatus.map((r) => r.mine.status).filter((s) => !statuses.includes(s)))]

  if (withStatus.length === 0) {
    return <p className="px-4 py-10 text-center text-sm text-muted">No companies in this view have a status yet. Open a company and set one to start your board.</p>
  }

  return (
    <div className="flex h-full gap-3 overflow-x-auto p-3">
      {columns.map((status) => {
        const cards = withStatus.filter((r) => r.mine.status === status)
        return (
          <section key={status} className="flex w-64 shrink-0 flex-col rounded-lg border border-line bg-surface-2" aria-label={status}>
            <h3 className="label mb-0 px-3 py-2">
              {status} ({cards.length})
            </h3>
            <ul className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {cards.map(({ c, mine }) => (
                <li key={c.id}>
                  <button className="block w-full rounded-md border border-line bg-surface px-3 py-2 text-left hover:border-accent" onClick={() => onSelect(c.id)}>
                    <div className="text-sm font-semibold">{c.name}</div>
                    <div className="text-xs text-muted">{sectorName(c.sector)}</div>
                    {mine.nextStep && <div className="mt-1 line-clamp-2 text-xs">→ {mine.nextStep}</div>}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
