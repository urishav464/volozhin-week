// Schema v26 — the week built speaker-first (DECISIONS «גרסה 26»), in the database, as the roles a browser gets.
// Synthetic only. Written before the schema, and failing on a8eb44b (v25):
//   * the staff's recommendations (speaker_recommendations): direct writes under RLS — the edition's admins and a global
//     admin write, in a live edition; content, logistics, another edition, an archived edition and anon do not; the
//     edition's team reads (and load_week carries them); the guard keeps the priority, the note (≤ 300, no phone or
//     e-mail) and «מוצע ל-» (an active content member of that edition), and stamps who and when;
//   * «לחזור ב-» (approaches.follow_up_on): written through set_approach_status — the handler or an edition admin; with
//     the call's result, on its own, or cleared;
//   * «תקוע»: approaches.touched_at, set by the database on every action on the speaker in the edition (one helper),
//     never logged by itself; settings.stale_days through set_grid_rules;
//   * the logistics home: an owner per area (logistics_area_owners — the edition's admins and its logistics roles write;
//     the owner one of the edition's logistics roles), each member's last visit (logistics_visits — own row only), and
//     when a transport or an amount was asked (lessons.transport_asked_at, pay_asked_at);
//   * the day pairs are gone: day_owners, set_day_owners, mark_day_seen.
// (The migration from v23–v25 is tests/sql/upgrade.test.ts; the engine's twin is tests/parity, scenariosV26.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { RECOMMENDATION_CASES, AREA_OWNER_CASES } from "../../src/testing/v26Cases";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const ED_ADMIN = "edition.admin@example.org";
const T1 = "trainee.one@example.org"; // content
const T2 = "trainee.two@example.org"; // content
const T_OFF = "trainee.off@example.org"; // content, deactivated
const L = "logistics@example.org";
const S = "staff@example.org"; // «צוות לוגיסטיקה»
const O_ADMIN = "other.admin@example.org"; // another live edition
const O_C = "other.content@example.org";
const O_L = "other.logistics@example.org";
const OLD_ADMIN = "old.admin@example.org"; // last year's, archived
const OLD_L = "old.logistics@example.org";
const OLD_C = "old.content@example.org";
const PHONE_NOTE = "להתקשר ל-000-000-0061"; // synthetic: the tests' 000 range, never a real number

type Run = (who: string, sql: string, params?: unknown[]) => Promise<pg.QueryResult>;

/** "ok", the contract's refusal code, or PostgreSQL's own SQLSTATE. */
async function code(p: Promise<unknown>): Promise<string> {
  try {
    await p;
    return "ok";
  } catch (e) {
    const err = e as { code?: string; message: string };
    return err.code === "P0001" ? err.message : (err.code ?? "error");
  }
}

