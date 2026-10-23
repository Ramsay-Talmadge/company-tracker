// Research aid: merges investor portfolio lists into one candidate list for review.
// - drops companies the source marks as exited, acquired or closed
// - dedupes across sources and against companies already in research/ (by website domain,
//   then by normalised name), recording every source a company appears in
// - scores relevance from the source's own description, tags and categories with plain
//   keyword rules (below), and proposes a sector
// The result is a shortlist for a person to review, not a decision.
// Usage: node scripts/candidates.mjs <dir-with-board-*.json> out.json

import fs from 'node:fs'
import path from 'node:path'

const [, , dir, outFile] = process.argv

// ── Relevance rules ──────────────────────────────────────────────────────────
// High: the company's own words put it in defense, national security or space, or in the
// frontier deep tech the user named. Medium: adjacent (drones, robotics, sensing, cyber,
// nuclear, advanced manufacturing). Anything else is dropped unless In-Q-Tel files it under
// a national-security category.
const HIGH = [
  /\bdefen[cs]e\b/, /\bmilitar/, /national security/, /warfight/, /\bdod\b/, /department of (defense|war)/, /\barmy\b/, /\bnavy\b|\bnaval\b/, /air force/, /space force/, /\bmarines?\b/,
  /intelligence communit/, /\bmissile/, /\bmunition/, /hypersonic/, /counter[- ]?(uas|drone|uav)/, /\bc-uas\b/, /electronic warfare/, /\bsigint\b/, /\bisr\b/, /battlefield/, /\bcombat/, /\bweapon/, /ordnance/,
  /satellite/, /spacecraft/, /launch vehicle/, /\brocket/, /\borbit/, /space station/, /\blunar\b|\bmoon\b/, /earth observation/, /in-space/, /space domain/,
  /quantum/, /photonic/, /hyperspectral/, /\blidar\b/, /\bradar\b/, /metamaterial/, /superconduct/, /advanced materials?/, /novel materials?/,
]
const MEDIUM = [
  /\bdrones?\b/, /\buav|\buas\b|unmanned|uncrewed/, /autonomous (system|vehicle|aircraft|vessel|robot)/, /\brobotic/, /\bsensors?\b|\bsensing\b/, /\brf\b|radio frequency|spectrum/, /\blaser/, /optic/,
  /cyber/, /\bnuclear\b|\bfission\b|\bfusion\b|microreactor/, /semiconductor|microelectronic|\bchips?\b/, /aerospace/, /\baviation\b|\baircraft\b/, /public safety|first responder|homeland/, /critical infrastructure/,
  /\bgovernment\b|\bfederal\b|public sector/, /additive manufactur|advanced manufactur|hardware manufactur/, /\bgps\b|\bpnt\b|navigation/, /secure communication|encryption/,
]
const IQT_NATSEC = ['Hardware', 'Space', 'Microelectronics & Quantum', 'Cyber', 'AI', 'Energy']

// ── Sector proposals (first match wins) ──────────────────────────────────────
const SECTORS = [
  ['counter-drone-air-defense', /counter[- ]?(uas|drone|uav)|\bc-uas\b|air defen|interceptor/],
  ['munitions-propulsion', /munition|ordnance|missile|hypersonic|propulsion|solid rocket|energetic|warhead/],
  ['launch-in-space-mobility', /launch vehicle|\brocket|in-space|space station|orbital transfer|spaceplane|lunar|reentry/],
  ['satellites-space-intel', /satellite|spacecraft|earth observation|space domain|\borbit|ground station|space situational/],
  ['maritime-ground-robots', /maritime|underwater|subsea|undersea|naval|vessel|\bships?\b|ground robot|\bugv\b|ground vehicle/],
  ['drones-air-autonomy', /\bdrones?\b|\buav|\buas\b|unmanned aircraft|aerial|\baircraft|airship|evtol/],
  ['quantum-photonics-sensing', /quantum|photonic|lidar|hyperspectral|\boptic|laser|metamaterial|superconduct|\bsensors?\b|\bsensing\b|radar/],
  ['manufacturing-energy', /manufactur|factory|materials?|nuclear|fission|fusion|reactor|battery|energy|magnet|semiconductor|microelectronic|\bchips?\b/],
  ['cyber-secure-comms', /cyber|encryption|zero trust|secure communication|identity|threat intel/],
  ['defense-ai-software-ew', /./],
]

