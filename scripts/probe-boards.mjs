// Research aid: given candidate job-board ids for a company, reports which public boards
// answer, with a few sample roles so the match can be confirmed by eye.
// Usage: node scripts/probe-boards.mjs "Company" id1 id2 ...
const [, , label, ...ids] = process.argv
const boards = {
  greenhouse: (b) => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs`,
  lever: (b) => `https://api.lever.co/v0/postings/${b}?mode=json`,
  ashby: (b) => `https://api.ashbyhq.com/posting-api/job-board/${b}`,
  workable: (b) => `https://apply.workable.com/api/v1/widget/accounts/${b}`,
}
const pick = {
  greenhouse: (d) => (d.jobs ?? []).map((j) => [j.title, j.location?.name, j.company_name]),
  lever: (d) => (Array.isArray(d) ? d : []).map((j) => [j.text, j.categories?.location]),
  ashby: (d) => (d.jobs ?? []).map((j) => [j.title, j.location]),
  workable: (d) => (d.jobs ?? []).map((j) => [j.title, [j.city, j.state, j.country].filter(Boolean).join(', ')]),
}
const ny = /new york|nyc|brooklyn|manhattan|, ny\b/i
for (const id of ids) {
  await Promise.all(
    Object.entries(boards).map(async ([ats, url]) => {
      try {
        const res = await fetch(url(id), { signal: AbortSignal.timeout(12000) })
        if (!res.ok) return
        const jobs = pick[ats](await res.json())
        if (ats === 'workable' && !jobs.length) return
        const inNy = jobs.filter((j) => ny.test(j[1] ?? ''))
        console.log(`${label}: ${ats}/${id} -> ${jobs.length} roles, ${inNy.length} in NY`)
        for (const j of [...inNy.slice(0, 3), ...jobs.slice(0, 3)]) console.log('    ', j.filter(Boolean).join(' | '))
      } catch {}
    }),
  )
}
