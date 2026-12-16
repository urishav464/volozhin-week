---
name: schema-change
description: Use when a change needs supabase/schema.sql — a table, column, policy, function, grant or data migration. The checklist for one schema version — what to bump, which twins and tests to touch, what to tell the owner, and the read-only production check after the owner runs the file.
---

# One schema version

**One version per round.** Everything a round of the owner's notes needs from the database goes
into ONE version and ONE PR — not a version per feature. UI-only work may ship before it.

Before editing, read the `docs/CODEMAP.md` paragraph of the area and its latest DECISIONS entry.

## The checklist

1. **`supabase/schema.sql`** — the owner re-runs the WHOLE file, so it must stay idempotent:
   `create table if not exists`, `add column if not exists`, `create or replace function`,
   `drop policy if exists` before `create policy`, `drop trigger if exists` before `create trigger`.
   A data migration runs once: guard it (e.g. inside a block that runs only while the old column
   exists) so a second run changes nothing.
   - Helpers in schema `app` (never granted to the browser); browser RPCs in `public`.
   - Every function: `set search_path = ''` (the catalog test fails otherwise).
   - Grants live at the end of the file. Direct-write tables get column grants — never ids,
     `edition_id`, or stamps the database sets (`now()`).
2. **Version:** bump `public.schema_version()` (near the top) **and** `EXPECTED_SCHEMA_VERSION` in
   `src/lib/schema.ts`, in the same commit.
3. **Twins — change both sides together:**
   - grid / stages / pool / kk / memorial commands → `src/data/engine.ts` + a scenario in
     `tests/parity` (pin each step's answer with `is`, so two twins agreeing on a wrong answer still fail);
   - rota tables → see the `rota-table` skill;
   - settings → `src/data/demoSettings.ts`.
4. **The browser's reach:** a `public` function added or dropped → update the pins in
   `tests/sql/schema.test.ts` on purpose. Each SECURITY DEFINER function in `public` that
   `authenticated` or `anon` can execute is one Security Advisor warning: update the count in
   CLAUDE.md («The Security Advisor shows N warnings») and in the SETUP entry.
5. **A new refusal code** → `src/errors.ts` (its Hebrew sentence) and the error lists in `docs/CONTRACT.md`.
6. **Personal data** (phones, e-mails, addresses, family contacts, transport details): its own read
   function, one row or one logistics list at a time; never in `load_week` / `WEEK_KEYS`, Realtime
   or the offline copy (add the key to `PERSONAL_KEYS` in `src/offline/snapshot.ts`); deleted by
   `purge_edition_private`; `public/privacy.html` says who sees it.
7. **Next year:** a table the next edition should inherit → `start_edition` and its dry run
   `start_edition_preview` (and DemoSettings); state what is deliberately not carried (marks, «נשלח»).
8. **Archive:** a file whose shape changes → bump `format_version` in `src/exports/archive.ts`
   and extend its comment.
9. **Realtime:** the publication's add/drop loop is at the end of the file; rota and personal
   tables stay out of it.
10. **`tests/sql/upgrade.test.ts`:** add a base `{ commit: <the commit production runs>, version }`
    and drop the oldest, so three remain. Seed the old shape's data, assert what the migration
    makes of it, and the catalog must equal a fresh install.

## Tests

- Touching permissions, personal data or money: write the SQL tests FIRST and show they fail on
  the base commit — allowed and refused for each caller that matters: the lesson's handler,
  another content member, an edition admin, `logistics`, `logistics_staff`, another edition's
  member, an archived edition, a practice week, an inactive member, a global admin, anon.
- `export PG_ADMIN_URL=$(npm run -s pg:up)` then `npm run test:sql` (SQL + parity); also
  typecheck, unit, build, `scan:pii`, `bash scripts/test-guard.sh`, and the touched e2e specs
  (map in the `ship` skill).

## Review

One dedicated review when the version touches permissions, personal data, the anon surface or
money; verify each finding before fixing; the fixes are reviewed again only when they touch one
of those areas. Otherwise one ordinary review round, or none for a mechanical change.

## Docs (short)

- DECISIONS «גרסה N»: the decisions only, a few lines each.
- CONTRACT: when a command's behaviour changes.
- SETUP: move «העדכון האחרון» to the new version — what the run does, the Advisor count, and
  «אחרי ההרצה» (what the owner checks or fills in afterwards).
- GUIDE: when what the team sees changes.

## After the merge

Tell the owner to run the whole `schema.sql` once in the SQL Editor (from `main`, after
Cloudflare deployed). When they say it ran, do the production check in the `ship` skill.
