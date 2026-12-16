// Schema v24 «אוכל וקניות» in the database — what the shared cases (src/testing/rotaCases.ts, run by tests/sql/rota.test.ts
// and the demo's src/data/rotaPorts.test.ts) do not reach: v19's Saturday-night shopping list moved into a run «מוצ״ש» as
// its own lines (an edition's first run on day −1 kept and filled, else one made at 21:00), in order, «נקנה» as it was —
// and a second run of the file finds nothing to move; an item refused since (the guard), whoever writes; «נשלח» the
// database's moment, kept as it was on an unrelated change and taken again when re-marked; a key that is no meal of the
// edition's grid refused while one is kept when the grid row's day leaves the week; and deleting a run takes its own
// lines and marks — deleting the edition, everything. Synthetic values only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org";
const L = "logistics@example.org";

describe("אוכל וקניות (v24)", () => {
  const dbName = `vw_food_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  let other: number;

  /** As a Google member, in the transaction already open — its own savepoint; the refusal's message, or "ok". */
  async function as(who: string, sql: string, params: unknown[] = []): Promise<string> {
    await db.query("savepoint s");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(who))]);
      await db.query(sql, params);
      await db.query("release savepoint s");
      return "ok";
    } catch (e) {
      await db.query("rollback to savepoint s");
      const err = e as { code?: string; message: string };
      return err.code === "P0001" ? err.message : err.code === "42501" ? "forbidden" : `error ${err.code}`;
    } finally {
      await db.query("reset role");
    }
  }

  /** One test's writes, rolled back after it. */
  async function inTx(fn: () => Promise<void>): Promise<void> {
    await db.query("begin");
    try {
      await fn();
    } finally {
      await db.query("rollback");
      await db.query("reset role");
    }
  }

  const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;

  /** As the owner (past RLS, not past the guards), in the transaction already open — its own savepoint; the refusal's message or code, or "ok". */
  async function owner(sql: string, params: unknown[] = []): Promise<string> {
    await db.query("savepoint o");
    try {
      await db.query(sql, params);
      await db.query("release savepoint o");
      return "ok";
    } catch (e) {
      await db.query("rollback to savepoint o");
      const err = e as { code?: string; message: string };
      return err.code === "P0001" ? err.message : `error ${err.code}`;
    }
  }

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    await db.query("begin");
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(ADMIN))]);
    other = Number((await db.query("select public.start_edition('מחזור קודם לבדיקה', '2026-02-15', 510) as id")).rows[0].id);
    ed = Number((await db.query("select public.start_edition('מחזור לבדיקה', '2027-02-14', 510) as id")).rows[0].id);
    await db.query("commit");
    await db.query("reset role");
    await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, 'לוגיסטיקה לבדיקה', 'logistics', $2)", [L, ed]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  describe("v19's shopping list moves to a run, once", () => {
    // committed, as the owner's run of the file is (schema.sql is its own transaction): the tests after it write their own rows
    it("each edition's items become the lines of its Saturday-night run — its own first one kept, else «מוצ״ש» 21:00 — in order, «נקנה» as it was; the tasks stay", async () => {
      {
        // v23's data, as an old database holds it: items beside tasks (written past the guard, which refuses an item since v24)
        await db.query("alter table public.rota_prep_tasks disable trigger rota_prep_tasks_guard");
        await db.query(
          `insert into public.rota_prep_tasks (edition_id, text, kind, qty, done, sort) values
             ($1, 'משימה לבדיקה', 'task', null, true, 1),
             ($1, 'פריט ב לבדיקה', 'item', '2 (לבדיקה)', true, 3),
             ($1, 'פריט א לבדיקה', 'item', null, false, 2),
             ($2, 'פריט של המחזור הקודם', 'item', '1', false, 1)`,
          [ed, other],
        );
        await db.query("alter table public.rota_prep_tasks enable trigger rota_prep_tasks_guard");
        // the older edition already has a run on Saturday night (20:00), with a line of its own
        const run = Number((await db.query("insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'מוצאי שבת לבדיקה', -1, 1200) returning id", [other])).rows[0].id);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, name, sort) values ($1, $2, 'line', 'שורה קיימת לבדיקה', 4)", [other, run]);

        await db.query(SCHEMA);
        const runs = "select edition_id, name, day, time_min from public.rota_shop_runs order by edition_id, id";
        expect(await rows(runs)).toEqual([
          { edition_id: String(other), name: "מוצאי שבת לבדיקה", day: -1, time_min: 1200 },
          { edition_id: String(ed), name: "מוצ״ש", day: -1, time_min: 1260 },
        ]);
        const lines = "select x.edition_id, r.name as run, x.kind, x.name, x.qty, x.unit, x.bought, x.sort from public.rota_shop_extras x join public.rota_shop_runs r on r.id = x.run_id order by x.edition_id, x.sort, x.id";
        expect(await rows(lines)).toEqual([
          { edition_id: String(other), run: "מוצאי שבת לבדיקה", kind: "line", name: "שורה קיימת לבדיקה", qty: null, unit: null, bought: false, sort: 4 },
          { edition_id: String(other), run: "מוצאי שבת לבדיקה", kind: "line", name: "פריט של המחזור הקודם", qty: "1", unit: null, bought: false, sort: 5 },
          { edition_id: String(ed), run: "מוצ״ש", kind: "line", name: "פריט א לבדיקה", qty: null, unit: null, bought: false, sort: 1 },
          { edition_id: String(ed), run: "מוצ״ש", kind: "line", name: "פריט ב לבדיקה", qty: "2 (לבדיקה)", unit: null, bought: true, sort: 2 },
        ]);
        expect(await rows("select edition_id, text, kind, done from public.rota_prep_tasks order by id")).toEqual([{ edition_id: String(ed), text: "משימה לבדיקה", kind: "task", done: true }]);
        // the file again: nothing left to move — nothing made twice
        const before = { runs: await rows(runs), lines: await rows(lines) };
        await db.query(SCHEMA);
        expect({ runs: await rows(runs), lines: await rows(lines) }).toEqual(before);
      }
    });

    it("an item is refused since, whoever writes — a task stays a task", async () => {
      await inTx(async () => {
        for (const who of [L, ADMIN]) {
          expect(await as(who, "insert into public.rota_prep_tasks (edition_id, text, kind, qty) values ($1, 'פריט לבדיקה', 'item', '2')", [ed]), who).toBe("bad_value");
        }
        expect(await owner("insert into public.rota_prep_tasks (edition_id, text, kind) values ($1, 'פריט לבדיקה', 'item')", [ed])).toBe("bad_value"); // the owner too
        const id = Number((await db.query("insert into public.rota_prep_tasks (edition_id, text) values ($1, 'משימה לבדיקה') returning id", [ed])).rows[0].id);
        expect(await as(L, "update public.rota_prep_tasks set kind = 'item' where id = $1", [id])).toBe("bad_value");
      });
    });
  });

  describe("a meal's settings", () => {
    it("«נשלח» is the database's moment: a browser's time replaced, kept on an unrelated change, taken again when marked again, cleared by NULL", async () => {
      await inTx(async () => {
        const at = async () => (await rows("select catering_sent_at as t from public.rota_meal_settings where edition_id = $1 and day = 1 and start_min = 795", [ed]))[0]?.t as Date;
        expect(await as(L, "insert into public.rota_meal_settings (edition_id, day, start_min, catering_sent_at) values ($1, 1, 795, '2001-01-01T00:00:00Z')", [ed])).toBe("ok");
        const first = await at();
        expect(first.getUTCFullYear()).toBeGreaterThan(2020);
        expect((await rows("select now() as n"))[0].n).toEqual(first);
        // the guard keeps the moment while it is sent as it is (an unrelated change); another time is a new marking: now()
        await db.query("update public.rota_meal_settings set catering_sent_at = '2002-02-02T00:00:00Z' where edition_id = $1 and day = 1 and start_min = 795", [ed]);
        expect(await at()).toEqual(first); // the same transaction: now() is the same moment
        expect(await as(L, "update public.rota_meal_settings set base_n = 40 where edition_id = $1 and day = 1 and start_min = 795", [ed])).toBe("ok");
        expect(await at()).toEqual(first);
        expect(await as(L, "update public.rota_meal_settings set catering_sent_at = null where edition_id = $1 and day = 1 and start_min = 795", [ed])).toBe("ok");
        expect(await at()).toBeNull();
      });
    });

    it("a key that is no meal of the edition's grid is refused; a meal stays put — its day and start are never updated", async () => {
      await inTx(async () => {
        // a meal of ANOTHER edition's grid only: refused here
        await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label) values ($1, 1500, 1530, 'fixed', 'ארוחת לילה לבדיקה')", [other]);
        expect(await as(L, "insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 1, 1500, 10)", [ed])).toBe("bad_value");
        expect(await as(L, "insert into public.rota_meal_items (edition_id, day, start_min, name, qty) values ($1, 1, 1500, 'פריט', 1)", [ed])).toBe("bad_value");
        // a fixed row that is not a meal (מכריכה לכריכה is kk; «דרך ארץ» fixed, no «ארוח»)
        expect(await as(L, "insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 1, 480, 10)", [ed])).toBe("bad_value");
        // a grid row whose days leave Thursday out: not Thursday's meal
        await db.query("update public.grid_rows set days = '{0,1,2,3}' where edition_id = $1 and start_min = 1140", [ed]);
        expect(await as(L, "insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 4, 1140, 10)", [ed])).toBe("bad_value");
        expect(await as(L, "insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 3, 1140, 10)", [ed])).toBe("ok");
        // no grant moves a meal's row or item to another meal
        expect(await as(L, "update public.rota_meal_settings set day = 2 where edition_id = $1 and day = 3", [ed])).toBe("forbidden");
        const item = Number((await db.query("insert into public.rota_meal_items (edition_id, day, start_min, name, qty) values ($1, 3, 1140, 'פריט', 1) returning id", [ed])).rows[0].id);
        expect(await as(L, "update public.rota_meal_items set start_min = 420 where id = $1", [item])).toBe("forbidden");
        // a quantity stored as typed, two decimals at most
        expect((await rows("select qty::text as q from public.rota_meal_items where id = $1", [item]))[0].q).toBe("1");
        expect(await as(L, "update public.rota_meal_items set qty = 0.125 where id = $1", [item])).toBe("bad_value");
      });
    });
  });

  describe("the runs", () => {
    it("a run deleted takes its own lines and marks; an edition deleted, all its food", async () => {
      await inTx(async () => {
        const run = Number((await db.query("insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'שני', 1, 600) returning id", [ed])).rows[0].id);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, name) values ($1, $2, 'line', 'פריט')", [ed, run]);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', 'פריט|')", [ed, run]);
        // a mark is a tick: no name, quantity or unit kept, «נקנה» always; once per run and key
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, line_key, name, qty, bought) values ($1, $2, 'mark', 'אחר|', 'שם', '3', false)", [ed, run]);
        expect(await rows("select name, qty, unit, bought from public.rota_shop_extras where line_key = 'אחר|'")).toEqual([{ name: null, qty: null, unit: null, bought: true }]);
        expect(await owner("insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', 'פריט|')", [ed, run])).toBe("error 23505");
        expect(await as(L, "delete from public.rota_shop_runs where id = $1", [run])).toBe("ok");
        expect(await rows("select count(*)::int as n from public.rota_shop_extras where run_id = $1", [run])).toEqual([{ n: 0 }]);
        await db.query("insert into public.rota_meal_settings (edition_id, day, start_min, base_n) values ($1, 1, 1140, 50)", [ed]);
        await db.query("insert into public.rota_meal_items (edition_id, day, start_min, name, qty) values ($1, 1, 1140, 'פריט', 1)", [ed]);
        const r2 = Number((await db.query("insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'רביעי', 3, 600) returning id", [ed])).rows[0].id);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, name) values ($1, $2, 'line', 'פריט')", [ed, r2]);
        await db.query("delete from public.editions where id = $1", [ed]);
        for (const t of ["rota_meal_settings", "rota_meal_items", "rota_shop_runs", "rota_shop_extras"]) {
          expect(await rows(`select count(*)::int as n from public.${t} where edition_id = $1`, [ed]), t).toEqual([{ n: 0 }]);
        }
      });
    });
  });
});
