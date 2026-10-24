import { test as base, expect, type Page } from '@playwright/test'
import { loadResearch } from '../../scripts/check-research.ts'
import type { Company, JobsCache, Mine, VcBoard, VcCache } from '../../src/data/types.ts'
import vcBoards from '../../research/vc-boards.json' with { type: 'json' }

export const VC_BOARDS = vcBoards as VcBoard[]

// Expected values come from the research files, so adding companies doesn't break tests.
const research = loadResearch()
const isUs = (c: Company) => c.us?.value === 'us-hq' || c.us?.value === 'us-entity'
export const RESEARCH = {
  ...research,
  us: research.companies.filter(isUs),
  nyTargets: research.companies.filter((c) => isUs(c) && (c.ny?.value === 1 || c.ny?.value === 2)),
  noUs: research.companies.filter((c) => c.us?.value === 'none-found'),
  pending: research.companies.filter((c) => c.depth === 'pending'),
}

/** The date tests pin the app to, so results don't drift as real time passes. */
export const NOW = '2026-10-08T12:00:00'

type Saved = { version: number; state: { mine: Record<string, Mine>; statuses: string[]; theme: string } }

/**
 * Test fixture: keeps notes in the browser, stands in for the job boards, and fails the
 * test on any console error. `jobs` is what the stand-in serves; tests may replace it.
 */
export const test = base.extend<{ consoleErrors: string[]; jobs: { cache: JobsCache; refreshes: number }; vc: { cache: VcCache; refreshes: number } }>({
  vc: async ({ page }, provide) => {
    // Every investor board read today, with no roles, unless a test fills one in.
    const boards = Object.fromEntries(VC_BOARDS.map((b) => [b.id, { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }]))
    const vc = { cache: { lastRun: NOW, boards } as VcCache, refreshes: 0 }
    await page.route('**/api/vc', (route) => route.fulfill({ json: vc.cache }))
    await page.route('**/api/vc/refresh', (route) => {
      vc.refreshes++
      return route.fulfill({ json: vc.cache })
    })
    await provide(vc)
  },
  jobs: async ({ page, vc: _vc }, provide) => {
    const jobs = { cache: { lastRun: NOW, boards: {} } as JobsCache, refreshes: 0 }
    await page.route('**/api/jobs', (route) => route.fulfill({ json: jobs.cache }))
    await page.route('**/api/jobs/refresh', (route) => {
      jobs.refreshes++
      return route.fulfill({ json: jobs.cache })
    })
    await provide(jobs)
  },
  consoleErrors: [
    async ({ page, jobs: _jobs }, provide) => {
      const errors: string[] = []
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      page.on('pageerror', (e) => errors.push(String(e)))
      // Tests keep notes in the browser and must never reach a real data file: report
      // browser mode, and block the data endpoints outright as a second guard.
      await page.route('**/api/health', (route) => route.fulfill({ json: { storage: 'browser', dataFile: null } }))
      await page.route('**/api/data', (route) => route.abort())
      await provide(errors)
      expect(errors, 'console errors').toEqual([])
    },
    { auto: true },
  ],
})
export { expect }

const loaded = (page: Page) => page.getByRole('navigation', { name: 'Views' }).waitFor()

/** Opens the app with empty storage at the pinned date. */
export async function openApp(page: Page, at: string = NOW) {
  await page.clock.install({ time: new Date(at) })
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await loaded(page)
}

export async function reload(page: Page) {
  await page.reload()
  await loaded(page)
}

export const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('company-tracker')!)) as Promise<Saved>

export async function writeSaved(page: Page, mine: Record<string, Partial<Mine>>) {
  const blank: Mine = { status: '', rolesThatFit: '', warmConnections: '', nextStep: '', notes: '', flagged: false }
  const full = Object.fromEntries(Object.entries(mine).map(([id, m]) => [id, { ...blank, ...m }]))
  await page.evaluate((state) => localStorage.setItem('company-tracker', JSON.stringify({ version: 1, state })), {
    mine: full,
    statuses: ['Watching', 'Applied', 'Screen', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn', 'Not for me'],
    theme: 'light',
  })
  await reload(page)
}

export const view = (page: Page, label: string) => page.getByRole('navigation', { name: 'Views' }).getByRole('button', { name: new RegExp(`^${label}`) })
export const rows = (page: Page) => page.locator('tbody tr')
