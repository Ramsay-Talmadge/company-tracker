import { useEffect, useMemo, useState } from 'react'
import { ApplicationsList } from './components/Applications.tsx'
import { Board } from './components/Board.tsx'
import { CompanyPanel } from './components/CompanyPanel.tsx'
import { CompanyTable, type Row, type SortKey } from './components/CompanyTable.tsx'
import { NewRolesBanner } from './components/NewRolesBanner.tsx'
import { RolesList } from './components/RolesList.tsx'
import { SaveBanner } from './components/SaveBanner.tsx'
import { fundingText, hqText } from './data/labels.ts'
import { COMPANIES, SECTORS, sectorName } from './data/research.ts'
import { readableBoards, useJobs, useVcJobs, VC_BOARDS } from './lib/jobs.ts'
import { storageInfo } from './lib/storage.ts'
import { cx, formatDate, today } from './lib/util.ts'
import { AREA, areaLevel } from './lib/area.ts'
import { BLANK_MINE, inView, matchVcRoles, roleCounts, VIEWS, type ViewId } from './lib/views.ts'
import { useStore } from './store.ts'

const sectorOrder = new Map(SECTORS.map((s, i) => [s.id, i]))

const SORTS: Record<SortKey, (a: Row, b: Row) => number> = {
  name: (a, b) => a.c.name.localeCompare(b.c.name),
  sector: (a, b) => (sectorOrder.get(a.c.sector) ?? 99) - (sectorOrder.get(b.c.sector) ?? 99) || a.c.name.localeCompare(b.c.name),
  // Level 1 first; companies with no level yet go last.
  level: (a, b) => (areaLevel(a.c)?.value ?? 9) - (areaLevel(b.c)?.value ?? 9) || a.c.name.localeCompare(b.c.name),
  // Most new home-area or remote roles first, then most home-area or remote roles.
  roles: (a, b) => {
    const [x, y] = [roleCounts(a.snap), roleCounts(b.snap)]
    return (y?.freshLocalOrRemote ?? -1) - (x?.freshLocalOrRemote ?? -1) || (y?.localOrRemote ?? -1) - (x?.localOrRemote ?? -1) || a.c.name.localeCompare(b.c.name)
  },
}

