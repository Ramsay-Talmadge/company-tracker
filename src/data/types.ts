// Shapes of the research files (research/*.json) and of the user's own data.
// Research is public, sourced fact. The user's fields are kept in a separate file
// (see src/store.ts), so re-researching can never overwrite them.

/** A researched fact with its evidence. `unverified` means it could not be confirmed. */
export interface Sourced<T> {
  value: T | null
  /** URL the value was read from. */
  source?: string
  /** Date the source was checked (YYYY-MM-DD). */
  asOf?: string
  unverified?: boolean
  note?: string
}

export interface Sector {
  id: string
  name: string
}

/** A list companies were added from, e.g. a market map or a VC portfolio. */
export interface Group {
  id: string
  name: string
  addedOn: string
  note?: string
}

/**
 * How much has been researched:
 * pending = not yet looked at; stub = foreign with no US footprint, nothing more gathered;
 * core = careers link and New York level; full = also funding and headcount.
 */
export type Depth = 'pending' | 'stub' | 'core' | 'full'

/** us-hq: headquartered in the US. us-entity: foreign HQ with a US entity or office. */
export type UsPresence = 'us-hq' | 'us-entity' | 'none-found'

/**
 * Presence in the home area (home-area.json; New York City area by default):
 * 1 = confirmed office, 2 = employees or open roles but no office, 3 = none found.
 */
export type NyLevel = 1 | 2 | 3

/**
 * The area the user is searching from, set in home-area.json at the project root.
 * `places` match as whole words anywhere in a job location; `cityNames` match only at the
 * start of a location part, so "New York" counts but "Rochester, New York" doesn't.
 */
export interface HomeArea {
  /** "nyc" uses each company's researched `ny` level; any other id uses `areas.<id>`. */
  id: string
  /** e.g. "New York City area" */
  name: string
  /** e.g. "NYC" */
  short: string
  /** What the area covers, in words. */
  description: string
  places: string[]
  cityNames: string[]
  /** Location filters sent to Consider-hosted investor boards, e.g. "New York, New York". */
  considerLocations: string[]
}

export type Ats = 'greenhouse' | 'lever' | 'ashby' | 'workable'

export interface Careers {
  /** ats: a job-board system the app can read. page: a careers page it can't. none: no careers page. */
  kind: 'ats' | 'page' | 'none'
  ats?: Ats
  /** The company's id on that job board. */
  board?: string
  /** Unfiltered link to the board or careers page. */
  url?: string
  /** Best way to make contact when there is no careers page. */
  contact?: string
  /** When the link was last checked (YYYY-MM-DD). */
  checkedOn: string
  unverified?: boolean
  /** Job boards ("ats:board", e.g. "ashby:rain") that share this company's name but belong to another company. */
  notBoards?: string[]
}

export interface Hq {
  city?: string
  region?: string
  country: string
}

export interface Funding {
  /** e.g. "Series B". */
  round: string
  amount?: string
  /** YYYY-MM or YYYY-MM-DD. */
  date?: string
}

export type HeadcountBand = '1-10' | '11-50' | '51-200' | '201-500' | '501-1000' | '1000+'

export type NameCheck =
  /** Not yet checked against the company's own site. */
  | 'unchecked'
  /** Spelling confirmed by the user before research. */
  | 'user-confirmed'
  /** Matches the company's own site. */
  | 'confirmed'
  /** The seed spelling was wrong; `name` is the corrected one and `mapName` the original. */
  | 'corrected'
  /** No real company found under this name. */
  | 'not-found'

export interface Company {
  id: string
  name: string
  /** The name as it appeared in the source list, when different. */
  mapName?: string
  nameCheck: NameCheck
  nameNote?: string
  sector: string
  /** Which lists it came from; relevance is set for lists that were filtered. */
  groups: { id: string; relevance?: 'high' | 'medium' }[]
  depth: Depth
  website?: string
  /** One or two sentences on what the company does. */
  summary?: Sourced<string>
  hq?: Sourced<Hq>
  us?: Sourced<UsPresence>
  /** Level in the New York City area (home area id "nyc"). */
  ny?: Sourced<NyLevel>
  /** Levels for other home areas, by home-area id. */
  areas?: Record<string, Sourced<NyLevel>>
  careers?: Careers
  funding?: Sourced<Funding>
  headcount?: Sourced<HeadcountBand>
}

/** The user's own fields for one company. All start blank. */
export interface Mine {
  status: string
  rolesThatFit: string
  warmConnections: string
  nextStep: string
  notes: string
  /** Ask for funding and headcount to be researched. */
  flagged: boolean
  /** When the status last changed (YYYY-MM-DD). */
  statusChangedOn?: string
}

export const STAGES = ['Applied', 'Screen', 'Interviewing', 'Offer', 'Rejected', 'Withdrawn'] as const
export type Stage = (typeof STAGES)[number]

/** One role the user applied to. Theirs, like `Mine`; research never touches it. */
export interface Application {
  id: string
  /** Set when the company is in the tracker. */
  companyId?: string
  companyName: string
  title: string
  url?: string
  /** YYYY-MM-DD */
  appliedOn: string
  stage: Stage
  /** When the stage last changed (YYYY-MM-DD). */
  stageChangedOn: string
}

// ── Open roles read from job boards (server/jobs.ts) ──

export interface Job {
  id: string
  title: string
  location: string
  remote: boolean
  url: string
  /** When the app first saw this role (YYYY-MM-DD). */
  firstSeen: string
}

export interface BoardSnapshot {
  /** ISO timestamp of the last attempt. */
  checkedAt: string
  ok: boolean
  error?: string
  jobs: Job[]
}

export interface JobsCache {
  /** ISO timestamp of the last full refresh, or null if never run. */
  lastRun: string | null
  boards: Record<string, BoardSnapshot>
}

// ── Roles from investors' portfolio job boards (server/vcBoards.ts) ──

/** An investor's portfolio job board, listed in research/vc-boards.json. */
export interface VcBoard {
  id: string
  /** Shown as "via <name>". */
  name: string
  /** getro / consider: the two common hosted board systems. greylock-html: Greylock's own page. */
  kind: 'getro' | 'consider' | 'greylock-html'
  url: string
}

/** A role from a portfolio board. Only home-area or US-remote roles are kept. */
export interface VcJob extends Job {
  companyName: string
  /** The company's web domain, when the board gives it. */
  companyDomain?: string
}

export interface VcSnapshot {
  checkedAt: string
  ok: boolean
  error?: string
  jobs: VcJob[]
}

export interface VcCache {
  lastRun: string | null
  /** The home-area id the roles were kept for (missing in older caches, which were New York). */
  area?: string
  boards: Record<string, VcSnapshot>
}
