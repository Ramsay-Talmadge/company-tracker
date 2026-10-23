// Research aid: reads In-Q-Tel's public portfolio list (iqt.org/portfolio, paged), keeping
// each company's name, website, IQT categories, region and status (Active or Exited).
// Usage: node scripts/iqt-portfolio.mjs out.json
import fs from 'node:fs'

const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0' }
const text = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/\s+/g, ' ').trim()
const companies = new Map()
for (let page = 1; page < 100; page++) {
  const html = await (await fetch(`https://www.iqt.org/portfolio?c6fb1237_page=${page}`, { headers: UA })).text()
  const rows = html.split('class="ci-categories w-dyn-item"').slice(1)
  let added = 0
  for (const row of rows) {
    const name = text((row.match(/class="cl-company">([\s\S]*?)<\/div>/) || [])[1] || '')
    if (!name || companies.has(name)) continue
    companies.set(name, {
      name,
      website: (row.match(/href="(https?:[^"]+)"/) || [])[1],
      categories: [...row.matchAll(/class="text-category">([\s\S]*?)<\/div>/g)].map((m) => text(m[1])),
      region: text((row.match(/class="cl-location">([\s\S]*?)<\/div>/) || [])[1] || ''),
      status: text((row.match(/class="cl-status">([\s\S]*?)<\/div>/) || [])[1] || ''),
    })
    added++
  }
  if (!added) break
}
const list = [...companies.values()]
fs.writeFileSync(process.argv[2], JSON.stringify({ group: 'iqt', source: 'https://www.iqt.org/portfolio', readOn: new Date().toISOString().slice(0, 10), count: list.length, companies: list }, null, 2))
const cats = {}
for (const c of list) for (const k of c.categories) cats[k] = (cats[k] ?? 0) + 1
console.log(`iqt: ${list.length} companies; status ${JSON.stringify(list.reduce((m, c) => ({ ...m, [c.status]: (m[c.status] ?? 0) + 1 }), {}))}; categories ${JSON.stringify(cats)}`)
