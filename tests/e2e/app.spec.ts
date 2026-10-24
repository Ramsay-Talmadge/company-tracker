import { checkResearch } from '../../scripts/check-research.ts'
import { expect, openApp, reload, RESEARCH, rows, saved, test, VC_BOARDS, view, writeSaved } from './helpers.ts'

const ds = RESEARCH.companies.find((c) => c.id === 'distributed-spectrum')!

test('the research files follow the sourcing rules', () => {
  expect(checkResearch()).toEqual([])
})

test('opens on NYC targets: US entity and New York level 1 or 2', async ({ page }) => {
  await openApp(page)
  await expect(view(page, 'NYC targets')).toHaveAttribute('aria-pressed', 'true')
  await expect(view(page, 'NYC targets')).toContainText(String(RESEARCH.nyTargets.length))
  await expect(rows(page)).toHaveCount(RESEARCH.nyTargets.length)
  for (const c of RESEARCH.nyTargets.slice(0, 5)) await expect(page.getByRole('button', { name: c.name, exact: true })).toBeVisible()
})

test('views and sector chips narrow the list', async ({ page }) => {
  await openApp(page)
  await view(page, 'Everything').click()
  await expect(rows(page)).toHaveCount(RESEARCH.companies.length)
  await view(page, 'All US').click()
  await expect(rows(page)).toHaveCount(RESEARCH.us.length)
  await view(page, 'No US footprint').click()
  await expect(rows(page)).toHaveCount(RESEARCH.noUs.length)
  await view(page, 'Not yet researched').click()
  await expect(rows(page)).toHaveCount(RESEARCH.pending.length)

  await view(page, 'Everything').click()
  const sector = RESEARCH.sectors[1]
  await page.getByRole('group', { name: 'Sectors' }).getByRole('button', { name: sector.name }).click()
  await expect(rows(page)).toHaveCount(RESEARCH.companies.filter((c) => c.sector === sector.id).length)

  await page.getByPlaceholder('Search companies and your notes…').fill('zzz-no-such-company')
  await expect(page.getByText('No companies match this view.')).toBeVisible()
})

test('a company page shows each fact with its source, and marks what is unverified', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: ds.name, exact: true }).click()
  const panel = page.getByRole('complementary', { name: ds.name })
  await expect(panel.getByText('Level 1: confirmed office in the New York City area')).toBeVisible()
  await expect(panel.getByRole('link', { name: 'Source ↗' }).first()).toHaveAttribute('href', ds.summary!.source!)
  await expect(panel.getByRole('link', { name: /job board ↗/ })).toHaveAttribute('href', ds.careers!.url!)

  const unverified = RESEARCH.companies.find((c) => c.hq?.unverified)
  if (unverified) {
    await view(page, 'Everything').click()
    await page.getByRole('button', { name: unverified.name, exact: true }).click()
    await expect(page.getByRole('complementary', { name: unverified.name }).getByText('unverified').first()).toBeVisible()
  }
})

test('your fields start blank, save, and survive a reload; the board groups by status', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: ds.name, exact: true }).click()
  const mine = page.getByRole('region', { name: 'My fields' })
  await expect(mine.getByLabel('Status')).toHaveValue('')
  await expect(mine.getByLabel('Next step')).toHaveValue('')

  await mine.getByLabel('Status').selectOption('Applied')
  await mine.getByLabel('Next step').fill('Follow up Friday')
  await mine.getByLabel('Warm connections').fill('A friend')
  await expect(view(page, 'My pipeline')).toContainText('1')

  await reload(page)
  const { state } = await saved(page)
  expect(state.mine[ds.id]).toMatchObject({ status: 'Applied', nextStep: 'Follow up Friday', warmConnections: 'A friend', statusChangedOn: '2026-10-08' })
  // Nothing was written for any other company.
  expect(Object.keys(state.mine)).toEqual([ds.id])

  await view(page, 'My pipeline').click()
  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'board' }).click()
  await expect(page.getByRole('region', { name: 'Applied' }).getByRole('button', { name: new RegExp(ds.name) })).toBeVisible()
})

