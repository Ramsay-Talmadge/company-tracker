# Company Tracker

A personal tool for running a job search across defense-tech and deep-tech companies: what each company does, whether it has a US entity and a New York presence, where its job board is, and where you stand with it.

- **Views.** One click each: **NYC targets** (US entity and a New York presence of level 1 or 2, shown when the app opens), All US, My pipeline, Flagged, Needs attention, No US footprint, Not yet researched, Everything. Filter by sector and search across companies and your notes.
- **Table and board.** A table of companies, or a board with one column per status for the companies you've given one.
- **Company page.** Every researched fact with a link to its source and the date it was checked; anything that couldn't be confirmed is marked **unverified**. Below that, the careers link and the company's open roles.
- **Open roles, kept fresh.** For companies on Greenhouse, Lever, Ashby or Workable, the app reads the public job board and shows how many roles are open, how many are in New York or remote, and which are new this week. It re-reads the boards when you open the app if the last read is over a day old, or when you press **Check roles now**.
- **Your fields.** Status, next step, roles that fit, warm connections and notes. They start blank and are yours alone: research never sets or overwrites them.
- **Needs attention.** Next steps you've written, applications with no update in 14 days, new New York or remote roles at companies you're tracking, and careers links that haven't been checked in a month.
- **Export CSV** of whatever view you're looking at.

## New York levels

"New York" means the New York City area: the five boroughs plus commutable New Jersey, Long Island, Westchester and southern Connecticut. 1 = confirmed office there. 2 = employees or open roles there, but no office. 3 = none found. An upstate office counts as level 3 and is mentioned in the note.

## How much is researched

Not every company gets the same depth. Foreign companies with no US entity or office are kept as stubs (name, sector, HQ, website) and hidden unless you open **No US footprint**. Companies with a US entity get a careers link, a New York level and the open-roles check. Funding and headcount are researched for NYC targets and for any company you tick **Flag for deeper research** on.

## Where your data lives

- **Researched facts** are in the `research` folder of this project. Public information only.
- **Your notes** are in the file named by `DATA_FILE` in `server/.env` (on this PC: `C:\Users\romeo\AppData\Local\company-tracker\data.json`), outside the project and outside OneDrive, so they stay on this computer. A dated copy is kept in a `backups` folder beside it before the first save of each day. The header shows where notes are being saved.
- Use one window at a time. If your notes change in another window, this one stops saving and asks you to reload.

## Running it

Requires Node.js 20+.

**Easiest:** double-click **Company Tracker** on the desktop. It starts the app if it isn't already running and opens it in your browser. The app runs in a minimized "cmd.exe" window on the taskbar; close that window to stop it. (The shortcut runs `scripts/launch.ps1`.)

Or in VS Code: **Terminal → New Terminal**, then paste

```
cd "C:\Users\romeo\OneDrive\Desktop\Projects\company-tracker"; npm run dev
```

and open http://localhost:5183. Leave the terminal open while you use it.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Web app + local server with hot reload |
| `npm run build` | Type-check and production build |
| `npm run lint` | Lint with oxlint |
| `npm run check:research` | Check that every researched fact has a source and date or is marked unverified |
| `npm run test:e2e` | Browser tests (Playwright, using installed Edge) on their own ports |

Project conventions and research rules are in `CLAUDE.md`.