describe("v26 — recommendations, «לחזור ב-», «תקוע», the logistics home's owners and visits; no day owners", () => {
  const dbName = `vw_v26_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  const edition: Record<string, number> = {};
  const member: Record<string, number> = {};
  const speaker: Record<string, number> = {};

  async function inTx<T>(fn: (run: Run) => Promise<T>): Promise<T> {
    await db.query("begin");
    try {
      const run: Run = async (who, sql, params = []) => {
        await db.query("savepoint s");
        try {
          if (who === "owner") await db.query("reset role");
          else if (who === "anon") {
            await db.query("set local role anon");
            await db.query("select set_config('request.jwt.claims', '', true)");
          } else {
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
  async function commitAs(email: string, sql: string, params: unknown[] = []): Promise<unknown> {
    await db.query("begin");
    try {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(email))]);
      const r = await db.query(sql, params);
      await db.query("commit");
      return r.rows[0] ? Object.values(r.rows[0])[0] : undefined;
    } catch (e) {
      await db.query("rollback");
      throw e;
    } finally {
      await db.query("reset role");
    }
  }
  const owner = async (sql: string, params: unknown[] = []) => Object.values((await db.query(sql, params)).rows[0] ?? {})[0];
  const one = (run: Run, sql: string, params: unknown[] = []) => run("owner", sql, params).then((r) => r.rows[0]);

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    ed = Number(await commitAs(ADMIN, "select public.start_edition('תשפ\"ז', '2027-02-14', 510)"));
    for (const [key, label, kind] of [["other", "מחזור אחר", "real"], ["old", "שנה קודמת", "real"]] as const) {
      const id = Number(await owner("insert into public.editions (label, kind) values ($1, $2) returning id", [label, kind]));
      edition[key] = id;
      await db.query("insert into public.rooms (edition_id, name, is_default) values ($1, 'בית מדרש', true)", [id]);
      await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [id]);
    }
    for (const [email, role, e, active] of [
      [ED_ADMIN, "admin", ed, true], [T1, "content", ed, true], [T2, "content", ed, true], [T_OFF, "content", ed, false],
      [L, "logistics", ed, true], [S, "logistics_staff", ed, true],
      [O_ADMIN, "admin", edition.other, true], [O_C, "content", edition.other, true], [O_L, "logistics", edition.other, true],
      [OLD_ADMIN, "admin", edition.old, true], [OLD_L, "logistics", edition.old, true], [OLD_C, "content", edition.old, true],
    ] as const) {
      member[email] = Number(await owner("insert into public.members (email, display_name, role, edition_id, active) values ($1, $1, $2, $3, $4) returning id", [email, role, e, active]));
    }
    member[ADMIN] = Number(await owner("select id from public.members where email = $1", [ADMIN]));
    for (const k of ["a", "b", "c", "d", "retired"]) {
      speaker[k] = Number(await owner("insert into public.speakers (name, gender, vetted, retired) values ($1, 'f', 'approved', $2) returning id", [`מרצה לדוגמה ${k}`, k === "retired"]));
    }
    // last year's: a recommendation made while it was live, then archived
    await owner("insert into public.speaker_recommendations (edition_id, speaker_id, priority) values ($1, $2, 'normal')", [edition.old, speaker.a]);
    await db.query("update public.editions set status = 'archived' where id = $1", [edition.old]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  // ================================================================== recommendations

  describe("speaker_recommendations — who writes, who reads", () => {
    const insert = (e: number, s: number, extra = "") =>
      `insert into public.speaker_recommendations (edition_id, speaker_id, priority${extra ? ", note" : ""}) values (${e}, ${s}, 'high'${extra ? `, '${extra}'` : ""}) returning id`;

    it("insert: the edition's admin and a global admin may; content, logistics, «צוות לוגיסטיקה», another edition's admin, an inactive member (`forbidden`, the guard's first word) and anon (no grant) may not", async () => {
      const got: Record<string, string> = {};
      for (const who of [ED_ADMIN, ADMIN, T1, L, S, O_ADMIN, T_OFF, "anon"]) got[who] = await inTx((run) => code(run(who, insert(ed, speaker.b))));
      expect(got).toEqual({ [ED_ADMIN]: "ok", [ADMIN]: "ok", [T1]: "forbidden", [L]: "forbidden", [S]: "forbidden", [O_ADMIN]: "forbidden", [T_OFF]: "forbidden", anon: "42501" });
    });

    it("the guard answers a writer only: anyone else is `forbidden` whatever the row says — no word on another edition's members (their role, whether active) and none on the note", async () => {
      const named = { off: T_OFF, logistics: L, other: O_C, t1: T1, none: null } as const;
      for (const who of [O_ADMIN, T1, L, OLD_ADMIN]) {
        for (const [key, m] of Object.entries(named)) {
          const got = await inTx((run) => code(run(who, "insert into public.speaker_recommendations (edition_id, speaker_id, priority, note, suggested_to) values ($1, $2, 'high', $3, $4)", [ed, speaker.b, key === "none" ? PHONE_NOTE : null, m == null ? null : member[m]])));
          expect(got, `${who} ${key}`).toBe("forbidden");
        }
        expect(await inTx((run) => code(run(who, `insert into public.speaker_recommendations (edition_id, speaker_id, priority) values (${ed}, ${speaker.b}, 'urgent')`))), who).toBe("forbidden");
      }
      // an archived edition: a global admin too, whatever «מוצע ל-» names there
      for (const m of [OLD_C, OLD_L]) {
        expect(await inTx((run) => code(run(ADMIN, "insert into public.speaker_recommendations (edition_id, speaker_id, priority, suggested_to) values ($1, $2, 'high', $3)", [edition.old, speaker.b, member[m]]))), m).toBe("forbidden");
      }
    });

    it("an archived edition: neither its own admin nor a global admin writes, updates or deletes there", async () => {
      for (const who of [OLD_ADMIN, ADMIN]) {
        expect(await inTx((run) => code(run(who, insert(edition.old, speaker.b)))), who).toBe("forbidden");
        // update and delete: RLS hides the row from the writer — nothing changes
        await inTx(async (run) => {
          const u = await run(who, "update public.speaker_recommendations set priority = 'high' where edition_id = $1 returning id", [edition.old]);
          expect(u.rowCount, who).toBe(0);
          const d = await run(who, "delete from public.speaker_recommendations where edition_id = $1 returning id", [edition.old]);
          expect(d.rowCount, who).toBe(0);
        });
      }
    });

    it("update and delete: the edition's admin may; content, logistics and another edition's admin change nothing", async () => {
      await inTx(async (run) => {
        await run("owner", insert(ed, speaker.c));
        for (const who of [T1, L, S, O_ADMIN]) {
          expect((await run(who, "update public.speaker_recommendations set priority = 'normal' where edition_id = $1 and speaker_id = $2 returning id", [ed, speaker.c])).rowCount, who).toBe(0);
          expect((await run(who, "delete from public.speaker_recommendations where edition_id = $1 and speaker_id = $2 returning id", [ed, speaker.c])).rowCount, who).toBe(0);
        }
        expect(await code(run("anon", "delete from public.speaker_recommendations"))).toBe("42501");
        expect((await run(ED_ADMIN, "update public.speaker_recommendations set priority = 'normal', note = 'רעיון ליום שני' where edition_id = $1 and speaker_id = $2 returning id", [ed, speaker.c])).rowCount).toBe(1);
        expect(await one(run, "select priority, note from public.speaker_recommendations where edition_id = $1 and speaker_id = $2", [ed, speaker.c])).toEqual({ priority: "normal", note: "רעיון ליום שני" });
        expect((await run(ADMIN, "delete from public.speaker_recommendations where edition_id = $1 and speaker_id = $2 returning id", [ed, speaker.c])).rowCount).toBe(1);
      });
    });

    it("read: the edition's whole team (content and logistics too) — in the table and in load_week; another edition's member and anon see none", async () => {
      await inTx(async (run) => {
        await run("owner", insert(ed, speaker.c, "נושא לדוגמה"));
        for (const who of [T1, L, S, ED_ADMIN, ADMIN]) {
          expect((await run(who, "select count(*)::int as n from public.speaker_recommendations where edition_id = $1", [ed])).rows[0].n, who).toBe(1);
          const w = (await run(who, "select public.load_week($1) -> 'recommendations' as r", [ed])).rows[0].r;
          expect(w, who).toEqual([expect.objectContaining({ speaker_id: speaker.c, priority: "high", note: "נושא לדוגמה", suggested_to: null })]);
        }
        expect((await run(O_C, "select count(*)::int as n from public.speaker_recommendations where edition_id = $1", [ed])).rows[0].n).toBe(0);
        expect(await code(run("anon", "select * from public.speaker_recommendations"))).toBe("42501");
      });
    });

    it("the columns a browser may write: never the id, who or when — the guard stamps them; one per speaker and edition", async () => {
      await inTx(async (run) => {
        expect(await code(run(ED_ADMIN, `insert into public.speaker_recommendations (edition_id, speaker_id, priority, created_by) values (${ed}, ${speaker.d}, 'high', 1)`))).toBe("42501");
        expect(await code(run(ED_ADMIN, `insert into public.speaker_recommendations (edition_id, speaker_id, priority, created_at) values (${ed}, ${speaker.d}, 'high', now())`))).toBe("42501");
        await run(ED_ADMIN, insert(ed, speaker.d));
        expect(await code(run(ED_ADMIN, "update public.speaker_recommendations set speaker_id = $1", [speaker.a]))).toBe("42501");
        expect(await code(run(ED_ADMIN, "update public.speaker_recommendations set edition_id = $1", [edition.other]))).toBe("42501");
        const r = await one(run, "select created_by, created_at is not null as at from public.speaker_recommendations where edition_id = $1 and speaker_id = $2", [ed, speaker.d]);
        expect(r).toEqual({ created_by: String(member[ED_ADMIN]), at: true });
        expect(await code(run(ADMIN, insert(ed, speaker.d)))).toBe("23505");
        expect(await code(run(ED_ADMIN, insert(ed, speaker.retired)))).toBe("speaker_retired");
      });
    });
  });

  describe("speaker_recommendations — the guard (≡ cleanRecommendation, src/testing/v26Cases.ts)", () => {
    it("refuses with the cleaner's codes, and keeps what the cleaner keeps", async () => {
      for (const c of RECOMMENDATION_CASES) {
        const KEY = { t1: T1, t2: T2, off: T_OFF, logistics: L, admin: ED_ADMIN, other: O_C } as const;
        const id = (k: keyof typeof KEY | null | undefined) => (k == null ? null : member[KEY[k]]);
        const got = await inTx(async (run) => {
          try {
            if (c.stored === undefined) {
              await run(ED_ADMIN, "insert into public.speaker_recommendations (edition_id, speaker_id, priority, note, suggested_to) values ($1, $2, $3, $4, $5)", [ed, speaker.b, c.priority, c.note, id(c.suggested)]);
            } else {
              // the row as it was written while «מוצע ל-» was valid (the guard set aside, as the owner), then the admin's UPDATE
              await run("owner", "set local session_replication_role = replica");
              await run("owner", "insert into public.speaker_recommendations (edition_id, speaker_id, priority, suggested_to) values ($1, $2, 'normal', $3)", [ed, speaker.b, id(c.stored)]);
              await run("owner", "set local session_replication_role = origin");
              await run(ED_ADMIN, "update public.speaker_recommendations set priority = $3, note = $4, suggested_to = $5 where edition_id = $1 and speaker_id = $2", [ed, speaker.b, c.priority, c.note, id(c.suggested)]);
            }
          } catch (e) {
            return code(Promise.reject(e));
          }
          const r = await one(run, "select priority, note, suggested_to from public.speaker_recommendations where edition_id = $1 and speaker_id = $2", [ed, speaker.b]);
          const to = (Object.keys(KEY) as (keyof typeof KEY)[]).find((k) => String(member[KEY[k]]) === String(r.suggested_to)) ?? "-";
          return `ok:${r.priority}:${r.note ?? "-"}${c.stored === undefined ? "" : `:${to}`}`;
        });
        expect(got, JSON.stringify(c)).toBe(c.expect);
      }
    });

    it("a phone in the note is `contact_in_text`, on an update too", async () => {
      await inTx(async (run) => {
        await run(ED_ADMIN, `insert into public.speaker_recommendations (edition_id, speaker_id, priority) values (${ed}, ${speaker.b}, 'normal')`);
        expect(await code(run(ED_ADMIN, "update public.speaker_recommendations set note = $1", [PHONE_NOTE]))).toBe("contact_in_text");
        expect(await code(run(ED_ADMIN, "update public.speaker_recommendations set suggested_to = $1", [member[L]]))).toBe("bad_suggested_to");
        expect(await code(run(ED_ADMIN, "update public.speaker_recommendations set suggested_to = $1", [member[T2]]))).toBe("ok");
      });
    });

    it("a member who leaves (deleted) leaves the recommendation suggested to nobody", async () => {
      await inTx(async (run) => {
        const id = Number((await run("owner", "insert into public.members (email, display_name, role, edition_id) values ('leaver@example.org', 'x', 'content', $1) returning id", [ed])).rows[0].id);
        await run(ED_ADMIN, `insert into public.speaker_recommendations (edition_id, speaker_id, priority, suggested_to) values (${ed}, ${speaker.b}, 'normal', ${id})`);
        await run("owner", "delete from public.members where id = $1", [id]);
        expect(await one(run, "select suggested_to from public.speaker_recommendations where edition_id = $1 and speaker_id = $2", [ed, speaker.b])).toEqual({ suggested_to: null });
      });
    });

    it("start_edition carries no recommendation", async () => {
      await inTx(async (run) => {
        await run(ED_ADMIN, `insert into public.speaker_recommendations (edition_id, speaker_id, priority) values (${ed}, ${speaker.b}, 'normal')`);
        const next = Number((await run(ADMIN, "select public.start_edition('תשפ\"ח', '2028-02-13', 510) as id")).rows[0].id);
        expect((await one(run, "select count(*)::int as n from public.speaker_recommendations where edition_id = $1", [next])).n).toBe(0);
      });
    });
  });

  // ================================================================== «לחזור ב-» and «תקוע»

  describe("approaches.follow_up_on — set_approach_status(…, p_follow_up, p_set_follow_up)", () => {
    const status = async (who: string, run: Run, s: string, followUp: string | null, set: boolean, note: string | null = null) => {
      const a = await one(run, "select id, version from public.approaches where edition_id = $1 and speaker_id = $2", [ed, speaker.a]);
      return code(run(who, "select public.set_approach_status($1, $2, $3, $4, $5::date, $6)", [a.id, a.version, s, note, followUp, set]));
    };
    const row = (run: Run) => one(run, "select status, to_char(follow_up_on, 'YYYY-MM-DD') as f, version from public.approaches where edition_id = $1 and speaker_id = $2", [ed, speaker.a]);
    const claimed = async (run: Run) => {
      await run(T1, "select public.claim_speaker($1, $2)", [ed, speaker.a]);
    };

    it("the handler and the edition's admins write it; another trainee `not_handler`, logistics `forbidden`, another edition's member `not_member`, anon 42501", async () => {
      const got: Record<string, string> = {};
      for (const who of [T1, ED_ADMIN, ADMIN, T2, L, S, O_C, "anon"]) {
        got[who] = await inTx(async (run) => {
          await claimed(run);
          return status(who, run, "claimed", "2027-01-10", true);
        });
      }
      expect(got).toEqual({ [T1]: "ok", [ED_ADMIN]: "ok", [ADMIN]: "ok", [T2]: "not_handler", [L]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501" });
    });

    it("set with the call's result, on its own, and cleared — each one version; the same date again changes nothing; absent keeps it", async () => {
      await inTx(async (run) => {
        await claimed(run);
        expect(await status(T1, run, "no_answer", "2027-01-10", true)).toBe("ok");
        expect(await row(run)).toEqual({ status: "no_answer", f: "2027-01-10", version: 2 });
        expect(await status(T1, run, "no_answer", "2027-01-12", true)).toBe("ok"); // on its own
        expect(await row(run)).toEqual({ status: "no_answer", f: "2027-01-12", version: 3 });
        expect(await status(T1, run, "no_answer", "2027-01-12", true)).toBe("ok"); // the same: nothing
        expect(await row(run)).toEqual({ status: "no_answer", f: "2027-01-12", version: 3 });
        expect(await status(T1, run, "approached", null, false)).toBe("ok"); // the status alone keeps the date
        expect(await row(run)).toEqual({ status: "approached", f: "2027-01-12", version: 4 });
        expect(await status(T1, run, "approached", null, true)).toBe("ok"); // cleared
        expect(await row(run)).toEqual({ status: "approached", f: null, version: 5 });
        // the log line says the date (never a note it did not carry)
        const logs = (await run("owner", "select detail from public.activity where entity = 'approaches' and kind = 'update' and detail ? 'follow_up_on' order by id")).rows.map((r) => r.detail.follow_up_on);
        expect(logs).toEqual(["2027-01-10", "2027-01-12", null]);
      });
    });

    it("the old four-argument signature is gone (one function, one signature)", async () => {
      const sigs = (await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'set_approach_status'")).rows;
      expect(sigs).toEqual([{ a: "p_approach bigint, p_version integer, p_status text, p_note text, p_follow_up date, p_set_follow_up boolean" }]);
    });
  });

  describe("approaches.touched_at — every action on the speaker in the edition, by the database", () => {
    const AGO = "2000-01-01T00:00:00Z";
    /** Each approach of the edition back to AGO (as the owner — never logged), then the action, then which were touched. */
    async function touched(run: Run, act: () => Promise<unknown>): Promise<string[]> {
      await run("owner", "update public.approaches set touched_at = $2 where edition_id = $1", [ed, AGO]);
      await act();
      return (await run("owner", "select s.name from public.approaches a join public.speakers s on s.id = a.speaker_id where a.edition_id = $1 and a.touched_at > $2 order by s.name", [ed, AGO])).rows.map((r) => r.name);
    }
    const A = "מרצה לדוגמה a";

    it("a new approach starts touched; the call's result, a follow-up alone, availability (a slot and ranges) touch it", async () => {
      await inTx(async (run) => {
        await run(T1, "select public.claim_speaker($1, $2)", [ed, speaker.a]);
        expect((await one(run, "select touched_at > now() - interval '1 minute' as t from public.approaches where speaker_id = $1", [speaker.a])).t).toBe(true);
        const ap = async () => one(run, "select id, version from public.approaches where edition_id = $1 and speaker_id = $2", [ed, speaker.a]);
        expect(await touched(run, async () => { const a = await ap(); await run(T1, "select public.set_approach_status($1, $2, 'approached')", [a.id, a.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const a = await ap(); await run(T1, "select public.set_approach_status($1, $2, 'approached', null, '2027-01-03', true)", [a.id, a.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const a = await ap(); await run(T1, "select public.set_approach_status($1, $2, 'approached')", [a.id, a.version]); })).toEqual([]); // nothing written
        const row = Number((await one(run, "select id from public.grid_rows where edition_id = $1 and start_min = 510 and kind = 'lesson'", [ed])).id);
        expect(await touched(run, () => run(T2, "select public.set_slot_availability($1, $2, 1, $3, 'can')", [ed, speaker.a, row]))).toEqual([A]);
        expect(await touched(run, () => run(T2, "select public.set_slot_availability($1, $2, 1, $3, 'can')", [ed, speaker.a, row]))).toEqual([]); // the same mark
        expect(await touched(run, () => run(T2, "select public.set_availability_ranges($1, $2, array[2], '[]'::jsonb, 'can')", [ed, speaker.a]))).toEqual([A]);
        // a touch by itself writes no line of the log: only the actions' own
        const lines = async () => (await one(run, "select count(*)::int as n from public.activity")).n;
        const before = await lines();
        await run("owner", "update public.approaches set touched_at = now() where edition_id = $1", [ed]);
        expect(await lines()).toBe(before);
      });
    });

    it("a proposal, a pitch, closing, the stage writes and reopening touch the lead speaker's approach", async () => {
      await inTx(async (run) => {
        let pitch = 0;
        expect(await touched(run, async () => { pitch = Number((await run(T1, "select (public.propose($1, $2, null, 1, 510, 600, null) ->> 'pitch_id')::bigint as p", [ed, speaker.a])).rows[0].p); })).toEqual([A]);
        expect(await touched(run, () => run(T1, "select public.set_pitch($1, 'approached')", [pitch]))).toEqual([A]);
        expect(await touched(run, () => run(T1, "select public.close_lesson($1)", [pitch]))).toEqual([A]);
        const l = async () => one(run, "select l.id, l.version from public.lessons l join public.pitches p on p.lesson_id = l.id where p.id = $1", [pitch]);
        expect(await touched(run, async () => { const x = await l(); await run(T1, "select public.set_payment($1, $2, 300)", [x.id, x.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(T1, "select public.set_sources($1, $2, 'sheet', 'before', null, null, true)", [x.id, x.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(T2, "select public.set_escort($1, $2, null, true, null)", [x.id, x.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(T1, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [x.id]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(S, "select public.decide_payments(array[$1::bigint], array[$2::int], 'approved')", [x.id, x.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(T1, "select public.mark_confirm_sent($1, $2)", [x.id, x.version]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(L, "select public.set_paid($1, true)", [x.id]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(L, "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", [x.id]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(L, "select public.set_paid($1, false)", [x.id]); })).toEqual([A]);
        expect(await touched(run, async () => { const x = await l(); await run(ED_ADMIN, "select public.reopen_lesson($1)", [x.id]); })).toEqual([A]);
      });
    });

    it("stale_days: set_grid_rules takes it — 1…60, null removes it (the «הצעה» of 7 comes back); an edition admin only", async () => {
      await inTx(async (run) => {
        expect(await code(run(ED_ADMIN, "select public.set_grid_rules($1, null, null, 10)", [ed]))).toBe("ok");
        expect((await one(run, "select settings -> 'stale_days' as s from public.editions where id = $1", [ed])).s).toBe(10);
        expect(await code(run(ED_ADMIN, "select public.set_grid_rules($1, 1, 3, 0)", [ed]))).toBe("bad_value");
        expect(await code(run(ED_ADMIN, "select public.set_grid_rules($1, 1, 3, 61)", [ed]))).toBe("bad_value");
        expect(await code(run(T1, "select public.set_grid_rules($1, 1, 3, 5)", [ed]))).toBe("forbidden");
        expect(await code(run(ED_ADMIN, "select public.set_grid_rules($1, 1, 3, null)", [ed]))).toBe("ok");
        expect((await one(run, "select settings ? 'stale_days' as s, settings -> 'gender_tolerance' as g from public.editions where id = $1", [ed]))).toEqual({ s: false, g: 1 });
      });
    });
  });

  // ================================================================== the logistics home

  describe("logistics_area_owners — an owner per area", () => {
    const set = (who: string, run: Run, area: string, m: number, e = ed) => code(run(who, "insert into public.logistics_area_owners (edition_id, area, member_id) values ($1, $2, $3)", [e, area, m]));

    it("written by the edition's admins, a global admin and its logistics roles; content, another edition's logistics, an archived edition's logistics (`forbidden`, the guard's first word) and anon (no grant) may not", async () => {
      const got: Record<string, string> = {};
      for (const who of [ED_ADMIN, ADMIN, L, S, T1, O_L, "anon"]) got[who] = await inTx((run) => set(who, run, "rota", member[L]));
      expect(got).toEqual({ [ED_ADMIN]: "ok", [ADMIN]: "ok", [L]: "ok", [S]: "ok", [T1]: "forbidden", [O_L]: "forbidden", anon: "42501" });
      expect(await inTx((run) => set(OLD_L, run, "rota", member[OLD_L], edition.old))).toBe("forbidden");
    });

    it("the guard answers a writer only: anyone else is `forbidden` whatever the row names — no word on another edition's members, nor on the area", async () => {
      for (const who of [O_L, T1, O_ADMIN]) {
        for (const m of [T_OFF, O_L, T1, ED_ADMIN, L, S]) expect(await inTx((run) => set(who, run, "rota", member[m])), `${who} ${m}`).toBe("forbidden");
        expect(await inTx((run) => set(who, run, "kitchen", member[L])), who).toBe("forbidden");
      }
    });

    it("the owner is a logistics-role member of the edition, the area one of the five (≡ cleanAreaOwner)", async () => {
      for (const c of AREA_OWNER_CASES) {
        const m = { logistics: member[L], staff: member[S], content: member[T1], admin: member[ED_ADMIN], other: member[O_L] }[c.member];
        expect(await inTx((run) => set(L, run, c.area, m)), JSON.stringify(c)).toBe(c.expect);
      }
    });

    it("one owner per area: changed by an update, removed by a delete; the team reads them (load_week); the row's edition and area never move", async () => {
      await inTx(async (run) => {
        await set(L, run, "prints", member[L]);
        expect(await set(S, run, "prints", member[S])).toBe("23505");
        expect((await run(S, "update public.logistics_area_owners set member_id = $2 where edition_id = $1 and area = 'prints' returning area", [ed, member[S]])).rowCount).toBe(1);
        expect(await code(run(S, "update public.logistics_area_owners set area = 'rota'"))).toBe("42501");
        expect((await run(T1, "select public.load_week($1) -> 'areaOwners' as a", [ed])).rows[0].a).toEqual([{ area: "prints", member_id: member[S] }]);
        expect((await run(T1, "delete from public.logistics_area_owners returning area")).rowCount).toBe(0);
        expect((await run(ED_ADMIN, "delete from public.logistics_area_owners returning area")).rowCount).toBe(1);
      });
    });
  });

  describe("logistics_visits — each member's own row only", () => {
    const mark = async (who: string, run: Run) => {
      const u = await run(who, "update public.logistics_visits set visited_at = now() where edition_id = $1 returning member_id", [ed]);
      if (u.rowCount === 0) await run(who, "insert into public.logistics_visits (edition_id) values ($1)", [ed]);
    };

    it("a member records and reads their own visit — the member and the time are the database's; another member's row is neither seen nor changed", async () => {
      await inTx(async (run) => {
        await mark(L, run);
        await mark(S, run);
        expect((await run(L, "select member_id from public.logistics_visits")).rows).toEqual([{ member_id: String(member[L]) }]);
        expect((await run(S, "select member_id from public.logistics_visits")).rows).toEqual([{ member_id: String(member[S]) }]);
        // the time sent is ignored: now()
        await run(L, "update public.logistics_visits set visited_at = '2000-01-01' where edition_id = $1", [ed]);
        expect((await one(run, "select visited_at > now() - interval '1 minute' as t from public.logistics_visits where member_id = $1", [member[L]])).t).toBe(true);
        // never someone else's: no column to name them, and their row is out of reach
        expect(await code(run(L, "insert into public.logistics_visits (edition_id, member_id) values ($1, $2)", [ed, member[S]]))).toBe("42501");
        expect(await code(run(L, "update public.logistics_visits set member_id = $1", [member[S]]))).toBe("42501");
        expect((await run(L, "delete from public.logistics_visits returning member_id").catch(() => ({ rowCount: -1 }))).rowCount).toBe(-1); // no DELETE grant
        expect((await one(run, "select count(*)::int as n from public.logistics_visits where edition_id = $1", [ed])).n).toBe(2);
        // a second visit is the same row
        await mark(L, run);
        expect((await one(run, "select count(*)::int as n from public.logistics_visits where edition_id = $1 and member_id = $2", [ed, member[L]])).n).toBe(1);
      });
    });

    it("someone not of the edition records nothing (`not_member`); anon nothing at all", async () => {
      await inTx(async (run) => {
        expect(await code(run(O_L, "insert into public.logistics_visits (edition_id) values ($1)", [ed]))).toBe("not_member");
        expect(await code(run("anon", "insert into public.logistics_visits (edition_id) values ($1)", [ed]))).toBe("42501");
      });
    });
  });

  describe("lessons.transport_asked_at and pay_asked_at — set by the database", () => {
    it("a transport asked or changed, and an amount set or changed, stamp the lesson; logistics' arranging does not; a reopen clears both", async () => {
      await inTx(async (run) => {
        const p = Number((await run(T1, "select (public.propose($1, $2, null, 2, 510, 600, null) ->> 'pitch_id')::bigint as p", [ed, speaker.b])).rows[0].p);
        await run(T1, "select public.close_lesson($1)", [p]);
        const id = Number((await one(run, "select lesson_id from public.pitches where id = $1", [p])).lesson_id);
        const at = async () => one(run, "select transport_asked_at as t, pay_asked_at as p, version as v from public.lessons where id = $1", [id]);
        expect(await at()).toMatchObject({ t: null, p: null });
        await run(T1, "select public.set_transport_request($1, '{\"transport\": \"round_trip\"}'::jsonb)", [id]);
        const t1 = (await at()).t;
        expect(t1).not.toBeNull();
        await run("owner", "update public.lessons set transport_asked_at = '2000-01-01' where id = $1", [id]);
        await run(T1, "select public.set_transport_request($1, '{\"pickup_time\": \"07:00\"}'::jsonb)", [id]); // the pickup alone changed
        expect(new Date((await at()).t).getFullYear()).toBeGreaterThan(2000);
        await run("owner", "update public.lessons set transport_asked_at = '2000-01-01' where id = $1", [id]);
        await run(S, "select public.set_transport_driver($1, '{\"driver_name\": \"נהג/ת לדוגמה\", \"pickup_min\": 430, \"arranged\": true}'::jsonb)", [id]);
        expect(new Date((await at()).t).getFullYear()).toBe(2000); // logistics' own work is not «new» to logistics
        let x = await at();
        await run(T1, "select public.set_payment($1, $2, 250)", [id, x.v]);
        expect((await at()).p).not.toBeNull();
        x = await at();
        await run(ED_ADMIN, "select public.reopen_lesson($1)", [id]);
        expect(await at()).toMatchObject({ t: null, p: null });
      });
    });

    it("a stamp alone is no line of the log: a pickup-only change writes its one «transport» line, as before v26; a kind asked and an amount set as before", async () => {
      await inTx(async (run) => {
        const p = Number((await run(T1, "select (public.propose($1, $2, null, 3, 510, 600, null) ->> 'pitch_id')::bigint as p", [ed, speaker.c])).rows[0].p);
        await run(T1, "select public.close_lesson($1)", [p]);
        const id = Number((await one(run, "select lesson_id from public.pitches where id = $1", [p])).lesson_id);
        const lines = async () => (await run("owner", "select kind from public.activity where entity = 'lessons' and entity_id = $1 order by id", [id])).rows.map((r) => r.kind);
        const before = (await lines()).length;
        await run(T1, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [id]);
        expect((await lines()).slice(before)).toEqual(["update", "transport"]); // the kind: the row's update (its version) and the event
        const mid = (await lines()).length;
        await run(T1, "select public.set_transport_request($1, '{\"pickup_time\": \"07:15\"}'::jsonb)", [id]);
        expect((await lines()).slice(mid)).toEqual(["transport"]); // the pickup alone: the event only, never «lessons update»
        const v = Number((await one(run, "select version from public.lessons where id = $1", [id])).version);
        const pre = (await lines()).length;
        await run(T1, "select public.set_payment($1, $2, 250)", [id, v]);
        expect((await lines()).slice(pre)).toEqual(["update"]); // the amount and its stamp: one UPDATE, one line
      });
    });
  });

  // ================================================================== the day pairs are gone

  it("day_owners, set_day_owners and mark_day_seen are gone; load_week has no dayOwners", async () => {
    expect((await db.query("select to_regclass('public.day_owners') as t")).rows[0].t).toBeNull();
    expect((await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('set_day_owners', 'mark_day_seen')")).rows[0].n).toBe(0);
    const keys = await inTx(async (run) => Object.keys((await run(T1, "select public.load_week($1) as w", [ed])).rows[0].w).sort());
    expect(keys).not.toContain("dayOwners");
    expect(keys).toEqual(expect.arrayContaining(["recommendations", "areaOwners"]));
  });
});