test('open roles from the job board show counts, New York or remote, and what is new', async ({ page, jobs }) => {
  // Every readable board has been read today, so opening the app should not re-read them.
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  jobs.cache.boards[ds.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [
      { id: '1', title: 'Mission Operations', location: 'New York City', remote: false, url: 'https://example.com/1', firstSeen: '2026-10-06' },
      { id: '2', title: 'RF Engineer', location: 'Austin, TX', remote: false, url: 'https://example.com/2', firstSeen: '2026-08-01' },
      { id: '3', title: 'Field Engineer', location: 'Anywhere in the US', remote: true, url: 'https://example.com/3', firstSeen: '2026-08-01' },
    ],
  }
  await openApp(page)
  const row = rows(page).filter({ hasText: ds.name })
  await expect(row).toContainText('3 open')
  await expect(row).toContainText('2 NY/remote')
  await expect(row).toContainText('1 new')
  expect(jobs.refreshes).toBe(0) // read today already, so no re-read on open

  await row.click()
  const panel = page.getByRole('complementary', { name: ds.name })
  await expect(panel.getByRole('link', { name: 'RF Engineer' })).toBeVisible()
  await panel.getByLabel(/New York or remote only/).check()
  await expect(panel.getByRole('link', { name: 'RF Engineer' })).toHaveCount(0)
  await expect(panel.getByRole('link', { name: 'Mission Operations' })).toBeVisible()

  await page.getByRole('button', { name: 'Check roles now' }).click()
  await expect.poll(() => jobs.refreshes).toBe(1)
})

test('job boards are re-read on opening when the last read is over a day old', async ({ page, jobs }) => {
  jobs.cache.lastRun = '2026-10-06T08:00:00.000Z'
  await openApp(page)
  await expect.poll(() => jobs.refreshes).toBeGreaterThanOrEqual(1)
})

test('needs attention lists next steps and applications that have stalled', async ({ page }) => {
  await openApp(page)
  const other = RESEARCH.us.find((c) => c.id !== ds.id)!
  await writeSaved(page, {
    [ds.id]: { status: 'Applied', statusChangedOn: '2026-09-20' }, // 18 days before the pinned date
    [other.id]: { nextStep: 'Ask for an intro' },
  })
  await expect(view(page, 'Needs attention')).toContainText('2')
  await view(page, 'Needs attention').click()
  await expect(rows(page)).toHaveCount(2)
  await page.getByRole('button', { name: ds.name, exact: true }).click()
  await expect(page.getByRole('complementary', { name: ds.name }).getByText('Applied 18 days ago with no update')).toBeVisible()
})

test('roles for me: New York or remote roles whose titles match your keywords, which you can edit', async ({ page, jobs }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  jobs.cache.boards[ds.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [
      { id: '1', title: 'Associate Director, Business Development - Army', location: 'New York City', remote: false, url: 'https://example.com/1', firstSeen: '2026-10-06' },
      { id: '2', title: 'Product Operations', location: 'New York City', remote: false, url: 'https://example.com/2', firstSeen: '2026-08-01' },
      { id: '3', title: 'Strategy Lead', location: 'Anywhere in the US', remote: true, url: 'https://example.com/3', firstSeen: '2026-08-01' },
      { id: '4', title: 'Software Engineer', location: 'New York City', remote: false, url: 'https://example.com/4', firstSeen: '2026-08-01' },
      { id: '5', title: 'Sales Director', location: 'Austin, TX', remote: false, url: 'https://example.com/5', firstSeen: '2026-08-01' },
      { id: '6', title: 'Account Executive - Japan', location: 'Tokyo, Japan', remote: true, url: 'https://example.com/6', firstSeen: '2026-10-07' },
    ],
  }
  await openApp(page)
  await expect(rows(page).filter({ hasText: ds.name })).toContainText('3 for you')

  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'roles' }).click()
  const list = page.getByRole('region', { name: 'Roles for me' })
  const link = (name: string) => list.getByRole('link', { name })
  await expect(list.getByRole('link')).toHaveCount(3)
  await expect(link('Software Engineer')).toHaveCount(0) // title doesn't match
  await expect(link('Sales Director')).toHaveCount(0) // matches, but in Austin
  await expect(link('Account Executive - Japan')).toHaveCount(0) // remote, but only from Japan
  // New roles come first.
  await expect(list.getByRole('link').first()).toHaveText('Associate Director, Business Development - Army')

  await list.getByRole('button', { name: 'NYC only' }).click()
  await expect(list.getByRole('link')).toHaveCount(2)
  await list.getByRole('button', { name: 'Remote only' }).click()
  await expect(list.getByRole('link')).toHaveCount(1)
  await list.getByRole('button', { name: 'NYC or remote' }).click()
  await list.getByRole('button', { name: 'New this week' }).click()
  await expect(list.getByRole('link')).toHaveCount(1)
  await list.getByRole('button', { name: 'New this week' }).click()

  await list.getByRole('button', { name: 'Edit keywords' }).click()
  await list.getByLabel(/Title keywords/).fill('engineer')
  await list.getByRole('button', { name: 'Save keywords' }).click()
  await expect(list.getByRole('link')).toHaveCount(1)
  await expect(link('Software Engineer')).toBeVisible()

  await reload(page)
  expect((await saved(page)).state).toMatchObject({ roleKeywords: ['engineer'] })
})

