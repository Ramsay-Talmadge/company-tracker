import { useState } from 'react'
import { COMPANIES } from '../data/research.ts'
import { STAGES, type Application, type Stage } from '../data/types.ts'
import { cx, daysSince, formatDate, today } from '../lib/util.ts'
import { stalledApplications } from '../lib/views.ts'
import { useStore } from '../store.ts'

const norm = (s: string) => s.trim().toLowerCase()

/** The application for this role, if the user tracked it (matched by link, else by company and title). */
export function findApplication(apps: Application[], role: { companyId?: string; companyName: string; title: string; url?: string }) {
  return apps.find((a) => (role.url && a.url === role.url) || (norm(a.companyName) === norm(role.companyName) && norm(a.title) === norm(role.title)))
}

/** "Track" on a role: records that you applied today. Shows "Tracked" once it is. */
export function TrackButton(role: { companyId?: string; companyName: string; title: string; url?: string }) {
  const apps = useStore((s) => s.applications)
  const add = useStore((s) => s.addApplication)
  const tracked = findApplication(apps, role)
  if (tracked) return <span className="chip status-engaged ml-1.5" title={`${tracked.stage} since ${formatDate(tracked.stageChangedOn)}`}>Tracked · {tracked.stage}</span>
  return (
    <button className="chip ml-1.5 text-muted hover:text-ink" onClick={() => add(role)} title="Record that you applied to this role today">
      Track
    </button>
  )
}

function StageSelect({ app }: { app: Application }) {
  const update = useStore((s) => s.updateApplication)
  return (
    <select className="input w-auto py-0.5 text-xs" aria-label={`Stage for ${app.title}`} value={app.stage} onChange={(e) => update(app.id, { stage: e.target.value as Stage })}>
      {STAGES.map((s) => (
        <option key={s}>{s}</option>
      ))}
    </select>
  )
}

/** Every role you applied to, newest first, with its stage. Not filtered by the view or sectors. */
export function ApplicationsList({ onSelect }: { onSelect: (id: string) => void }) {
  const apps = useStore((s) => s.applications)
  const remove = useStore((s) => s.removeApplication)
  const add = useStore((s) => s.addApplication)
  const [draft, setDraft] = useState({ company: '', title: '', url: '' })
  const stalled = new Set(stalledApplications(apps).map((a) => a.id))
  const sorted = [...apps].sort((a, b) => b.appliedOn.localeCompare(a.appliedOn) || a.companyName.localeCompare(b.companyName))

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!draft.company.trim() || !draft.title.trim()) return
    const known = COMPANIES.find((c) => norm(c.name) === norm(draft.company))
    add({ companyId: known?.id, companyName: known?.name ?? draft.company.trim(), title: draft.title.trim(), url: draft.url.trim() || undefined })
    setDraft({ company: '', title: '', url: '' })
  }

  return (
    <section aria-label="Applications" className="text-sm">
      <form className="flex flex-wrap items-end gap-2 border-b border-line px-4 py-2" onSubmit={submit} aria-label="Add an application">
        <label>
          <span className="label">Company</span>
          <input className="input w-48" list="company-names" value={draft.company} onChange={(e) => setDraft({ ...draft, company: e.target.value })} />
          <datalist id="company-names">
            {COMPANIES.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </label>
        <label>
          <span className="label">Role</span>
          <input className="input w-64" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </label>
        <label>
          <span className="label">Link (optional)</span>
          <input className="input w-72" type="url" value={draft.url} onChange={(e) => setDraft({ ...draft, url: e.target.value })} />
        </label>
        <button className="btn btn-primary" type="submit">
          Add application
        </button>
        <span className="ml-auto text-xs text-muted">
          {apps.length} application{apps.length === 1 ? '' : 's'}
          {stalled.size > 0 && ` · ${stalled.size} with no update in 14+ days`}
        </span>
      </form>

      {sorted.length === 0 ? (
        <p className="px-4 py-10 text-center text-muted">No applications yet. Use “Track” on a role in the Roles view or on a company page, or add one above.</p>
      ) : (
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-[1] bg-surface-2 text-left text-xs tracking-wide text-muted uppercase">
            <tr>
              {['Company', 'Role', 'Applied', 'Stage', 'In stage', ''].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2 font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((a) => (
              <tr key={a.id} className={cx('border-b border-line align-top', stalled.has(a.id) && 'bg-[color-mix(in_srgb,var(--engaged)_10%,transparent)]')}>
                <td className="px-3 py-2">
                  {a.companyId ? (
                    <button className="text-left font-medium hover:underline" onClick={() => onSelect(a.companyId!)}>
                      {a.companyName}
                    </button>
                  ) : (
                    <span>
                      {a.companyName} <span className="text-xs text-muted">(not in tracker)</span>
                    </span>
                  )}
                </td>
                <td className="px-3 py-2">
                  {a.url ? (
                    <a className="text-accent hover:underline" href={a.url} target="_blank" rel="noreferrer">
                      {a.title}
                    </a>
                  ) : (
                    a.title
                  )}
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">{formatDate(a.appliedOn)}</td>
                <td className="px-3 py-2">
                  <StageSelect app={a} />
                </td>
                <td className="px-3 py-2 text-xs whitespace-nowrap">
                  {daysSince(a.stageChangedOn, today())} days{stalled.has(a.id) && <span className="ml-1 text-[var(--engaged)]">· no update</span>}
                </td>
                <td className="px-3 py-2 text-right">
                  <button className="text-xs text-muted hover:text-danger hover:underline" onClick={() => remove(a.id)} aria-label={`Remove ${a.title}`}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

/** A company's applications, for its panel. */
export function CompanyApplications({ companyId }: { companyId: string }) {
  const apps = useStore((s) => s.applications).filter((a) => a.companyId === companyId)
  if (!apps.length) return null
  return (
    <>
      <h3 className="label mt-6">My applications</h3>
      <ul className="divide-y divide-line rounded-md border border-line text-sm" aria-label="My applications">
        {apps.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
            <span>
              {a.url ? (
                <a className="hover:underline" href={a.url} target="_blank" rel="noreferrer">
                  {a.title}
                </a>
              ) : (
                a.title
              )}
              <span className="block text-xs text-muted">applied {formatDate(a.appliedOn)}</span>
            </span>
            <StageSelect app={a} />
          </li>
        ))}
      </ul>
    </>
  )
}
