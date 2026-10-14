// Contract for the data-file endpoints (server/index.ts ↔ src/lib/storage.ts).

export interface HealthResponse {
  /** 'file' when DATA_FILE is set in server/.env; otherwise data stays in the browser. */
  storage: 'file' | 'browser'
  dataFile: string | null
}

export type DataGetResponse =
  | { ok: true; rev: number; data: unknown }
  /** off: file storage isn't enabled. empty: nothing saved yet. unreadable: the file is damaged. */
  | { ok: false; reason: 'off' | 'empty' | 'unreadable' }

export interface DataPutRequest {
  /** The rev this save is based on (0 when no file exists yet). */
  rev: number
  data: unknown
}

export type DataPutResponse =
  | { ok: true; rev: number }
  | { ok: false; reason: 'conflict'; rev: number }
  | { ok: false; reason: 'off' | 'error' }