export default function App() {
  const theme = useStore((s) => s.theme)
  const toggleTheme = useStore((s) => s.toggleTheme)
  const mineById = useStore((s) => s.mine)
  const applications = useStore((s) => s.applications)
  const jobs = useJobs()
  const vcJobs = useVcJobs()
  const appsByCompany = useMemo(() => {
    const m: Record<string, typeof applications> = {}
    for (const a of applications) if (a.companyId) (m[a.companyId] ??= []).push(a)
    return m
  }, [applications])

  const [view, setView] = useState<ViewId>('targets')
  const [sectors, setSectors] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const [layout, setLayout] = useState<'table' | 'board' | 'roles' | 'applications'>('table')
  const [newRolesOnly, setNewRolesOnly] = useState(false)
  const [sort, setSort] = useState<SortKey>('sector')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  const vcMatched = useMemo(
    () => matchVcRoles(COMPANIES.map((c) => ({ c, snap: jobs.cache.boards[c.id] })), vcJobs.cache, VC_BOARDS),
    [jobs.cache, vcJobs.cache],
  )
  const all: Row[] = useMemo(
    () => COMPANIES.map((c) => ({ c, mine: mineById[c.id] ?? BLANK_MINE, snap: jobs.cache.boards[c.id], vc: vcMatched.byCompany[c.id] })),
    [mineById, jobs.cache, vcMatched],
  )
  const now = today()
  const counts = useMemo(
    () => Object.fromEntries(VIEWS.map((v) => [v.id, all.filter((r) => inView(v.id, r.c, r.mine, r.snap, now, appsByCompany[r.c.id])).length])) as Record<ViewId, number>,
    [all, now, appsByCompany],
  )

  const q = search.trim().toLowerCase()
  const rows = all
    .filter((r) => inView(view, r.c, r.mine, r.snap, now, appsByCompany[r.c.id]))
    .filter((r) => !sectors.length || sectors.includes(r.c.sector))
    .filter(
      (r) =>
        !q ||
        [r.c.name, r.c.mapName, r.c.summary?.value, r.c.hq?.value && hqText(r.c.hq.value), r.mine.notes, r.mine.nextStep, r.mine.rolesThatFit, r.mine.warmConnections]
          .join(' ')
          .toLowerCase()
          .includes(q),
    )
    .sort(SORTS[sort])

  const selected = all.find((r) => r.c.id === selectedId)
  const pending = counts.pending

  return (
    <div className="flex h-full flex-col">
      <SaveBanner />
      <NewRolesBanner
        rows={all}
        untracked={vcMatched.untracked}
        onShow={() => {
          setView('us')
          setSectors([])
          setSearch('')
          setLayout('roles')
          setNewRolesOnly(true)
        }}
      />
      <header className="border-b border-line bg-surface">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
          <div className="mr-2">
            <h1 className="text-[15px] leading-tight font-semibold">Company Tracker</h1>
            <div className="text-xs text-muted">
              {COMPANIES.length} companies{pending > 0 && ` · ${COMPANIES.length - pending} researched`}
            </div>
          </div>
          <input
            className="input md:max-w-72"
            type="search"
            placeholder="Search companies and your notes…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <RolesStatus jobs={jobs} vcBusy={vcJobs.busy} onRefreshVc={vcJobs.refresh} />
            <div className="flex rounded-md border border-line" role="group" aria-label="Layout">
              {(['table', 'board', 'roles', 'applications'] as const).map((l) => (
                <button
                  key={l}
                  className={cx('px-3 py-1.5 text-sm font-medium capitalize', layout === l ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}
                  aria-pressed={layout === l}
                  onClick={() => setLayout(l)}
                >
                  {l}
                </button>
              ))}
            </div>
            <button className="btn" onClick={() => exportCsv(rows)} title="Download the companies in this view as a spreadsheet file">
              Export CSV
            </button>
            <button className="btn px-2" onClick={toggleTheme} aria-label="Toggle dark mode" title="Toggle theme">
              {theme === 'dark' ? '☀' : '☾'}
            </button>
          </div>
        </div>

        <nav className="flex flex-wrap gap-1 border-t border-line px-4 py-2" aria-label="Views">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={cx('chip', view === v.id ? 'border-accent bg-accent text-accent-contrast' : 'text-muted hover:text-ink')}
              aria-pressed={view === v.id}
              title={v.hint}
              onClick={() => setView(v.id)}
            >
              {v.label} <span className="font-normal opacity-80">{counts[v.id]}</span>
            </button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-1 border-t border-line px-4 py-2" role="group" aria-label="Sectors">
          {SECTORS.map((s) => {
            const on = sectors.includes(s.id)
            return (
              <button
                key={s.id}
                className={cx('chip', on ? 'bg-surface-2 text-ink' : 'text-muted hover:text-ink')}
                aria-pressed={on}
                onClick={() => setSectors(on ? sectors.filter((x) => x !== s.id) : [...sectors, s.id])}
              >
                {s.name}
              </button>
            )
          })}
          {sectors.length > 0 && (
            <button className="ml-1 text-xs text-muted hover:text-ink hover:underline" onClick={() => setSectors([])}>
              Clear
            </button>
          )}
          <span className="ml-auto text-xs text-muted">
            {rows.length} shown · {storageInfo().mode === 'file' ? `notes saved to ${storageInfo().dataFile}` : 'notes saved in this browser only'}
          </span>
        </div>
      </header>

      <main className="flex min-h-0 flex-1">
        <section className="min-w-0 flex-1 overflow-auto bg-surface" aria-label="Companies">
          {layout === 'applications' ? (
            <ApplicationsList onSelect={setSelectedId} />
          ) : rows.length === 0 ? (
            <div className="px-4 py-12 text-center text-sm text-muted">
              <p>No companies match this view.</p>
              {pending > 0 && view !== 'pending' && (
                <p className="mt-1">
                  {pending} of {COMPANIES.length} are not yet researched, so they can’t be placed in a view.{' '}
                  <button className="text-accent hover:underline" onClick={() => setView('pending')}>
                    Show them
                  </button>
                </p>
              )}
            </div>
          ) : layout === 'table' ? (
            <CompanyTable rows={rows} sort={sort} onSort={setSort} selectedId={selectedId} onSelect={setSelectedId} />
          ) : layout === 'roles' ? (
            <RolesList rows={rows} untracked={vcMatched.untracked} onSelect={setSelectedId} newOnly={newRolesOnly} onNewOnly={setNewRolesOnly} />
          ) : (
            <Board rows={rows} onSelect={setSelectedId} />
          )}
        </section>
        {selected && <CompanyPanel key={selected.c.id} c={selected.c} snap={selected.snap} onClose={() => setSelectedId(null)} />}
      </main>
    </div>
  )
}

/** When the job boards were last read, and a button to read them again. */
function RolesStatus({ jobs, vcBusy, onRefreshVc }: { jobs: ReturnType<typeof useJobs>; vcBusy: boolean; onRefreshVc: () => void }) {
  const boards = readableBoards().length
  if (!boards) return null
  return (
    <span className="flex items-center gap-2 text-xs text-muted">
      {jobs.failed ? (
        <span className="text-danger">Couldn’t read the job boards</span>
      ) : jobs.busy ? (
        `Reading ${boards} job boards…`
      ) : (
        `Roles read ${jobs.cache.lastRun ? formatDate(jobs.cache.lastRun) : 'never'}`
      )}
      {vcBusy && <span>· reading investor boards…</span>}
      <button
        className="btn"
        disabled={jobs.busy}
        onClick={() => {
          jobs.refresh()
          if (!vcBusy) onRefreshVc()
        }}
      >
        Check roles now
      </button>
    </span>
  )
}

function exportCsv(rows: Row[]) {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const header = ['Company', 'Sector', 'HQ', 'US', `${AREA.short} level`, `${AREA.short} source`, `${AREA.short} checked`, 'Careers link', 'Careers checked', 'Open roles', `${AREA.short} or remote roles`, 'Funding', 'Headcount', 'Website', 'Status', 'Roles that fit', 'Warm connections', 'Next step', 'Notes']
  const lines = rows.map(({ c, mine, snap }) => {
    const counts = roleCounts(snap)
    const level = areaLevel(c)
    return [
      c.name,
      sectorName(c.sector),
      c.hq?.value ? hqText(c.hq.value) : '',
      c.us?.value ?? '',
      level?.value ?? '',
      level?.source ?? '',
      level?.asOf ?? '',
      c.careers?.url ?? (c.careers?.kind === 'none' ? `No careers page. ${c.careers.contact ?? ''}` : ''),
      c.careers?.checkedOn ?? '',
      counts?.total ?? '',
      counts?.localOrRemote ?? '',
      c.funding?.value ? fundingText(c.funding.value) : '',
      c.headcount?.value ?? '',
      c.website ?? '',
      mine.status,
      mine.rolesThatFit,
      mine.warmConnections,
      mine.nextStep,
      mine.notes,
    ]
      .map(cell)
      .join(',')
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['﻿' + [header.map(cell).join(','), ...lines].join('\r\n')], { type: 'text/csv' }))
  a.download = `company-tracker-${today()}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}
