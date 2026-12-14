import { AREA, areaLevel } from '../lib/area.ts'
import { useState } from 'react'
import { ATS_LABEL, DEPTH_LABEL, fundingText, hqText, LEVEL_LABEL, NAME_CHECK_LABEL, US_LABEL } from '../data/labels.ts'
import { groupName, sectorName } from '../data/research.ts'
import type { BoardSnapshot, Company, Mine, Sourced } from '../data/types.ts'
import { cx, formatDate } from '../lib/util.ts'
import { attention, isNewRole, isLocalOrRemote, isUs } from '../lib/views.ts'
import { useMine, useStore } from '../store.ts'
import { CompanyApplications, TrackButton } from './Applications.tsx'

/** One company: every researched fact with its source and date, its open roles, and your own fields. */
export function CompanyPanel({ c, snap, onClose }: { c: Company; snap: BoardSnapshot | undefined; onClose: () => void }) {
  const mine = useMine(c.id)
  const allApps = useStore((s) => s.applications)
  const reasons = attention(
    c,
    mine,
    snap,
    undefined,
    allApps.filter((a) => a.companyId === c.id),
  )

  return (
    <aside className="flex h-full w-full flex-col border-l border-line bg-surface md:w-[460px]" aria-label={c.name}>
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-lg leading-tight font-semibold">{c.name}</h2>
          <div className="text-xs text-muted">
            {sectorName(c.sector)}
            {c.website && (
              <>
                {' · '}
                <a className="text-accent hover:underline" href={c.website} target="_blank" rel="noreferrer">
                  Website ↗
                </a>
              </>
            )}
          </div>
        </div>
        <button className="btn btn-ghost px-2" onClick={onClose} aria-label="Close">
          ✕
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {reasons.length > 0 && (
          <ul className="mb-4 rounded-md border border-[var(--engaged)] px-3 py-2 text-sm">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        )}

        <MyFields c={c} mine={mine} />
        <CompanyApplications companyId={c.id} />

        <h3 className="label mt-6">Researched facts</h3>
        {c.depth === 'pending' ? (
          <p className="text-sm text-muted">Not yet researched. It is on the list and will be filled in sector by sector.</p>
        ) : (
          <dl className="space-y-3 text-sm">
            {c.summary && <Fact label="What they do" fact={c.summary} show={(v) => v} />}
            {c.hq && <Fact label="Headquarters" fact={c.hq} show={hqText} />}
            {c.us && <Fact label="US entity or office" fact={c.us} show={(v) => US_LABEL[v].long} />}
            {areaLevel(c) && <Fact label={`${AREA.short} presence`} fact={areaLevel(c)!} show={(v) => LEVEL_LABEL[v].long} />}
            {c.funding && <Fact label="Latest funding" fact={c.funding} show={fundingText} />}
            {c.headcount && <Fact label="Headcount (rough)" fact={c.headcount} show={(v) => `${v} people`} />}
            {isUs(c) && !c.funding && !c.headcount && (
              <p className="text-xs text-muted">Funding and headcount are researched for {AREA.short} targets and for companies you flag.</p>
            )}
          </dl>
        )}

        <Careers c={c} snap={snap} />

        <p className="mt-6 text-xs text-muted">
          {DEPTH_LABEL[c.depth]}. {NAME_CHECK_LABEL[c.nameCheck]}
          {c.mapName && ` (listed as “${c.mapName}”)`}.{c.nameNote && ` ${c.nameNote}`} From: {c.groups.map((g) => groupName(g.id)).join('; ')}.
        </p>
      </div>
    </aside>
  )
}

