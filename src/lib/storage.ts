import { useSyncExternalStore } from 'react'
import type { StateStorage } from 'zustand/middleware'
import type { DataGetResponse, DataPutResponse, HealthResponse } from '../../shared/storage.ts'

// Where the store's saved data lives. By default that is this browser's localStorage. When
// the local server has DATA_FILE set, it is one file on disk instead, shared by every
// browser on the machine: the file is loaded once before the app starts (`initStorage`),
// held in memory, and each change is sent back to the server shortly after.
//
// The store reads its storage the moment it is created, so nothing may import
// src/store.ts until `initStorage` has finished (see src/main.tsx).

/** The store's persist name: its localStorage key in browser mode. */
const KEY = 'company-tracker'
/** Set once this browser has used file mode, so a missing server is an error, not a reason to show starter data. */
const MODE_FLAG = 'company-tracker-storage'

const SAVE_DELAY_MS = 300
const RETRY_DELAY_MS = 3000

export type SaveStatus = 'saved' | 'saving' | 'unsaved' | 'conflict'

export type InitResult =
  | { kind: 'ready' }
  /** File mode is on but nothing has been saved yet. `local` describes this browser's own data, if any. */
  | { kind: 'first-run'; dataFile: string; local: { companies: number } }
  /** This browser has used the data file before, and the server isn't answering. */
  | { kind: 'unreachable' }
  /** The data file exists but can't be read. */
  | { kind: 'unreadable'; dataFile: string }

let mode: 'browser' | 'file' = 'browser'
let dataFile: string | null = null
let cache: string | null = null
let rev = 0
let status: SaveStatus = 'saved'
let timer: ReturnType<typeof setTimeout> | undefined
let inFlight = false
const listeners = new Set<() => void>()

function setStatus(next: SaveStatus) {
  if (status === next) return
  status = next
  listeners.forEach((l) => l())
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** The server can take a moment to come up after `npm run dev`, so ask a few times before giving up. */
async function fetchHealth(): Promise<HealthResponse | null> {
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const res = await fetch('/api/health')
      if (res.ok) return (await res.json()) as HealthResponse
    } catch {
      // not up yet
    }
    await sleep(400)
  }
  return null
}

function localSummary() {
  try {
    const state = JSON.parse(localStorage.getItem(KEY) ?? 'null')?.state
    const count = Object.keys(state?.mine ?? {}).length
    return count ? { companies: count } : null
  } catch {
    return null
  }
}

/** Works out where data lives and, in file mode, loads it. Call once before the store exists. */
export async function initStorage(): Promise<InitResult> {
  const health = await fetchHealth()
  if (!health) {
    if (localStorage.getItem(MODE_FLAG) === 'file') return { kind: 'unreachable' }
    return { kind: 'ready' } // browser mode; the app works without the server
  }
  if (health.storage !== 'file' || !health.dataFile) {
    localStorage.removeItem(MODE_FLAG)
    return { kind: 'ready' }
  }

  dataFile = health.dataFile
  let body: DataGetResponse
  try {
    body = (await (await fetch('/api/data')).json()) as DataGetResponse
  } catch {
    return { kind: 'unreachable' }
  }
  if (body.ok) {
    mode = 'file'
    cache = JSON.stringify(body.data)
    rev = body.rev
    localStorage.setItem(MODE_FLAG, 'file')
    return { kind: 'ready' }
  }
  if (body.reason === 'empty') {
    // Nothing to choose between unless this browser already holds data of its own.
    const local = localSummary()
    if (!local) return (await completeFirstRun('starter')) ? { kind: 'ready' } : { kind: 'unreachable' }
    return { kind: 'first-run', dataFile, local }
  }
  if (body.reason === 'unreadable') return { kind: 'unreadable', dataFile }
  return { kind: 'unreachable' }
}

/**
 * Answers the first-run question. 'local' copies this browser's data into the file (the
 * browser's own copy is left as it is); 'starter' begins from the seed, and the file is
 * created by the first change. Returns false if the copy could not be saved.
 */
export async function completeFirstRun(choice: 'local' | 'starter'): Promise<boolean> {
  mode = 'file'
  rev = 0
  cache = choice === 'local' ? localStorage.getItem(KEY) : null
  if (cache && !(await save())) {
    mode = 'browser'
    return false
  }
  localStorage.setItem(MODE_FLAG, 'file')
  return true
}

/** Sends the in-memory copy to the server. True once the file holds it. */
async function save(): Promise<boolean> {
  if (cache === null || status === 'conflict') return false
  if (inFlight) return false // the running save reschedules itself if the data moved on
  const sent = cache
  inFlight = true
  setStatus('saving')
  try {
    const res = await fetch('/api/data', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: `{"rev":${rev},"data":${sent}}`,
    })
    const body = (await res.json()) as DataPutResponse
    if (!body.ok) {
      if (body.reason === 'conflict') {
        setStatus('conflict')
        return false
      }
      throw new Error(body.reason)
    }
    rev = body.rev
    if (cache !== sent) schedule(0)
    else setStatus('saved')
    return true
  } catch {
    setStatus('unsaved')
    schedule(RETRY_DELAY_MS)
    return false
  } finally {
    inFlight = false
  }
}

function schedule(delay: number) {
  clearTimeout(timer)
  timer = setTimeout(save, delay)
}

/** What the store saves through (see `persist` in src/store.ts). */
export const appStorage: StateStorage = {
  getItem: (name) => (mode === 'file' ? cache : localStorage.getItem(name)),
  setItem: (name, value) => {
    if (mode !== 'file') return localStorage.setItem(name, value)
    if (value === cache) return
    cache = value
    if (status !== 'conflict') {
      setStatus('saving')
      schedule(SAVE_DELAY_MS)
    }
  },
  removeItem: (name) => {
    if (mode !== 'file') localStorage.removeItem(name)
  },
}

/** Where data is kept, for display. */
export const storageInfo = () => ({ mode, dataFile })

/** Save state in file mode ('saved' always, in browser mode). */
export function useSaveStatus(): SaveStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

// Closing the tab with a change still on its way would lose it, so ask first.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (mode === 'file' && (status === 'saving' || status === 'unsaved')) e.preventDefault()
  })
}
