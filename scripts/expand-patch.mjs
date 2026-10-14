// Research aid: expands a compact research note into the full shape the research files
// use, ready for merge-research.mjs. Keeps hand-written research short and consistent.
// Usage: node scripts/expand-patch.mjs compact.json patch.json [YYYY-MM-DD]
//
// Compact fields (all but `id` optional):
//   name, mapName, nameNote, nameCheck ('confirmed' by default)
//   site                       official website
//   sum, sumSrc                what they do; source defaults to the site
//   hq "City|Region|Country"   hqSrc, hqU (unverified), hqNote
//   us 'hq' | 'entity' | 'none'  usSrc, usNote, usU
//   ny 1 | 2 | 3               nySrc, nyNote, nyU   (source defaults to the job board, else the site)
//   job "ashby:board" | "greenhouse:board" | "lever:board" | "workable:board" | "page:URL" | "none:contact path"   jobU
//   fund "Round|Amount|Date"   fundSrc, fundU, fundNote
//   head band                  headSrc, headU, headNote
import fs from 'node:fs'

const [, , inFile, outFile, asOf = new Date().toISOString().slice(0, 10)] = process.argv
const BOARD_URL = {
  greenhouse: (b) => `https://job-boards.greenhouse.io/${b}`,
  lever: (b) => `https://jobs.lever.co/${b}`,
  ashby: (b) => `https://jobs.ashbyhq.com/${b}`,
  workable: (b) => `https://apply.workable.com/${b}/`,
}
const US = { hq: 'us-hq', entity: 'us-entity', none: 'none-found' }

const fact = (value, source, unverified, note) => ({
  value,
  ...(source ? { source } : {}),
  asOf,
  ...(unverified ? { unverified: true } : {}),
  ...(note ? { note } : {}),
})

function careers(job, unverified) {
  const i = job.indexOf(':')
  const [kind, rest] = [job.slice(0, i), job.slice(i + 1)]
  const u = unverified ? { unverified: true } : {}
  if (kind === 'page') return { kind: 'page', url: rest, checkedOn: asOf, ...u }
  if (kind === 'none') return { kind: 'none', contact: rest, checkedOn: asOf, ...u }
  return { kind: 'ats', ats: kind, board: rest, url: BOARD_URL[kind](rest), checkedOn: asOf, ...u }
}

const out = JSON.parse(fs.readFileSync(inFile, 'utf8')).map((r) => {
  const c = { id: r.id, nameCheck: r.nameCheck ?? 'confirmed' }
  for (const k of ['name', 'mapName', 'nameNote']) if (r[k]) c[k] = r[k]
  if (r.site) c.website = r.site
  if (r.sum !== undefined) c.summary = fact(r.sum, r.sumSrc ?? r.site, r.sum === null, r.sumNote)
  if (r.hq !== undefined) {
    const [city, region, country] = (r.hq ?? '').split('|')
    const value = r.hq === null ? null : { ...(city ? { city } : {}), ...(region ? { region } : {}), country }
    c.hq = fact(value, r.hqSrc ?? r.site, r.hqU || r.hq === null, r.hqNote)
  }
  if (r.us) c.us = fact(US[r.us], r.usSrc ?? r.hqSrc ?? r.site, r.usU, r.usNote)
  if (r.job) c.careers = careers(r.job, r.jobU)
  if (r.ny) c.ny = fact(r.ny, r.nySrc ?? (c.careers?.kind === 'ats' ? c.careers.url : r.site), r.nyU, r.nyNote)
  if (r.fund !== undefined) {
    const [round, amount, date] = (r.fund ?? '').split('|')
    c.funding = fact(r.fund === null ? null : { round, ...(amount ? { amount } : {}), ...(date ? { date } : {}) }, r.fundSrc, r.fundU || r.fund === null, r.fundNote)
  }
  if (r.head !== undefined) c.headcount = fact(r.head, r.headSrc, r.headU || r.head === null, r.headNote)
  c.depth = r.us === 'none' ? 'stub' : c.funding && c.headcount ? 'full' : 'core'
  return c
})
fs.writeFileSync(outFile, JSON.stringify(out, null, 2))
console.log(`expanded ${out.length}`)