/** The fields that are yours. Researching or refreshing never touches them. */
function MyFields({ c, mine }: { c: Company; mine: Mine }) {
  const setMine = useStore((s) => s.setMine)
  const statuses = useStore((s) => s.statuses)
  const options = mine.status && !statuses.includes(mine.status) ? [...statuses, mine.status] : statuses
  const field = (key: 'rolesThatFit' | 'warmConnections' | 'nextStep' | 'notes') => ({
    value: mine[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setMine(c.id, { [key]: e.target.value }),
  })

  return (
    <section aria-label="My fields" className="grid grid-cols-2 gap-3">
      <label>
        <span className="label">Status</span>
        <select className="input" value={mine.status} onChange={(e) => setMine(c.id, { status: e.target.value })}>
          <option value="">— none —</option>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        {mine.status && mine.statusChangedOn && <span className="mt-0.5 block text-xs text-muted">since {formatDate(mine.statusChangedOn)}</span>}
      </label>
      <label className="flex items-center gap-2 self-start pt-6 text-sm" title="Ask for funding and headcount to be researched for this company">
        <input type="checkbox" checked={mine.flagged} onChange={(e) => setMine(c.id, { flagged: e.target.checked })} />
        Flag for deeper research
      </label>
      <label className="col-span-2">
        <span className="label">Next step</span>
        <input className="input" {...field('nextStep')} />
      </label>
      <label className="col-span-2">
        <span className="label">Roles that fit</span>
        <input className="input" {...field('rolesThatFit')} />
      </label>
      <label className="col-span-2">
        <span className="label">Warm connections</span>
        <input className="input" {...field('warmConnections')} />
      </label>
      <label className="col-span-2">
        <span className="label">Notes</span>
        <textarea className="input min-h-16" {...field('notes')} />
      </label>
    </section>
  )
}

function Fact<T>({ label, fact, show }: { label: string; fact: Sourced<T>; show: (value: T) => string }) {
  return (
    <div>
      <dt className="label">{label}</dt>
      <dd>
        {fact.value !== null ? show(fact.value) : <span className="text-muted">Not found</span>}
        {fact.unverified && <span className="chip ml-2 text-[var(--engaged)]">unverified</span>}
        {fact.note && <div className="text-xs text-muted">{fact.note}</div>}
        <Evidence source={fact.source} asOf={fact.asOf} />
      </dd>
    </div>
  )
}

function Evidence({ source, asOf }: { source?: string; asOf?: string }) {
  if (!source && !asOf) return null
  return (
    <div className="text-xs text-muted">
      {source && (
        <a className="text-accent hover:underline" href={source} target="_blank" rel="noreferrer">
          Source ↗
        </a>
      )}
      {source && asOf && ' · '}
      {asOf && `checked ${formatDate(asOf)}`}
    </div>
  )
}

function Careers({ c, snap }: { c: Company; snap: BoardSnapshot | undefined }) {
  const [nearOnly, setNearOnly] = useState(false)
  const careers = c.careers
  if (!careers) return null
  const jobs = (snap?.jobs ?? []).filter((j) => !nearOnly || isLocalOrRemote(j))
  const nearCount = (snap?.jobs ?? []).filter(isLocalOrRemote).length

  return (
    <>
      <h3 className="label mt-6">Careers</h3>
      <div className="text-sm">
        {careers.kind === 'none' ? (
          <>
            <b>No careers page.</b> {careers.contact && <>Best contact path: {careers.contact}</>}
          </>
        ) : (
          <a className="font-medium text-accent hover:underline" href={careers.url} target="_blank" rel="noreferrer">
            {careers.kind === 'ats' && careers.ats ? `${ATS_LABEL[careers.ats]} job board ↗` : 'Careers page ↗'}
          </a>
        )}
        {careers.unverified && <span className="chip ml-2 text-[var(--engaged)]">unverified</span>}
        <div className="text-xs text-muted">Link checked {formatDate(careers.checkedOn)}</div>
      </div>

      {careers.kind === 'ats' && (
        <div className="mt-3">
          {!snap ? (
            <p className="text-xs text-muted">Roles not read yet. Use “Check roles now”.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {snap.ok ? `${snap.jobs.length} open roles` : `Couldn’t read the board (${snap.error}); showing the last list`} · read {formatDate(snap.checkedAt)}
                </span>
                {nearCount > 0 && (
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={nearOnly} onChange={(e) => setNearOnly(e.target.checked)} />
                    {AREA.short} or remote only ({nearCount})
                  </label>
                )}
              </div>
              <ul className="mt-2 divide-y divide-line rounded-md border border-line">
                {jobs.map((j) => (
                  <li key={j.id} className="px-3 py-1.5 text-sm">
                    <a className="hover:underline" href={j.url} target="_blank" rel="noreferrer">
                      {j.title}
                    </a>
                    {isNewRole(j) && <span className="chip status-champion ml-2">new</span>}
                    <TrackButton companyId={c.id} companyName={c.name} title={j.title} url={j.url} />
                    <div className={cx('text-xs', isLocalOrRemote(j) ? 'text-[var(--introduced)]' : 'text-muted')}>{j.location || 'Location not given'}</div>
                  </li>
                ))}
                {jobs.length === 0 && <li className="px-3 py-2 text-xs text-muted">No open roles listed.</li>}
              </ul>
            </>
          )}
        </div>
      )}
    </>
  )
}
