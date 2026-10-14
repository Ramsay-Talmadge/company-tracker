// Research aid: merges researched fields into the research files by company id.
// Usage: node scripts/merge-research.mjs patch.json
// The patch is an array of objects, each with an `id` and the fields to set.
import fs from 'node:fs'
import path from 'node:path'

const patch = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const root = 'research/companies'
const files = fs
  .readdirSync(root, { recursive: true })
  .filter((f) => String(f).endsWith('.json'))
  .map((f) => path.join(root, String(f)))
const byId = new Map(patch.map((p) => [p.id, p]))
let applied = 0
for (const file of files) {
  const companies = JSON.parse(fs.readFileSync(file, 'utf8'))
  let touched = false
  for (let i = 0; i < companies.length; i++) {
    const p = byId.get(companies[i].id)
    if (!p) continue
    companies[i] = { ...companies[i], ...p }
    byId.delete(p.id)
    touched = true
    applied++
  }
  if (touched) fs.writeFileSync(file, JSON.stringify(companies, null, 2) + '\n')
}
console.log(`merged ${applied} of ${patch.length}`)
if (byId.size) {
  console.error('no company with id:', [...byId.keys()].join(', '))
  process.exit(1)
}
