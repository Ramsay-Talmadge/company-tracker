import type { Ats, Depth, Funding, Hq, NameCheck, NyLevel, UsPresence } from './types.ts'

export const US_LABEL: Record<UsPresence, { short: string; long: string }> = {
  'us-hq': { short: 'US HQ', long: 'Headquartered in the US' },
  'us-entity': { short: 'US entity', long: 'Foreign HQ with a US entity or office' },
  'none-found': { short: 'None found', long: 'No US entity or office found' },
}

export const NY_LABEL: Record<NyLevel, { short: string; long: string }> = {
  1: { short: '1 · Office', long: 'Level 1: confirmed office in the New York City area' },
  2: { short: '2 · People or roles', long: 'Level 2: employees or open roles in the New York City area, but no office' },
  3: { short: '3 · None', long: 'Level 3: no New York City area presence found' },
}

export const DEPTH_LABEL: Record<Depth, string> = {
  pending: 'Not yet researched',
  stub: 'Stub: no US footprint, nothing more gathered',
  core: 'Careers link and New York level researched',
  full: 'Fully researched, including funding and headcount',
}

export const ATS_LABEL: Record<Ats, string> = { greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', workable: 'Workable' }

export const NAME_CHECK_LABEL: Record<NameCheck, string> = {
  unchecked: 'Name not yet checked against the company’s site',
  'user-confirmed': 'Spelling confirmed by you',
  confirmed: 'Name matches the company’s own site',
  corrected: 'Spelling corrected from the source list',
  'not-found': 'No real company found under this name',
}

export const hqText = (hq: Hq) => [hq.city, hq.region, hq.country].filter(Boolean).join(', ')
export const fundingText = (f: Funding) => [f.round, f.amount, f.date].filter(Boolean).join(' · ')
