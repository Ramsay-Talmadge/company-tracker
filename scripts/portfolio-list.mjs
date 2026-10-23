// Research aid: opens an investor's portfolio page in headless Edge (most draw their lists
// with scripts), scrolls until nothing new loads, and saves the companies it links to:
// name, website and the text around the link. Output is a candidate list to review and
// filter, not facts.
// Usage: node scripts/portfolio-list.mjs <group-id> <portfolio-url> out.json [card-selector]
import { chromium } from '@playwright/test'
import fs from 'node:fs'

const [, , group, url, outFile, cardSelector] = process.argv
const SKIP = /(linkedin|twitter|x\.com|facebook|instagram|youtube|medium\.com|github|crunchbase|apple\.com|google|bit\.ly|substack|vimeo|tiktok|wikipedia|calendly|typeform|hubspot|notion\.so|greenhouse|lever\.co|ashbyhq|cookie|onetrust|cloudflare|wordpress|squarespace|webflow)/i

const browser = await chromium.launch({ channel: 'msedge' })
const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage()
try {
  await page.goto(url, { waitUntil: 'networkidle', timeout: 60000 })
} catch {
  // Some pages never go fully idle; carry on with what has loaded.
}

// Scroll and click any "load more" button until the page stops growing.
let lastHeight = 0
for (let i = 0; i < 40; i++) {
  await page.mouse.wheel(0, 4000)
  await page.waitForTimeout(700)
  const more = page.getByRole('button', { name: /load more|show more|view more|see more|more companies/i }).first()
  if (await more.isVisible().catch(() => false)) await more.click().catch(() => {})
  const h = await page.evaluate(() => document.body.scrollHeight)
  if (h === lastHeight && i > 3) break
  lastHeight = h
}

const ownHost = new URL(page.url()).hostname.replace(/^www\./, '')
const raw = await page.evaluate((selector) => {
  const out = []
  const cards = selector ? [...document.querySelectorAll(selector)] : []
  const anchors = cards.length ? cards.flatMap((c) => [...c.querySelectorAll('a')].map((a) => ({ a, card: c }))) : [...document.querySelectorAll('a')].map((a) => ({ a, card: a.closest('li,article,div') }))
  for (const { a, card } of anchors) {
    const text = (a.innerText || a.getAttribute('aria-label') || a.querySelector('img')?.alt || '').trim()
    const context = (card?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 240)
    out.push({ href: a.href, text, context })
  }
  return out
}, cardSelector || null)

const seen = new Map()
for (const r of raw) {
  let host
  try {
    host = new URL(r.href).hostname.replace(/^www\./, '')
  } catch {
    continue
  }
  if (!host || host === ownHost || host.endsWith('.' + ownHost) || SKIP.test(host)) continue
  const prev = seen.get(host)
  if (!prev || (!prev.name && r.text)) seen.set(host, { name: r.text.split('\n')[0].slice(0, 80), website: `https://${host}`, context: r.context })
}
const companies = [...seen.values()]
fs.writeFileSync(outFile, JSON.stringify({ group, source: url, readOn: new Date().toISOString().slice(0, 10), companies }, null, 2))
console.log(`${group}: ${companies.length} external company links from ${page.url()}`)
await browser.close()
