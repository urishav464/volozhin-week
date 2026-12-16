---
name: rota-table
description: Use when adding or changing a table or column of the logistics rota (תורנויות, מכינות, צוות, אוכל וקניות, מוצ"ש) — the direct-write-under-RLS pattern and every file a rota table is wired through. Use together with the schema-change skill.
---

# A rota table

The rota has no engine: the SQL guard and the browser cleaner are the twins, and they share the
cases in `src/testing/rotaCases.ts`. Copy the most recent table of the same kind — v24's
`rota_shop_runs` / `rota_shop_extras` — rather than inventing a shape.

## In `supabase/schema.sql`

- `create table if not exists public.rota_x (id …, edition_id bigint not null references public.editions on delete cascade, …)`;
  a child of another rota row references it by `(parent_id, edition_id)` so it can never cross editions.
- `create index if not exists rota_x_edition on public.rota_x (edition_id)`; `enable row level security`.
- A guard trigger `app.rota_x_guard()` (before insert or update) — cleans and refuses with the
  same codes as the browser cleaner (`bad_value`, `duplicate`, …).
- Policies: read `app.can_see_edition(edition_id)`; insert, update, delete `app.may_write_rota(edition_id)`.
- Grants at the end of the file: `select, delete`, then column-level `insert (…)` and
  `update (…)` — never `id`, `edition_id` or a stamp the database sets.
- `load_rota` returns the new key; `start_edition` carries it (or says why not) and
  `start_edition_preview` counts it; the Realtime loop at the end of the file drops it.
- A phone or other personal field never goes in a rota table: it goes in its own
  `rota_*_contacts` table behind `app.may_see_rota_contacts`, read by `get_rota_contacts`,
  never in `load_rota`, and the purge deletes it.

## In the browser

- `src/data/rota.ts`: the row type, the `RotaStore` key and its empty value, and the cleaner (≡ the guard).
- `src/data/supabaseRota.ts`: the mapping in `load`, and the writes — always `.select("id")`, so a
  write RLS silently drops comes back as a refusal instead of «ok».
- `src/data/demoRota.ts`: the same rules on the in-memory store (who may write included).
- `src/data/demoSettings.ts`: the `start_edition` carry and the preview count.
- `src/exports/archive.ts`: `rota.json` carries it; bump `format_version`.

## Tests

- `src/testing/rotaCases.ts`: the shared cases, run on both twins.
- `tests/sql/rota.test.ts` (or the version's own file): the guard, the policies per role.
- `tests/sql/upgrade.test.ts`: add the table to `ROTA_TABLES`.
- `src/data/rotaPorts.test.ts`: the demo twin's reads and writes.
- e2e: `rota.spec.ts`, plus `food.spec.ts` / `staff.spec.ts` / `logistics-home.spec.ts` when
  their page shows it.
