// Research aid: reads the full company list from an investor's public portfolio job board
// (the kind at jobs.<investor>.com/companies). It finds the board's collection id in the
// page, then pages through the board's own search feed, keeping each company's name,
// website, description, locations and industry tags. Output is a candidate list to filter.
// Usage: node scripts/portfolio-board.mjs <group-id> <board-companies-url> out.json
import fs from 'node:fs'

const [, , group, url, outFile] = process.argv
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36'

const html = await (await fetch(url, { headers: { 'user-agent': UA } })).text()
const next = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
const collection = next && JSON.parse(next[1]).props?.pageProps?.network?.id
if (!collection) {
  console.log(`${group}: no portfolio board data found at ${url}`)
  process.exit(1)
}

const origin = new URL(url).origin
const companies = []
let count = Infinity
for (let pageNo = 0; companies.length < count && pageNo < 200; pageNo++) {
  const res = await fetch(`https://api.getro.com/api/v2/collections/${collection}/search/companies`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': UA, origin, referer: origin + '/' },
    body: JSON.stringify({ hitsPerPage: 100, page: pageNo, filters: '', query: '' }),
  })
  if (!res.ok) throw new Error(`feed answered ${res.status} on page ${pageNo}`)
  const { results } = await res.json()
  count = results.count
  if (!results.companies.length) break
  for (const c of results.companies)
    companies.push({
      name: c.name,
      website: c.domain ? `https://${c.domain.replace(/^https?:\/\//, '')}` : undefined,
      description: (c.description || '').replace(/\s+/g, ' ').trim().slice(0, 300),
      locations: (c.locations || []).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean).slice(0, 4),
      tags: [...(c.industry_tags || []), ...(c.topics || [])].map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean).slice(0, 8),
      headCount: c.head_count ?? undefined,
      stage: c.stage ?? undefined,
    })
  await new Promise((r) => setTimeout(r, 300))
}
fs.writeFileSync(outFile, JSON.stringify({ group, source: url, readOn: new Date().toISOString().slice(0, 10), count, companies }, null, 2))
console.log(`${group}: ${companies.length} of ${count} companies read`)
