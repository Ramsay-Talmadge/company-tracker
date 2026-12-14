import { expect, openApp, RESEARCH, rows, test, view } from './helpers.ts'

// Runs against a web server started with HOME_AREA_FILE=tests/e2e/other-area.json (the
// Washington, DC area; see playwright.config.ts). No company has a researched DC level, so
// a target is a US company with an open DC-area role on its own job board.

const ds = RESEARCH.companies.find((c) => c.id === 'distributed-spectrum')!
const read = '2026-10-08T09:00:00.000Z'

test('another home area: targets come from open roles there, and the labels name the area', async ({ page, jobs }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: read, ok: true, jobs: [] }
  const other = RESEARCH.us.find((c) => c.id !== ds.id && c.careers?.kind === 'ats')!
  jobs.cache.boards[ds.id] = {
    checkedAt: read,
    ok: true,
    jobs: [
      { id: '1', title: 'Capture Manager', location: 'Arlington, VA', remote: false, url: 'https://example.com/1', firstSeen: '2026-08-01' },
      { id: '2', title: 'RF Engineer', location: 'Austin, TX', remote: false, url: 'https://example.com/2', firstSeen: '2026-08-01' },
    ],
  }
  // A New York role doesn't make a company a DC target, and "Washington" after another town is the state.
  jobs.cache.boards[other.id] = {
    checkedAt: read,
    ok: true,
    jobs: [
      { id: '3', title: 'Sales', location: 'New York City', remote: false, url: 'https://example.com/3', firstSeen: '2026-08-01' },
      { id: '4', title: 'Ops', location: 'Seattle, Washington', remote: false, url: 'https://example.com/4', firstSeen: '2026-08-01' },
    ],
  }
  await openApp(page)
  await expect(view(page, 'DC targets')).toHaveAttribute('aria-pressed', 'true')
  await expect(rows(page)).toHaveCount(1)
  const row = rows(page).filter({ hasText: ds.name })
  await expect(row).toContainText('1 DC/remote')

  await row.click()
  const panel = page.getByRole('complementary', { name: ds.name })
  // Its researched level is for New York, so no DC level is shown.
  await expect(panel.getByText(/New York City area/)).toHaveCount(0)
  await panel.getByLabel(/DC or remote only/).check()
  await expect(panel.getByRole('link', { name: 'Capture Manager' })).toBeVisible()
  await expect(panel.getByRole('link', { name: 'RF Engineer' })).toHaveCount(0)
})
