// «תורנויות» (v16) in the database, as the roles a browser gets (docs/CONTRACT.md «תורנויות»): every shared case of
// src/testing/rotaCases.ts, each sent as the Supabase port sends it (an INSERT/UPDATE/DELETE under RLS, or the RPC) and
// read back by the port's rule (23505 → the table's code, 23503 → stale on an INSERT/UPDATE and in_use on a DELETE, an
// apply both stale; 23514/22P02 → bad_value, P0001 → its message, 42501 or no row → forbidden) — DemoRota runs the same
// table (src/data/rotaPorts.test.ts); the composite foreign keys that keep a row in its edition; who writes (an
// edition's admins, its logistics members while it is live) and who reads (the edition's team; nobody else); the
// fair suggestion's apply, all or nothing; the shifts the week has (app.rota_shift_active ≡ rotaShiftActive, value for
// value); the group heads' phones (a role × edition-kind matrix, get_rota_contacts ≡ the per-group rule, never in
// load_rota); the browser's cleaners ≡ the guards; the purge, the move to next year, and deleting an edition.
// Synthetic values only: no scanner takes these phones for real ones.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { cleanCohortFields, cleanHeadPhone, cleanLetter, cleanShifts, cleanStaffWho, EMPTY_ROTA, LAST_YEAR_DUTIES, type ShiftIndex } from "../../src/data/rota";
import { rotaShiftActive, rotaSlots } from "../../src/domain/rota";
import type { Day } from "../../src/domain/time";
import type { RotaShiftsSetting } from "../../src/domain/types";
import { PERSONAL_KEYS } from "../../src/offline/snapshot";
import { type FoodState, type LodgingState, MISSING_ID, ROTA_ADMIN_CASES, ROTA_CASES, ROTA_FIXTURE, type RotaCase } from "../../src/testing/rotaCases";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const KINDS = ["live", "practice", "demo", "archived", "archive"] as const;
type Kind = (typeof KINDS)[number];
const ROLES = ["content", "logistics", "admin"] as const;
type Role = (typeof ROLES)[number];
/** The member of one edition in one role. */
const member = (kind: Kind, role: Role) => `${role}.${kind}@example.org`;
const L = member("live", "logistics");
const C = member("live", "content");
const ED_ADMIN = member("live", "admin");
const OTHER = "other@example.org"; // content in another live real edition
const OTHER_LOGISTICS = "other.logistics@example.org";
const INACTIVE = "inactive@example.org"; // a deactivated logistics member of the live edition
const STRANGER = "stranger@example.org";
const LABEL = "תשפ\"ז";
const PHONE = "555 0100 61";
const PHONE_2 = "555 0100 62";
const SEVEN = ["cohorts", "presence", "groups", "duties", "assignments", "staff_shifts", "prep_tasks", "cohort_duties", "meal_settings", "meal_items", "shop_runs", "shop_extras", "lodgings", "lodging_stays"]
  .map((t) => `rota_${t}`);   // v20: and the cohorts' duties; v24: and the food's four; v31: and the lodging's two
/** The port's code for a unique violation, by table (CONTRACT «תורנויות», the port). */
const UNIQUE: Record<string, string> = { rota_cohorts: "rota_letter_taken", rota_groups: "rota_group_taken", rota_duties: "rota_duty_exists", rota_assignments: "rota_group_busy", rota_lodgings: "rota_lodging_exists", rota_lodging_stays: "duplicate" };

type Run = (who: string, sql: string, params?: unknown[]) => Promise<pg.QueryResult>;
type Ids = Record<string, number>;

/** A foreign key's refusal as the port reads it (supabaseRota.ts `one(q, unique, fk)`): on an INSERT/UPDATE the row it points at is gone or another edition's (`stale`); on a DELETE a row still points at it (`in_use`). */
type Fk = "stale" | "in_use";
const DELETE = { row: true, fk: "in_use" } as const;

/** What the Supabase port makes of a database error (src/data/supabaseRota.ts). In an apply, a row taken or gone meanwhile is `stale`. */
function portCode(e: unknown, table: string, opts: { apply?: boolean; fk?: Fk } = {}): string {
  const err = e as { code?: string; message: string };
  switch (err.code) {
    case "23505":
      return opts.apply ? "stale" : (UNIQUE[table] ?? `unmapped 23505 on ${table}`);
    case "23503":
      return opts.apply ? "stale" : (opts.fk ?? "stale");
    case "23514":
    case "22P02":
      return "bad_value";
    case "P0001":
      return err.message;
    case "42501":
      return "forbidden";
    default:
      return `error ${err.code}: ${err.message}`;
  }
}

/** One write as the port reads its answer: an UPDATE or DELETE that matched no row it may write is `forbidden`; a DELETE passes `DELETE` (its 23503 is `in_use`). */
async function attempt(table: string, p: Promise<pg.QueryResult>, opts: { apply?: boolean; row?: boolean; fk?: Fk } = {}): Promise<string> {
  try {
    const r = await p;
    return opts.row && r.rowCount === 0 ? "forbidden" : "ok";
  } catch (e) {
    return portCode(e, table, opts);
  }
}

/** A cleaner of src/data/rota.ts: its value, or its refusal's code. */
function ts<T>(f: () => T): { ok: T } | { code: string } {
  try {
    return { ok: f() };
  } catch (e) {
    return { code: (e as { code?: string }).code ?? String(e) };
  }
}