test('a banner says how many new roles for you appeared this week, opens them, and can be hidden until next week', async ({ page, jobs }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  jobs.cache.boards[ds.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [
      { id: '1', title: 'Business Development Lead', location: 'New York City', remote: false, url: 'https://example.com/1', firstSeen: '2026-10-07' },
      { id: '2', title: 'Product Manager', location: 'New York City', remote: false, url: 'https://example.com/2', firstSeen: '2026-08-01' },
      { id: '3', title: 'Software Engineer', location: 'New York City', remote: false, url: 'https://example.com/3', firstSeen: '2026-10-07' },
    ],
  }
  await openApp(page)
  const banner = page.getByRole('status', { name: 'New roles for you' })
  await expect(banner).toContainText('1 new role for you this week')
  await banner.getByRole('button', { name: 'Show them' }).click()
  const list = page.getByRole('region', { name: 'Roles for me' })
  await expect(list.getByRole('link')).toHaveCount(1)
  await expect(list.getByRole('link', { name: 'Business Development Lead' })).toBeVisible()

  await banner.getByRole('button', { name: 'Hide until next week' }).click()
  await expect(banner).toHaveCount(0)
  await reload(page)
  await expect(page.getByRole('status', { name: 'New roles for you' })).toHaveCount(0)
})

test('track a role you applied to, move its stage, see stalled ones in needs attention, and remove it', async ({ page, jobs }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  jobs.cache.boards[ds.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [{ id: '1', title: 'Business Development Lead', location: 'New York City', remote: false, url: 'https://example.com/bd', firstSeen: '2026-08-01' }],
  }
  await openApp(page)
  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'roles' }).click()
  const list = page.getByRole('region', { name: 'Roles for me' })
  await list.getByRole('button', { name: 'Track' }).click()
  await expect(list.getByText('Tracked · Applied')).toBeVisible()
  await expect(view(page, 'My pipeline')).toContainText('1')

  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'applications' }).click()
  const apps = page.getByRole('region', { name: 'Applications' })
  await expect(apps.getByRole('link', { name: 'Business Development Lead' })).toHaveAttribute('href', 'https://example.com/bd')
  await apps.getByLabel('Stage for Business Development Lead').selectOption('Screen')

  // Added by hand, for a company not in the tracker.
  const form = page.getByRole('form', { name: 'Add an application' })
  await form.getByLabel('Company').fill('Some Startup')
  await form.getByLabel('Role').fill('Chief of Staff')
  await form.getByRole('button', { name: 'Add application' }).click()
  await expect(apps.getByText('(not in tracker)')).toBeVisible()

  await reload(page)
  const { state } = (await saved(page)) as unknown as { state: { applications: { title: string; stage: string; stageChangedOn: string }[] } }
  expect(state.applications).toHaveLength(2)
  expect(state.applications[0]).toMatchObject({ title: 'Business Development Lead', stage: 'Screen', stageChangedOn: '2026-10-08' })

  // An application with no update for 14+ days puts the company in Needs attention.
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('company-tracker')!)
    s.state.applications[0].stageChangedOn = '2026-09-20'
    localStorage.setItem('company-tracker', JSON.stringify(s))
  })
  await reload(page)
  await view(page, 'Needs attention').click()
  await page.getByRole('button', { name: ds.name, exact: true }).click()
  await expect(page.getByRole('complementary', { name: ds.name }).getByText('Business Development Lead: Screen 18 days ago with no update')).toBeVisible()

  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'applications' }).click()
  await page.getByRole('button', { name: 'Remove Chief of Staff' }).click()
  await expect(page.getByRole('region', { name: 'Applications' }).getByText('Chief of Staff')).toHaveCount(0)
})

