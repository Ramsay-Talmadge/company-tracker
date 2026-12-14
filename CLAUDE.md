# Company Tracker

A personal, local web app for running a job search across defense-tech and deep-tech companies. One user, no auth. React + TypeScript + Vite, Zustand store, and a small Hono server. Researched facts live in `research/*.json`; the user's own fields are saved separately, to a file on disk through the server when `DATA_FILE` is set, otherwise to browser localStorage.

The **home area** (the city the search is run from) is set in `home-area.json`: its name, the place names that match job locations, and the location filter for Consider-hosted investor boards. It defaults to the New York City area. Code reads it through `src/lib/area.ts` (`AREA`, `areaLevel`, `isHomeArea`); never hard-code a city.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app (5183) and local server (8797), with reload |
| `scripts/launch.ps1` | What the user's desktop shortcut "Company Tracker" runs: opens the app if both ports are up, otherwise starts `npm run dev` in a minimized cmd window (closing it stops the app cleanly) and then opens it. This is how the user normally runs the app |
| `npm run build` | Type-check everything, then production build |
| `npm run lint` | oxlint |
| `npm run check:research` | Checks the research files against the rules below |
| `npm run roles:refresh` | Re-reads every job board. Goes through the app's server if it is running, otherwise updates `jobs-cache.json` beside `DATA_FILE` itself. Run weekly by the Windows scheduled task `CompanyTrackerRoles` (Mondays 8:00, catches up if the PC was off; log in `%LOCALAPPDATA%\company-tracker\roles-refresh.log`). Remove it with `Unregister-ScheduledTask CompanyTrackerRoles` |
| `npm run test:e2e` | Playwright tests in the installed Edge, on their own ports (5184 / 8798) |

Before committing: build, lint, `check:research` and `test:e2e` must pass. For a UI change, look at it rendered (a screenshot), not just the test result.

## Research rules

These matter more than any code convention here.

- **Verify from live sources; never from memory.** Funding, headcount, office locations, careers links and what a company does all come from a page opened during research. Search-result summaries have been wrong; open the page.
- **Every fact carries its evidence**: `{ value, source, asOf }`. If it can't be confirmed, keep the best lead with `unverified: true` and a `note` saying why, or `value: null, unverified: true`. Don't guess.
- **Depth is tiered** (`depth` on each company):
  - `pending`: on the list, not yet looked at.
  - `stub`: foreign with no US entity or office found. Name, sector, website, HQ, and the source for "none found". Nothing more is researched or refreshed.
  - `core`: has a US entity. Adds the careers link, home-area level and (where readable) the job board.
  - `full`: adds latest funding round and a headcount band. Only for targets (US entity and home-area level 1 or 2) and companies the user flags.
- **Home-area level**: the researched level for New York lives in `ny`; a level for any other home area lives in `areas.<home-area id>` (same shape, same rules). Where a company has no level for the current area, the targets view counts it when its own job board lists a role in the area.
- **New York level** means the New York City area: the five boroughs plus commutable New Jersey, Long Island, Westchester and southern Connecticut. Commutable New Jersey reaches NJ Transit commuter towns up to about 1h30 from Penn Station, such as Princeton, Monmouth County and Trenton/Hamilton (the user's decision, 2026-10-24). 1 = confirmed office, 2 = employees or open roles there but no office, 3 = none found. An upstate office (Syracuse, Rome, Buffalo) is level 3, with the office mentioned in the note. Always with a source and date.
- **Careers link**: prefer the job-board system (Greenhouse, Lever, Ashby, Workable) and record its board id, which is what lets the app read open roles. Link to the whole board; never filter or deep-link by team or location. If there is no careers page, say so and give the best contact path. Record when the link was checked.
- **Names**: the seed list was read from a low-resolution image. Check each name against the company's own site; keep the list's spelling in `mapName` when it differs and set `nameCheck`.
- **The user's fields are theirs**: status, roles that fit, warm connections, next step, notes. Research never sets them. They are not in `research/` at all.
- **Founding year is not tracked.**

## Adding companies, sectors or groups

No code changes are needed.

- A new sector: one entry in `research/sectors.json`.
- A new source list (e.g. a VC portfolio): one entry in `research/groups.json`, and files under `research/companies/<group-id>/`. Dedupe against existing companies; a company found in a second list gets a second entry in its `groups`, with `relevance` for lists that were filtered.
- An investor's portfolio job board (role source, not research): one entry in `research/vc-boards.json` with `kind` `getro` (jobs.<investor>.com boards) or `consider` (portfoliojobs.<investor>.com boards; the reader loads the page for its session token, as a browser does). `server/vcBoards.ts` keeps only NYC-area and US-remote roles; the app matches them to tracked companies by domain, then name, and labels the rest "Not in tracker". Index Ventures' board is not read: its search uses a key embedded in the page, which Claude Code's safety check blocks. Greylock uses `greylock-html` (its page has no feed; outside a browser it serves only the newest 60 roles). Y Combinator's Work at a Startup can't be read (it needs a login). When a look-alike board shares a tracked company's name (e.g. Ashby `rain` is a stablecoin firm, not Rain the wildfire company), list it in that company's `careers.notBoards` so its roles aren't matched to the company.
- Research aids: `node scripts/probe-boards.mjs "Name" id1 id2` checks which public job boards answer for candidate ids; `node scripts/merge-research.mjs patch.json` merges researched fields into the files by company id.

## Privacy

- The user's notes live only in the data file named by `DATA_FILE` in `server/.env` (outside the repo and outside OneDrive) or in browser storage. They never go in git and should not be pasted into chat. Don't read the data file.
- `research/` holds public facts only.

## Code map

```
home-area.json   the home area (name, place names, investor-board location filter)
research/        sectors.json, groups.json, companies/<group>/<sector>.json
src/data/        types, labels, research.ts (loads every research file)
src/store.ts     the user's own data (fields per company, status list, theme)
src/lib/         area (home area), views (saved views, needs-attention rules), jobs (open-roles client),
                 storage (localStorage or the data file via /api/data)
src/components/  CompanyTable, Board, CompanyPanel, StartupScreen, SaveBanner
server/          index.ts (/api/data, /api/jobs), jobs.ts (job-board readers), dataFile.ts
scripts/         check-research.ts, probe-boards.mjs, merge-research.mjs
tests/e2e/       Playwright specs; helpers.ts derives expected counts from the research files
```

## Things that will bite you

- **Storage starts before the store.** `src/main.tsx` awaits `initStorage()` and only then imports `App`. Nothing loaded before that may import `src/store.ts`.
- **Tests never touch the data file or the real job boards.** The fixture reports browser mode, blocks `/api/data`, and stands in for `/api/jobs`. Tests also run on their own ports, so an app the user has open is untouched. `other-area.spec.ts` runs against a second web server (5185) started with `HOME_AREA_FILE=tests/e2e/other-area.json` (Washington, DC).
- **Stopping a dev server on this machine**: stopping the command leaves child processes running. Stop them by port and confirm the ports are free. For a manual check, use spare ports (`WEB_PORT`, `API_PORT`) and a throwaway `DATA_FILE`, never 5183 / 8797.
- **Job-board ids collide.** A short id such as `apex` or `mach` may belong to a different company. Confirm a board against the company's own site or the roles it lists before recording it.
- **The local server answers only to localhost** (bound to 127.0.0.1, `Host` checked). Don't loosen it.
