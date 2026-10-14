// Research aid: reads a company's own website (home, careers, about, contact) and prints
// what it says that the tracker records: title and description, addresses, job-board
// links, careers links, and any mention of New York. Output is evidence to read, not
// facts to copy blindly. Sites drawn by scripts in the browser may show little here.
// Usage: node scripts/site-facts.mjs list.json      (list: [{ "id": "...", "url": "https://..." }])
import fs from 'node:fs'

const list = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const PAGES = ['', 'careers', 'about', 'contact', 'company', 'jobs', 'about-us', 'contact-us', 'join-us']
const ATS = /https?:\/\/[^"'\s<>)]*(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|bamboohr\.com|rippling\.com|adp\.com|paylocity\.com|gusto\.com|jobvite\.com|smartrecruiters\.com|teamtailor\.com|recruitee\.com|personio\.[a-z]+|breezy\.hr|wellfound\.com|linkedin\.com\/company|workdayjobs\.com|icims\.com|jazzhr\.com|applytojob\.com|notion\.site|pinpointhq\.com|dover\.com|comeet\.com|join\.com|ultipro\.com|paycomonline\.net|trinethire\.com|zohorecruit\.[a-z]+|freshteam\.com|homerun\.co)[^"'\s<>)]*/gi
const NYC = /.{0,70}(new york|nyc|brooklyn|manhattan|jersey city|hoboken|long island city).{0,50}/gi
const ADDRESS = /[A-Z][A-Za-z .'-]{2,24},\s*(?:[A-Z]{2}|[A-Z][a-z]+(?: [A-Z][a-z]+)?)\s+\d{5}(?:-\d{4})?/g
const HQ = /.{0,60}\b(headquarter(?:s|ed)|based in|offices? in|located in)\b.{0,80}/gi

const text = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#39;|&rsquo;|&#x27;/g, "'")
    .replace(/\s+/g, ' ')
const uniq = (items, n) => [...new Set(items.map((s) => s.trim()))].slice(0, n)

async function get(url) {
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      redirect: 'follow',
      headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', accept: 'text/html' },
    })
    if (!res.ok) return null
    return { url: res.url, html: await res.text() }
  } catch {
    return null
  }
}

async function facts({ id, url }) {
  const base = url.replace(/\/+$/, '')
  const pages = (await Promise.all(PAGES.map((p) => get(p ? `${base}/${p}` : base)))).filter(Boolean)
  const lines = [`## ${id}  ${base}  (${pages.length} page${pages.length === 1 ? '' : 's'} read)`]
  if (!pages.length) return [...lines, '  site did not answer'].join('\n')
  const home = pages[0]
  const title = home.html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
  const desc = home.html.match(/<meta[^>]+(?:name|property)=["'](?:description|og:description)["'][^>]+content=["']([^"']+)/i)?.[1]
  if (home.url.replace(/\/+$/, '') !== base) lines.push(`  redirects to: ${home.url}`)
  if (title) lines.push(`  title: ${text(title).trim().slice(0, 140)}`)
  if (desc) lines.push(`  description: ${text(desc).trim().slice(0, 260)}`)
  const all = pages.map((p) => p.html).join('\n')
  const plain = text(all)
  const ats = uniq(all.match(ATS) ?? [], 6)
  if (ats.length) lines.push(`  job-board links: ${ats.join(' , ')}`)
  const careers = pages.filter((p) => /career|jobs|join/i.test(p.url)).map((p) => p.url)
  if (careers.length) lines.push(`  careers pages that exist: ${uniq(careers, 3).join(' , ')}`)
  const addr = uniq(plain.match(ADDRESS) ?? [], 6)
  if (addr.length) lines.push(`  addresses: ${addr.join(' | ')}`)
  const hq = uniq(plain.match(HQ) ?? [], 4)
  if (hq.length) lines.push(`  location phrases: ${hq.map((s) => `"${s}"`).join(' | ')}`)
  const ny = uniq(plain.match(NYC) ?? [], 3)
  lines.push(ny.length ? `  New York mentions: ${ny.map((s) => `"${s}"`).join(' | ')}` : '  New York mentions: none')
  return lines.join('\n')
}

const queue = [...list]
const out = []
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let c = queue.shift(); c; c = queue.shift()) out.push(await facts(c))
  }),
)
console.log(out.join('\n\n'))
