// Schema v28 — a slot's group (DECISIONS «גרסה 28»), in the database, as the roles a browser gets. Synthetic only.
// Written before the schema, and failing on 481e94d (v27). settings.content_groups: whoever is in the group of the slot a
// CLOSED lesson starts in works on it as its handler does, and reads its speaker's contacts and transport:
//   * every caller, for a stage command, the contacts (the function and the table itself) and the transport details;
//   * the contacts only while the lesson is closed and in the slot, in a real edition that is not archived — and only its
//     lead's; a group in ANOTHER edition opens nothing here;
//   * who may write the groups: a global admin alone — an edition's admin and a content member change nothing;
//   * a wrong shape in the settings is nobody's group, and never an error of the read it guards;
//   * the helpers are app's: no browser role calls them.
// (The commands one by one, and the engine's twin: tests/parity, scenariosV28.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const ED_ADMIN = "edition.admin@example.org";
const H = "handler@example.org"; // content: handles the speaker; in no group
const G1 = "group.one@example.org"; // content: the slot's group
const G2 = "group.two@example.org"; // content: the slot's group
const G_OFF = "group.off@example.org"; // content, in the group, deactivated
const N = "neighbour@example.org"; // content: another group
const L = "logistics@example.org";
const LG = "logistics.group@example.org"; // logistics, written into the group by mistake
const S = "staff@example.org";
const O_C = "other.content@example.org"; // another live edition, whose groups hold the same slot
const ALL = [ADMIN, ED_ADMIN, H, G1, G2, G_OFF, N, L, LG, S, O_C, "anon"];

type Q = (who: string, sql: string, params?: unknown[]) => Promise<pg.QueryResult>;

async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (e) {
    const err = e as { code?: string; message: string };
    return err.code === "P0001" ? err.message : (err.code ?? "error");
  }
}

