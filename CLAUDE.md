# CLAUDE.md

Guidance for Claude Code working in this repository.

## What this is

The planning system for **שבוע וולוז'ין** — the five-day, round-the-clock study week that closes
Midreshet Ein Prat's שנה ב' programme. A team of ~10 trainees recruits and schedules ~50 speakers
into a fixed grid; the instructor oversees. One record per lesson; every output (tracking table,
escorts list, speaker confirmation message, designer export, the reader, logistics lists) is
derived from it.

**It is a standalone project.** It has nothing to do with the Mishmar app (`Ein-Prat-work`): its
own repo, its own Supabase project, its own Google OAuth client. Do not import from, query, or
mirror that project.

**Stack:** React 19 · Vite 8 · TypeScript 7 · Tailwind 4 (Hebrew, RTL) on Cloudflare Pages ·
Supabase (Postgres + Auth + Realtime + Storage), no server code — all logic is SQL or browser.

The approved plan is `docs/DESIGN.md` — read it before building anything. Implementation-time
decisions that differ from it are in `docs/DECISIONS.md`. The owner's setup steps are in
`docs/SETUP.he.md`; the team's one-page guide is `docs/GUIDE.he.md` (also the site's «עזרה» page —
keep it to markdown-lite).

## Commands

```bash
npm install
npm run dev                       # demo mode (no env vars) — synthetic data, nothing saved
npm run typecheck && npm run test:unit && npm run build
export PG_ADMIN_URL=$(npm run -s pg:up)   # local PostgreSQL 16 for the SQL tests
npm run test:sql                  # schema vs a browser's roles (old + new Supabase defaults) + tests/parity: engine ≡ SQL
npm run test:e2e                  # Playwright: demo build + mock-Supabase build at 390 / 820 / 1440 px
npm run scan:pii                  # tracked files: phones, private e-mails, keys
bash scripts/test-guard.sh        # the Bash guard hook's allow/block cases
```

In the sandbox, never `playwright install`: point `PW_CHROMIUM` at the pre-installed
`/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell`
and pass `--trace off`. Run one Playwright process at a time (global-setup builds into fixed
folders). CI installs its own browser and runs the whole suite.

## Hard constraints

- **Personal data lives only in the database.** Phones, e-mails and addresses of speakers,
  families and drivers never enter git — not in code, fixtures, docs or commit messages. Fixtures
  are synthetic. `.gitignore` excludes spreadsheets/documents/PDFs/CSVs, the hook blocks staging
  them, `scripts/pii-scan.mjs` and gitleaks run in CI. Last year's files are imported through the
  app, in the browser, straight into the database.
- **The browser holds the publishable key**, so the permission model lives in
  `supabase/schema.sql`: it REVOKEs everything from `anon`/`authenticated` and grants back an
  explicit list at the end of the file. `tests/sql/schema.test.ts` pins the exact set of
  functions each role may execute — a new browser-callable function means updating that list
  on purpose — that every function in `public` and `app` pins its `search_path`, and that anon's
  SECURITY DEFINER functions are exactly the six link functions (SETUP «Security Advisor» says which
  advisor warnings remain, and why). Helpers live in schema `app` (not exposed); browser RPCs in `public`.
- **Schema changes:** edit `supabase/schema.sql` (it must stay idempotent — the owner re-runs the
  whole file in the SQL Editor), bump `public.schema_version()` **and**
  `src/lib/schema.ts → EXPECTED_SCHEMA_VERSION` in the same commit, and tell the user to re-run it.
- **No service_role / secret key and no `.env` anywhere.** The only build variables are
  `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`, set in Cloudflare (Production only);
  previews build without them and run in demo mode.
- **Never invent content:** speakers, dates, contacts, amounts. Unknown stays TBD; thresholds the
  user has not confirmed are labelled «הצעה».
- **Git:** work on `Volozin`; `main` (production) changes only through a pull request the user
  approves. `.claude/hooks/guard-bash.sh` blocks pushes to main, force pushes, and staging
  personal-data files.
- **Hebrew UI:** RTL; address the team gender-neutrally («מדריך/ה»); generated messages to a
  speaker take the speaker's gender. No emoji (a warning's mark is `SeverityMark`). A time range
  inside a Hebrew string takes an LRM (`dayRange`/`LRM`, `src/domain/time.ts`); in JSX, its own
  `<bdi dir="ltr">`.

## Shape of the code

- **Screens never call Supabase.** Each area has a port on `DataPort` (`src/data/port.ts`):
  `port.speakers`, `port.rota`, `port.sources` … each with a `Supabase*` twin (real) and a `Demo*`
  twin (synthetic, in memory). `npm run dev` with no env vars is the demo.
- **Two implementations, held equal.** The grid's commands are SQL functions and
  `src/data/engine.ts` (behind the demo); `docs/CONTRACT.md` says what each does and
  `tests/parity` runs the same scenarios on both. Change both together. The same goes for every
  `x ≡ app.x` pair named in the code map (a TS rule and its SQL twin). The rota has no engine: its
  twins share `src/testing/rotaCases.ts`.
