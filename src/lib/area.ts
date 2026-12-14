import fileArea from '../../home-area.json' with { type: 'json' }
import type { Company, HomeArea, NyLevel, Sourced } from '../data/types.ts'

// The area the user is searching from. Set in home-area.json at the project root; the
// browser tests can swap it through HOME_AREA_FILE, which vite.config.ts turns into
// __HOME_AREA__. Shared by the app and the local server.

declare const __HOME_AREA__: HomeArea | null | undefined

export const AREA: HomeArea = (typeof __HOME_AREA__ !== 'undefined' && __HOME_AREA__) || fileArea

/** The researched level for the home area: `ny` for New York, `areas.<id>` for any other. */
export const areaLevel = (c: Company): Sourced<NyLevel> | undefined => (AREA.id === 'nyc' ? c.ny : c.areas?.[AREA.id])

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const words = (list: string[]) => list.map((w) => w.trim()).filter(Boolean).map(escape)

const PLACES = words(AREA.places).length ? new RegExp(`\\b(?:${words(AREA.places).join('|')})\\b`, 'i') : null
const CITY = words(AREA.cityNames).length ? new RegExp(`^\\s*(?:hybrid|onsite|on-site|remote)?[\\s\\-–:(]*(?:${words(AREA.cityNames).join('|')})\\b`, 'i') : null

/**
 * Whether a job-board location is in the home area. A city name counts at the start of a
 * location part ("New York", "New York, NY"), not when it follows another town
 * ("Rochester, New York"), so a state that shares the city's name isn't mistaken for it.
 */
export function isHomeArea(location: string): boolean {
  return location.split(/;|\||\bor\b|\//i).some((part) => !!PLACES?.test(part) || !!CITY?.test(part))
}
