// Checks the research files against the rules in CLAUDE.md: every fact carries its source
// and date or is marked unverified, and every company is as complete as its depth claims.
// Run with `npm run check:research`; the browser tests run it too.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Company, Group, Sector, Sourced } from '../src/data/types.ts'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'research')
const readJson = <T>(file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as T

export function loadResearch() {
  const sectors = readJson<Sector[]>(path.join(root, 'sectors.json'))
  const groups = readJson<Group[]>(path.join(root, 'groups.json'))
  const dir = path.join(root, 'companies')
  const companies = (fs.readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => readJson<Company[]>(path.join(dir, f)))
  return { sectors, groups, companies }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
const URL_RE = /^https?:\/\/\S+$/

export function checkResearch(): string[] {
  const { sectors, groups, companies } = loadResearch()
  const errors: string[] = []
  const seen = new Set<string>()
  const names = new Set<string>()

  for (const c of companies) {
    const bad = (msg: string) => errors.push(`${c.id}: ${msg}`)
    if (seen.has(c.id)) bad('duplicate id')
    seen.add(c.id)
    if (names.has(c.name.toLowerCase())) bad(`duplicate name "${c.name}"`)
    names.add(c.name.toLowerCase())
    if (!sectors.some((s) => s.id === c.sector)) bad(`unknown sector "${c.sector}"`)
    if (!c.groups.length) bad('belongs to no group')
    for (const g of c.groups) if (!groups.some((x) => x.id === g.id)) bad(`unknown group "${g.id}"`)

    const fact = (label: string, f: Sourced<unknown> | undefined) => {
      if (!f) return
      if (f.value === null && !f.unverified) bad(`${label} has no value but is not marked unverified`)
      if (!f.asOf || !DATE.test(f.asOf)) bad(`${label} has no check date`)
      if (f.source && !URL_RE.test(f.source)) bad(`${label} source is not a link`)
      if (f.value !== null && !f.source) bad(`${label} has a value but no source`)
    }
    fact('summary', c.summary)
    fact('HQ', c.hq)
    fact('US presence', c.us)
    fact('New York level', c.ny)
    for (const [id, f] of Object.entries(c.areas ?? {})) {
      if (id === 'nyc') bad('the New York level goes in `ny`, not `areas.nyc`')
      fact(`${id} level`, f)
    }
    fact('funding', c.funding)
    fact('headcount', c.headcount)

    if (c.careers) {
      const k = c.careers
      if (!DATE.test(k.checkedOn)) bad('careers link has no check date')
      if (k.kind === 'ats' && !(k.ats && k.board && k.url)) bad('job-board careers entry needs the system, the board id and a link')
      if (k.kind === 'page' && !k.url) bad('careers page entry needs a link')
      if (k.kind === 'none' && !k.contact) bad('"no careers page" needs a best contact path')
      if (k.url && !URL_RE.test(k.url)) bad('careers link is not a link')
    }

    const us = c.us?.value
    if (c.depth === 'pending') {
      if (c.us || c.ny || c.areas || c.careers) bad('marked not yet researched but has researched facts')
    } else {
      if (!c.hq) bad('researched company has no HQ fact')
      if (!c.us) bad('researched company has no US presence fact')
      if (c.nameCheck === 'unchecked') bad('researched company still has an unchecked name')
    }
    if (c.depth === 'stub' && us !== 'none-found') bad('a stub must be a company with no US footprint found')
    if (c.depth === 'core' || c.depth === 'full') {
      if (us !== 'us-hq' && us !== 'us-entity') bad('researched beyond a stub but has no US entity')
      if (!c.ny && !Object.keys(c.areas ?? {}).length) bad('US company has no home-area level (`ny` or `areas.<id>`)')
      if (!c.careers) bad('US company has no careers entry')
    }
    if (c.depth === 'full' && !(c.funding && c.headcount)) bad('marked fully researched but lacks funding or headcount')
  }
  return errors
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const errors = checkResearch()
  const { companies } = loadResearch()
  const by = (d: string) => companies.filter((c) => c.depth === d).length
  console.log(`${companies.length} companies: ${by('full')} full, ${by('core')} core, ${by('stub')} stub, ${by('pending')} not yet researched`)
  if (errors.length) {
    console.error(errors.join('\n'))
    process.exit(1)
  }
  console.log('research files OK')
}