- **Writes:** the grid, the pool, the stages, kk and the memorial plans change only through
  functions in `public` (helpers in schema `app`); `authenticated` reads the grid's tables only. Settings, knowledge and
  the rota are direct writes under RLS, kept by column grants and a guard trigger per table, and
  cleaned first in the browser by the same rules (`src/data/*Rules.ts`, `src/data/rota.ts`).
- **Personal data never travels in bulk.** Speaker contacts, transport details, a family's
  contact, group and cohort phones, import notes: read only through their own functions (one
  speaker or lesson at a time, or one call for a logistics list), never in `load_week` / a Week, Realtime, the offline copy (`WEEK_KEYS`, `PERSONAL_KEYS`,
  `assertWeekOnly`), a link or a file except the archive's personal-data file; the purge after the
  week deletes them.
- **anon** reaches `ping` and six link functions, keyed by a token; every link problem is the one
  refusal `link_invalid`. The Security Advisor shows 80 warnings; a new SECURITY DEFINER function
  adds one, so say so in the PR.
- **Every schema version** adds a base to `tests/sql/upgrade.test.ts` (the commit production
  runs) and drops the oldest, so three remain; an archive file that changes shape bumps the
  archive's `format_version`.
- **Who sees which screen:** `src/data/gate.ts` (from `public.whoami()` alone); what a member may
  do: `actorIn` in `src/screens/weekStore.tsx`. Every screen's kit: `Button`, `Confirm`, `useFocusBack`,
  `Fold` in `src/screens/settings/kit.tsx`; a panel is a `Sheet` of `Section`s (`src/grid/Panels.tsx`). The design
  tokens are in `src/index.css` (Ein Prat's design system; the grid's data colours are not the
  brand's).

| Where | What |
|---|---|
| `supabase/schema.sql` | the whole database, re-run whole by the owner; `seed_gate.sql` the practice week |
| `src/data/` | ports, the engine, the browser-side cleaners |
| `src/domain/`, `src/rules/` | pure rules and warnings, each with its test |
| `src/exports/` | pure builders of every output (CSV/xlsx through `guardCell`) |
| `src/grid/`, `src/screens/<area>/` | the week grid and its lenses; one folder per screen |
| `src/screens/public/` | the link pages `/e`, `/k`, `/s` (outside the whoami gate) |
| `src/import/`, `src/reader/`, `src/offline/` | last year's import, the reader PDF, the service worker |
| `tests/sql/`, `tests/parity/`, `tests/e2e/` | PostgreSQL 16 (`bootstrap.sql`), engine ≡ SQL, Chromium on a demo and a mock build |

## Where the detail lives

- `docs/CODEMAP.md` — one paragraph per area (the speakers, the stages, outputs, links and kk,
  sources and the reader, memorial, offline, the import, after the week, the rota, the reset's
  phases, v20's cohorts / staff / presentations, the logistics areas and the escorts' page, v22's «צוות לוגיסטיקה»): files, rules, twins, tests. **Read the paragraph
  for the area you touch, not the whole file.**
- `docs/DESIGN.md` — the approved plan; `docs/DECISIONS.md` — what changed from it and why;
  `docs/CONTRACT.md` — every command's behaviour; `docs/SETUP.he.md` — the owner's setup steps;
  `docs/GUIDE.he.md` — the team's guide, also the site's «עזרה» page (markdown-lite only).

## Work in proportion to the change

The bar for quality is the same for every change; the process around it scales with the change
and its risk. A short note from the owner gets a small change, not a project.

- **Scope first.** Do what was asked. A plan marks what the owner asked for and what you would
  add; additions wait unless the owner says now. Everything a round of the owner's notes needs
  from the database goes into ONE schema version and one PR (one merge, one run of the file); what
  needs no schema change may ship before it.
- **The checks are never skipped.** Typecheck, unit tests, the SQL tests when SQL changed, build,
  `scan:pii`; locally the e2e specs the change touches, and CI runs the whole suite.
- **Depth follows risk, not the size of the diff.** Personal data, permissions, the anon surface,
  a schema change or money get a dedicated review and failing-first tests. Wording or layout on
  one screen needs no agents at all.
- **Agents only where they pay:** parallel builders only when the work splits into separate
  files; one review round, each finding verified before it is fixed; the fixes are reviewed again
  only when they touch one of the risky areas above. No screenshots unless asked.
- **Docs in proportion:** DECISIONS takes a few lines per real decision; CONTRACT changes with a
  command's behaviour, GUIDE with what the team sees, SETUP with the owner's step, CODEMAP only
  with a new area or file pattern.
- **Skills** (`.claude/skills/`): `quick` — a small change, or whenever the owner says «מהיר»;
  `schema-change` — the checklist for a schema version; `rota-table` — every place a rota table
  is wired; `ship` — checks, the e2e specs per area, the PR, and the production check.
- The owner can always ask for more («יסודי») or less («מהיר»).