describe("v28 — the slot's group answers for the lesson", () => {
  const dbName = `vw_v28_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  let other: number;
  let lesson: number;
  let lead: number;
  let co: number;
  const member: Record<string, number> = {};

  const val = async (sql: string, params: unknown[] = []) => Object.values((await db.query(sql, params)).rows[0] ?? {})[0];
  /** In a transaction that is rolled back; `who` «owner» is the tables' owner. */
  async function inTx<T>(fn: (q: Q) => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      return await fn(async (who, sql, params = []) => {
        await db.query("savepoint s");
        try {
          if (who !== "owner") {
            await db.query(`set local role ${who === "anon" ? "anon" : "authenticated"}`);
            await db.query("select set_config('request.jwt.claims', $1, true)", [who === "anon" ? "" : JSON.stringify(google(who))]);
          }
          const r = await db.query(sql, params);
          await db.query("reset role");
          await db.query("release savepoint s");
          return r;
        } catch (e) {
          await db.query("rollback to savepoint s");
          await db.query("reset role");
          throw e;
        }
      });
    } finally {
      await db.query("rollback");
    }
  }
  const groups = (members: unknown, slots: unknown = [{ day: 2, start: 510, topic: null }]) => [{ name: "קבוצה א", topics: [], members, slots }];
  const setGroups = (q: Q, v: unknown, e = ed) => q("owner", "update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [e, JSON.stringify(v)]);
  const seen = async (q: Q, who: string, speaker = lead) => {
    try {
      const fn = (await q(who, "select (public.get_speaker_contacts($1)) ->> 'secretary_note' as v", [speaker])).rows[0]?.v ?? null;
      const row = (await q(who, "select secretary_note as v from public.speaker_contacts where speaker_id = $1", [speaker])).rows[0]?.v ?? null;
      expect(row, `${who}: the table answers as the function`).toBe(fn);
      return fn != null;
    } catch (e) {
      return (e as { code: string }).code;
    }
  };
  const all = async (fn: (who: string) => Promise<unknown>) => Object.fromEntries(await ALL.reduce(async (acc, who) => [...(await acc), [who, await fn(who)]], Promise.resolve([] as [string, unknown][])));

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    member[ADMIN] = Number(await val("select id from public.members where email = $1", [ADMIN]));
    const edition = async (label: string) => {
      const id = Number(await val("insert into public.editions (label, kind) values ($1, 'real') returning id", [label]));
      await db.query("insert into public.rooms (edition_id, name, is_default) values ($1, 'בית מדרש', true)", [id]);
      await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [id]);
      return id;
    };
    ed = await edition("מחזור לבדיקה");
    other = await edition("מחזור אחר");
    for (const [email, role, e, active] of [
      [ED_ADMIN, "admin", ed, true], [H, "content", ed, true], [G1, "content", ed, true], [G2, "content", ed, true], [G_OFF, "content", ed, false],
      [N, "content", ed, true], [L, "logistics", ed, true], [LG, "logistics", ed, true], [S, "logistics_staff", ed, true], [O_C, "content", other, true],
    ] as const) {
      member[email] = Number(await val("insert into public.members (email, display_name, role, edition_id, active) values ($1, $1, $2, $3, $4) returning id", [email, role, e, active]));
    }
    const speaker = async (name: string) => {
      const id = Number(await val("insert into public.speakers (name, gender, vetted) values ($1, 'f', 'approved') returning id", [name]));
      await db.query("insert into public.speaker_contacts (speaker_id, secretary_note) values ($1, 'נתון לדוגמה')", [id]);
      return id;
    };
    lead = await speaker("מרצה לדוגמה א");
    co = await speaker("מרצה לדוגמה ב");
    // the lesson, closed by its handler: Tuesday 08:30
    const approach = Number(await val("insert into public.approaches (edition_id, speaker_id, owner_member_id, status) values ($1, $2, $3, 'positive') returning id", [ed, lead, member[H]]));
    const room = Number(await val("select id from public.rooms where edition_id = $1", [ed]));
    lesson = Number(await val("insert into public.lessons (edition_id, day, start_min, end_min, room_id) values ($1, 2, 510, 600, $2) returning id", [ed, room]));
    const pitch = Number(await val("insert into public.pitches (edition_id, lesson_id, approach_id, proposed_by, state) values ($1, $2, $3, $4, 'candidate') returning id", [ed, lesson, approach, member[H]]));
    await db.query("begin");
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(H))]);
    await db.query("select public.close_lesson($1)", [pitch]);
    await db.query("commit");
    await db.query("insert into public.lesson_speakers (lesson_id, speaker_id, role) values ($1, $2, 'co')", [lesson, co]);
    await db.query("update public.lessons set transport = 'one_way' where id = $1", [lesson]);
    await db.query("insert into public.transport_details (lesson_id, pickup_address) values ($1, 'כתובת לדוגמה')", [lesson]);
    await inThe([...groups([G1, G2, G_OFF, LG].map((m) => member[m])), { name: "קבוצה ב", topics: [], members: [member[N]], slots: [{ day: 3, start: 510, topic: null }] }]);
    // the other edition's group holds the same slot of ITS grid
    await db.query("update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [other, JSON.stringify(groups([member[O_C]]))]);
  });
  const inThe = (v: unknown) => db.query("update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [ed, JSON.stringify(v)]);

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  it("the contacts: the handler, the slot's group and a global admin — nobody else, by the function or the table", async () => {
    expect(await all((who) => inTx((q) => seen(q, who)))).toEqual({
      [ADMIN]: true, [ED_ADMIN]: false, [H]: true, [G1]: true, [G2]: true, [G_OFF]: false, [N]: false, [L]: false, [LG]: false, [S]: false, [O_C]: false, anon: "42501",
    });
  });

  it("the contacts are the lead speaker's alone", async () => {
    expect(await inTx((q) => seen(q, G1, co))).toBe(false);
  });

  it("the transport details: the group too — the logistics roles by their own rule, as before", async () => {
    const read = (who: string) => inTx(async (q) => {
      try {
        return (await q(who, "select (public.get_transport_details($1)) ->> 'pickup_address' as v", [lesson])).rows[0].v != null;
      } catch (e) {
        return (e as { code: string }).code;
      }
    });
    expect(await all(read)).toEqual({
      [ADMIN]: true, [ED_ADMIN]: true, [H]: true, [G1]: true, [G2]: true, [G_OFF]: false, [N]: false, [L]: true, [LG]: true, [S]: true, [O_C]: false, anon: "42501",
    });
  });

  it("a stage command, a reopen", async () => {
    const v = Number(await val("select version from public.lessons where id = $1", [lesson]));
    expect(await all((who) => inTx((q) => code(q(who, "select public.set_payment($1, $2, 100)", [lesson, v]))))).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "ok", [G1]: "ok", [G2]: "ok", [G_OFF]: "not_member", [N]: "not_handler", [L]: "forbidden", [LG]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501",
    });
    expect(await all((who) => inTx((q) => code(q(who, "select public.reopen_lesson($1)", [lesson]))))).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "ok", [G1]: "ok", [G2]: "ok", [G_OFF]: "not_member", [N]: "forbidden", [L]: "forbidden", [LG]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501",
    });
  });

  it("closed, in the slot, in a real live edition: otherwise the group's contacts close again", async () => {
    for (const change of [
      "update public.lessons set day = 3 where id = $1",
      "update public.editions set kind = 'practice' where id = (select edition_id from public.lessons where id = $1)",
      "update public.editions set status = 'archived' where id = (select edition_id from public.lessons where id = $1)",
    ]) {
      expect(await inTx(async (q) => {
        await q("owner", change, [lesson]);
        return seen(q, G1);
      }), change).toBe(false);
    }
    expect(await inTx(async (q) => {
      await q(H, "select public.reopen_lesson($1)", [lesson]);
      return [await seen(q, G1), await seen(q, H)];
    })).toEqual([false, true]);
  });

  it("the groups are a global admin's to write: nobody opens a speaker's contacts to themselves", async () => {
    const write = (who: string) => inTx(async (q) => {
      const r = await code(q(who, "update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [ed, JSON.stringify(groups([member[N]]))]));
      return [r, await seen(q, N)];
    });
    expect(await write(ADMIN)).toEqual(["ok", true]);
    for (const who of [ED_ADMIN, H, G1, N, L, S, O_C]) expect(await write(who), who).toEqual(["ok", false]); // RLS: no row
    expect((await write("anon"))[1]).toBe(false);
  });

  it("a wrong shape is nobody's group, and never an error", async () => {
    const id = member[G1];
    const slot = { day: 2, start: 510 };
    const wrong: unknown[] = [
      null, "x", 7, {}, [null], ["x"], [[]], [{}],
      groups(null), groups("x"), groups(id), groups({ 0: id }), groups([String(id)]), groups([[id]]), groups([null]), groups([id + 0.4]),
      groups([id], null), groups([id], "x"), groups([id], [null]), groups([id], [{ day: "2", start: 510 }]), groups([id], [{ day: 2 }]), groups([id], [{ day: 2, start: 511 }]),
      [{ members: [id], slots: [slot] }], [{ name: "  ", members: [id], slots: [slot] }], [{ name: 5, members: [id], slots: [slot] }],
      // two groups with one slot: the first's (as the screens draw it)
      [{ name: "ראשונה", members: [member[N]], slots: [slot] }, { name: "שנייה", members: [id], slots: [slot] }],
    ];
    for (const v of wrong) {
      expect(await inTx(async (q) => {
        await setGroups(q, v);
        return seen(q, G1);
      }), JSON.stringify(v)).toBe(false);
    }
  });

  it("the helpers are nobody's to call from a browser", async () => {
    for (const who of [G1, "anon"]) {
      for (const f of ["app.in_slot_group(1, 2, 510, 1)", "app.answers_for_lesson(1, 1)", "app.answers_for_pitch(1, 1, 1, 1)", "app.is_handler(1, 1, 1, 1)", "app.same_group(1, 1, 1)"]) {
        expect(await inTx((q) => code(q(who, `select ${f}`))), `${who} ${f}`).toBe("42501");
      }
    }
  });
});