describe("תורנויות (v16)", () => {
  const dbName = `vw_rota_${process.pid}`;
  let db: pg.Client;
  const ed = {} as Record<Kind, number>;
  let other: number;
  const memberId: Record<string, number> = {};

  /** One transaction, always rolled back: each statement as the owner or a Google member, under its own savepoint. */
  async function inTx<T>(fn: (run: Run) => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      const run: Run = async (who, sql, params = []) => {
        await db.query("savepoint s");
        try {
          if (who === "owner") await db.query("reset role");
          else {
            await db.query("set local role authenticated");
            await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(who))]);
          }
          const r = await db.query(sql, params);
          await db.query("release savepoint s");
          return r;
        } catch (e) {
          await db.query("rollback to savepoint s");
          throw e;
        } finally {
          await db.query("reset role");
        }
      };
      return await fn(run);
    } finally {
      await db.query("rollback");
      await db.query("reset role");
    }
  }
  const val = async (run: Run, who: string, sql: string, params: unknown[] = []) => Object.values((await run(who, sql, params)).rows[0] ?? {})[0];
  const num = async (run: Run, who: string, sql: string, params: unknown[] = []) => Number(await val(run, who, sql, params));

  /** ROTA_FIXTURE in an edition, as the owner (through the guards): ref → id; `A1` is the fixture's assignment; «MISSING» an id nothing has. */
  async function fixture(run: Run, edition: number): Promise<Ids> {
    const ids: Ids = { MISSING: MISSING_ID };
    for (const c of ROTA_FIXTURE.cohorts) {
      ids[c.ref] = await num(run, "owner",
        `insert into public.rota_cohorts (edition_id, letter, name, trainees, diet_veg, diet_gf, diet_both, contact_name, sort,
                                          staff, staff_diet_veg, staff_diet_gf, staff_diet_both, staff_lodge_m, staff_lodge_f)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) returning id`,
        [edition, c.letter, c.name, c.trainees, c.diet_veg, c.diet_gf, c.diet_both, c.contact_name, c.sort,
         c.staff, c.staff_diet_veg, c.staff_diet_gf, c.staff_diet_both, c.staff_lodge_m, c.staff_lodge_f]);
    }
    for (const d of ROTA_FIXTURE.duties) {
      ids[d.ref] = await num(run, "owner",
        "insert into public.rota_duties (edition_id, name, description, need_morning, need_afternoon, need_night, min_people, sort) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id",
        [edition, d.name, d.description, d.need_morning, d.need_afternoon, d.need_night, d.min_people, d.sort]);
    }
    // v20: the duties each cohort helps in, before the groups (a group needs a cohort that helps)
    for (const x of ROTA_FIXTURE.cohortDuties) {
      await run("owner", "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3)", [edition, ids[x.cohort], ids[x.duty]]);
    }
    for (const g of ROTA_FIXTURE.groups) {
      ids[g.ref] = await num(run, "owner", "insert into public.rota_groups (edition_id, cohort_id, number, size, head_name) values ($1, $2, $3, $4, $5) returning id",
        [edition, ids[g.cohort], g.number, g.size, g.head_name]);
    }
    for (const a of ROTA_FIXTURE.assignments) {
      ids.A1 = await num(run, "owner", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, $2, $3, $4, $5) returning id",
        [edition, a.day, a.shift, ids[a.duty], ids[a.group]]);
    }
    // v24: the food — Monday's dinner cooked for 50, an item of its menu, a run «מוצ״ש» with a line of its own and a mark
    const f = ROTA_FIXTURE.food;
    await run("owner", "insert into public.rota_meal_settings (edition_id, day, start_min, kind, base_n) values ($1, $2, $3, $4, $5)", [edition, f.meal.day, f.meal.start_min, f.meal.kind, f.meal.base_n]);
    ids[f.item.ref] = await num(run, "owner", "insert into public.rota_meal_items (edition_id, day, start_min, name, qty, unit, diet, sort) values ($1, $2, $3, $4, $5, $6, $7, 1) returning id",
      [edition, f.item.day, f.item.start_min, f.item.name, f.item.qty, f.item.unit, f.item.diet]);
    ids[f.run.ref] = await num(run, "owner", "insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, $2, $3, $4) returning id", [edition, f.run.name, f.run.day, f.run.time_min]);
    ids[f.line.ref] = await num(run, "owner", "insert into public.rota_shop_extras (edition_id, run_id, kind, name, qty, unit, sort) values ($1, $2, 'line', $3, $4, $5, 1) returning id",
      [edition, ids[f.run.ref], f.line.name, f.line.qty, f.line.unit]);
    await run("owner", "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', $3)", [edition, ids[f.run.ref], f.mark]);
    // v31: the lodging — three buildings, and 5 of «א»'s men in H1 on Monday night
    const h = ROTA_FIXTURE.lodging;
    for (const b of h.buildings) {
      ids[b.ref] = await num(run, "owner", "insert into public.rota_lodgings (edition_id, name, kind, gender, beds, map_x, map_y, map_angle, sort) values ($1, $2, $3, $4, $5, $6, $7, $8, $9) returning id",
        [edition, b.name, b.kind, b.gender, b.beds, b.map_x, b.map_y, b.map_angle, b.sort]);
    }
    ids[h.stay.ref] = await num(run, "owner", "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, $3, $4, $5, $6, $7) returning id",
      [edition, ids[h.stay.lodging], h.stay.day, ids[h.stay.cohort], h.stay.who, h.stay.gender, h.stay.people]);
    return ids;
  }

  /** v31: the edition's lodging as a case compares it (LodgingState), in load_rota's order. */
  async function lodgingOf(run: Run, edition: number): Promise<Required<LodgingState>> {
    const rows = async (sql: string) => (await run("owner", sql, [edition])).rows;
    return {
      buildings: (await rows("select name, kind, gender, beds, map_x, map_y, map_angle from public.rota_lodgings where edition_id = $1 order by sort, id")).map((l) => [l.name, l.kind, l.gender, l.beds, l.map_x, l.map_y, l.map_angle]),
      stays: (await rows(`select l.name, s.day, c.letter, s.who, s.gender, s.people from public.rota_lodging_stays s join public.rota_lodgings l on l.id = s.lodging_id
                            join public.rota_cohorts c on c.id = s.cohort_id where s.edition_id = $1 order by s.day, s.lodging_id, s.cohort_id, s.who`)).map((s) => [s.name, s.day, s.letter, s.who, s.gender, s.people]),
    };
  }

  /** v24: the edition's food as a case compares it (FoodState), each list in load_rota's order. */
  async function foodOf(run: Run, edition: number): Promise<Required<FoodState>> {
    const rows = async (sql: string) => (await run("owner", sql, [edition])).rows;
    return {
      meals: (await rows("select day, start_min, kind, base_n, catering_sent_at is not null as sent from public.rota_meal_settings where edition_id = $1 order by day, start_min"))
        .map((m) => [m.day, m.start_min, m.kind, m.base_n, m.sent]),
      items: (await rows("select day, start_min, name, qty, unit, diet from public.rota_meal_items where edition_id = $1 order by day, start_min, sort, id"))
        .map((i) => [i.day, i.start_min, i.name, Number(i.qty), i.unit, i.diet]),
      runs: (await rows("select name, day, time_min from public.rota_shop_runs where edition_id = $1 order by day, time_min, id")).map((r) => [r.name, r.day, r.time_min]),
      lines: (await rows("select name, qty, unit, bought from public.rota_shop_extras where edition_id = $1 and kind = 'line' order by run_id, sort, id")).map((x) => [x.name, x.qty, x.unit, x.bought]),
      marks: (await rows("select line_key from public.rota_shop_extras where edition_id = $1 and kind = 'mark' order by run_id, sort, id")).map((x) => x.line_key),
    };
  }

  /** The fixture and one row of each other table: A on campus Monday morning, a staff shift, a preparation. */
  async function fuller(run: Run, edition: number): Promise<Ids> {
    const ids = await fixture(run, edition);
    await run("owner", "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 1, 0)", [edition, ids.A]);
    ids.S = await num(run, "owner", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 1, 510, 780, 'איש/אשת צוות לדוגמה') returning id", [edition]);
    ids.P = await num(run, "owner", "insert into public.rota_prep_tasks (edition_id, text, cohort_id, sort) values ($1, 'הכנה לדוגמה', $2, 1) returning id", [edition, ids.A]); // v23: a cohort's
    return ids;
  }

  /** Everything of an edition's rota (and its settings), to prove a refusal changed nothing. */
  async function state(run: Run, edition: number): Promise<string[]> {
    const out: string[] = [];
    for (const t of SEVEN) out.push(String(await val(run, "owner", `select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) from public.${t} x where x.edition_id = $1`, [edition])));
    out.push(String(await val(run, "owner",
      "select md5(coalesce(string_agg(c::text, '|' order by c::text), '')) from public.rota_group_contacts c join public.rota_groups g on g.id = c.group_id where g.edition_id = $1", [edition])));
    out.push(String(await val(run, "owner", "select md5(coalesce(string_agg(c::text, '|' order by c::text), '')) from public.rota_cohort_contacts c where c.edition_id = $1", [edition])));
    out.push(String(await val(run, "owner", "select settings::text from public.editions where id = $1", [edition])));
    return out;
  }

  /** One shared case, sent as SupabaseRota sends it — the raw values, not cleaned first: the guards are the backstop. */
  async function perform(run: Run, who: string, edition: number, ids: Ids, c: RotaCase): Promise<string> {
    switch (c.op) {
      case "addCohort": {
        // the columns the case gives (v19 can_drive, v20 the numbers and the contact's name, v23 the staff's; absent: the columns' defaults), a null sent as null
        const extra = ([
          "trainees", "diet_veg", "diet_gf", "diet_both", "contact_name", "can_drive", "staff", "staff_diet_veg", "staff_diet_gf", "staff_diet_both", "staff_lodge_m", "staff_lodge_f",
        ] as const).filter((k) => k in c.args);
        const cols = ["edition_id", "letter", "name", "sort", ...extra];
        const values = [edition, c.args.letter, c.args.name, c.args.sort ?? 0, ...extra.map((k) => c.args[k])];
        return attempt("rota_cohorts", run(who, `insert into public.rota_cohorts (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, values));
      }
      case "updateCohort": {
        const keys = Object.keys(c.args);
        const sets = keys.map((k, i) => `${k} = $${i + 2}`).join(", ");
        return attempt("rota_cohorts", run(who, `update public.rota_cohorts set ${sets} where id = $1 returning id`, [ids[c.ref], ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "deleteCohort":
        return attempt("rota_cohorts", run(who, "delete from public.rota_cohorts where id = $1 returning id", [ids[c.ref]]), DELETE);
      case "addGroup":
        return attempt("rota_groups", run(who, "insert into public.rota_groups (edition_id, cohort_id, number, size, head_name) values ($1, $2, $3, $4, $5) returning id",
          [edition, ids[c.args.cohort], c.args.number, c.args.size ?? null, c.args.head_name ?? null]));
      case "addDuty":
        return attempt("rota_duties", run(who,
          "insert into public.rota_duties (edition_id, name, description, need_morning, need_afternoon, need_night, min_people, sort) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id",
          [edition, c.args.name, c.args.description ?? null, c.args.need_morning ?? null, c.args.need_afternoon ?? null, c.args.need_night ?? null, c.args.min_people ?? null, c.args.sort ?? 0]));
      case "assign":
        return attempt("rota_assignments", run(who, "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id, source) values ($1, $2, $3, $4, $5, 'hand') returning id",
          [edition, c.args.day, c.args.shift, ids[c.args.duty], ids[c.args.group]]));
      case "applySuggestion":
        return attempt("rota_assignments", run(who,
          `insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id, source)
           select $1, r.day, r.shift, r.duty_id, r.group_id, 'suggested' from jsonb_to_recordset($2::jsonb) as r(day integer, shift integer, duty_id bigint, group_id bigint) returning id`,
          [edition, JSON.stringify(c.args.map((a) => ({ day: a.day, shift: a.shift, duty_id: ids[a.duty], group_id: ids[a.group] })))]), { apply: true });
      case "addStaffShift":
        return attempt("rota_staff_shifts", run(who,
          "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, member_id, name, cohort_id, note) values ($1, $2, $3, $4, $5, $6, $7, $8) returning id",
          [edition, c.args.day, c.args.start_min, c.args.end_min, c.args.member_id, c.args.name, c.args.cohort ? ids[c.args.cohort] : null, c.args.note]));
      case "addPrepTasks": {
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_prep_tasks where edition_id = $1", [edition]);
        return attempt("rota_prep_tasks", run(who,
          "insert into public.rota_prep_tasks (edition_id, text, sort) select $1, t.text, $3 + t.o from unnest($2::text[]) with ordinality as t(text, o) returning id",
          [edition, c.args, last]));
      }
      case "addPrepRows": {
        // v19: one insert of rows of one kind, sent as it is (the guard checks it), each with its quantity
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_prep_tasks where edition_id = $1", [edition]);
        return attempt("rota_prep_tasks", run(who,
          `insert into public.rota_prep_tasks (edition_id, text, kind, qty, sort)
           select $1, r.x ->> 'text', $3, r.x ->> 'qty', $4 + r.o from jsonb_array_elements($2::jsonb) with ordinality as r(x, o) returning id`,
          [edition, JSON.stringify(c.args.map((a) => ({ text: a.text, qty: a.qty ?? null }))), c.kind, last]));
      }
      case "updatePrep": {
        // v19: the row the case starts with (written before `state`), updated as SupabaseRota.updatePrepTask sends it (v24: its kind too)
        const keys = Object.keys(c.args) as (keyof typeof c.args)[];
        return attempt("rota_prep_tasks", run(who, `update public.rota_prep_tasks set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning id`,
          [ids.P, ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "setShifts":
        return attempt("editions", run(who, "select public.set_rota_shifts($1, $2::jsonb)", [edition, c.args == null ? null : JSON.stringify(c.args)]));
      case "setContact":
        return attempt("rota_group_contacts", run(who, "select public.set_rota_contact('group', $1, $2)", [ids[c.ref], c.args]));
      // v20
      case "setCohortContact":
        return attempt("rota_cohort_contacts", run(who, "select public.set_rota_contact('cohort', $1, $2)", [ids[c.ref], c.args]));
      case "setCohortDuties": {
        // as SupabaseRota.setCohortDuties sends it: ONE insert of the set (on conflict nothing), then ONE delete of the rest
        const duties = [...new Set(c.duties.map((d) => ids[d]))];
        if (duties.length > 0) {
          const r = await attempt("rota_cohort_duties", run(who,
            `insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) select $1, $2, d from unnest($3::bigint[]) as t(d) on conflict (cohort_id, duty_id) do nothing`,
            [edition, ids[c.ref], duties]));
          if (r !== "ok") return r;
        }
        return attempt("rota_cohort_duties", run(who, "delete from public.rota_cohort_duties where edition_id = $1 and cohort_id = $2 and not (duty_id = any ($3::bigint[]))",
          [edition, ids[c.ref], duties]), { fk: "in_use" });
      }
      case "splitCohort":
        return attempt("rota_groups", run(who, "select public.rota_split_cohort($1, $2, $3::integer[])", [edition, ids[c.ref], c.args]));
      // v23: as SupabaseRota sends them — the cohort on every row of ONE insert (raw: an item's too, the guard clears it), or set on one row
      case "addPrepFor": {
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_prep_tasks where edition_id = $1", [edition]);
        return attempt("rota_prep_tasks", run(who,
          "insert into public.rota_prep_tasks (edition_id, text, kind, cohort_id, sort) select $1, t.text, $3, $4, $5 + t.o from unnest($2::text[]) with ordinality as t(text, o) returning id",
          [edition, c.args, c.kind, c.cohort == null ? null : ids[c.cohort], last]));
      }
      case "setPrepCohort":
        return attempt("rota_prep_tasks", run(who, "update public.rota_prep_tasks set cohort_id = $2 where id = $1 returning id", [ids.P, c.cohort == null ? null : ids[c.cohort]]), { row: true });
      // v24: as SupabaseRota sends them, the raw values — the guards are the backstop
      case "setMeal": {
        // an UPDATE by the meal's key — none there (or not the caller's): an INSERT; «נשלח» as any time the browser has
        const cols: Record<string, unknown> = {};
        if ("kind" in c.args) cols.kind = c.args.kind;
        if ("base_n" in c.args) cols.base_n = c.args.base_n;
        if ("sent" in c.args) cols.catering_sent_at = c.args.sent ? "2001-01-01T00:00:00Z" : null;
        const keys = Object.keys(cols);
        const key = [edition, c.meal.day, c.meal.start_min];
        let updated = 0;
        try {
          updated = (await run(who, `update public.rota_meal_settings set ${keys.map((k, i) => `${k} = $${i + 4}`).join(", ")} where edition_id = $1 and day = $2 and start_min = $3 returning id`,
            [...key, ...keys.map((k) => cols[k])])).rowCount ?? 0;
        } catch (e) {
          return portCode(e, "rota_meal_settings");
        }
        if (updated > 0) return "ok";
        return attempt("rota_meal_settings", run(who, `insert into public.rota_meal_settings (edition_id, day, start_min${keys.map((k) => `, ${k}`).join("")})
                                                         values ($1, $2, $3${keys.map((_, i) => `, $${i + 4}`).join("")}) returning id`, [...key, ...keys.map((k) => cols[k])]));
      }
      case "addMealItems": {
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_meal_items where edition_id = $1 and day = $2 and start_min = $3", [edition, c.meal.day, c.meal.start_min]);
        return attempt("rota_meal_items", run(who,
          `insert into public.rota_meal_items (edition_id, day, start_min, name, qty, unit, diet, sort)
           select $1, $2, $3, r.x ->> 'name', (r.x ->> 'qty')::numeric, r.x ->> 'unit', r.x ->> 'diet', $5 + r.o from jsonb_array_elements($4::jsonb) with ordinality as r(x, o) returning id`,
          [edition, c.meal.day, c.meal.start_min, JSON.stringify(c.args), last]));
      }
      case "updateMealItem": {
        const keys = Object.keys(c.args);
        return attempt("rota_meal_items", run(who, `update public.rota_meal_items set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning id`,
          [ids.MI, ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "addShopRun":
        return attempt("rota_shop_runs", run(who, "insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, $2, $3, $4) returning id",
          [edition, c.args.name, c.args.day, c.args.time_min]));
      case "updateShopRun": {
        const keys = Object.keys(c.args);
        return attempt("rota_shop_runs", run(who, `update public.rota_shop_runs set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning id`,
          [ids.R, ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "addShopLines": {
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_shop_extras where run_id = $1 and kind = 'line'", [ids[c.run]]);
        return attempt("rota_shop_extras", run(who,
          `insert into public.rota_shop_extras (edition_id, run_id, kind, name, qty, unit, bought, sort)
           select $1, $2, 'line', r.x ->> 'name', r.x ->> 'qty', r.x ->> 'unit', false, $4 + r.o from jsonb_array_elements($3::jsonb) with ordinality as r(x, o) returning id`,
          [edition, ids[c.run], JSON.stringify(c.args), last]));
      }
      case "updateShopLine": {
        const keys = Object.keys(c.args);
        return attempt("rota_shop_extras", run(who, `update public.rota_shop_extras set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 and kind = 'line' returning id`,
          [ids.L, ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "setBought":
        return c.bought
          ? attempt("rota_shop_extras", run(who,
            "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key, bought) values ($1, $2, 'mark', $3, true) on conflict (run_id, line_key) do nothing returning id",
            [edition, ids[c.run], c.key]))
          : attempt("rota_shop_extras", run(who, "delete from public.rota_shop_extras where edition_id = $1 and run_id = $2 and kind = 'mark' and line_key = $3", [edition, ids[c.run], c.key]));
      // v31: as SupabaseRota sends them, the raw values — the guards are the backstop
      case "addLodgings": {
        const last = await num(run, who, "select coalesce(max(sort), 0) from public.rota_lodgings where edition_id = $1", [edition]);
        return attempt("rota_lodgings", run(who,
          `insert into public.rota_lodgings (edition_id, name, kind, gender, beds, map_x, map_y, map_angle, sort)
           select $1, r.x ->> 'name', r.x ->> 'kind', r.x ->> 'gender', (r.x ->> 'beds')::integer, (r.x ->> 'map_x')::integer, (r.x ->> 'map_y')::integer, (r.x ->> 'map_angle')::integer, $3 + r.o
             from jsonb_array_elements($2::jsonb) with ordinality as r(x, o) returning id`, [edition, JSON.stringify(c.args), last]));
      }
      case "updateLodging": {
        const keys = Object.keys(c.args);
        return attempt("rota_lodgings", run(who, `update public.rota_lodgings set ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} where id = $1 returning id`,
          [ids[c.ref], ...keys.map((k) => c.args[k])]), { row: true });
      }
      case "deleteLodging":
        return attempt("rota_lodgings", run(who, "delete from public.rota_lodgings where id = $1 returning id", [ids[c.ref]]), DELETE);
      case "addStays":
        return attempt("rota_lodging_stays", run(who,
          `insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people)
           select $1, r.lodging_id, r.day, r.cohort_id, r.who, r.gender, r.people
             from jsonb_to_recordset($2::jsonb) as r(lodging_id bigint, day integer, cohort_id bigint, who text, gender text, people integer) returning id`,
          [edition, JSON.stringify(c.args.map(({ lodging, cohort, ...s }) => ({ ...s, lodging_id: ids[lodging], cohort_id: ids[cohort] })))]));
      case "setStayPeople":
        return attempt("rota_lodging_stays", run(who, "update public.rota_lodging_stays set people = $2 where id = $1 returning id", [ids.ST, c.args]), { row: true });
      case "deleteStay":
        return attempt("rota_lodging_stays", run(who, "delete from public.rota_lodging_stays where id = $1 returning id", [ids.ST]), DELETE);
    }
  }

  /** A write of every kind on every table (inserts, updates, then deletes), as `who`: each its own port code. */
  async function probe(run: Run, who: string, edition: number, ids: Ids): Promise<Record<string, string>> {
    const out: Record<string, string> = {};
    out.cohort_insert = await attempt("rota_cohorts", run(who, "insert into public.rota_cohorts (edition_id, letter, name) values ($1, 'ג', 'מכינה לבדיקה') returning id", [edition]));
    out.cohort_update = await attempt("rota_cohorts", run(who, "update public.rota_cohorts set name = 'שם אחר לבדיקה' where id = $1 returning id", [ids.N]), { row: true });
    out.presence_insert = await attempt("rota_presence", run(who, "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 2, 1) returning cohort_id", [edition, ids.N]));
    out.group_insert = await attempt("rota_groups", run(who, "insert into public.rota_groups (edition_id, cohort_id, number) values ($1, $2, 9) returning id", [edition, ids.A]));
    out.group_update = await attempt("rota_groups", run(who, "update public.rota_groups set size = 10 where id = $1 returning id", [ids.G1]), { row: true });
    out.duty_insert = await attempt("rota_duties", run(who, "insert into public.rota_duties (edition_id, name) values ($1, 'תורנות לבדיקה') returning id", [edition]));
    out.duty_update = await attempt("rota_duties", run(who, "update public.rota_duties set need_night = 1 where id = $1 returning id", [ids.D2]), { row: true });
    out.assign_insert = await attempt("rota_assignments", run(who, "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, 1, 1, $2, $3) returning id", [edition, ids.D1, ids.G1]));
    out.assign_update = await attempt("rota_assignments", run(who, "update public.rota_assignments set duty_id = $2 where id = $1 returning id", [ids.A1, ids.D1]), { row: true });
    out.staff_insert = await attempt("rota_staff_shifts", run(who, "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 2, 600, 700, 'שם לבדיקה') returning id", [edition]));
    out.staff_update = await attempt("rota_staff_shifts", run(who, "update public.rota_staff_shifts set note = 'הערה לבדיקה' where id = $1 returning id", [ids.S]), { row: true });
    out.prep_insert = await attempt("rota_prep_tasks", run(who, "insert into public.rota_prep_tasks (edition_id, text, sort) values ($1, 'משימה לבדיקה', 5) returning id", [edition]));
    out.prep_update = await attempt("rota_prep_tasks", run(who, "update public.rota_prep_tasks set done = true where id = $1 returning id", [ids.P]), { row: true });
    // v23: a cohort's staff numbers, and a task given to another cohort — the same writers (app.may_write_rota)
    out.cohort_staff_update = await attempt("rota_cohorts", run(who, "update public.rota_cohorts set staff = 3, staff_lodge_m = 1, staff_lodge_f = 2 where id = $1 returning id", [ids.N]), { row: true });
    out.prep_cohort_update = await attempt("rota_prep_tasks", run(who, "update public.rota_prep_tasks set cohort_id = $2 where id = $1 returning id", [ids.P, ids.N]), { row: true });
    // v24: the food — a meal's settings, a menu item, a run, its line and a mark
    out.meal_insert = await attempt("rota_meal_settings", run(who, "insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 2, 1140, 30) returning id", [edition]));
    out.meal_update = await attempt("rota_meal_settings", run(who, "update public.rota_meal_settings set base_n = 45, catering_sent_at = now() where edition_id = $1 and day = 1 and start_min = 1140 returning id", [edition]), { row: true });
    out.item_insert = await attempt("rota_meal_items", run(who, "insert into public.rota_meal_items (edition_id, day, start_min, name, qty) values ($1, 1, 1140, 'פריט לבדיקה', 1) returning id", [edition]));
    out.item_update = await attempt("rota_meal_items", run(who, "update public.rota_meal_items set qty = 3 where id = $1 returning id", [ids.MI]), { row: true });
    out.run_insert = await attempt("rota_shop_runs", run(who, "insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'יציאה לבדיקה', 2, 600) returning id", [edition]));
    out.run_update = await attempt("rota_shop_runs", run(who, "update public.rota_shop_runs set time_min = 1200 where id = $1 returning id", [ids.R]), { row: true });
    out.line_insert = await attempt("rota_shop_extras", run(who, "insert into public.rota_shop_extras (edition_id, run_id, kind, name) values ($1, $2, 'line', 'פריט לבדיקה') returning id", [edition, ids.R]));
    out.line_update = await attempt("rota_shop_extras", run(who, "update public.rota_shop_extras set bought = true where id = $1 returning id", [ids.L]), { row: true });
    out.mark_insert = await attempt("rota_shop_extras", run(who, "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', 'פריט לבדיקה|') returning id", [edition, ids.R]));
    // v31: a building and who sleeps in it
    out.lodging_insert = await attempt("rota_lodgings", run(who, "insert into public.rota_lodgings (edition_id, name) values ($1, 'קרוואן לבדיקה') returning id", [edition]));
    out.lodging_update = await attempt("rota_lodgings", run(who, "update public.rota_lodgings set beds = 7 where id = $1 returning id", [ids.H1]), { row: true });
    out.stay_insert = await attempt("rota_lodging_stays", run(who, "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 2, $3, 'staff', 'm', 1) returning id", [edition, ids.H1, ids.N]));
    out.stay_update = await attempt("rota_lodging_stays", run(who, "update public.rota_lodging_stays set people = 6 where id = $1 returning id", [ids.ST]), { row: true });
    // v20: the duties a cohort helps in — an insert, a delete (one that is not a cohort-with-groups' last)
    out.cohort_duty_insert = await attempt("rota_cohort_duties", run(who, "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3) returning cohort_id", [edition, ids.N, ids.D2]));
    out.cohort_duty_delete = await attempt("rota_cohort_duties", run(who, "delete from public.rota_cohort_duties where cohort_id = $1 and duty_id = $2 returning cohort_id", [ids.A, ids.D2]), DELETE);
    out.presence_delete = await attempt("rota_presence", run(who, "delete from public.rota_presence where cohort_id = $1 and day = 1 returning cohort_id", [ids.A]), DELETE);
    out.assign_delete = await attempt("rota_assignments", run(who, "delete from public.rota_assignments where id = $1 returning id", [ids.A1]), DELETE);
    out.staff_delete = await attempt("rota_staff_shifts", run(who, "delete from public.rota_staff_shifts where id = $1 returning id", [ids.S]), DELETE);
    out.prep_delete = await attempt("rota_prep_tasks", run(who, "delete from public.rota_prep_tasks where id = $1 returning id", [ids.P]), DELETE);
    // v24
    out.meal_delete = await attempt("rota_meal_settings", run(who, "delete from public.rota_meal_settings where edition_id = $1 and day = 1 and start_min = 1140 returning id", [edition]), DELETE);
    out.item_delete = await attempt("rota_meal_items", run(who, "delete from public.rota_meal_items where id = $1 returning id", [ids.MI]), DELETE);
    out.line_delete = await attempt("rota_shop_extras", run(who, "delete from public.rota_shop_extras where id = $1 returning id", [ids.L]), DELETE);
    out.run_delete = await attempt("rota_shop_runs", run(who, "delete from public.rota_shop_runs where id = $1 returning id", [ids.R]), DELETE);
    // v31
    out.stay_delete = await attempt("rota_lodging_stays", run(who, "delete from public.rota_lodging_stays where id = $1 returning id", [ids.ST]), DELETE);
    out.lodging_delete = await attempt("rota_lodgings", run(who, "delete from public.rota_lodgings where id = $1 returning id", [ids.Y]), DELETE);
    out.duty_delete = await attempt("rota_duties", run(who, "delete from public.rota_duties where id = $1 returning id", [ids.D2]), DELETE);
    out.group_delete = await attempt("rota_groups", run(who, "delete from public.rota_groups where id = $1 returning id", [ids.G2]), DELETE);
    out.cohort_delete = await attempt("rota_cohorts", run(who, "delete from public.rota_cohorts where id = $1 returning id", [ids.N]), DELETE);
    return out;
  }
  const all = (code: string, p: Record<string, string>) => Object.fromEntries(Object.keys(p).map((k) => [k, code]));

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    // the live real edition, as start_edition makes it: Sunday opens 08:30, Thursday closes 19:00
    await db.query("begin");
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(ADMIN))]);
    ed.live = Number((await db.query("select public.start_edition($1, '2027-02-14', 510) as id", [LABEL])).rows[0].id);
    await db.query("commit");
    const insert = async (label: string, kind: string, status: string) => {
      const id = Number((await db.query("insert into public.editions (label, kind, status, start_date, first_day_from) values ($1, $2, $3, '2027-02-14', 510) returning id", [label, kind, status])).rows[0].id);
      // v24: the grid every edition has (start_edition copies the template) — the fixture's meal is one of its rows
      await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [id]);
      return id;
    };
    ed.practice = await insert("תרגול", "practice", "planning");
    ed.demo = await insert("הדגמה", "demo", "planning"); // unseed_gate.sql's label and kind
    ed.archived = await insert("שנה קודמת", "real", "archived");
    ed.archive = await insert("ארכיון מיובא", "archive", "planning"); // the kind alone closes it to logistics
    other = await insert("מחזור אחר", "real", "planning");
    for (const kind of KINDS) {
      for (const role of ROLES) {
        await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, $1, $2, $3)", [member(kind, role), role, ed[kind]]);
      }
    }
    await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, $1, 'content', $2), ($3, $3, 'logistics', $2)", [OTHER, other, OTHER_LOGISTICS]);
    await db.query("insert into public.members (email, display_name, role, edition_id, active) values ($1, $1, 'logistics', $2, false)", [INACTIVE, ed.live]);
    for (const r of (await db.query("select id, email, edition_id from public.members")).rows) memberId[r.edition_id == null ? `${r.email}*` : r.email] = Number(r.id);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  describe("the shared cases (src/testing/rotaCases.ts), as the Supabase port sends them", () => {
    for (const c of ROTA_CASES) {
      it(`as logistics in a live real edition: ${c.name} → ${c.expect}`, async () => {
        await inTx(async (run) => {
          const ids = await fixture(run, ed.live);
          if (c.op === "updatePrep" || c.op === "setPrepCohort") {
            ids.P = await num(run, "owner", "insert into public.rota_prep_tasks (edition_id, text, kind, qty, sort) values ($1, 'פריט לדוגמה', $2, '1', 1) returning id", [ed.live, c.kind]);
          }
          const before = await state(run, ed.live);
          expect(await perform(run, L, ed.live, ids, c)).toBe(c.expect);
          if (c.expect !== "ok") expect(await state(run, ed.live), "a refusal changes nothing").toEqual(before);
          // v19: what the guard wrote — the edition's whole list of preparations, in order
          if ((c.op === "addPrepRows" || c.op === "updatePrep") && c.prep) {
            expect((await run("owner", "select text, kind, qty from public.rota_prep_tasks where edition_id = $1 order by sort, id", [ed.live])).rows).toEqual(c.prep);
          }
          // v24: the food afterwards, the lists the case gives — and «נשלח» the database's moment, never the browser's
          if (c.expect === "ok" && "food" in c && c.food) {
            const now = await foodOf(run, ed.live);
            for (const k of Object.keys(c.food) as (keyof FoodState)[]) expect(now[k], k).toEqual(c.food[k]);
          }
          // v31: the lodging afterwards
          if (c.expect === "ok" && "lodging" in c && c.lodging) {
            const now = await lodgingOf(run, ed.live);
            for (const k of Object.keys(c.lodging) as (keyof LodgingState)[]) expect(now[k], k).toEqual(c.lodging[k]);
          }
          if (c.op === "setMeal" && c.expect === "ok" && c.args.sent) {
            expect(await val(run, "owner", "select bool_and(catering_sent_at = now()) from public.rota_meal_settings where edition_id = $1 and catering_sent_at is not null", [ed.live])).toBe(true);
          }
          // v23: each row's cohort afterwards
          if ((c.op === "addPrepFor" || c.op === "setPrepCohort") && c.cohorts) {
            const after = (await run("owner", "select cohort_id from public.rota_prep_tasks where edition_id = $1 order by sort, id", [ed.live])).rows.map((r) => (r.cohort_id == null ? null : Number(r.cohort_id)));
            expect(after).toEqual(c.cohorts.map((x) => (x == null ? null : ids[x])));
          }
          // v20 (the last review): what the demo runner holds the cases to, on SQL too — the cohort's duties afterwards, and
          // its groups after a split (no heads; none of the old groups' assignments or heads' phones left on the cohort)
          if (c.op === "setCohortDuties" && c.after) {
            const after = (await run("owner", "select duty_id from public.rota_cohort_duties where cohort_id = $1 order by duty_id", [ids[c.ref]])).rows.map((r) => Number(r.duty_id));
            expect(after).toEqual(c.after.map((x) => ids[x]).sort((a, b) => a - b));
          }
          if (c.op === "splitCohort" && c.groups) {
            const groups = (await run("owner", "select number, size, head_name from public.rota_groups where cohort_id = $1 order by number", [ids[c.ref]])).rows;
            expect(groups.map((g) => [g.number, g.size])).toEqual(c.groups);
            expect(groups.every((g) => g.head_name == null)).toBe(true);
            const left = async (table: string) =>
              num(run, "owner", `select count(*) from public.${table} x join public.rota_groups g on g.id = x.group_id where g.cohort_id = $1`, [ids[c.ref]]);
            expect(await left("rota_assignments"), "the new groups have no assignment").toBe(0);
            expect(await left("rota_group_contacts"), "nor a head's phone").toBe(0);
          }
        });
      });
    }
    for (const c of ROTA_ADMIN_CASES) {
      it(`as the edition's admin: ${c.name} → ${c.expect}`, async () => {
        await inTx(async (run) => {
          const ids = await fixture(run, ed.live);
          const before = await state(run, ed.live);
          expect(await perform(run, ED_ADMIN, ed.live, ids, c)).toBe(c.expect);
          if (c.expect !== "ok") expect(await state(run, ed.live), "a refusal changes nothing").toEqual(before);
        });
      });
    }
  });

  describe("who writes and who reads", () => {
    it("the content team reads it all and writes nothing", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        const rota = (await val(run, C, "select public.load_rota($1)", [ed.live])) as Record<string, unknown[]>;
        expect([rota.cohorts.length, rota.presence.length, rota.groups.length, rota.duties.length, rota.assignments.length, rota.staff.length, rota.prep.length, rota.cohortDuties.length])
          .toEqual([3, 1, 2, 2, 1, 1, 1, 3]);
        for (const t of SEVEN) expect(Number(await val(run, C, `select count(*) from public.${t}`)), t).toBeGreaterThan(0);
        const p = await probe(run, C, ed.live, ids);
        expect(p).toEqual(all("forbidden", p));
        expect(await attempt("", run(C, "select public.set_rota_shifts($1, null)", [ed.live]))).toBe("forbidden");
      });
    });

    it("v31: a stay by whoever may not write answers `forbidden` before anything of the building is looked at — no word of who sleeps in another edition's", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        const add = "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 1, $3, $4, $5, $6) returning id";
        for (const who of [C, OTHER, OTHER_LOGISTICS, STRANGER, INACTIVE]) {
          for (const [kind, gender, people] of [["trainees", "m", 1], ["trainees", "m", 9], ["trainees", "f", 1], ["staff", "m", 1]] as const) {
            expect(await attempt("rota_lodging_stays", run(who, add, [ed.live, ids.H1, ids.N, kind, gender, people])), `${who}: ${kind} ${gender} ${people}`).toBe("forbidden");
          }
        }
      });
    });

    it("«ניקוי השיבוצים המוצעים» by a member who may not write: no error, no row — RLS filters the delete, so SupabaseRota answers 0 (DemoRota refuses `forbidden`: CONTRACT, the port)", async () => {
      await inTx(async (run) => {
        const clear = "delete from public.rota_assignments where edition_id = $1 and source = 'suggested' returning id";
        const suggested = "select count(*) from public.rota_assignments where edition_id = $1 and source = 'suggested'";
        for (const kind of ["live", "archived"] as const) {
          const ids = await fixture(run, ed[kind]);
          await run("owner", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id, source) values ($1, 2, 0, $2, $3, 'suggested'), ($1, 2, 1, $2, $3, 'suggested')", [ed[kind], ids.D1, ids.G1]);
        }
        for (const [kind, who] of [["live", C], ["live", OTHER_LOGISTICS], ["live", STRANGER], ["live", INACTIVE], ["archived", member("archived", "logistics")]] as const) {
          expect((await run(who, clear, [ed[kind]])).rowCount, `${who} in ${kind}`).toBe(0);
          expect(await num(run, "owner", suggested, [ed[kind]]), `${who} in ${kind}: the rows stay`).toBe(2);
        }
        // a writer's same statement takes them
        expect((await run(L, clear, [ed.live])).rowCount).toBe(2);
        expect(await num(run, "owner", suggested, [ed.live])).toBe(0);
      });
    });

    it("v24's review: «נקנה» unticked by a member who may not write — the port's ONE delete matches nothing, without an error (ok, as DemoRota); ticking is 42501 (forbidden)", async () => {
      await inTx(async (run) => {
        const untick = "delete from public.rota_shop_extras where edition_id = $1 and run_id = $2 and kind = 'mark' and line_key = $3";
        const tick = "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key, bought) values ($1, $2, 'mark', $3, true) on conflict (run_id, line_key) do nothing returning id";
        const marks = "select count(*) from public.rota_shop_extras where edition_id = $1 and kind = 'mark'";
        const ids = { live: await fixture(run, ed.live), archived: await fixture(run, ed.archived) };
        const mark = ROTA_FIXTURE.food.mark;
        for (const [kind, who] of [["live", C], ["live", OTHER_LOGISTICS], ["live", STRANGER], ["live", INACTIVE], ["archived", member("archived", "logistics")]] as const) {
          expect(await attempt("rota_shop_extras", run(who, untick, [ed[kind], ids[kind].R, mark])), `${who} in ${kind}`).toBe("ok");
          expect(await num(run, "owner", marks, [ed[kind]]), `${who} in ${kind}: the mark stays`).toBe(1);
          expect(await attempt("rota_shop_extras", run(who, tick, [ed[kind], ids[kind].R, "פריט חדש|"])), `${who} in ${kind}: a tick`).toBe("forbidden");
        }
        // a writer's same statement takes it
        expect((await run(L, untick, [ed.live, ids.live.R, mark])).rowCount).toBe(1);
        expect(await num(run, "owner", marks, [ed.live])).toBe(0);
      });
    });

    it("logistics writes every table in a live edition — and nothing in an archived one or an imported archive", async () => {
      await inTx(async (run) => {
        const p = await probe(run, L, ed.live, await fuller(run, ed.live));
        expect(p).toEqual(all("ok", p));
        for (const kind of ["archived", "archive"] as const) {
          const q = await probe(run, member(kind, "logistics"), ed[kind], await fuller(run, ed[kind]));
          expect(q, kind).toEqual(all("forbidden", q));
          // and still reads it
          expect(await val(run, member(kind, "logistics"), "select public.load_rota($1) is not null", [ed[kind]]), kind).toBe(true);
        }
      });
    });

    it("an admin writes in an archive too — the edition's own and a global admin; logistics of a practice week writes there", async () => {
      for (const [who, kind] of [[member("archived", "admin"), "archived"], [member("archive", "admin"), "archive"], [ADMIN, "archived"], [member("practice", "logistics"), "practice"]] as const) {
        await inTx(async (run) => {
          const p = await probe(run, who, ed[kind], await fuller(run, ed[kind]));
          expect(p, `${who} in ${kind}`).toEqual(all("ok", p));
        });
      }
    });

    it("a member of another edition and a stranger see nothing of it and write nothing", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        await run(L, "select public.set_rota_contact('group', $1, $2)", [ids.G1, PHONE]);
        for (const who of [OTHER, OTHER_LOGISTICS, STRANGER, INACTIVE]) {
          expect(await val(run, who, "select public.load_rota($1)", [ed.live]), who).toBeNull();
          expect(await val(run, who, "select public.get_rota_contacts($1)", [ed.live]), who).toEqual([]);
          for (const t of [...SEVEN, "rota_group_contacts"]) expect((await run(who, `select * from public.${t}`)).rows, `${who} ${t}`).toEqual([]);
          const p = await probe(run, who, ed.live, ids);
          expect(p, who).toEqual(all("forbidden", p));
          expect(await attempt("", run(who, "select public.set_rota_contact('group', $1, $2)", [ids.G1, PHONE_2])), who).toBe("not_member");
        }
      });
    });

    it("by column only: never an id, a row's edition, a presence row's update, an assignment's source on an update, or the heads' phones", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        for (const sql of [
          ["update public.rota_cohorts set edition_id = $2 where id = $1", ids.A, ed.practice],
          ["update public.rota_groups set edition_id = $2 where id = $1", ids.G1, ed.practice],
          ["update public.rota_assignments set source = 'suggested' where id = $1", ids.A1],
          ["update public.rota_presence set day = 2 where cohort_id = $1", ids.A],
          ["update public.rota_prep_tasks set edition_id = $2 where id = $1", ids.P, ed.practice],
          ["insert into public.rota_group_contacts (group_id, head_phone) values ($1, '555 0100 63')", ids.G1],
          ["update public.rota_group_contacts set head_phone = '555 0100 63' where group_id = $1", ids.G1],
          ["delete from public.rota_group_contacts where group_id = $1", ids.G1],
        ] as const) {
          const [q, ...params] = sql;
          expect(await attempt("", run(L, q, params)), q).toBe("forbidden");
        }
        // an id or a duty's name key: generated, never a browser's (refused before any privilege is looked at)
        for (const q of ["insert into public.rota_cohorts (id, edition_id, letter, name) overriding system value values (999999, $1, 'ג', 'מכינה')",
                         "insert into public.rota_duties (edition_id, name, name_key) values ($1, 'תורנות', 'x')"]) {
          expect(await attempt("", run(L, q, [ed.live])), q).not.toBe("ok");
        }
        // and the guards keep a row in its edition whoever writes (the owner, a definer function)
        for (const [t, id] of [["rota_cohorts", ids.A], ["rota_groups", ids.G1], ["rota_duties", ids.D1], ["rota_assignments", ids.A1], ["rota_staff_shifts", ids.S], ["rota_prep_tasks", ids.P]] as const) {
          expect(await attempt(t, run("owner", `update public.${t} set edition_id = $2 where id = $1`, [id, ed.practice])), t).toBe("bad_value");
        }
      });
    });
  });

  describe("the assignments", () => {
    it("the suggestion's apply is one insert of 50 rows — all or nothing: one taken (or gone) refuses every row as `stale`", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        for (const n of [3, 4, 5]) ids[`G${n}`] = await num(run, "owner", "insert into public.rota_groups (edition_id, cohort_id, number) values ($1, $2, $3) returning id", [ed.live, ids.A, n]);
        ids.GONE = ids.G5;
        await run("owner", "delete from public.rota_groups where id = $1", [ids.GONE]); // deleted under the screen
        const slots = rotaSlots({ first_day_from: 510, last_day_until: 1140, settings: {} });
        expect(slots).toHaveLength(14); // Thursday has no night
        const free = slots.flatMap((s) => ["G1", "G2", "G3", "G4"].map((g) => ({ ...s, group: g })))
          .filter((x) => !(x.day === 1 && x.shift === 0 && x.group === "G2"))
          .map((x, i) => ({ day: x.day as number, shift: x.shift as number, duty: i % 2 ? "D1" : "D2", group: x.group }));
        const apply = (rows: { day: number; shift: number; duty: string; group: string }[]) =>
          perform(run, L, ed.live, ids, { name: "apply", op: "applySuggestion", args: rows as never, expect: "" });
        const count = () => num(run, "owner", "select count(*) from public.rota_assignments where edition_id = $1", [ed.live]);
        // 49 free rows and one the fixture's G2 holds (Monday morning)
        expect(await apply([...free.slice(0, 49), { day: 1, shift: 0, duty: "D1", group: "G2" }])).toBe("stale");
        expect(await count()).toBe(1);
        // 50 rows, two of them the same group in one shift
        expect(await apply([...free.slice(0, 49), { ...free[0], duty: "D1" }])).toBe("stale");
        // a group deleted meanwhile
        expect(await apply([...free.slice(0, 49), { day: 3, shift: 2, duty: "D1", group: "GONE" }])).toBe("stale");
        // one on Thursday night, a shift the week has not
        expect(await apply([...free.slice(0, 49), { day: 4, shift: 2, duty: "D1", group: "G3" }])).toBe("outside_week");
        expect(await count()).toBe(1);
        expect(await apply(free.slice(0, 50))).toBe("ok");
        expect(await count()).toBe(51);
        expect(await num(run, "owner", "select count(*) from public.rota_assignments where edition_id = $1 and source = 'suggested'", [ed.live])).toBe(50);
        // an edit makes a suggested row a hand's; «ניקוי השיבוצים המוצעים» is one delete and leaves the hands' rows
        const moved = await num(run, "owner", "select id from public.rota_assignments where edition_id = $1 and source = 'suggested' order by id limit 1", [ed.live]);
        await run(L, "update public.rota_assignments set duty_id = case when duty_id = $2 then $3 else $2 end where id = $1", [moved, ids.D1, ids.D2]);
        expect(await val(run, "owner", "select source from public.rota_assignments where id = $1", [moved])).toBe("hand");
        const cleared = await run(L, "delete from public.rota_assignments where edition_id = $1 and source = 'suggested' returning id", [ed.live]);
        expect(cleared.rowCount).toBe(49);
        expect((await run("owner", "select id from public.rota_assignments where edition_id = $1 order by id", [ed.live])).rows.map((r) => Number(r.id))).toEqual([ids.A1, moved]);
      });
    });

    it("a shift the week no longer has: a new row there is refused, one already there stays and may change duty, never move into it", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        const sunday = await num(run, L, "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, 0, 0, $2, $3) returning id", [ed.live, ids.D1, ids.G1]);
        await run("owner", "update public.editions set first_day_from = 870 where id = $1", [ed.live]); // Sunday now opens at 14:30
        const assign = (day: number, shift: number, group = "G1") =>
          perform(run, L, ed.live, ids, { name: "", op: "assign", args: { day: day as Day, shift: shift as ShiftIndex, duty: "D2", group }, expect: "" });
        expect(await assign(0, 0, "G2")).toBe("outside_week");
        expect(await assign(0, 1, "G2")).toBe("ok");
        expect(await attempt("rota_assignments", run(L, "update public.rota_assignments set duty_id = $2 where id = $1 returning id", [sunday, ids.D2]), { row: true })).toBe("ok");
        expect(await val(run, "owner", "select source from public.rota_assignments where id = $1", [sunday])).toBe("hand");
        expect(await attempt("rota_assignments", run(L, "update public.rota_assignments set day = 1, shift = 0 where id = $1 returning id", [ids.A1]))).toBe("ok"); // the same shift: no move
        expect(await attempt("rota_assignments", run(L, "update public.rota_assignments set shift = 1 where id = $1 returning id", [ids.A1]))).toBe("ok");
        expect(await attempt("rota_assignments", run(L, "update public.rota_assignments set day = 0, shift = 0 where id = $1 returning id", [ids.A1]))).toBe("outside_week");
        expect(await attempt("rota_assignments", run(L, "update public.rota_assignments set day = 4, shift = 2 where id = $1 returning id", [ids.A1]))).toBe("outside_week");
        // the cuts moved: Thursday afternoon now starts at the close
        await run(ED_ADMIN, "select public.set_rota_shifts($1, $2::jsonb)", [ed.live, JSON.stringify({ cuts: [1140, 1320], labels: ["בוקר", "צהריים", "לילה"] })]);
        expect(await assign(4, 1)).toBe("outside_week");
        expect(await assign(4, 0)).toBe("ok");
        expect(await num(run, "owner", "select count(*) from public.rota_assignments where id = $1", [sunday])).toBe(1); // never deleted
      });
    });

    it("presence: «כל השבוע» is one insert that skips what is marked; «לא בקמפוס» one delete of the scope", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        const slots = rotaSlots({ first_day_from: 510, last_day_until: 1140, settings: {} });
        const mark = (rows: { day: number; shift: number }[]) =>
          run(L, `insert into public.rota_presence (edition_id, cohort_id, day, shift)
                  select $1, $2, r.day, r.shift from jsonb_to_recordset($3::jsonb) as r(day integer, shift integer)
                  on conflict (cohort_id, day, shift) do nothing returning day`, [ed.live, ids.A, JSON.stringify(rows)]);
        expect((await mark(slots.filter((s) => s.day === 1))).rowCount).toBe(3);
        expect((await mark(slots)).rowCount).toBe(11);
        expect((await mark(slots)).rowCount).toBe(0);
        expect((await run(L, "delete from public.rota_presence where cohort_id = $1 and day = 2 returning day", [ids.A])).rowCount).toBe(3);
        expect((await run(L, "delete from public.rota_presence where cohort_id = $1 and day = 3 and shift = 2 returning day", [ids.A])).rowCount).toBe(1);
        expect((await run(L, "delete from public.rota_presence where cohort_id = $1 returning day", [ids.A])).rowCount).toBe(10);
        // and in an archived edition, nothing
        const archived = await fixture(run, ed.archived);
        expect(await attempt("rota_presence", run(member("archived", "logistics"), "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 1, 0) on conflict do nothing", [ed.archived, archived.A]))).toBe("forbidden");
      });
    });
  });

  describe("the guards", () => {
    it("a staff shift's member: an active member of the edition or of every edition, only with a name — checked when picked, not on every edit", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        const add = (member_id: number | null, name: string | null, cohort: number | null = null) =>
          attempt("rota_staff_shifts", run(L, "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, member_id, name, cohort_id) values ($1, 2, 510, 600, $2, $3, $4) returning id",
            [ed.live, member_id, name, cohort]));
        expect(await add(memberId[ED_ADMIN], "מנהל/ת לדוגמה")).toBe("ok");
        expect(await add(memberId[`${ADMIN}*`], "מנהל/ת כללי/ת לדוגמה")).toBe("ok");
        expect(await add(memberId[OTHER], "צוות של מחזור אחר")).toBe("bad_value");
        expect(await add(memberId[INACTIVE], "צוות שלא פעיל/ה")).toBe("bad_value");
        expect(await add(999999, "צוות שלא קיים/ת")).toBe("bad_value");
        expect(await add(memberId[ED_ADMIN], null, ids.N)).toBe("bad_value");
        expect(await add(memberId[ED_ADMIN], null)).toBe("name_required");
        // the member leaves the team: the shift keeps its name and its note may still change; picking them again is refused
        const s = await num(run, L, "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, member_id, name) values ($1, 3, 510, 600, $2, 'מדריך/ה לדוגמה') returning id", [ed.live, memberId[C]]);
        await run("owner", "update public.members set active = false where id = $1", [memberId[C]]);
        expect(await attempt("rota_staff_shifts", run(L, "update public.rota_staff_shifts set note = 'הערה' where id = $1 returning id", [s]), { row: true })).toBe("ok");
        expect(await attempt("rota_staff_shifts", run(L, "update public.rota_staff_shifts set member_id = $2 where id = $1 returning id", [s, memberId[C]]), { row: true })).toBe("ok"); // unchanged
        await run("owner", "update public.rota_staff_shifts set member_id = null where id = $1", [s]);
        expect(await attempt("rota_staff_shifts", run(L, "update public.rota_staff_shifts set member_id = $2 where id = $1 returning id", [s, memberId[C]]), { row: true })).toBe("bad_value");
        // a member's row deleted: the shift stays, by name
        await run("owner", "update public.rota_staff_shifts set member_id = $2 where id = $1", [s, memberId[ED_ADMIN]]);
        await run("owner", "delete from public.members where id = $1", [memberId[ED_ADMIN]]);
        expect((await run("owner", "select member_id, name from public.rota_staff_shifts where id = $1", [s])).rows).toEqual([{ member_id: null, name: "מדריך/ה לדוגמה" }]);
      });
    });

    it("the browser's cleaners hold the guards' rules: a letter, (v20) a cohort's numbers and contact's name, a head's phone and a cohort contact's, the shifts, a staff shift's who", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        let n = 0;
        // a cohort's letter (each in a cohort of its own name)
        for (const letter of [" ב ", "ב1", "בג", "בגד", "בגדה", "ב ג", "ב ", "  ", "ב　", "ב٣", "ב_"]) {
          const sql = await (async () => {
            const r = await run(L, "insert into public.rota_cohorts (edition_id, letter, name) values ($1, $2, $3) returning letter", [ed.live, letter, `מכינה ${++n}`]).catch((e) => e);
            return r instanceof Error ? { code: portCode(r, "rota_cohorts") } : { ok: r.rows[0].letter };
          })();
          expect(sql, JSON.stringify(letter)).toEqual(ts(() => cleanLetter(letter)));
          if ("ok" in sql) await run("owner", "delete from public.rota_cohorts where letter = $1", [sql.ok]);
        }
        // v20: the four numbers and the contact's name — each 0–1000 or null, the rule between them, a line ≤ 80 with no phone
        for (const c of [
          {}, { trainees: 23, diet_veg: 4, diet_gf: 3, diet_both: 2 }, { trainees: 0 }, { trainees: 1000 }, { trainees: 1001 }, { diet_gf: -1 }, { diet_veg: 1, diet_both: 2 },
          { diet_gf: 1, diet_both: 2 }, { trainees: 5, diet_veg: 4, diet_gf: 3, diet_both: 1 }, { trainees: 6, diet_veg: 4, diet_gf: 3, diet_both: 1 },
          { trainees: 1, diet_veg: 400, diet_gf: 400 }, { trainees: null, diet_veg: 400, diet_gf: 400, diet_both: 0 }, { contact_name: "  איש/אשת   קשר " }, { contact_name: "   " },
          { contact_name: "א".repeat(81) }, { contact_name: "א".repeat(80) }, { contact_name: "טל' 1234567", trainees: 2000 }, { trainees: 2000, diet_veg: 1, diet_both: 5 },
          // v23: the staff's six — the ranges, the diets' rule against the staff, the lodging, and the order between the rules
          { staff: 5, staff_diet_veg: 2, staff_diet_gf: 1, staff_diet_both: 1, staff_lodge_m: 3, staff_lodge_f: 2 }, { staff: 1001 }, { staff_lodge_m: -1 },
          { staff_diet_veg: 1, staff_diet_both: 2 }, { staff: 2, staff_diet_gf: 3 }, { staff: 3, staff_diet_veg: 2, staff_diet_gf: 2, staff_diet_both: 0 },
          { staff: 2, staff_lodge_m: 3 }, { staff: 4, staff_lodge_m: 3, staff_lodge_f: 2 }, { staff: 5, staff_lodge_m: 3, staff_lodge_f: 2 }, { staff_lodge_m: 400, staff_lodge_f: 400 },
          { diet_veg: 1, diet_both: 2, staff: 1, staff_lodge_m: 2 }, { staff: 1, staff_diet_veg: 2, staff_lodge_m: 2 }, { diet_veg: 1, diet_both: 2, staff_diet_gf: 1001 },
        ] as Record<string, number | string | null>[]) {
          const cols = Object.keys(c);
          const r = await run(L, `insert into public.rota_cohorts (edition_id, letter, name${cols.map((k) => `, ${k}`).join("")}) values ($1, 'ש', 'מכינה לבדיקה'${cols.map((_, i) => `, $${i + 2}`).join("")})
                                  returning contact_name, trainees, diet_veg, diet_gf, diet_both, staff, staff_diet_veg, staff_diet_gf, staff_diet_both, staff_lodge_m, staff_lodge_f`,
                                [ed.live, ...cols.map((k) => c[k])]).catch((e) => e);
          const sql = r instanceof Error ? { code: portCode(r, "rota_cohorts") } : { ok: r.rows[0] };
          expect(sql, JSON.stringify(c)).toEqual(ts(() => cleanCohortFields(c as never)));
          if ("ok" in sql) await run("owner", "delete from public.rota_cohorts where letter = 'ש' and edition_id = $1", [ed.live]);
        }
        // a cohort contact's phone, by the heads' rule
        for (const phone of ["555 0100 64", "  555 0100 65 ", "12-345", "", null]) {
          const r = await run(L, "select public.set_rota_contact('cohort', $1, $2)", [ids.A, phone]).catch((e) => e);
          const stored = (await run("owner", "select phone from public.rota_cohort_contacts where cohort_id = $1", [ids.A])).rows[0]?.phone ?? null;
          const sql = r instanceof Error ? { code: portCode(r, "") } : { ok: stored };
          expect(sql, JSON.stringify(phone)).toEqual(ts(() => cleanHeadPhone(phone)));
        }
        // a head's phone
        for (const phone of ["555 0100 64", "  555 0100 65 ", "12-345", "", "   ", null, `+972 ${"5".repeat(36)}`, `+972 ${"5".repeat(35)}`, "טלפון 123456"]) {
          const r = await run(L, "select public.set_rota_contact('group', $1, $2)", [ids.G1, phone]).catch((e) => e);
          const stored = (await run("owner", "select head_phone from public.rota_group_contacts where group_id = $1", [ids.G1])).rows[0]?.head_phone ?? null;
          const sql = r instanceof Error ? { code: portCode(r, "") } : { ok: stored };
          expect(sql, JSON.stringify(phone)).toEqual(ts(() => cleanHeadPhone(phone)));
        }
        // the shifts' cuts and names
        const labels = ["בוקר", "אחר צהריים", "לילה"];
        for (const s of [
          { cuts: [840, 1320], labels: ["  בוקר ", "צהריים", "לילה"] }, { cuts: [395, 1825], labels }, { cuts: [390, 1320], labels }, { cuts: [375, 1320], labels }, { cuts: [380, 1320], labels }, { cuts: [840, 1830], labels },
          { cuts: [840, 840], labels }, { cuts: [841, 1320], labels }, { cuts: [840], labels }, { cuts: [840, 1320, 1400], labels }, { cuts: [840, 1320], labels: ["א", "ב"] },
          { cuts: [840, 1320], labels: ["א", "ב", null] }, { cuts: [840, 1320], labels: ["א", "ב", "ג".repeat(21)] }, { cuts: [840, 1320], labels: ["א", "ב", "טל' 5550100"] },
          { cuts: ["840", 1320], labels }, { cuts: [840.5, 1320], labels }, { labels }, { cuts: [840, 1320] }, { cuts: [840, 1320], labels, extra: 1 },
        ]) {
          await run("owner", "update public.editions set settings = settings - 'rota_shifts' where id = $1", [ed.live]);
          const r = await run(ED_ADMIN, "select public.set_rota_shifts($1, $2::jsonb)", [ed.live, JSON.stringify(s)]).catch((e) => e);
          const stored = await val(run, "owner", "select settings -> 'rota_shifts' from public.editions where id = $1", [ed.live]);
          const sql = r instanceof Error ? { code: portCode(r, "") } : { ok: stored };
          expect(sql, JSON.stringify(s)).toEqual(ts(() => cleanShifts(s as RotaShiftsSetting)));
        }
        // a staff shift's who: a name, a cohort, a member
        for (const who of [
          { member_id: null, name: "שם לדוגמה", cohort_id: null }, { member_id: null, name: "  ", cohort_id: null }, { member_id: null, name: null, cohort_id: ids.N },
          { member_id: null, name: "שם", cohort_id: ids.N }, { member_id: memberId[L], name: "שם", cohort_id: null }, { member_id: memberId[L], name: null, cohort_id: ids.N },
          { member_id: memberId[L], name: null, cohort_id: null }, { member_id: null, name: "נייד 5550100", cohort_id: null },
        ]) {
          const r = await run(L, "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, member_id, name, cohort_id) values ($1, 1, 600, 700, $2, $3, $4) returning member_id, name, cohort_id",
            [ed.live, who.member_id, who.name, who.cohort_id]).catch((e) => e);
          const sql = r instanceof Error ? { code: portCode(r, "rota_staff_shifts") } : { ok: { member_id: r.rows[0].member_id == null ? null : Number(r.rows[0].member_id), name: r.rows[0].name, cohort_id: r.rows[0].cohort_id == null ? null : Number(r.rows[0].cohort_id) } };
          expect(sql, JSON.stringify(who)).toEqual(ts(() => cleanStaffWho(who)));
        }
      });
    });

    it("«התורנויות של אשתקד» go in as they are: one insert of the four, by a logistics member, stored unchanged", async () => {
      await inTx(async (run) => {
        const r = await run(L,
          `insert into public.rota_duties (edition_id, name, description, need_morning, need_afternoon, need_night, min_people, sort)
           select $1, d.name, d.description, d.need_morning, d.need_afternoon, d.need_night, d.min_people, d.sort
             from jsonb_to_recordset($2::jsonb) as d(name text, description text, need_morning integer, need_afternoon integer, need_night integer, min_people integer, sort integer)
           returning name, description, need_morning, need_afternoon, need_night, min_people, sort`, [ed.live, JSON.stringify(LAST_YEAR_DUTIES)]);
        expect(r.rows).toEqual(LAST_YEAR_DUTIES.map((d) => ({ ...d })));
      });
    });

    it("a duty's name is one per edition as names are compared; text is cleaned as the pool cleans it", async () => {
      await inTx(async (run) => {
        const ids = await fixture(run, ed.live);
        expect(await attempt("rota_duties", run(L, "insert into public.rota_duties (edition_id, name) values ($1, 'מִטְבָּח')", [ed.live]))).toBe("rota_duty_exists"); // niqqud
        expect(await attempt("rota_duties", run(L, "insert into public.rota_duties (edition_id, name) values ($1, 'מטבח')", [ed.practice]))).toBe("forbidden"); // not hers
        expect(await attempt("rota_duties", run(member("practice", "logistics"), "insert into public.rota_duties (edition_id, name) values ($1, 'מטבח')", [ed.practice]))).toBe("ok"); // another edition
        const d = await num(run, L, "insert into public.rota_duties (edition_id, name, description) values ($1, '  פינת   קפה ', $2) returning id", [ed.live, "\r\n שורה ראשונה\r\nשורה שנייה \n"]);
        expect((await run("owner", "select name, description from public.rota_duties where id = $1", [d])).rows[0]).toEqual({ name: "פינת קפה", description: "שורה ראשונה\nשורה שנייה" });
        expect(await attempt("rota_duties", run(L, "update public.rota_duties set name = 'נקיון' where id = $1 returning id", [ids.D1]))).toBe("rota_duty_exists");
        expect(await attempt("rota_groups", run(L, "update public.rota_groups set number = 2 where id = $1 returning id", [ids.G1]))).toBe("rota_group_taken");
        expect(await attempt("rota_cohorts", run(L, "update public.rota_cohorts set letter = 'א' where id = $1 returning id", [ids.N]))).toBe("rota_letter_taken");
        const t = await num(run, L, "insert into public.rota_prep_tasks (edition_id, text) values ($1, '  לסדר   את החדר ') returning id", [ed.live]);
        expect((await run("owner", "select text, done, sort, cohort_id from public.rota_prep_tasks where id = $1", [t])).rows[0]).toEqual({ text: "לסדר את החדר", done: false, sort: 0, cohort_id: null });
        expect(await attempt("rota_prep_tasks", run(L, "update public.rota_prep_tasks set text = '  ' where id = $1 returning id", [t]))).toBe("name_required");
      });
    });

    it("deleting: a cohort with groups is kept (in_use); without, it takes its presence and staff shifts and (v23) leaves its tasks without a cohort; a group takes its assignments and head's phone; a duty its assignments", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        const pn = await num(run, "owner", "insert into public.rota_prep_tasks (edition_id, text, cohort_id, sort) values ($1, 'הכנה של נ', $2, 2) returning id", [ed.live, ids.N]);
        await run("owner", "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 1, 0), ($1, $2, 1, 1)", [ed.live, ids.N]);
        await run("owner", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, cohort_id) values ($1, 1, 510, 780, $2)", [ed.live, ids.N]);
        await run(L, "select public.set_rota_contact('group', $1, $2)", [ids.G1, PHONE]);
        await run("owner", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, 2, 0, $2, $3)", [ed.live, ids.D1, ids.G1]);
        expect(await attempt("rota_cohorts", run(L, "delete from public.rota_cohorts where id = $1 returning id", [ids.A]), DELETE)).toBe("in_use");
        expect(await attempt("rota_cohorts", run(L, "delete from public.rota_cohorts where id = $1 returning id", [ids.N]), DELETE)).toBe("ok");
        expect(await num(run, "owner", "select count(*) from public.rota_presence where cohort_id = $1", [ids.N])).toBe(0);
        expect(await num(run, "owner", "select count(*) from public.rota_staff_shifts where cohort_id is not null")).toBe(0);
        expect((await run("owner", "select text, cohort_id from public.rota_prep_tasks where id = $1", [pn])).rows).toEqual([{ text: "הכנה של נ", cohort_id: null }]); // v23: set null
        expect(await attempt("rota_groups", run(L, "delete from public.rota_groups where id = $1 returning id", [ids.G1]), DELETE)).toBe("ok");
        expect(await num(run, "owner", "select count(*) from public.rota_assignments where group_id = $1", [ids.G1])).toBe(0);
        expect(await num(run, "owner", "select count(*) from public.rota_group_contacts where group_id = $1", [ids.G1])).toBe(0);
        expect((await run("owner", "select text, cohort_id::integer as cohort_id from public.rota_prep_tasks where id = $1", [ids.P])).rows).toEqual([{ text: "הכנה לדוגמה", cohort_id: ids.A }]); // v23: the cohort's, untouched by its group
        expect(await attempt("rota_duties", run(L, "delete from public.rota_duties where id = $1 returning id", [ids.D2]), DELETE)).toBe("ok");
        expect(await num(run, "owner", "select count(*) from public.rota_assignments where edition_id = $1", [ed.live])).toBe(0);
        expect(await attempt("rota_cohorts", run(L, "delete from public.rota_cohorts where id = $1 returning id", [ids.A]), DELETE)).toBe("in_use"); // G2 still
      });
    });

    it("a row never points into another edition — the composite foreign keys, whoever writes (23503 → stale); deleting there leaves this edition as it was", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        const there = await fixture(run, other); // another live real edition: its cohorts, groups and duties
        const before = { here: await state(run, ed.live), there: await state(run, other) };
        const tries: [string, string, string, unknown[]][] = [
          ["an assignment on its group", "rota_assignments", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, 2, 0, $2, $3) returning id", [ed.live, ids.D1, there.G1]],
          ["an assignment on its duty", "rota_assignments", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id) values ($1, 2, 0, $2, $3) returning id", [ed.live, there.D1, ids.G1]],
          ["an assignment moved to its duty", "rota_assignments", "update public.rota_assignments set duty_id = $2 where id = $1 returning id", [ids.A1, there.D1]],
          ["an assignment moved to its group", "rota_assignments", "update public.rota_assignments set group_id = $2 where id = $1 returning id", [ids.A1, there.G1]],
          ["a group in its cohort", "rota_groups", "insert into public.rota_groups (edition_id, cohort_id, number) values ($1, $2, 9) returning id", [ed.live, there.N]],
          ["a group moved to its cohort", "rota_groups", "update public.rota_groups set cohort_id = $2 where id = $1 returning id", [ids.G1, there.N]],
          ["a staff shift of its cohort", "rota_staff_shifts", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, cohort_id) values ($1, 2, 510, 600, $2) returning id", [ed.live, there.N]],
          ["a staff shift moved to its cohort", "rota_staff_shifts", "update public.rota_staff_shifts set name = null, cohort_id = $2 where id = $1 returning id", [ids.S, there.N]],
          // v23: a preparation is a cohort's
          ["a preparation for its cohort", "rota_prep_tasks", "insert into public.rota_prep_tasks (edition_id, text, cohort_id) values ($1, 'הכנה לבדיקה', $2) returning id", [ed.live, there.N]],
          ["a preparation moved to its cohort", "rota_prep_tasks", "update public.rota_prep_tasks set cohort_id = $2 where id = $1 returning id", [ids.P, there.N]],
          ["presence of its cohort", "rota_presence", "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 2, 0) returning cohort_id", [ed.live, there.A]],
          // v20: a cohort helping in another edition's duty, or another edition's cohort in this one's
          ["a cohort here helping in its duty", "rota_cohort_duties", "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3) returning cohort_id", [ed.live, ids.Z, there.D1]],
          ["its cohort helping in a duty here", "rota_cohort_duties", "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3) returning cohort_id", [ed.live, there.Z, ids.D1]],
          // v24: a run's own line, or a «נקנה» mark, on another edition's run
          ["a line on its run", "rota_shop_extras", "insert into public.rota_shop_extras (edition_id, run_id, kind, name) values ($1, $2, 'line', 'פריט לבדיקה') returning id", [ed.live, there.R]],
          ["a mark on its run", "rota_shop_extras", "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', 'פריט|') returning id", [ed.live, there.R]],
          // v31: a night in another edition's building, or another edition's cohort in one here
          ["a night in its building", "rota_lodging_stays", "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 2, $3, 'trainees', 'm', 1) returning id", [ed.live, there.H1, ids.A]],
          ["a night of its cohort", "rota_lodging_stays", "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 2, $3, 'trainees', 'm', 1) returning id", [ed.live, ids.H1, there.A]],
        ];
        // logistics of this edition; a global admin, who may write in both (RLS cannot stop it); the owner, past RLS
        for (const who of [L, ADMIN, "owner"]) {
          for (const [name, table, sql, params] of tries) expect(await attempt(table, run(who, sql, params), { row: true }), `${who}: ${name}`).toBe("stale");
        }
        expect(await state(run, ed.live), "this edition unchanged").toEqual(before.here);
        expect(await state(run, other), "the other unchanged").toEqual(before.there);
        // v24: a line moved to another run is not a column anyone may update (the run_id has no UPDATE grant)
        expect(await attempt("rota_shop_extras", run(L, "update public.rota_shop_extras set run_id = $2 where id = $1 returning id", [ids.L, there.R]), { row: true })).toBe("forbidden");
        // v31: nor is a stay's building, night or cohort — only how many
        for (const [col, v] of [["lodging_id", ids.Y], ["day", 2], ["cohort_id", ids.N], ["edition_id", other]] as const) {
          expect(await attempt("rota_lodging_stays", run(L, `update public.rota_lodging_stays set ${col} = $2 where id = $1 returning id`, [ids.ST, v]), { row: true }), col).toBe("forbidden");
          expect(await attempt("rota_lodging_stays", run("owner", `update public.rota_lodging_stays set ${col} = $2 where id = $1 returning id`, [ids.ST, v]), { row: true }), `the owner: ${col}`).toBe("bad_value");
        }
        // the other edition deletes its groups, duties, cohorts and (v24) its run: nothing here cascades
        for (const [table, id] of [["rota_groups", there.G1], ["rota_groups", there.G2], ["rota_duties", there.D1], ["rota_duties", there.D2], ["rota_cohorts", there.A], ["rota_cohorts", there.N], ["rota_cohorts", there.Z], ["rota_shop_runs", there.R], ["rota_lodgings", there.H1]] as const) {
          expect(await attempt(table, run(OTHER_LOGISTICS, `delete from public.${table} where id = $1 returning id`, [id]), DELETE), `${table} ${id}`).toBe("ok");
        }
        expect(await num(run, "owner", "select count(*) from public.rota_cohorts where edition_id = $1", [other])).toBe(0);
        expect(await state(run, ed.live), "this edition unchanged").toEqual(before.here);
      });
    });

    it("deleting an edition takes its whole rota — unseed_gate.sql's way (the owner), and a global admin's", async () => {
      for (const who of ["owner", ADMIN]) {
        await inTx(async (run) => {
          const ids = await fuller(run, ed.demo);
          await run("owner", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, cohort_id) values ($1, 1, 510, 780, $2)", [ed.demo, ids.N]);
          await run("owner", "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 2, 2)", [ed.demo, ids.N]);
          await run("owner", "insert into public.rota_group_contacts (group_id, head_phone) values ($1, $2)", [ids.G2, PHONE]);
          await run(who, "delete from public.editions where label = 'הדגמה' and kind = 'demo'");
          for (const t of SEVEN) expect(await num(run, "owner", `select count(*) from public.${t} where edition_id = $1`, [ed.demo]), `${who} ${t}`).toBe(0);
          expect(await num(run, "owner", "select count(*) from public.rota_group_contacts"), who).toBe(0);
        });
      }
    });
  });

  describe("load_rota", () => {
    it("is the edition's whole rota in the contract's shape and order — never a phone, nothing of the device's personal keys — and NULL for an edition the caller cannot see", async () => {
      await inTx(async (run) => {
        // written in scrambled order
        const c3 = await num(run, "owner", "insert into public.rota_cohorts (edition_id, letter, name, sort) values ($1, 'ב', 'מכינה לדוגמה ב', 2) returning id", [ed.live]);
        const c2 = await num(run, "owner", "insert into public.rota_cohorts (edition_id, letter, name, sort) values ($1, 'נ', 'מכינה לדוגמה נ', 1) returning id", [ed.live]);
        const c1 = await num(run, "owner", "insert into public.rota_cohorts (edition_id, letter, name, trainees, diet_veg, diet_gf, diet_both, contact_name, sort) values ($1, 'א', 'מכינה לדוגמה א', 23, 4, 3, 2, 'איש/אשת קשר לדוגמה', 1) returning id", [ed.live]);
        const d2 = await num(run, "owner", "insert into public.rota_duties (edition_id, name, sort) values ($1, 'נקיון', 2) returning id", [ed.live]);
        const d1 = await num(run, "owner", "insert into public.rota_duties (edition_id, name, description, need_morning, min_people, sort) values ($1, 'מטבח', 'תיאור לדוגמה', 1, 10, 1) returning id", [ed.live]);
        // v20: the duties each helps in (before the groups), scrambled too
        for (const [c, d] of [[c3, d2], [c1, d2], [c2, d1], [c1, d1], [c3, d1]] as const) {
          await run("owner", "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3)", [ed.live, c, d]);
        }
        const g = [] as number[];
        for (const [c, n] of [[c3, 2], [c1, 2], [c1, 1], [c2, 1]] as const) {
          g.push(await num(run, "owner", "insert into public.rota_groups (edition_id, cohort_id, number, size, head_name) values ($1, $2, $3, 8, 'ראש/ת קבוצה לדוגמה') returning id", [ed.live, c, n]));
        }
        for (const [day, shift, duty, grp] of [[2, 0, d1, g[0]], [1, 1, d2, g[1]], [1, 1, d1, g[2]], [1, 0, d2, g[3]]] as const) {
          await run("owner", "insert into public.rota_assignments (edition_id, day, shift, duty_id, group_id, source) values ($1, $2, $3, $4, $5, 'suggested')", [ed.live, day, shift, duty, grp]);
        }
        await run("owner", "insert into public.rota_presence (edition_id, cohort_id, day, shift) values ($1, $2, 2, 0), ($1, $3, 1, 2), ($1, $3, 1, 0)", [ed.live, c3, c1]);
        await run("owner", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name, note) values ($1, 2, 600, 700, 'צוות ב', null), ($1, 1, 700, 800, 'צוות א', 'הקפצת מרצה')", [ed.live]);
        await run("owner", "insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, cohort_id) values ($1, 1, 510, 600, $2)", [ed.live, c2]);
        await run("owner", "insert into public.rota_prep_tasks (edition_id, text, sort) values ($1, 'הכנה 2', 2), ($1, 'הכנה 1', 1)", [ed.live]);
        for (const grp of g) await run(L, "select public.set_rota_contact('group', $1, $2)", [grp, PHONE]);
        await run(L, "select public.set_rota_contact('cohort', $1, $2)", [c1, PHONE_2]); // v20: a cohort contact's phone, never in load_rota either
        // v24: the food, scrambled — two meals' settings, three items, two runs, a run's line and mark
        await run("owner", "insert into public.rota_meal_settings (edition_id, day, start_min, kind, base_n) values ($1, 2, 420, null, 40), ($1, 1, 1140, 'cook', 50)", [ed.live]);
        await run("owner", `insert into public.rota_meal_items (edition_id, day, start_min, name, qty, unit, diet, sort)
                            values ($1, 2, 420, 'פריט ג', 1, null, null, 1), ($1, 1, 1140, 'פריט ב', 2.5, 'ק"ג', 'gf', 2), ($1, 1, 1140, 'פריט א', 6, 'ק"ג', null, 1)`, [ed.live]);
        const r2 = await num(run, "owner", "insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'שני', 1, 600) returning id", [ed.live]);
        const r1 = await num(run, "owner", "insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'מוצ״ש', -1, 1260) returning id", [ed.live]);
        await run("owner", "insert into public.rota_shop_extras (edition_id, run_id, kind, name, qty, sort) values ($1, $2, 'line', 'שקיות', '2', 1)", [ed.live, r1]);
        await run("owner", "insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', $3)", [ed.live, r2, 'פריט א|ק"ג']);
        // v31: the lodging, scrambled
        const h2 = await num(run, "owner", "insert into public.rota_lodgings (edition_id, name, sort) values ($1, 'קרוואן ב', 2) returning id", [ed.live]);
        const h1 = await num(run, "owner", "insert into public.rota_lodgings (edition_id, name, kind, gender, beds, map_x, map_y, sort) values ($1, 'יורטה א', 'yurt', 'f', 20, 4, 5, 1) returning id", [ed.live]);
        await run("owner", "insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 3, $4, 'trainees', 'f', 4), ($1, $3, 0, $4, 'staff', 'm', 1), ($1, $2, 0, $4, 'trainees', 'f', 2)", [ed.live, h1, h2, c1]);

        for (const who of [C, L, ED_ADMIN, ADMIN]) {
          const rota = (await val(run, who, "select public.load_rota($1)", [ed.live])) as Record<string, Record<string, unknown>[]>;
          expect(Object.keys(rota).sort(), who).toEqual(Object.keys(EMPTY_ROTA).sort());
          const text = JSON.stringify(rota);
          expect(text, who).not.toContain(PHONE);
          expect(text, who).not.toContain(PHONE_2);
          const keys = new Set<string>();
          const walk = (v: unknown): void => {
            if (Array.isArray(v)) v.forEach(walk);
            else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (keys.add(k), walk(x));
          };
          walk(rota);
          // v20: `contact_name` is a cohort's staff contact's NAME, the team's to read (a bereaved family's contact person
          // shares the key in PERSONAL_KEYS; the rota is never in a Week or the offline copy) — every other personal key, never
          for (const k of [...PERSONAL_KEYS.filter((x) => x !== "contact_name"), "head_phone", "phone"]) expect(keys.has(k), `${who}: ${k}`).toBe(false);
          expect(rota.cohorts.every((c) => "contact_name" in c)).toBe(true);
          // the shape, record by record (src/data/rota.ts)
          // v20: the numbers and the contact's name — no helps_rota, no diets
          expect(Object.keys(rota.cohorts[0]).sort()).toEqual([
            "can_drive", "contact_name", "diet_both", "diet_gf", "diet_veg", "edition_id", "id", "letter", "name", "sort",
            "staff", "staff_diet_both", "staff_diet_gf", "staff_diet_veg", "staff_lodge_f", "staff_lodge_m", "trainees", // v23: the staff's
          ]);
          expect(Object.keys(rota.presence[0]).sort()).toEqual(["cohort_id", "day", "shift"]);
          expect(Object.keys(rota.cohortDuties[0]).sort()).toEqual(["cohort_id", "duty_id"]);   // v20
          expect(Object.keys(rota.groups[0]).sort()).toEqual(["cohort_id", "edition_id", "head_name", "id", "number", "size"]);
          expect(Object.keys(rota.duties[0]).sort()).toEqual(["description", "edition_id", "id", "min_people", "name", "need_afternoon", "need_morning", "need_night", "sort"]);
          expect(Object.keys(rota.assignments[0]).sort()).toEqual(["day", "duty_id", "edition_id", "group_id", "id", "shift", "source"]);
          expect(Object.keys(rota.staff[0]).sort()).toEqual(["cohort_id", "day", "edition_id", "end_min", "id", "member_id", "name", "note", "start_min"]);   // v20: no kind
          expect(Object.keys(rota.prep[0]).sort()).toEqual(["cohort_id", "done", "edition_id", "id", "kind", "qty", "sort", "text"]);   // v19: a task or an item (v24: a task); v23: a cohort's, no group
          // the order: cohorts by sort, letter; groups by cohort, number; duties by sort; assignments by day, shift, duty, group; staff by day, start; prep by sort
          expect(rota.cohorts.map((c) => c.letter)).toEqual(["א", "נ", "ב"]);
          expect(rota.cohorts[0]).toMatchObject({ trainees: 23, diet_veg: 4, diet_gf: 3, diet_both: 2, contact_name: "איש/אשת קשר לדוגמה" });
          expect(rota.presence.map((p) => [p.cohort_id, p.day, p.shift])).toEqual([[c3, 2, 0], [c1, 1, 0], [c1, 1, 2]].sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]));
          expect(rota.groups.map((x) => [x.cohort_id, x.number])).toEqual([[c3, 2], [c2, 1], [c1, 1], [c1, 2]].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
          // v20: by cohort, then duty
          expect(rota.cohortDuties.map((x) => [x.cohort_id, x.duty_id])).toEqual([[c3, d2], [c1, d2], [c2, d1], [c1, d1], [c3, d1]].sort((a, b) => a[0] - b[0] || a[1] - b[1]));
          expect(rota.duties.map((x) => x.name)).toEqual(["מטבח", "נקיון"]);
          expect(rota.duties[0]).toMatchObject({ description: "תיאור לדוגמה", need_morning: 1, need_afternoon: null, need_night: null, min_people: 10 });
          const order = (a: Record<string, unknown>) => [a.day, a.shift, a.duty_id, a.group_id] as number[];
          expect(rota.assignments.map(order)).toEqual(rota.assignments.map(order).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2] || a[3] - b[3]));
          expect(rota.assignments.every((a) => a.source === "suggested")).toBe(true);
          expect(rota.staff.map((s) => [s.day, s.start_min, s.name, s.cohort_id])).toEqual([[1, 510, null, c2], [1, 700, "צוות א", null], [2, 600, "צוות ב", null]]);
          expect(rota.prep.map((t) => t.text)).toEqual(["הכנה 1", "הכנה 2"]);
          // v24: the food's shapes and orders — meals by day and start; items by meal, then order; runs by day, time; extras by run, order
          expect(Object.keys(rota.meals[0]).sort()).toEqual(["base_n", "catering_sent_at", "day", "edition_id", "id", "kind", "start_min"]);
          expect(Object.keys(rota.mealItems[0]).sort()).toEqual(["day", "diet", "edition_id", "id", "name", "qty", "sort", "start_min", "unit"]);
          expect(Object.keys(rota.shopRuns[0]).sort()).toEqual(["day", "edition_id", "id", "name", "time_min"]);
          expect(Object.keys(rota.shopExtras[0]).sort()).toEqual(["bought", "edition_id", "id", "kind", "line_key", "name", "qty", "run_id", "sort", "unit"]);
          expect(rota.meals.map((m) => [m.day, m.start_min, m.kind, m.base_n])).toEqual([[1, 1140, "cook", 50], [2, 420, null, 40]]);
          expect(rota.mealItems.map((i) => [i.name, i.qty, i.diet])).toEqual([["פריט א", 6, null], ["פריט ב", 2.5, "gf"], ["פריט ג", 1, null]]);
          expect(rota.shopRuns.map((r) => [r.id, r.day, r.time_min])).toEqual([[r1, -1, 1260], [r2, 1, 600]]);
          expect(rota.shopExtras.map((x) => [x.run_id, x.kind, x.name, x.line_key, x.bought])).toEqual(
            [[r1, "line", "שקיות", null, false], [r2, "mark", null, 'פריט א|ק"ג', true]].sort((a, b) => (a[0] as number) - (b[0] as number)),
          );
          // v31: the buildings by order; who sleeps where by night, then building
          expect(rota.lodgings).toEqual([
            { id: h1, edition_id: ed.live, name: "יורטה א", kind: "yurt", gender: "f", beds: 20, map_x: 4, map_y: 5, map_angle: 0, sort: 1 },
            { id: h2, edition_id: ed.live, name: "קרוואן ב", kind: "caravan", gender: null, beds: null, map_x: null, map_y: null, map_angle: null, sort: 2 },
          ]);
          expect(Object.keys(rota.lodgingStays[0]).sort()).toEqual(["cohort_id", "day", "edition_id", "gender", "id", "lodging_id", "people", "who"]);
          expect(rota.lodgingStays.map((s) => [s.day, s.lodging_id, s.who, s.people])).toEqual([[0, h2, "staff", 1], [0, h1, "trainees", 2], [3, h1, "trainees", 4]]);
        }
        for (const who of [OTHER, STRANGER, member("practice", "admin")]) expect(await val(run, who, "select public.load_rota($1)", [ed.live]), who).toBeNull();
        expect(await val(run, L, "select public.load_rota($1)", [ed.practice])).toBeNull();
        expect(await val(run, ADMIN, "select public.load_rota(999999)")).toEqual(EMPTY_ROTA); // a global admin «sees» every id; nothing there
      });
    });
  });

  describe("the group heads' phones", () => {
    it("a role × edition-kind matrix: a global admin everywhere; an edition's admin and logistics in a live real edition only; never content", async () => {
      await inTx(async (run) => {
        const group = {} as Record<Kind, number>;
        for (const kind of KINDS) {
          const ids = await fixture(run, ed[kind]);
          group[kind] = ids.G1;
          await run("owner", "insert into public.rota_group_contacts (group_id, head_phone) values ($1, $2)", [ids.G1, PHONE]);
        }
        const seen: string[] = [];
        for (const kind of KINDS) {
          for (const who of [...ROLES.map((r) => member(kind, r)), ADMIN]) {
            const may = who === ADMIN || (kind === "live" && (who === member(kind, "admin") || who === member(kind, "logistics")));
            const contacts = (await val(run, who, "select public.get_rota_contacts($1)", [ed[kind]])) as unknown[];
            expect(contacts, `${who} in ${kind}`).toEqual(may ? [{ group_id: group[kind], head_phone: PHONE }] : []);
            expect((await run(who, "select head_phone from public.rota_group_contacts")).rows.length, `${who} in ${kind}: the table`).toBe(may ? (who === ADMIN ? KINDS.length : 1) : 0);
            expect(await val(run, who, "select app.may_see_rota_contacts($1)", [group[kind]]), `${who} in ${kind}: the rule`).toBe(may);
            expect(await attempt("", run(who, "select public.set_rota_contact('group', $1, $2)", [group[kind], PHONE_2])), `${who} writes in ${kind}`).toBe(may ? "ok" : "rota_contact_hidden");
            if (may) seen.push(`${kind}:${who.split("@")[0]}`);
            await run("owner", "update public.rota_group_contacts set head_phone = $2 where group_id = $1", [group[kind], PHONE]);
          }
        }
        expect(seen.sort()).toEqual(["archive:admin", "archived:admin", "demo:admin", "live:admin", "live:admin.live", "live:logistics.live", "practice:admin"]);
        // nobody of the edition, and no such group
        for (const who of [OTHER, STRANGER]) expect(await attempt("", run(who, "select public.set_rota_contact('group', $1, $2)", [group.live, PHONE_2])), who).toBe("not_member");
        expect(await attempt("", run(L, "select public.set_rota_contact('group', 999999, $1)", [PHONE_2]))).toBe("stale");
      });
    });

    it("get_rota_contacts is the per-group rule, row by row, for everyone — never wider, never another edition's", async () => {
      await inTx(async (run) => {
        const groups: number[] = [];
        for (const e of [...KINDS.map((k) => ed[k]), other]) {
          const ids = await fixture(run, e);
          ids.G3 = await num(run, "owner", "insert into public.rota_groups (edition_id, cohort_id, number) values ($1, $2, 3) returning id", [e, ids.N]);
          await run("owner", "insert into public.rota_group_contacts (group_id, head_phone) values ($1, $3), ($2, $3)", [ids.G1, ids.G3, PHONE]); // G2 has none
          groups.push(ids.G1, ids.G2, ids.G3);
        }
        const everyone = [...KINDS.flatMap((k) => ROLES.map((r) => member(k, r))), ADMIN, OTHER, OTHER_LOGISTICS, STRANGER, INACTIVE];
        for (const who of everyone) {
          const rule = new Set<number>();
          for (const gid of groups) {
            if ((await val(run, who, "select app.may_see_rota_contacts($1)", [gid])) && (await num(run, "owner", "select count(*) from public.rota_group_contacts where group_id = $1", [gid]))) rule.add(gid);
          }
          const got: number[] = [];
          for (const e of [...KINDS.map((k) => ed[k]), other]) {
            const rows = (await val(run, who, "select public.get_rota_contacts($1)", [e])) as { group_id: number; head_phone: string }[];
            const of = (await run("owner", "select id from public.rota_groups where edition_id = $1", [e])).rows.map((r) => Number(r.id));
            for (const r of rows) {
              expect(of, `${who}: a group of another edition`).toContain(r.group_id);
              expect(r.head_phone).toBe(PHONE);
              got.push(r.group_id);
            }
            expect(rows.map((r) => r.group_id), "by group id").toEqual([...rows.map((r) => r.group_id)].sort((a, b) => a - b));
          }
          expect(got.sort((a, b) => a - b), who).toEqual([...rule].sort((a, b) => a - b));
          const direct = (await run(who, "select group_id from public.rota_group_contacts order by group_id")).rows.map((r) => Number(r.group_id));
          expect(direct, `${who}: the policy`).toEqual([...rule].sort((a, b) => a - b));
        }
      });
    });
  });

  describe("the shifts the week has", () => {
    it("app.rota_shift_active ≡ rotaShiftActive (src/domain/rota.ts), value for value, with last year's cuts and moved ones", async () => {
      await inTx(async (run) => {
        const labels = ["בוקר", "אחר צהריים", "לילה"];
        const misses: string[] = [];
        let compared = 0;
        for (const shifts of [null, { cuts: [840, 1320], labels }, { cuts: [395, 1825], labels }, { cuts: [1000, 1140], labels }, { cuts: [510, 870], labels }]) {
          for (const first of [null, 390, 510, 870, 1000, 1350, 1830]) {
            for (const last of [390, 870, 1140, 1350, 1830]) {
              await run("owner", `update public.editions set first_day_from = $2, last_day_until = $3,
                                  settings = case when $4::jsonb is null then settings - 'rota_shifts' else jsonb_set(settings, '{rota_shifts}', $4::jsonb) end where id = $1`,
                [ed.practice, first, last, shifts == null ? null : JSON.stringify(shifts)]);
              const rows = (await run("owner", "select d, s, app.rota_shift_active($1, d, s) as a from generate_series(0, 4) d, generate_series(0, 2) s", [ed.practice])).rows;
              for (const r of rows) {
                const edition = { first_day_from: first, last_day_until: last, settings: shifts == null ? {} : { rota_shifts: shifts as RotaShiftsSetting } };
                const want = rotaShiftActive(edition, r.d as Day, r.s as ShiftIndex);
                compared++;
                if (r.a !== want) misses.push(`cuts ${shifts?.cuts ?? "default"} first ${first} last ${last} day ${r.d} shift ${r.s}: sql ${r.a}, ts ${want}`);
              }
            }
          }
        }
        expect(compared).toBe(5 * 7 * 5 * 15);
        expect(misses).toEqual([]);
        expect(await val(run, "owner", "select app.rota_shift_active(999999, 0, 0)")).toBeNull();
      });
    });
  });

  describe("after the week, and the next year", () => {
    it("purge_edition_private deletes the edition's heads' phones — only its own, counted and logged — and keeps the groups, their heads' names and the rota; a second run deletes nothing", async () => {
      await inTx(async (run) => {
        const ids = await fuller(run, ed.live);
        const there = await fixture(run, other);
        for (const g of [ids.G1, ids.G2]) await run(L, "select public.set_rota_contact('group', $1, $2)", [g, PHONE]);
        await run(ADMIN, "select public.set_rota_contact('group', $1, $2)", [there.G1, PHONE_2]);
        await run("owner", "update public.editions set start_date = (now() at time zone 'Asia/Jerusalem')::date - 7 where id = $1", [ed.live]);
        const before = await state(run, ed.live);
        const report = (await val(run, ADMIN, "select public.purge_edition_private($1, $2)", [ed.live, LABEL])) as Record<string, unknown>;
        expect(report.rota_contacts).toBe(2);
        expect(await num(run, "owner", "select count(*) from public.rota_group_contacts c join public.rota_groups g on g.id = c.group_id where g.edition_id = $1", [ed.live])).toBe(0);
        expect((await run("owner", "select head_phone from public.rota_group_contacts where group_id = $1", [there.G1])).rows).toEqual([{ head_phone: PHONE_2 }]);
        const after = await state(run, ed.live);
        expect(after.slice(0, SEVEN.length), "the rota itself is kept").toEqual(before.slice(0, SEVEN.length));
        expect((await run("owner", "select head_name from public.rota_groups where id = $1", [ids.G1])).rows).toEqual([{ head_name: ROTA_FIXTURE.groups[0].head_name }]);
        const log = (await run("owner", "select detail from public.activity where kind = 'purge' and edition_id = $1", [ed.live])).rows.map((r) => r.detail);
        expect(log).toEqual([expect.objectContaining({ rota_contacts: 2 })]);
        expect(JSON.stringify(log)).not.toContain(PHONE);
        const again = (await val(run, ADMIN, "select public.purge_edition_private($1, $2)", [ed.live, LABEL])) as Record<string, unknown>;
        expect(again.rota_contacts).toBe(0);
        // the heads' phones are gone for good: logistics sees none
        expect(await val(run, L, "select public.get_rota_contacts($1)", [ed.live])).toEqual([]);
      });
    });

    it("start_edition carries exactly the duties, the preparations (v23: a task's cohort by its letter; not done), the shifts and (v20) the cohorts with the duties they help in — never (v23) their staff's numbers — (v24) the food without its day's marks, and its dry run counts them", async () => {
      await inTx(async (run) => {
        await run("owner", "update public.editions set status = 'archived' where id = $1", [other]); // the live edition is the one carried from
        const ids = await fuller(run, ed.live);
        await run(L, "insert into public.rota_duties (edition_id, name, description, need_morning, need_afternoon, need_night, min_people, sort) values ($1, 'בית מדרש', 'תיאור לדוגמה', 4, 4, 4, 20, 0)", [ed.live]);
        await run(L, "update public.rota_prep_tasks set done = true where id = $1", [ids.P]);
        await run(L, "insert into public.rota_prep_tasks (edition_id, text, sort) values ($1, 'הכנה לדוגמה אחרונה', 9), ($1, 'הכנה לדוגמה ראשונה', 0)", [ed.live]);
        await run(L, "update public.rota_prep_tasks set cohort_id = $2 where edition_id = $1 and sort = 9", [ed.live, ids.N]); // v23: «נ»'s
        // v24: the food — the fixture's dinner (cooked for 50) and its menu, a lunch marked «נשלח», the run with its line (bought) and a mark
        await run(L, "update public.rota_shop_extras set bought = true where id = $1", [ids.L]);
        await run(L, "insert into public.rota_meal_settings (edition_id, day, start_min, catering_sent_at) values ($1, 1, 795, now())", [ed.live]);
        await run(L, "select public.set_rota_contact('group', $1, $2)", [ids.G1, PHONE]);
        const shifts = { cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] };
        await run(ED_ADMIN, "select public.set_rota_shifts($1, $2::jsonb)", [ed.live, JSON.stringify(shifts)]);
        const preview = (await val(run, ADMIN, "select public.start_edition_preview(false)")) as Record<string, unknown>;
        expect(preview).toMatchObject({ carry_from: { id: ed.live }, rota_duties: 3, rota_prep_tasks: 3, rota_shifts: true, rota_cohorts: 3, rota_cohort_duties: 3, rota_meal_items: 1, rota_shop_runs: 1, rota_lodgings: 3 });
        const duties = "select name, description, need_morning, need_afternoon, need_night, min_people, sort from public.rota_duties where edition_id = $1 order by sort, id";
        // v23: a task's cohort by its letter (the new edition's own cohort of that letter)
        const prep = "select t.text, t.sort, c.letter, t.done, t.kind, t.qty from public.rota_prep_tasks t left join public.rota_cohorts c on c.id = t.cohort_id where t.edition_id = $1 order by t.sort, t.id";
        const was = { duties: (await run("owner", duties, [ed.live])).rows, prep: (await run("owner", prep, [ed.live])).rows };
        const next = await num(run, ADMIN, "select public.start_edition('תשפ\"ח', null)");
        expect((await run("owner", duties, [next])).rows).toEqual(was.duties);
        expect(was.prep.map((t) => t.letter)).toEqual([null, "א", "נ"]);
        expect((await run("owner", prep, [next])).rows).toEqual(was.prep.map((t) => ({ ...t, done: false })));
        // v24: a meal's kind and N (a lunch with «נשלח» alone has nothing to carry), its menu, the run and its own line — never «נשלח», «נקנה» or a mark
        const food = async (e: number) => ({
          meals: (await run("owner", "select day, start_min, kind, base_n, catering_sent_at from public.rota_meal_settings where edition_id = $1 order by day, start_min", [e])).rows,
          items: (await run("owner", "select day, start_min, name, qty::text as qty, unit, diet, sort from public.rota_meal_items where edition_id = $1 order by day, start_min, sort, id", [e])).rows,
          runs: (await run("owner", "select name, day, time_min from public.rota_shop_runs where edition_id = $1 order by day, time_min, id", [e])).rows,
          extras: (await run("owner", "select x.kind, x.name, x.qty, x.unit, x.line_key, x.bought, x.sort from public.rota_shop_extras x where x.edition_id = $1 order by x.sort, x.id", [e])).rows,
        });
        const carried = await food(next);
        expect(carried.meals).toEqual([{ day: 1, start_min: 1140, kind: "cook", base_n: 50, catering_sent_at: null }]);
        expect(carried.items).toEqual([{ day: 1, start_min: 1140, name: "פריט לדוגמה", qty: "6", unit: 'ק"ג', diet: null, sort: 1 }]);
        expect(carried.runs).toEqual([{ name: "מוצ״ש", day: -1, time_min: 1260 }]);
        expect(carried.extras).toEqual([{ kind: "line", name: "פריט נוסף לדוגמה", qty: "2", unit: null, line_key: null, bought: false, sort: 1 }]);
        expect(await num(run, "owner", "select count(*) from public.rota_shop_extras x join public.rota_shop_runs r on r.id = x.run_id where x.edition_id = $1 and r.edition_id <> $1", [next])).toBe(0);
        // v31: the buildings as they are — never who slept in them
        const here = await lodgingOf(run, ed.live);
        expect(await lodgingOf(run, next)).toEqual({ buildings: here.buildings, stays: [] });
        expect(here.stays).toHaveLength(1);
        // last year's food is as it was
        expect((await food(ed.live)).extras.map((x) => [x.kind, x.bought])).toEqual([["mark", true], ["line", true]]);
        expect(await num(run, "owner", "select count(*) from public.rota_prep_tasks t join public.rota_cohorts c on c.id = t.cohort_id where t.edition_id = $1 and c.edition_id <> $1", [next])).toBe(0);
        expect(await val(run, "owner", "select settings -> 'rota_shifts' from public.editions where id = $1", [next])).toEqual(shifts);
        for (const t of ["rota_presence", "rota_groups", "rota_assignments", "rota_staff_shifts"]) {
          expect(await num(run, "owner", `select count(*) from public.${t} where edition_id = $1`, [next]), t).toBe(0);
        }
        // v20: the cohorts — letter, name, «יכול להסיע», order; never their numbers or contact (v23: nor their staff's) — and their duties, by name and letter
        expect((await run("owner", "select staff, staff_lodge_m from public.rota_cohorts where id = $1", [ids.A])).rows).toEqual([{ staff: 4, staff_lodge_m: 2 }]);
        const cohorts = `select letter, name, sort, can_drive, trainees, contact_name,
                                num_nonnulls(staff, staff_diet_veg, staff_diet_gf, staff_diet_both, staff_lodge_m, staff_lodge_f) as staff_known
                           from public.rota_cohorts where edition_id = $1 order by sort, id`;
        expect((await run("owner", cohorts, [next])).rows).toEqual([
          { letter: "א", name: "מכינה לדוגמה א", sort: 1, can_drive: false, trainees: null, contact_name: null, staff_known: 0 },
          { letter: "נ", name: "מכינה לדוגמה נ", sort: 2, can_drive: false, trainees: null, contact_name: null, staff_known: 0 },
          { letter: "ז", name: "מכינה לדוגמה ז", sort: 3, can_drive: false, trainees: null, contact_name: null, staff_known: 0 },
        ]);
        const helps = "select c.letter || ':' || d.name as x from public.rota_cohort_duties x join public.rota_cohorts c on c.id = x.cohort_id join public.rota_duties d on d.id = x.duty_id where x.edition_id = $1 order by 1";
        expect((await run("owner", helps, [next])).rows).toEqual((await run("owner", helps, [ed.live])).rows);
        expect((await run("owner", helps, [next])).rows.map((r) => r.x)).toEqual(["א:מטבח", "א:נקיון", "נ:מטבח"]);
        expect(await num(run, "owner", "select count(*) from public.rota_group_contacts c join public.rota_groups g on g.id = c.group_id where g.edition_id = $1", [next])).toBe(0);
        // last year's rota is as it was
        expect((await run("owner", duties, [ed.live])).rows).toEqual(was.duties);
        // nothing to carry: zero, false, and no key
        await run("owner", "update public.editions set status = 'archived' where id = $1", [next]);
        await run("owner", "update public.editions set status = 'planning' where id = $1", [ed.practice]);
        await run("owner", "update public.editions set kind = 'real' where id = $1", [ed.practice]);
        const empty = (await val(run, ADMIN, "select public.start_edition_preview(false)")) as Record<string, unknown>;
        expect(empty).toMatchObject({ carry_from: { id: ed.practice }, rota_duties: 0, rota_prep_tasks: 0, rota_shifts: false, rota_cohorts: 0, rota_cohort_duties: 0, rota_meal_items: 0, rota_shop_runs: 0, rota_lodgings: 0 });
        const plain = await num(run, ADMIN, "select public.start_edition('תשפ\"ט', null)");
        expect(await val(run, "owner", "select settings ? 'rota_shifts' from public.editions where id = $1", [plain])).toBe(false);
      });
    });
  });
});
