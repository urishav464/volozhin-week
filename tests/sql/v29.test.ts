// Schema v29 — a second handler (DECISIONS «גרסה 29»), in the database, as the roles a browser gets. Synthetic only.
// Written before the schema, and failing on 847536c (v28). approaches.second_member_id, written by set_second_handler alone:
//   * who names, changes and removes them, every caller; the table itself stays closed to a direct write;
//   * the speaker's contacts (the function and the table) open to the second — while they are active, in a content or an
//     admin role, in a real edition that is not archived — and to nobody else;
//   * load_week carries the member's id, never more; a member who is somebody's second is not deleted;
//   * a row written before v29 has no second.
// (The commands one by one, and the engine's twin: tests/parity, scenariosV29.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const ED_ADMIN = "edition.admin@example.org";
const H = "handler@example.org"; // content: the handler
const H2 = "second@example.org"; // content: the second
const N = "neighbour@example.org"; // content: neither
const OFF = "off@example.org"; // content, deactivated
const L = "logistics@example.org";
const S = "staff@example.org";
const O_C = "other.content@example.org"; // another live edition
const ALL = [ADMIN, ED_ADMIN, H, H2, N, OFF, L, S, O_C, "anon"];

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

describe("v29 — a second handler", () => {
  const dbName = `vw_v29_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  let other: number;
  let speaker: number;
  let approach: number;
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
  const second = (q: Q, who: string, m: number | null) =>
    code(q(who, "select public.set_second_handler($1, $2, $3)", [approach, version, m]));
  /** The approach's version when a transaction starts (nothing here is committed after the setup). */
  let version = 0;
  const withSecond = (q: Q) => q("owner", "update public.approaches set second_member_id = $2 where id = $1", [approach, member[H2]]);
  const seen = async (q: Q, who: string) => {
    try {
      const fn = (await q(who, "select (public.get_speaker_contacts($1)) ->> 'secretary_note' as v", [speaker])).rows[0]?.v ?? null;
      const row = (await q(who, "select secretary_note as v from public.speaker_contacts where speaker_id = $1", [speaker])).rows[0]?.v ?? null;
      expect(row, `${who}: the table answers as the function`).toBe(fn);
      return fn != null;
    } catch (e) {
      return (e as { code: string }).code;
    }
  };
  const all = async (fn: (who: string) => Promise<unknown>) => {
    const out: Record<string, unknown> = {};
    for (const who of ALL) out[who] = await fn(who);
    return out;
  };

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    member[ADMIN] = Number(await val("select id from public.members where email = $1", [ADMIN]));
    ed = Number(await val("insert into public.editions (label, kind) values ('מחזור לבדיקה', 'real') returning id"));
    other = Number(await val("insert into public.editions (label, kind) values ('מחזור אחר', 'real') returning id"));
    for (const [email, role, e, active] of [
      [ED_ADMIN, "admin", ed, true], [H, "content", ed, true], [H2, "content", ed, true], [N, "content", ed, true], [OFF, "content", ed, false],
      [L, "logistics", ed, true], [S, "logistics_staff", ed, true], [O_C, "content", other, true],
    ] as const) {
      member[email] = Number(await val("insert into public.members (email, display_name, role, edition_id, active) values ($1, $1, $2, $3, $4) returning id", [email, role, e, active]));
    }
    speaker = Number(await val("insert into public.speakers (name, gender, vetted) values ('מרצה לדוגמה', 'f', 'approved') returning id"));
    await db.query("insert into public.speaker_contacts (speaker_id, secretary_note) values ($1, 'נתון לדוגמה')", [speaker]);
    approach = Number(await val("insert into public.approaches (edition_id, speaker_id, owner_member_id) values ($1, $2, $3) returning id", [ed, speaker, member[H]]));
    version = Number(await val("select version from public.approaches where id = $1", [approach]));
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  it("who names the second", async () => {
    expect(await val("select second_member_id from public.approaches where id = $1", [approach])).toBeNull();
    expect(await all((who) => inTx((q) => second(q, who, member[H2])))).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "ok", [H2]: "not_handler", [N]: "not_handler", [OFF]: "not_member", [L]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501",
    });
  });

  it("who changes and removes them: the second only steps down", async () => {
    const change = (to: string | null) => all((who) => inTx(async (q) => {
      await withSecond(q);
      return second(q, who, to == null ? null : member[to]);
    }));
    expect(await change(null)).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "ok", [H2]: "ok", [N]: "not_handler", [OFF]: "not_member", [L]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501",
    });
    expect(await change(N)).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "ok", [H2]: "not_handler", [N]: "not_handler", [OFF]: "not_member", [L]: "forbidden", [S]: "forbidden", [O_C]: "not_member", anon: "42501",
    });
  });

  it("who may be one: an active content member or admin of this edition, never the handler", async () => {
    const out: Record<string, string> = {};
    for (const who of ALL.filter((x) => x !== "anon")) out[who] = await inTx((q) => second(q, H, member[who]));
    expect(out).toEqual({
      [ADMIN]: "ok", [ED_ADMIN]: "ok", [H]: "bad_member", [H2]: "ok", [N]: "ok", [OFF]: "bad_member", [L]: "bad_member", [S]: "bad_member", [O_C]: "bad_member",
    });
    expect(await inTx((q) => second(q, H, -1))).toBe("bad_member");
  });

  it("the contacts: the handler and the second, by the function or the table — nobody else", async () => {
    const before = { [ADMIN]: true, [ED_ADMIN]: false, [H]: true, [H2]: false, [N]: false, [OFF]: false, [L]: false, [S]: false, [O_C]: false, anon: "42501" };
    expect(await all((who) => inTx((q) => seen(q, who)))).toEqual(before);
    expect(await all((who) => inTx(async (q) => {
      await withSecond(q);
      return seen(q, who);
    }))).toEqual({ ...before, [H2]: true });
  });

  it("…only while they are active, on content, in a real edition that is not archived", async () => {
    for (const [change, id] of [
      ["update public.members set active = false where id = $1", member[H2]],
      ["update public.members set role = 'logistics' where id = $1", member[H2]],
      ["update public.editions set kind = 'practice' where id = $1", ed],
      ["update public.editions set status = 'archived' where id = $1", ed],
    ] as const) {
      expect(await inTx(async (q) => {
        await withSecond(q);
        await q("owner", change, [id]);
        return seen(q, H2);
      }), change).toBe(false);
    }
  });

  it("no direct write: the column is the function's", async () => {
    for (const who of [ADMIN, H, N, "anon"]) {
      expect(await inTx((q) => code(q(who, "update public.approaches set second_member_id = $2 where id = $1", [approach, member[N]]))), who).toBe("42501");
    }
  });

  it("load_week says who; a second is in use: the member is not deleted", async () => {
    await inTx(async (q) => {
      await withSecond(q);
      const w = (await q(N, "select public.load_week($1) as w", [ed])).rows[0].w as { approaches: { second_member_id: number | null }[] };
      expect(w.approaches.map((a) => a.second_member_id)).toEqual([member[H2]]);
      expect(JSON.stringify(w)).not.toContain("נתון לדוגמה");
      expect((await q("owner", "select app.member_has_history($1) as v", [member[H2]])).rows[0].v).toBe(true);
      expect((await q("owner", "select app.member_has_history($1) as v", [member[N]])).rows[0].v).toBe(false);
    });
  });

  it("the handler's content group: every active content member of it sees the contacts — no other group, no other edition's", async () => {
    const group = (members: unknown, name: unknown = "קבוצה א") => ({ name, topics: [], members, slots: [] });
    const set = (q: Q, v: unknown, e = ed) => q("owner", "update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [e, JSON.stringify(v)]);
    const nobody = { [ADMIN]: true, [ED_ADMIN]: false, [H]: true, [H2]: false, [N]: false, [OFF]: false, [L]: false, [S]: false, [O_C]: false, anon: "42501" };
    const ids = (...who: string[]) => who.map((w) => member[w]);
    expect(await all((who) => inTx(async (q) => {
      await set(q, [group(ids(H, N, OFF, L, S, O_C)), group(ids(H2), "קבוצה ב")]);
      return seen(q, who);
    }))).toEqual({ ...nobody, [N]: true });
    // the second's groupmates are not handlers; the handler's are
    expect(await all((who) => inTx(async (q) => {
      await withSecond(q);
      await set(q, [group(ids(H2, N))]);
      return seen(q, who);
    }))).toEqual({ ...nobody, [H2]: true });
    // another edition's groups open nothing here
    expect(await inTx(async (q) => {
      await set(q, [group(ids(H, N))], other);
      return seen(q, N);
    })).toBe(false);
    // practice, archived
    for (const change of ["kind = 'practice'", "status = 'archived'"]) {
      expect(await inTx(async (q) => {
        await set(q, [group(ids(H, N))]);
        await q("owner", `update public.editions set ${change} where id = $1`, [ed]);
        return seen(q, N);
      }), change).toBe(false);
    }
    // a wrong shape is nobody's group, and never an error
    const [h, n] = [member[H], member[N]];
    for (const v of [null, "x", 7, {}, [null], [[]], [{}], [group(null)], [group("x")], [group([String(h), String(n)])], [group([[h, n]])], [group([h, n + 0.4])], [group([h, n], "  ")], [group([h, n], 5)], [group([h]), group([n])]]) {
      expect(await inTx(async (q) => {
        await set(q, v);
        return [await seen(q, N), await seen(q, H)];
      }), JSON.stringify(v)).toEqual([false, true]);
    }
  });

  it("a groupmate records the call and edits the speaker, and chooses nobody; the groupmate alone is not history", async () => {
    await inTx(async (q) => {
      await q("owner", "update public.editions set settings = settings || jsonb_build_object('content_groups', $2::jsonb) where id = $1", [ed, JSON.stringify([{ name: "קבוצה א", members: [member[H], member[N]] }])]);
      expect(await second(q, N, member[H2])).toBe("not_handler");
      expect(await code(q(N, "select public.hand_over($1, $2)", [approach, member[N]]))).toBe("not_handler");
      expect(await code(q(H2, "select public.set_approach_status($1, $2, 'positive')", [approach, version]))).toBe("not_handler");
      expect(await code(q(N, "select public.set_approach_status($1, $2, 'positive')", [approach, version]))).toBe("ok");
    });
    expect(await val("select app.member_has_history($1)", [member[N]])).toBe(false);
  });
});
