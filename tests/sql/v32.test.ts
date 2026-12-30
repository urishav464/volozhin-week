// Schema v32 — תשפ"ז's Sunday morning (DECISIONS «גרסה 32»), run as the owner runs it: the whole file on a v29
// database (40ee585, what production ran when v32 was written) whose תשפ"ז grid is v27's — real, «תשפ"ז», from
// 14.2.2027, Sunday's opening TBD — beside last year's archive. Synthetic only. Written before the step:
//   * before 10:30 Sunday has one row, 09:30–10:30 «פתיחה לוולוז'ין» (a lesson row of Sunday alone); «פתיחת יום»,
//     breakfast and «סדר בוקר» are Monday to Thursday's; Sunday opens at 09:30; nothing else changes;
//   * Sunday's marks on the rows that leave it become marks on the new row by v27's rule, and the old ones go;
//     every other day's marks, and Sunday's from 10:30, stay;
//   * a lesson on Sunday's morning stops the step (a notice; nothing changes), and a later run, the lesson gone, does
//     it; the run after it finds nothing to do; last year's archive is as it was.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase } from "./db";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const V29 = execFileSync("git", ["show", "40ee585:supabase/schema.sql"], { cwd: ROOT, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });

describe("v32 — תשפ״ז's Sunday morning, on a v29 database", () => {
  const dbName = `vw_v32_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  let archive: number;
  let s1: number;
  let s2: number;
  let s3: number;
  let before: { start_min: number; end_min: number; kind: string; label: string; days: number[] }[];
  let archiveGrid: unknown[];

  const grid = async (edition: number) =>
    (await db.query("select start_min, end_min, kind, label, days from public.grid_rows where edition_id = $1 order by start_min, end_min", [edition])).rows;
  const rowId = async (start: number, end: number) =>
    Number((await db.query("select id from public.grid_rows where edition_id = $1 and start_min = $2 and end_min = $3 and kind = 'lesson'", [ed, start, end])).rows[0].id);
  const mark = async (speaker: number, day: number, start: number, end: number, kind: "can" | "cannot", note: string | null = null) =>
    db.query("insert into public.slot_availability (edition_id, speaker_id, day, row_id, kind, note) values ($1, $2, $3, $4, $5, $6)", [ed, speaker, day, await rowId(start, end), kind, note]);
  async function run(file: string): Promise<string[]> {
    const heard: string[] = [];
    const on = (n: { message?: string }) => heard.push(n.message ?? "");
    db.on("notice", on);
    await db.query(file);
    db.off("notice", on);
    return heard.filter((m) => m.startsWith("v32"));
  }

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(V29);
    archive = Number((await db.query("insert into public.editions (label, kind, status) values ('תשפ\"ו', 'archive', 'archived') returning id")).rows[0].id);
    await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [archive]);
    ed = Number((await db.query("insert into public.editions (label, kind, start_date) values ('תשפ\"ז', 'real', '2027-02-14') returning id")).rows[0].id);
    await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [ed]);
    const room = Number((await db.query("insert into public.rooms (edition_id, name, sort, is_default) values ($1, 'בית מדרש', 1, true) returning id", [ed])).rows[0].id);
    await db.query(V29); // v27's step, as production ran it
    expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(29);
    before = (await grid(ed)) as typeof before;
    expect(before.find((r) => r.start_min === 480)).toMatchObject({ end_min: 630, label: "סדר בוקר", days: [0, 1, 2, 3, 4] });
    archiveGrid = await grid(archive);
    s1 = Number((await db.query("insert into public.speakers (name, gender) values ('מרצה א לבדיקה', 'f') returning id")).rows[0].id);
    s2 = Number((await db.query("insert into public.speakers (name, gender) values ('מרצה ב לבדיקה', 'm') returning id")).rows[0].id);
    s3 = Number((await db.query("insert into public.speakers (name, gender) values ('מרצה ג לבדיקה', 'f') returning id")).rows[0].id);
    // Sunday: s1 «לא» at 06:15 and «יכול/ה» in the seder → «יכול/ה» (06:15 does not touch 09:30); s2 «לא» in the seder,
    // with a note → «לא»; s3 «יכול/ה» at 06:15 alone → no mark. Monday's and Sunday's 10:30 stay.
    await mark(s1, 0, 375, 420, "cannot");
    await mark(s1, 0, 480, 630, "can", "רק עד 11:00");
    await mark(s2, 0, 480, 630, "cannot", "מגיע/ה בצהריים");
    await mark(s3, 0, 375, 420, "can");
    await mark(s1, 1, 480, 630, "cannot", "לא בשני");
    await mark(s2, 0, 630, 720, "can");
    // a lesson on Sunday's morning stops the step: the first run changes nothing and says why
    const blocker = Number((await db.query("insert into public.lessons (edition_id, day, start_min, end_min, room_id) values ($1, 0, 480, 630, $2) returning id", [ed, room])).rows[0].id);
    expect(await run(SCHEMA)).toEqual([expect.stringContaining("NOT changed — 1 thing(s)")]);
    expect(await grid(ed)).toEqual(before);
    await db.query("delete from public.lessons where id = $1", [blocker]);
    // a lesson in Sunday's 10:30 or on Monday's morning is no blocker
    await db.query("insert into public.lessons (edition_id, day, start_min, end_min, room_id) values ($1, 0, 630, 720, $2), ($1, 1, 480, 630, $2)", [ed, room]);
    expect(await run(SCHEMA)).toEqual([expect.stringContaining("changed — 4 availability mark(s) on the old rows became 2 on 09:30–10:30")]);
    expect(await run(SCHEMA)).toEqual([]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  it("is v32; before 10:30 Sunday has its own 09:30–10:30 «פתיחה לוולוז'ין» and opens at 09:30; the other days and from 10:30 as they were", async () => {
    expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(33);
    const after = await grid(ed);
    const sundayless = new Set([375, 420, 480]);
    expect(after).toEqual(
      [...before.map((r) => (sundayless.has(r.start_min) ? { ...r, days: [1, 2, 3, 4] } : r)), { start_min: 570, end_min: 630, kind: "lesson", label: "פתיחה לוולוז'ין", days: [0] }]
        .sort((a, b) => a.start_min - b.start_min || a.end_min - b.end_min),
    );
    expect((await db.query("select first_day_from from public.editions where id = $1", [ed])).rows[0].first_day_from).toBe(570);
    expect((await db.query("select count(*)::int as n from public.lessons where edition_id = $1", [ed])).rows[0].n).toBe(2);
  });

  it("carries Sunday's marks to the new row by v27's rule, drops the old ones, and leaves every other mark", async () => {
    const rows = (await db.query(
      `select v.speaker_id, v.day, r.start_min, v.kind, v.note from public.slot_availability v join public.grid_rows r on r.id = v.row_id
        where v.edition_id = $1 order by v.speaker_id, v.day, r.start_min`, [ed])).rows;
    const who = (id: number) => (Number(id) === s1 ? "s1" : Number(id) === s2 ? "s2" : "s3");
    expect(rows.map((r) => `${who(r.speaker_id)} ${r.day} ${r.start_min} ${r.kind} ${r.note ?? "-"}`)).toEqual([
      "s1 0 570 can רק עד 11:00", // the seder's «יכול/ה» covers 09:30–10:30 whole; 06:15's «לא» does not touch it
      "s1 1 480 cannot לא בשני", // Monday: as it was
      "s2 0 570 cannot מגיע/ה בצהריים", // the seder's «לא» overlaps 09:30–10:30
      "s2 0 630 can -", // Sunday from 10:30: as it was
    ]);
  });

  it("leaves last year's archive and the template as they were, and takes no Sunday opening the owner set", async () => {
    expect(await grid(archive)).toEqual(archiveGrid);
    expect((await db.query("select first_day_from from public.editions where id = $1", [archive])).rows[0].first_day_from).toBeNull();
    expect((await db.query("select count(*)::int as n from public.grid_template where not (0 = any (days))")).rows[0].n).toBe(0);
  });
});
