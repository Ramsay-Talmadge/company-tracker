# Company Tracker

A personal project I built for my own 2026 job search: a local web app for tracking defense-tech and deep-tech companies. For each company it shows what the company does, whether it has a US entity and an office in your area, where its job board is, which open roles match what you're looking for, and where you stand with it.

It ships with research on about 425 companies, gathered October–November 2026. Every fact links to its source and the date it was checked; anything that couldn't be confirmed is marked **unverified**. Treat it as a snapshot: companies move, raise and hire.

![The tracker's main table: targets with sector, HQ, office level and open roles](docs/screenshot.png)

## Use it for your own search

It's built for one person on their own computer: no accounts, no cloud, your notes stay on your machine. It fits best if you're looking at defense, national security, space or deep tech (quantum, sensing, photonics, materials), but any role type works.

1. **Run it** (see [Running it](#running-it)). It opens on your targets.
2. **Set your area.** Edit `home-area.json`: the area's name, a short label, and the place names that show up in job locations there. It's set to the New York City area. For Washington, DC, for example:

   ```json
   {
     "id": "dc",
     "name": "Washington, DC area",
     "short": "DC",
     "description": "Washington, DC plus Northern Virginia and suburban Maryland",
     "places": ["washington, dc", "washington dc", "district of columbia", "arlington", "alexandria", "reston", "herndon", "tysons", "mclean", "chantilly", "bethesda", "rockville", "silver spring"],
     "cityNames": ["washington"],
     "considerLocations": ["Washington, District of Columbia"]
   }
   ```

   `places` match anywhere in a job's location. `cityNames` match only at the start, so "Washington" counts but "Seattle, Washington" doesn't. `considerLocations` is the location filter sent to some investors' job boards. Restart the app after changing it.

   The included research has office levels for New York only. In any other area, a company counts as a target when its job board lists a role in your area, so you get a useful list right away. You can research levels for your area too (see below).
3. **Set your role keywords.** In the **Roles** layout, edit the words matched against job titles. The defaults lean toward business development, strategy, operations, product and sales.
4. **Add companies.** Companies, sectors and source lists are plain JSON files in `research/`, and no code changes are needed. `CLAUDE.md` explains the format and the research rules (every fact needs a source and a date). It also works as instructions for an AI coding assistant such as Claude Code, which is how this research was done.

## Features

- **Views.** One click each: **Targets** (US entity and a presence in your area, shown when the app opens), All US, My pipeline, Flagged, Needs attention, No US footprint, Not yet researched, Everything. Filter by sector and search across companies and your notes.
- **Table and board.** A table of companies, or a board with one column per status for the companies you've given one.
- **Company page.** Every researched fact with its source and date, then the careers link and the company's open roles.
- **Open roles, kept fresh.** For companies on Greenhouse, Lever, Ashby or Workable, the app reads the public job board and shows how many roles are open, how many are in your area or remote, and which are new this week. Investors' portfolio job boards are read too, to catch roles at companies not yet tracked.
- **Roles for you.** Roles in your area or remote whose titles match your keywords, with a "new roles this week" banner.
- **Applications.** Track each role you apply to and its stage.
- **Your fields.** Status, next step, roles that fit, warm connections and notes. They start blank and are yours alone: research never sets or overwrites them.
- **Needs attention.** Next steps you've written, applications with no update in 14 days, new roles at companies you're tracking, and careers links that haven't been checked in a month.
- **Export CSV** of whatever view you're looking at.

## Office levels

Each US company gets a level for your area: 1 = confirmed office there, 2 = employees or open roles there but no office, 3 = none found.

For the included New York research, "New York" means the New York City area: the five boroughs plus commutable New Jersey (including NJ Transit commuter towns up to about 1h30 from Penn Station), Long Island, Westchester and southern Connecticut. An upstate office counts as level 3 and is mentioned in the note.

## How much is researched

Not every company gets the same depth. Foreign companies with no US entity or office are kept as stubs (name, sector, HQ, website) and hidden unless you open **No US footprint**. Companies with a US entity get a careers link, an office level and the open-roles check. Funding and headcount are researched for targets and for any company flagged for deeper research.

## Running it

Requires Node.js 20+.

```
npm install
npm run dev
```

Then open http://localhost:5183. The local API server runs on port 8797.

By default your notes are kept in the browser. To keep them in a file instead, copy `server/.env.example` to `server/.env` and set `DATA_FILE` to a full path outside the project (and outside any synced folder). The app then keeps a dated copy in a `backups` folder beside that file before the first save of each day. Use one window at a time: if your notes change in another window, this one stops saving and asks you to reload.

On Windows, `scripts/launch.ps1` is a convenience launcher for a desktop shortcut: it opens the app if it's already running, otherwise starts it in a minimized window.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app + local server with hot reload |
| `npm run build` | Type-check and production build |
| `npm run lint` | Lint with oxlint |
| `npm run check:research` | Check that every researched fact has a source and date or is marked unverified |
| `npm run roles:refresh` | Re-read every job board (handy as a weekly scheduled task) |
| `npm run test:e2e` | Browser tests (Playwright, using an installed Microsoft Edge) on their own ports |

## How it's built

React + TypeScript + Vite with Tailwind and a Zustand store, plus a small Hono server for the data file and job-board reads. Research lives in `research/` as JSON and is checked by `npm run check:research`. Built with Claude Code; project conventions and research rules are in `CLAUDE.md`.

## License

MIT. See [LICENSE](LICENSE).
