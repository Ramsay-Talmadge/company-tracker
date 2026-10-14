// Reads and writes the tracker's data file (see README, "Where your data lives").
import fs from 'node:fs/promises'
import path from 'node:path'

interface Saved {
  format: 'bd-tracker-data'
  /** Goes up by one on every save; a save must name the rev it was based on. */
  rev: number
  savedAt: string
  /** What the browser's store persists: `{ state, version }`. */
  data: unknown
}

export type WriteResult = { ok: true; rev: number } | { ok: false; rev: number }

const KEEP_SNAPSHOTS = 14

export function createDataFile(file: string) {
  const dir = path.dirname(file)
  const backups = path.join(dir, 'backups')
  // Saves run one at a time, so two requests can't both pass the rev check.
  let queue: Promise<unknown> = Promise.resolve()

  /** Null when nothing has been saved yet. Throws if the file exists but can't be read as data. */
  async function read(): Promise<Saved | null> {
    let text: string
    try {
      text = await fs.readFile(file, 'utf8')
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw err
    }
    const saved = JSON.parse(text) as Saved
    if (saved?.format !== 'bd-tracker-data' || typeof saved.rev !== 'number') throw new Error('Not a tracker data file')
    return saved
  }

  /** Copies the current file aside before the first save of each day, keeping the newest few. */
  async function snapshot() {
    const today = new Date().toISOString().slice(0, 10)
    const target = path.join(backups, `data-${today}.json`)
    await fs.mkdir(backups, { recursive: true })
    try {
      await fs.copyFile(file, target, fs.constants.COPYFILE_EXCL)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err
      return
    }
    const old = (await fs.readdir(backups)).filter((f) => /^data-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -KEEP_SNAPSHOTS)
    await Promise.all(old.map((f) => fs.rm(path.join(backups, f))))
  }

  /** Saves only if `baseRev` is still the file's rev (0 when no file exists yet). */
  function write(baseRev: number, data: unknown): Promise<WriteResult> {
    const run = async (): Promise<WriteResult> => {
      const current = await read()
      const rev = current?.rev ?? 0
      if (baseRev !== rev) return { ok: false, rev }
      if (current) await snapshot()
      const next: Saved = { format: 'bd-tracker-data', rev: rev + 1, savedAt: new Date().toISOString(), data }
      // Write beside the file, then rename over it, so a crash can't leave half a file.
      await fs.mkdir(dir, { recursive: true })
      const tmp = `${file}.tmp`
      await fs.writeFile(tmp, JSON.stringify(next, null, 2), 'utf8')
      await fs.rename(tmp, file)
      return { ok: true, rev: next.rev }
    }
    const result = queue.then(run, run)
    queue = result.catch(() => undefined)
    return result
  }

  return { file, read, write }
}
