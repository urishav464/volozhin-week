---
name: ship
description: Use when code is finished and needs to reach main — the local checks, which e2e specs to run for the files changed, the commit, the Hebrew PR, watching CI, and after the owner runs schema.sql the read-only production check.
---

# From finished code to production

## Checks (never skipped)

```bash
npm run typecheck && npm run test:unit && npm run build && npm run scan:pii && bash scripts/test-guard.sh
export PG_ADMIN_URL=$(npm run -s pg:up) && npm run test:sql      # when SQL changed
PW_CHROMIUM=/opt/pw-browsers/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell \
  npx playwright test tests/e2e/<specs> --trace off                # one Playwright process at a time
```

Locally, run only the e2e specs the change touches; CI runs the whole suite.

| Files changed | e2e specs |
|---|---|
| `src/screens/logistics/LogisticsHome*`, `tasks.ts`, `dashboard.ts` | `logistics-home` |
| `src/screens/logistics/rota/*`, `src/data/*rota*` | `rota`, plus `food` (food page), `staff` (staff shifts) |
| transports, payments, `src/screens/stages/*`, `src/domain/stages.ts` | `lesson-page`, `stages`, `approvals` |
| `src/grid/*`, `WeekScreen.tsx` | `grid`, `week-views` |
| `src/screens/speakers/*` | `speakers`, `speakers-page` |
| escorts | `escorts`, `links` |
| `src/screens/public/*`, links, kk | `links` |
| `src/screens/memorial/*` | `memorial` |
| `src/reader/*`, sources | `reader` |
| `src/screens/outputs/*`, `src/exports/*` | `outputs` |
| `src/import/*` | `import` |
| after the week, purge | `after` |
| `src/screens/settings/*` | `settings` |
| the homes: `src/screens/home/*`, `src/domain/pipeline.ts` («המרצים שלי», «תמונת מצב») | `home` |
| «ימים» (`src/screens/myday/*`, `src/domain/myDay.ts`) | `staff` |
| `src/offline/*` | `offline` |
| shell, navigation, header | `shell` |
| guests' site, presentations | `guests`, `presentations` |

## Commit and PR

- Work on `Volozin`. End the commit message with the session's trailer lines.
- `git push -u origin Volozin`.
- Open the PR with REST, since `gh pr` is unavailable:
  `gh api repos/urishav464/volozhin-week/pulls -f title='…' -f head=Volozin -f base=main -F body=@<file>`.
- PR body, in Hebrew, short:
  - the title says what changed;
  - one line on the database: «יש שינוי במסד הנתונים — אחרי המיזוג מריצים את `supabase/schema.sql` פעם אחת», or «אין שינוי במסד הנתונים»;
  - «מה משתנה»: what the team will see, in bullets;
  - «המסד» (only with a schema change): tables, functions, migration, the Advisor count;
  - «בדיקות»: the numbers, and what the review found and fixed;
  - «אחרי המיזוג»: the owner's steps.
- Watch CI: `gh api repos/urishav464/volozhin-week/commits/<sha>/check-runs --jq '.check_runs[] | "\(.name) \(.conclusion)"'`.
  Red CI on your PR is yours: find the root cause, fix and push. Never skip a test.

## Production check (read-only, after the owner says the file ran)

Never write to production. Query:

```sql
select public.schema_version() as version,
       -- one line per object the version added or dropped, e.g.:
       to_regprocedure('app.<new_helper>(<args>)') is not null as new_helper,
       exists (select 1 from information_schema.columns
               where table_schema = 'public' and table_name = '<t>' and column_name = '<c>') as new_column;
-- and a count of what the migration converted (counts only, never personal values)
```

Then check the security advisors: the warnings must equal the count in CLAUDE.md, plus the
known information note on `share_link_hits`. Report it to the owner in a few lines.