test('investor portfolio boards add roles: merged into tracked companies, duplicates dropped, others labeled', async ({ page, jobs, vc }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  jobs.cache.boards[ds.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [{ id: '1', title: 'Product Operations', location: 'New York City', remote: false, url: 'https://example.com/own', firstSeen: '2026-08-01' }],
  }
  const board = VC_BOARDS[0]
  const domain = new URL(ds.website!).hostname.replace(/^www\./, '')
  vc.cache.boards[board.id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: [
      // Same company (matched by domain), a role its own board doesn't list.
      { id: 'v1', title: 'Strategy Lead', location: 'New York, NY', remote: false, url: 'https://example.com/v1', firstSeen: '2026-08-01', companyName: 'DS Inc', companyDomain: domain },
      // Already on the company's own board: dropped.
      { id: 'v2', title: 'Product Operations', location: 'New York, NY', remote: false, url: 'https://example.com/v2', firstSeen: '2026-08-01', companyName: ds.name },
      // A portfolio company not in the tracker.
      { id: 'v3', title: 'Head of Growth', location: 'Remote, US', remote: true, url: 'https://example.com/v3', firstSeen: '2026-08-01', companyName: 'Zzz Untracked Co' },
    ],
  }
  await openApp(page)
  expect(vc.refreshes).toBe(0)
  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'roles' }).click()
  const list = page.getByRole('region', { name: 'Roles for me' })
  await expect(list.getByRole('link')).toHaveCount(3)
  const merged = list.getByRole('row').filter({ hasText: 'Strategy Lead' })
  await expect(merged).toContainText(ds.name)
  await expect(merged).toContainText(`via ${board.name}`)
  await expect(list.getByRole('link', { name: 'Product Operations' })).toHaveAttribute('href', 'https://example.com/own')
  const outside = list.getByRole('row').filter({ hasText: 'Head of Growth' })
  await expect(outside).toContainText('Zzz Untracked Co')
  await expect(outside).toContainText('Not in tracker')

  await list.getByRole('button', { name: 'Include companies not in tracker' }).click()
  await expect(list.getByRole('link', { name: 'Head of Growth' })).toHaveCount(0)
  await expect(list.getByRole('link')).toHaveCount(2)
})

test('a long roles list is drawn 300 at a time, with a button for more', async ({ page, jobs, vc }) => {
  for (const c of RESEARCH.companies) if (c.careers?.kind === 'ats') jobs.cache.boards[c.id] = { checkedAt: '2026-10-08T09:00:00.000Z', ok: true, jobs: [] }
  vc.cache.boards[VC_BOARDS[0].id] = {
    checkedAt: '2026-10-08T09:00:00.000Z',
    ok: true,
    jobs: Array.from({ length: 350 }, (_, i) => ({
      id: `x${i}`,
      title: `Strategy Lead ${i}`,
      location: 'New York, NY',
      remote: false,
      url: `https://example.com/x${i}`,
      firstSeen: '2026-08-01',
      companyName: `Zzz Portfolio Co ${i}`,
    })),
  }
  await openApp(page)
  await page.getByRole('group', { name: 'Layout' }).getByRole('button', { name: 'roles' }).click()
  const list = page.getByRole('region', { name: 'Roles for me' })
  await expect(list.getByRole('link')).toHaveCount(300)
  await list.getByRole('button', { name: /Show 50 more/ }).click()
  await expect(list.getByRole('link')).toHaveCount(350)
})
