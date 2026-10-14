import { useSaveStatus } from '../lib/storage.ts'

/** In file mode, says so when a change hasn't reached the data file. Renders nothing otherwise. */
export function SaveBanner() {
  const status = useSaveStatus()
  if (status === 'unsaved') {
    return (
      <div role="alert" className="bg-[var(--engaged)] px-4 py-1.5 text-sm font-medium text-accent-contrast">
        Not saved. Retrying… Check that npm run dev is still running, and keep this tab open.
      </div>
    )
  }
  if (status === 'conflict') {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 bg-[var(--engaged)] px-4 py-1.5 text-sm font-medium text-accent-contrast">
        Your data changed in another window, so changes made here are not being saved.
        <button className="btn py-0.5 text-xs" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
  return null
}
