// Schema v27 — תשפ"ז's mornings by topic (DECISIONS «גרסה 27»), run as the owner runs it: the whole file, twice, on a
// v26 database (ed9aa85) holding production's shape of the edition — real, «תשפ"ז», from 14.2.2027, Sunday's opening
// TBD, its grid the template's — and last year's archive. Synthetic only. Written before the step, failing on ed9aa85:
//   * the grid's day opens at 06:15: a row and a lesson may start at 375 (the old checks replaced by name, once);
//   * the edition's grid: 05:00–06:15 מכריכה לכריכה, 06:15–07:00 «פתיחת יום», 07:00–08:00 breakfast, 08:00–10:30
//     «סדר בוקר» (a lesson row), 10:30–12:00 and 12:00–13:30 lessons, 13:30–14:30 lunch — «דרך ארץ» and both «זמן
//     זיכרון» rows gone, an empty memorial slot with them; from 14:30 as it was;
//   * the availability marks on the old morning rows become marks on the new ones by the v14 conversion's rule;
//   * lunch's settings move to 13:30; settings.day_topics Monday–Thursday;
//   * last year's archive, the template and a staff shift at 06:30 are as they were; v32: the staff's clock opens at
//     06:15 too (its checks replaced by name, in the same loop);
//   * a lesson in the morning stops the step (a notice; nothing changes), and a later run, the lesson gone, does it
//     (and v32's Sunday morning with it, in the same run).
// (The whole-catalog upgrade from v24–v26 is tests/sql/upgrade.test.ts.)
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase } from "./db";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const V26 = execFileSync("git", ["show", "ed9aa85:supabase/schema.sql"], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

/** The edition's grid after v27: [start, end, kind, label], by start and end. */
const NEW_GRID = [
  [375, 420, "lesson", "פתיחת יום"],
  [420, 480, "fixed", "ארוחת בוקר / חבורות"],
  [480, 630, "lesson", "סדר בוקר"],
  [570, 630, "lesson", "פתיחה לוולוז'ין"], // v32, in the same run: Sunday's own (tests/sql/v32.test.ts)
  [630, 720, "lesson", ""],
  [720, 810, "lesson", ""],
  [810, 870, "fixed", "ארוחת צהריים / חבורות"],
  [870, 960, "lesson", ""],
  [960, 1050, "lesson", ""],
  [1050, 1140, "lesson", ""],
  [1140, 1200, "fixed", "ארוחת ערב / חבורות"],
  [1200, 1290, "lesson", ""],
  [1290, 1350, "kk", "מכריכה לכריכה"],
  [1350, 1440, "lesson", ""],
  [1440, 1470, "fixed", "ארוחת חצות וניגונים / חבורות"],
  [1470, 1560, "lesson", ""],
  [1560, 1650, "lesson", ""],
  [1650, 1740, "lesson", ""],
  [1740, 1815, "kk", "מכריכה לכריכה"],
];

describe("v27 — תשפ״ז's mornings by topic, on a v26 database", () => {
  const dbName = `vw_v27_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  let archive: number;
  let s1: number;
  let s2: number;
  let template: unknown[];
  let archiveGrid: unknown[];
  const notices: string[][] = [];

  const grid = async (edition: number) =>
    (await db.query("select start_min, end_min, kind, label, days from public.grid_rows where edition_id = $1 order by start_min, end_min", [edition])).rows;
  const rowId = async (edition: number, start: number) =>
    Number((await db.query("select id from public.grid_rows where edition_id = $1 and start_min = $2 and kind = 'lesson'", [edition, start])).rows[0].id);
  const mark = async (speaker: number, day: number, start: number, kind: "can" | "cannot", note: string | null = null) =>
    db.query("insert into public.slot_availability (edition_id, speaker_id, day, row_id, kind, note) values ($1, $2, $3, $4, $5, $6)", [ed, speaker, day, await rowId(ed, start), kind, note]);
  async function runSchema(): Promise<string[]> {
    const heard: string[] = [];
    const on = (n: { message?: string }) => heard.push(n.message ?? "");
    db.on("notice", on);
    await db.query(SCHEMA);
    db.off("notice", on);
    notices.push(heard);
    return heard.filter((m) => m.startsWith("v27"));
  }

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(V26);
    expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(26);
    // last year's archive (the template's grid, as an import makes it) and production's edition
    archive = Number((await db.query("insert into public.editions (label, kind, status) values ('תשפ\"ו', 'archive', 'archived') returning id")).rows[0].id);
    await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [archive]);
    ed = Number((await db.query("insert into public.editions (label, kind, start_date) values ('תשפ\"ז', 'real', '2027-02-14') returning id")).rows[0].id);
    await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [ed]);
    const room = Number((await db.query("insert into public.rooms (edition_id, name, sort, is_default) values ($1, 'בית מדרש', 1, true) returning id", [ed])).rows[0].id);
    template = (await db.query("select start_min, end_min, kind, label, days from public.grid_template order by start_min, end_min")).rows;
    archiveGrid = await grid(archive);
    s1 = Number((await db.query("insert into public.speakers (name, gender) values ('מרצה א לבדיקה', 'f') returning id")).rows[0].id);
    s2 = Number((await db.query("insert into public.speakers (name, gender) values ('מרצה ב לבדיקה', 'm') returning id")).rows[0].id);
    // the marks on the old morning rows (06:30–07:15, 08:30–10:00, 10:00–11:30, 11:30–13:00) and one in the afternoon
    await mark(s1, 1, 510, "cannot", "לא בבקרים");
    await mark(s1, 1, 600, "can");
    await mark(s1, 2, 600, "can", "רק עד הצהריים");
    await mark(s1, 2, 690, "can");
    await mark(s1, 3, 510, "can");
    await mark(s1, 3, 870, "cannot", "אחר הצהריים");
    await mark(s2, 0, 390, "can");
    await mark(s2, 4, 600, "can");
    await mark(s2, 4, 690, "cannot");
    // an empty memorial slot on Monday at 13:00 (production has one), lunch's settings on Monday, a staff shift at 06:30
    await db.query("insert into public.lessons (edition_id, kind, day, start_min, end_min, room_id) values ($1, 'memorial', 1, 780, 795, $2)", [ed, room]);
    await db.query("insert into public.rota_meal_settings (edition_id, day, start_min, kind, base_n) values ($1, 1, 795, 'cook', 60)", [ed]);
    await db.query("insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 1, 390, 870, 'איש צוות לבדיקה')", [ed]);
    // a lesson in the morning stops the step: the first run changes nothing and says why
    const blocker = Number((await db.query("insert into public.lessons (edition_id, day, start_min, end_min, room_id) values ($1, 2, 510, 600, $2) returning id", [ed, room])).rows[0].id);
    expect(await runSchema()).toEqual([expect.stringContaining("NOT changed — 1 lesson(s)")]);
    expect(await grid(ed)).toEqual(template);
    await db.query("delete from public.lessons where id = $1", [blocker]);
    // the lesson gone, the next run does it; the one after finds nothing to do
    expect(await runSchema()).toEqual([expect.stringContaining("changed — 8 availability mark(s) on the old rows became 4 on the new ones")]);
    expect(await runSchema()).toEqual([]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  it("is v27 or later (v33 now); the grid's day opens at 06:15 — a row and a lesson may start at 375, never before; v32: the staff's clock too", async () => {
    expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(33);
    const checks = (await db.query(
      "select conname, pg_get_constraintdef(oid) as d from pg_constraint where conname in ('grid_rows_start_min_check', 'lessons_check', 'editions_first_day_from_check', 'rota_staff_shifts_start_min_check') order by conname",
    )).rows.map((r) => [r.conname, /\b375\b/.test(r.d), /\b390\b/.test(r.d)]);
    expect(checks).toEqual([
      ["editions_first_day_from_check", true, false],
      ["grid_rows_start_min_check", true, false],
      ["lessons_check", true, false],
      ["rota_staff_shifts_start_min_check", true, false],
    ]);
    await db.query("begin");
    try {
      await expect(db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind) values ($1, 370, 420, 'fixed')", [archive])).rejects.toThrow(/check/);
    } finally {
      await db.query("rollback");
    }
    await db.query("select app.check_bounds(1, 375, 420)");
    await expect(db.query("select app.check_bounds(1, 370, 420)")).rejects.toThrow("bad_shape");
  });

  it("gives תשפ״ז the owner's mornings — no «דרך ארץ», no «זמן זיכרון», the empty memorial slot gone — and from 14:30 as it was", async () => {
    expect((await grid(ed)).map((r) => [r.start_min, r.end_min, r.kind, r.label])).toEqual(NEW_GRID);
    // v32: Sunday's morning is its own row; the three before it are Monday to Thursday's
    const sundayless = new Set([375, 420, 480]);
    expect((await grid(ed)).map((r) => (r.days as number[]).join())).toEqual(NEW_GRID.map(([start]) => (start === 570 ? "0" : sundayless.has(start as number) ? "1,2,3,4" : "0,1,2,3,4")));
    expect((await db.query("select count(*)::int as n from public.lessons where edition_id = $1", [ed])).rows[0].n).toBe(0);
  });

  it("carries the speakers' marks by the conversion's rule: «לא» wins every row it overlaps, «יכול/ה» only where it covered the new row whole", async () => {
    const rows = (await db.query(
      `select v.speaker_id, v.day, r.start_min, v.kind, v.note from public.slot_availability v join public.grid_rows r on r.id = v.row_id
        where v.edition_id = $1 order by v.speaker_id, v.day, r.start_min`, [ed])).rows;
    const who = (id: number) => (Number(id) === s1 ? "s1" : "s2");
    expect(rows.map((r) => `${who(r.speaker_id)} ${r.day} ${r.start_min} ${r.kind} ${r.note ?? "-"}`)).toEqual([
      "s1 1 480 cannot לא בבקרים", // 08:30–10:00 «לא» overlaps the seder; 10:00–11:30 «יכול/ה» covers no new row whole
      "s1 2 630 can רק עד הצהריים", // 10:00–13:00 «יכול/ה» covers 10:30–12:00 whole; not 12:00–13:30 (13:00–13:30 unknown)
      "s1 3 870 cannot אחר הצהריים", // the afternoon: as it was
      "s2 4 630 cannot -", // 11:30–13:00 «לא» overlaps both lessons
      "s2 4 720 cannot -",
    ]);
  });

  it("moves lunch's settings to 13:30, writes the mornings' topics, and leaves the staff's shift, the template and last year's archive as they were", async () => {
    expect((await db.query("select day, start_min, kind, base_n from public.rota_meal_settings where edition_id = $1", [ed])).rows).toEqual([{ day: 1, start_min: 810, kind: "cook", base_n: 60 }]);
    expect((await db.query("select settings -> 'day_topics' as t from public.editions where id = $1", [ed])).rows[0].t).toEqual({ "1": "תנ\"ך", "2": "ציונות", "3": "גמרא", "4": "פילוסופיה" });
    expect((await db.query("select start_min, end_min from public.rota_staff_shifts where edition_id = $1", [ed])).rows).toEqual([{ start_min: 390, end_min: 870 }]);
    // v32: the staff's clock opens at 06:15 — a shift from 06:15 is taken, one from 06:10 refused; the morning's block from 06:15
    await db.query("begin");
    try {
      await db.query("insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 2, 375, 870, 'איש צוות לבדיקה')", [ed]);
      await expect(db.query("insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 2, 370, 870, 'איש צוות לבדיקה')", [ed])).rejects.toThrow("bad_value");
    } finally {
      await db.query("rollback");
    }
    for (const [tbl, con] of [["rota_meal_settings", "rota_meal_settings_start_min_check"], ["rota_meal_items", "rota_meal_items_start_min_check"], ["rota_shop_runs", "rota_shop_runs_time_min_check"], ["rota_staff_shifts", "rota_staff_shifts_end_min_check"]]) {
      expect((await db.query("select pg_get_constraintdef(oid) as d from pg_constraint where conname = $1", [con])).rows[0].d, tbl).toMatch(/>= 375/);
    }
    expect((await db.query("select start_min, end_min, kind, label, days from public.grid_template order by start_min, end_min")).rows).toEqual(template);
    expect(await grid(archive)).toEqual(archiveGrid);
    expect((await db.query("select settings ? 'day_topics' as t from public.editions where id = $1", [archive])).rows[0].t).toBe(false);
  });
});