const domainOf = (url) => {
  if (!url) return null
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^(www|jobs|careers|app)\./, '').toLowerCase()
  } catch {
    return null
  }
}
const normName = (n) =>
  String(n || '')
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/\b(inc|llc|ltd|corp|corporation|co|company|technologies|technology|systems|labs?|industries|ai|space|aerospace|defen[cs]e|group|holdings)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
const EXITED = /exit|acquired|closed|defunct|ipo|public/i

// Existing companies in research/.
const existing = new Map()
const root = 'research/companies'
for (const f of fs.readdirSync(root, { recursive: true }).filter((f) => String(f).endsWith('.json'))) {
  for (const c of JSON.parse(fs.readFileSync(path.join(root, String(f)), 'utf8'))) {
    const keys = [domainOf(c.website), normName(c.name), c.mapName && normName(c.mapName)].filter(Boolean)
    for (const k of keys) existing.set(k, c.id)
  }
}

const report = {}
const merged = new Map() // key -> candidate
const alsoExisting = new Map() // existing id -> groups
for (const file of fs.readdirSync(dir).filter((f) => f.startsWith('board-') && f.endsWith('.json'))) {
  const src = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'))
  const r = (report[src.group] = { source: src.source, found: src.companies.length, exited: 0, alreadyInTracker: 0, duplicateAcrossSources: 0, high: 0, medium: 0, dropped: 0 })
  for (const c of src.companies) {
    const status = [c.status, c.stage].filter(Boolean).join(' ')
    if (EXITED.test(status)) {
      r.exited++
      continue
    }
    const domain = domainOf(c.website)
    const nn = normName(c.name)
    const existingId = (domain && existing.get(domain)) || (nn && existing.get(nn))
    if (existingId) {
      r.alreadyInTracker++
      alsoExisting.set(existingId, [...new Set([...(alsoExisting.get(existingId) ?? []), src.group])])
      continue
    }
    const hay = [c.name, c.description, ...(c.tags ?? []), ...(c.categories ?? [])].join(' ').toLowerCase()
    let relevance = HIGH.some((re) => re.test(hay)) ? 'high' : MEDIUM.some((re) => re.test(hay)) ? 'medium' : null
    if (!relevance && src.group === 'iqt' && (c.categories ?? []).some((k) => IQT_NATSEC.includes(k))) relevance = 'medium'
    if (src.group === 'iqt' && (c.categories ?? []).some((k) => ['Space', 'Microelectronics & Quantum'].includes(k))) relevance = 'high'
    const key = domain || nn
    const prev = merged.get(key)
    if (prev) {
      r.duplicateAcrossSources++
      prev.groups = [...new Set([...prev.groups, src.group])]
      if (relevance === 'high' || (relevance === 'medium' && !prev.relevance)) prev.relevance = relevance
      if (!prev.description && c.description) prev.description = c.description
      continue
    }
    if (relevance) r[relevance]++
    else r.dropped++
    merged.set(key, {
      name: c.name,
      website: c.website,
      domain,
      description: c.description || '',
      tags: [...(c.tags ?? []), ...(c.categories ?? [])].slice(0, 6),
      locations: c.locations ?? (c.region ? [c.region] : []),
      groups: [src.group],
      relevance,
      sector: relevance ? SECTORS.find(([, re]) => re.test(hay))[0] : null,
    })
  }
}
const kept = [...merged.values()].filter((c) => c.relevance)
const dropped = [...merged.values()].filter((c) => !c.relevance)
fs.writeFileSync(outFile, JSON.stringify({ report, alsoExisting: Object.fromEntries(alsoExisting), kept, dropped }, null, 1))
console.log(JSON.stringify(report, null, 1))
const bySector = {}
for (const c of kept) bySector[c.sector] = (bySector[c.sector] ?? 0) + 1
console.log(`kept ${kept.length} (high ${kept.filter((c) => c.relevance === 'high').length}, medium ${kept.filter((c) => c.relevance === 'medium').length}); dropped ${dropped.length}; existing companies also found in a portfolio: ${alsoExisting.size}`)
console.log('kept by proposed sector:', JSON.stringify(bySector))
