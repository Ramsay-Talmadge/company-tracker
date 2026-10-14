import groups from '../../research/groups.json'
import sectors from '../../research/sectors.json'
import type { Company, Group, Sector } from './types.ts'

// Every JSON file under research/companies/ is loaded, so adding a group or a sector
// is a new file plus one line in groups.json or sectors.json. No code changes.
const files = import.meta.glob<Company[]>('../../research/companies/**/*.json', { eager: true, import: 'default' })

export const SECTORS = sectors as Sector[]
export const GROUPS = groups as Group[]
export const COMPANIES: Company[] = Object.values(files)
  .flat()
  .sort((a, b) => a.name.localeCompare(b.name))

export const sectorName = (id: string) => SECTORS.find((s) => s.id === id)?.name ?? id
export const groupName = (id: string) => GROUPS.find((g) => g.id === id)?.name ?? id
