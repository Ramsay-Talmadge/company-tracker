// Research aid: for every company not yet researched, guesses job-board ids from the name
// and reports which public boards answer. Matches are leads, not facts: a short id can
// belong to a different company, so each one is confirmed before it is recorded.
// Usage: node scripts/probe-pending.mjs out.json
import fs from 'node:fs'
import path from 'node:path'

const root = 'research/companies'
const companies = fs
  .readdirSync(root, { recursive: true })
  .filter((f) => String(f).endsWith('.json'))
  .flatMap((f) => JSON.parse(fs.readFileSync(path.join(root, String(f)), 'utf8')))
  .filter((c) => c.depth === 'pending')

const boards = {
  greenhouse: (b) => `https://boards-api.greenhouse.io/v1/boards/${b}/jobs`,
  lever: (b) => `https://api.lever.co/v0/postings/${b}?mode=json`,
  ashby: (b) => `https://api.ashbyhq.com/posting-api/job-board/${b}`,
  workable: (b) => `https://apply.workable.com/api/v1/widget/accounts/${b}`,
}
const pick = {
  greenhouse: (d) => (d.jobs ?? []).map((j) => [j.title, j.location?.name, j.company_name]),
  lever: (d) => (Array.isArray(d) ? d : []).map((j) => [j.text, (j.categories?.allLocations ?? [j.categories?.location]).join('; ')]),
  ashby: (d) => (d.jobs ?? []).map((j) => [j.title, [j.location, ...(j.secondaryLocations ?? []).map((s) => s.location)].filter(Boolean).join('; ')]),
  workable: (d) => (d.jobs ?? []).map((j) => [j.title, [j.city, j.state, j.country].filter(Boolean).join(', ')]),
}
const NYC = /new york|nyc|brooklyn|manhattan|, ny\b|jersey city|hoboken|long island/i

function variants(name) {
  const words = name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/)
  return [...new Set([words.join(''), words.join('-')])]
}

async function probe(company) {
  const hits = []
  for (const id of variants(company.mapName ?? company.name)) {
    await Promise.all(
      Object.entries(boards).map(async ([ats, url]) => {
        try {
          const res = await fetch(url(id), { signal: AbortSignal.timeout(12000) })
          if (!res.ok) return
          const jobs = pick[ats](await res.json())
          // Lever and Workable answer for ids nobody owns, with an empty list.
          if (!jobs.length && ats !== 'greenhouse' && ats !== 'ashby') return
          const locations = {}
          for (const j of jobs) locations[j[1] || '?'] = (locations[j[1] || '?'] ?? 0) + 1
          hits.push({
            ats,
            board: id,
            total: jobs.length,
            nyc: jobs.filter((j) => NYC.test(j[1] ?? '')).length,
            companyName: jobs.find((j) => j[2])?.[2],
            topLocations: Object.entries(locations).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([l, n]) => `${l} (${n})`),
            sampleTitles: jobs.slice(0, 3).map((j) => j[0]),
          })
        } catch {}
      }),
    )
  }
  return [company.id, hits]
}

const out = {}
const queue = [...companies]
await Promise.all(
  Array.from({ length: 8 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) {
      const [id, hits] = await probe(c)
      if (hits.length) out[id] = hits
    }
  }),
)
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 2))
console.log(`${Object.keys(out).length} of ${companies.length} pending companies have a board that answers`)
