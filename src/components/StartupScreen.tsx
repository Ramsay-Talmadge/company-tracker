import { useState } from 'react'
import type { InitResult } from '../lib/storage.ts'

type Problem = Exclude<InitResult, { kind: 'ready' }>

/**
 * Shown instead of the app when file storage needs a decision or can't be reached.
 * It must not import the store: the store may only be created once storage is ready.
 */
export function StartupScreen({
  result,
  onRetry,
  onChoose,
}: {
  result: Problem
  onRetry: () => void
  onChoose: (choice: 'local' | 'starter') => Promise<boolean>
}) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const choose = async (choice: 'local' | 'starter') => {
    setBusy(true)
    setFailed(false)
    if (!(await onChoose(choice))) {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <div className="grid h-full place-items-center bg-surface p-6">
      <div className="w-full max-w-lg rounded-xl border border-line bg-surface p-6 shadow-lg">
        <h1 className="text-base font-semibold">Company Tracker</h1>

        {result.kind === 'unreachable' && (
          <>
            <p className="mt-3 text-sm">
              <b>Can’t reach the data server.</b> Your notes are kept in a file on this computer, and the small server that reads it isn’t answering.
            </p>
            <p className="mt-2 text-sm text-muted">
              In the project’s terminal, check that <code>npm run dev</code> is running, then try again. Nothing has been changed or lost.
            </p>
            <button className="btn btn-primary mt-4" onClick={onRetry}>
              Try again
            </button>
          </>
        )}

        {result.kind === 'unreadable' && (
          <>
            <p className="mt-3 text-sm">
              <b>The data file can’t be read.</b> It may be damaged. It has not been changed.
            </p>
            <p className="mt-2 text-sm break-all text-muted">
              {result.dataFile}
              <br />
              Dated copies are kept in the <code>backups</code> folder beside it. Replace the file with the newest copy, then try again.
            </p>
            <button className="btn btn-primary mt-4" onClick={onRetry}>
              Try again
            </button>
          </>
        )}

        {result.kind === 'first-run' && (
          <>
            <p className="mt-3 text-sm">
              <b>Set up the data file.</b> Your notes will be kept in a file on this computer, so every browser here shows the same data.
            </p>
            <p className="mt-1 text-xs break-all text-muted">{result.dataFile}</p>
            <div className="mt-4 flex flex-col gap-2">
              <button className="btn btn-primary justify-start text-left" disabled={busy} onClick={() => choose('local')}>
                Use this browser’s notes ({result.local.companies} {result.local.companies === 1 ? 'company' : 'companies'})
              </button>
              <button className="btn justify-start text-left" disabled={busy} onClick={() => choose('starter')}>
                Start with no notes
              </button>
            </div>
            <p className="mt-3 text-xs text-muted">This browser’s own copy is left as it is, in case you need to go back.</p>
            {failed && <p className="mt-3 text-sm text-danger">That couldn’t be saved. Check that npm run dev is running and try again.</p>}
          </>
        )}
      </div>
    </div>
  )
}
