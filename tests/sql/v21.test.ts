// Schema v21 — the permissions of the logistics areas (DECISIONS «גרסה 21») — in the database, as the roles a browser
// gets. Every rule allowed AND refused, by role (an edition's admin, content, logistics; a global admin; a member of
// another edition; an outsider) and by the edition's kind (live, a practice week, archived, an imported archive):
//   * set_escort: an edition's admin, content or logistics member (app.require_escort_writer) — an archive or archived
//     edition its admins' alone (`archived`); a memorial slot still the admin's (`forbidden`);
//   * the roster (RLS): insert and rename — an admin, or content or logistics while the edition is live; delete — an
//     admin, or logistics while it is live («הצעה»); a delete still takes the trainee's escorting and sign-up with it;
//   * מכריכה לכריכה's registration — kk_set_window, kk_place, kk_unplace — an admin, or logistics while live
//     (app.require_kk_registrar); building the groups stays the admins';
//   * the sign-up link — issue_link / revoke_link with scope kk_signup — the registrars too, and they read that link's
//     row (never its hash); an escort's and the schedule's links stay the admins'.
// The permissions review (the second commit): after the purge no window and no link, for anyone; logistics never delete
// a memorial time's liaison or a מכריכה לכריכה leader (both the admins' to set); a trainee's name never carries a phone
// or an e-mail (app.roster_guard, contact_in_text — whoever writes it).
// Synthetic only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const KINDS = ["live", "practice", "archived", "archive"] as const;
type Kind = (typeof KINDS)[number];
const ROLES = ["content", "logistics", "admin"] as const;
type Role = (typeof ROLES)[number];
const member = (kind: Kind, role: Role) => `${role}.${kind}@example.org`;
const STRANGER = "stranger@example.org";
/** Members of another edition (the practice week), acting on the live one. */
const OTHERS = ROLES.map((r) => member("practice", r));
const LIVE_LIKE: readonly Kind[] = ["live", "practice"];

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

interface Fixture {
  room: number;
  lesson: number;
  memorial: number;
  t1: number;
  t2: number;
  group: number;
  kkLink: number;
  scheduleLink: number;
  escortLink: number;
}

describe("v21", () => {
  const dbName = `vw_v21_${process.pid}`;
  let db: pg.Client;
  const ed = {} as Record<Kind, number>;
  const fx = {} as Record<Kind, Fixture>;
  /** A real edition whose week is over and whose private data was purged (the global admin's purge_edition_private). */
  const purged = { ed: 0, group: 0, trainee: 0, kkToken: "a-kk-token-of-the-purged-week" };
  const P = (role: Role) => `${role}.purged@example.org`;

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
  /** One statement as `who`, in a transaction of its own (rolled back): its outcome only. */
  const once = (who: string, sql: string, params: unknown[] = []) => inTx((run) => code(run(who, sql, params)));
  /** How many rows a write touched, as `who` (rolled back) — RLS filters an UPDATE or a DELETE silently. */
  const touched = (who: string, sql: string, params: unknown[] = []) => inTx(async (run) => (await run(who, sql, params)).rowCount ?? 0);
  const id = async (sql: string, params: unknown[] = []) => Number(Object.values((await db.query(sql, params)).rows[0])[0]);

  /** The archived and archive editions: their admins write; content and logistics are told `archived`. */
  const writes = (kind: Kind, role: Role, archivedCode = "archived") => (role === "admin" || LIVE_LIKE.includes(kind) ? "ok" : archivedCode);

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    const kinds: Record<Kind, [string, string, string]> = {
      live: ["תשפ\"ז", "real", "planning"],
      practice: ["תרגול", "practice", "planning"],
      archived: ["שנה קודמת", "real", "archived"],
      archive: ["ארכיון מיובא", "archive", "planning"],
    };
    for (const kind of KINDS) {
      const [label, k, status] = kinds[kind];
      const e = await id("insert into public.editions (label, kind, status, start_date, first_day_from) values ($1, $2, $3, (now() at time zone 'Asia/Jerusalem')::date + 30, 510) returning id", [label, k, status]);
      ed[kind] = e;
      for (const role of ROLES) await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, $1, $2, $3)", [member(kind, role), role, e]);
      const room = await id("insert into public.rooms (edition_id, name, is_default) values ($1, 'בית מדרש', true) returning id", [e]);
      const lesson = await id("insert into public.lessons (edition_id, state, day, start_min, end_min, room_id) values ($1, 'closed', 1, 510, 600, $2) returning id", [e, room]);
      const memorial = await id("insert into public.lessons (edition_id, kind, day, start_min, end_min, room_id, title) values ($1, 'memorial', 0, 780, 795, $2, 'זמן זיכרון') returning id", [e, room]);
      const t1 = await id("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה 1') returning id", [e]);
      const t2 = await id("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה 2') returning id", [e]);
      const group = await id("insert into public.kk_groups (edition_id, title, place, capacity) values ($1, 'ספר לבדיקה', 'מקום לבדיקה', 5) returning id", [e]);
      // t1 escorts the lesson and is signed up for the week; t2 is in nothing yet
      await db.query("update public.lessons set escort_roster_id = $2 where id = $1", [lesson, t1]);
      await db.query("insert into public.kk_signups (edition_id, group_id, roster_id, via) values ($1, $2, $3, 'staff')", [e, group, t1]);
      const link = (scope: string, subject: number | null, token: string) =>
        id("insert into public.share_links (edition_id, scope, subject_id, token_hash, expires_at) values ($1, $2, $3, extensions.digest($4, 'sha256'), now() + interval '10 days') returning id", [e, scope, subject, `${token}-${kind}`]);
      fx[kind] = {
        room, lesson, memorial, t1, t2, group,
        kkLink: await link("kk_signup", null, "a-kk-token-for-the-test"),
        scheduleLink: await link("schedule", null, "a-schedule-token-for-the-test"),
        escortLink: await link("escort", t1, "an-escort-token-for-the-test"),
      };
    }
    // the purged week: over ten days ago, its sign-up link live until the purge revoked it
    purged.ed = await id("insert into public.editions (label, start_date, first_day_from) values ('שבוע שעבר', (now() at time zone 'Asia/Jerusalem')::date - 10, 510) returning id");
    for (const role of ROLES) await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, $1, $2, $3)", [P(role), role, purged.ed]);
    purged.trainee = await id("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה 9') returning id", [purged.ed]);
    purged.group = await id("insert into public.kk_groups (edition_id, title, place, capacity) values ($1, 'ספר לבדיקה', 'מקום לבדיקה', 5) returning id", [purged.ed]);
    await db.query("insert into public.share_links (edition_id, scope, token_hash, expires_at) values ($1, 'kk_signup', extensions.digest($2, 'sha256'), now() + interval '30 days')", [purged.ed, purged.kkToken]);
    await db.query("begin");
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(google(ADMIN))]);
    await db.query("select public.purge_edition_private($1, 'שבוע שעבר')", [purged.ed]);
    await db.query("commit");
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  describe("set_escort: an edition's admin, content or logistics — an archive its admins'", () => {
    const escort = (who: string, kind: Kind, lesson = fx[kind].lesson, trainee: number | null = fx[kind].t2) =>
      once(who, "select public.set_escort($1, (select version from public.lessons where id = $1), $2, false, 'הערה למלווה')", [lesson, trainee]);

    it("every role of a live edition and of a practice week; an archive's or an archived edition's admins only", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) expect(await escort(member(kind, role), kind), `${role} · ${kind}`).toBe(writes(kind, role));
        expect(await escort(ADMIN, kind), `global admin · ${kind}`).toBe("ok");
      }
    });

    it("logistics' escort is written: the trainee, the note and a new version, by them", async () => {
      await inTx(async (run) => {
        const L = member("live", "logistics");
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [fx.live.lesson])).rows[0].version);
        await run(L, "select public.set_escort($1, $2, $3, false, 'הערה למלווה')", [fx.live.lesson, before, fx.live.t2]);
        const after = (await run("owner", "select escort_roster_id, escort_note, version, updated_by from public.lessons where id = $1", [fx.live.lesson])).rows[0];
        const me = Number((await run("owner", "select id from public.members where email = $1", [L])).rows[0].id);
        expect({ ...after, escort_roster_id: Number(after.escort_roster_id), updated_by: Number(after.updated_by) }).toEqual({
          escort_roster_id: fx.live.t2, escort_note: "הערה למלווה", version: before + 1, updated_by: me,
        });
      });
    });

    it("never another edition's member or an outsider (not_member), and never another edition's trainee (bad_escort)", async () => {
      for (const who of [...OTHERS, STRANGER]) expect(await escort(who, "live"), who).toBe("not_member");
      expect(await escort(member("live", "logistics"), "live", fx.live.lesson, fx.practice.t1)).toBe("bad_escort");
    });

    it("a memorial slot's liaison stays the admin's: logistics and content forbidden, the admin passes to the slot's own rule", async () => {
      for (const role of ["content", "logistics"] as const) expect(await escort(member("live", role), "live", fx.live.memorial), role).toBe("forbidden");
      expect(await escort(member("live", "admin"), "live", fx.live.memorial)).toBe("no_plan");
      // an archived edition: refused for being archived before the slot's rule
      expect(await escort(member("archived", "logistics"), "archived", fx.archived.memorial)).toBe("archived");
    });
  });

  describe("the roster: insert and rename by an admin, content or logistics of a live edition; delete by an admin or logistics", () => {
    const insert = (who: string, kind: Kind) =>
      once(who, "insert into public.roster (edition_id, full_name, gender) values ($1, 'חניך/ה חדש/ה לבדיקה', 'f')", [ed[kind]]);
    const rename = (who: string, kind: Kind) => touched(who, "update public.roster set full_name = 'שם אחר לבדיקה', gender = 'm' where id = $1", [fx[kind].t2]);
    const remove = (who: string, kind: Kind) => touched(who, "delete from public.roster where id = $1", [fx[kind].t2]);

    it("insert: every role of a live edition and of a practice week; an archive's or an archived edition's admins only", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) expect(await insert(member(kind, role), kind), `${role} · ${kind}`).toBe(writes(kind, role, "42501"));
        expect(await insert(ADMIN, kind), `global admin · ${kind}`).toBe("ok");
      }
      for (const who of [...OTHERS, STRANGER]) expect(await insert(who, "live"), who).toBe("42501");
    });

    it("rename: the same roles; anyone else changes nothing", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) expect(await rename(member(kind, role), kind), `${role} · ${kind}`).toBe(writes(kind, role) === "ok" ? 1 : 0);
        expect(await rename(ADMIN, kind), `global admin · ${kind}`).toBe(1);
      }
      for (const who of [...OTHERS, STRANGER]) expect(await rename(who, "live"), who).toBe(0);
    });

    it("delete: an admin, or logistics of a live edition («הצעה») — never content, never another edition", async () => {
      for (const kind of KINDS) {
        expect(await remove(member(kind, "admin"), kind), `admin · ${kind}`).toBe(1);
        expect(await remove(member(kind, "logistics"), kind), `logistics · ${kind}`).toBe(LIVE_LIKE.includes(kind) ? 1 : 0);
        expect(await remove(member(kind, "content"), kind), `content · ${kind}`).toBe(0);
        expect(await remove(ADMIN, kind), `global admin · ${kind}`).toBe(1);
      }
      for (const who of [...OTHERS, STRANGER]) expect(await remove(who, "live"), who).toBe(0);
    });

    it("a trainee deleted by logistics leaves their lesson without an escort and their sign-up gone, as an admin's delete does", async () => {
      await inTx(async (run) => {
        expect((await run(member("live", "logistics"), "delete from public.roster where id = $1 returning id", [fx.live.t1])).rowCount).toBe(1);
        expect((await run("owner", "select escort_roster_id from public.lessons where id = $1", [fx.live.lesson])).rows).toEqual([{ escort_roster_id: null }]);
        expect((await run("owner", "select count(*)::int as n from public.kk_signups where roster_id = $1", [fx.live.t1])).rows[0].n).toBe(0);
        expect((await run("owner", "select count(*)::int as n from public.share_links where id = $1", [fx.live.escortLink])).rows[0].n).toBe(0);
      });
    });

    it("never moves a row to another edition, never writes the key (the column grants as they were)", async () => {
      await inTx(async (run) => {
        const L = member("live", "logistics");
        expect(await code(run(L, "update public.roster set edition_id = $1 where id = $2", [ed.practice, fx.live.t2]))).toBe("42501");
        expect(await code(run(L, "insert into public.roster (edition_id, full_name, name_key) values ($1, 'y', 'z')", [ed.live]))).toBe("428C9");
        // logistics of the live edition cannot write the practice week's list
        expect(await code(run(L, "insert into public.roster (edition_id, full_name) values ($1, 'x')", [ed.practice]))).toBe("42501");
      });
    });
  });

  describe("מכריכה לכריכה's registration: an admin, or logistics of a live edition — building the groups stays the admins'", () => {
    const registrar = (kind: Kind, role: Role) => (role === "content" ? "forbidden" : writes(kind, role));

    it("kk_set_window", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) {
          expect(await once(member(kind, role), "select public.kk_set_window($1, now() - interval '1 day', now() + interval '3 days')", [ed[kind]]), `${role} · ${kind}`).toBe(registrar(kind, role));
        }
        expect(await once(ADMIN, "select public.kk_set_window($1, null, null)", [ed[kind]])).toBe("ok");
      }
      for (const who of [...OTHERS, STRANGER]) expect(await once(who, "select public.kk_set_window($1, null, null)", [ed.live]), who).toBe("not_member");
    });

    it("kk_place and kk_unplace", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) {
          expect(await once(member(kind, role), "select public.kk_place($1, $2)", [fx[kind].group, fx[kind].t2]), `place · ${role} · ${kind}`).toBe(registrar(kind, role));
          expect(await once(member(kind, role), "select public.kk_unplace($1, $2)", [ed[kind], fx[kind].t1]), `unplace · ${role} · ${kind}`).toBe(registrar(kind, role));
        }
      }
      for (const who of [...OTHERS, STRANGER]) {
        expect(await once(who, "select public.kk_place($1, $2)", [fx.live.group, fx.live.t2]), who).toBe("not_member");
        expect(await once(who, "select public.kk_unplace($1, $2)", [ed.live, fx.live.t1]), who).toBe("not_member");
      }
    });

    it("logistics' placing is written as the staff's, and their unplacing takes the sign-up away", async () => {
      await inTx(async (run) => {
        const L = member("live", "logistics");
        await run(L, "select public.kk_place($1, $2)", [fx.live.group, fx.live.t2]);
        await run(L, "select public.kk_unplace($1, $2)", [ed.live, fx.live.t1]);
        expect((await run("owner", "select roster_id, via from public.kk_signups where edition_id = $1", [ed.live])).rows.map((r) => [Number(r.roster_id), r.via])).toEqual([[fx.live.t2, "staff"]]);
      });
    });

    it("building the groups — add, update, delete — stays the admins': logistics and content forbidden", async () => {
      for (const role of ["content", "logistics"] as const) {
        const who = member("live", role);
        expect(await once(who, "select public.kk_add_group($1, $2)", [ed.live, JSON.stringify({ title: "ספר אחר" })]), role).toBe("forbidden");
        expect(await once(who, "select public.kk_update_group($1, $2)", [fx.live.group, JSON.stringify({ capacity: 9 })]), role).toBe("forbidden");
        expect(await once(who, "select public.kk_delete_group($1)", [fx.live.group]), role).toBe("forbidden");
      }
      expect(await once(member("live", "admin"), "select public.kk_update_group($1, $2)", [fx.live.group, JSON.stringify({ capacity: 9 })])).toBe("ok");
    });
  });

  describe("the sign-up link: the registrars issue, revoke and read it — the other links stay the admins'", () => {
    it("issue_link kk_signup: an admin or logistics of a live edition; content forbidden; an archived edition none (archived)", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) {
          const want = role === "content" ? "forbidden" : LIVE_LIKE.includes(kind) ? "ok" : "archived";
          expect(await once(member(kind, role), "select public.issue_link($1, 'kk_signup')", [ed[kind]]), `${role} · ${kind}`).toBe(want);
        }
      }
      for (const who of [...OTHERS, STRANGER]) expect(await once(who, "select public.issue_link($1, 'kk_signup')", [ed.live]), who).toBe("not_member");
    });

    it("issue_link escort and schedule: still the admins' — logistics forbidden, before any other rule", async () => {
      const L = member("live", "logistics");
      expect(await once(L, "select public.issue_link($1, 'schedule')", [ed.live])).toBe("forbidden");
      expect(await once(L, "select public.issue_link($1, 'escort', $2)", [ed.live, fx.live.t2])).toBe("forbidden");
      expect(await once(L, "select public.issue_link($1, 'poster')", [ed.live])).toBe("forbidden"); // no word about the scope's validity
      expect(await once(member("live", "admin"), "select public.issue_link($1, 'schedule')", [ed.live])).toBe("ok");
    });

    it("logistics' sign-up link replaces the live one and comes back once, with their member row as its maker", async () => {
      await inTx(async (run) => {
        const L = member("live", "logistics");
        const r = (await run(L, "select public.issue_link($1, 'kk_signup') as l", [ed.live])).rows[0].l;
        expect(r.token).toMatch(/^[A-Za-z0-9_-]{22}$/);
        const rows = (await run("owner", "select id, revoked_at is null as live, created_by from public.share_links where edition_id = $1 and scope = 'kk_signup' order by id", [ed.live])).rows;
        const me = Number((await run("owner", "select id from public.members where email = $1", [L])).rows[0].id);
        expect(rows.map((x) => [Number(x.id), x.live, x.created_by == null ? null : Number(x.created_by)])).toEqual([
          [fx.live.kkLink, false, null],
          [Number(r.link_id), true, me],
        ]);
      });
    });

    it("revoke_link: the sign-up link by an admin or logistics of a live edition; the escort's and the schedule's by admins only", async () => {
      for (const kind of KINDS) {
        for (const role of ROLES) {
          const who = member(kind, role);
          expect(await once(who, "select public.revoke_link($1)", [fx[kind].kkLink]), `kk · ${role} · ${kind}`).toBe(role === "content" ? "forbidden" : writes(kind, role));
          const other = role === "admin" ? "ok" : "forbidden";
          expect(await once(who, "select public.revoke_link($1)", [fx[kind].scheduleLink]), `schedule · ${role} · ${kind}`).toBe(other);
          expect(await once(who, "select public.revoke_link($1)", [fx[kind].escortLink]), `escort · ${role} · ${kind}`).toBe(other);
        }
      }
      for (const who of [...OTHERS, STRANGER]) expect(await once(who, "select public.revoke_link($1)", [fx.live.kkLink]), who).toBe("not_member");
      expect(await once(member("live", "logistics"), "select public.revoke_link(-1)")).toBe("stale");
    });

    it("the links' rows: logistics read their edition's sign-up link (never the hash); content and other editions none; the admins every one", async () => {
      const cols = "id, edition_id, scope, subject_id, created_by, created_at, expires_at, revoked_at";
      const seen = (who: string) => inTx(async (run) => (await run(who, `select scope from public.share_links order by scope`)).rows.map((r) => r.scope));
      expect(await seen(member("live", "logistics"))).toEqual(["kk_signup"]);
      expect(await seen(member("archived", "logistics"))).toEqual(["kk_signup"]);
      expect(await seen(member("live", "content"))).toEqual([]);
      expect(await seen(member("live", "admin"))).toEqual(["escort", "kk_signup", "schedule"]);
      expect(await seen(STRANGER)).toEqual([]);
      await inTx(async (run) => {
        const L = member("live", "logistics");
        expect((await run(L, `select ${cols} from public.share_links`)).rows.map((r) => Number(r.edition_id))).toEqual([ed.live]);
        expect(await code(run(L, "select token_hash from public.share_links"))).toBe("42501");
        expect(await code(run(L, "update public.share_links set revoked_at = now()"))).toBe("42501");
        expect(await code(run(L, "insert into public.share_links (edition_id, scope, token_hash, expires_at) values ($1, 'kk_signup', '\\x00', now())", [ed.live]))).toBe("42501");
      });
    });
  });

  describe("the review: after the purge, no window and no link — for anyone", () => {
    it("is purged and not archived: the purge revoked its sign-up link", async () => {
      expect((await db.query("select status, purged_at is not null as purged from public.editions where id = $1", [purged.ed])).rows).toEqual([{ status: "planning", purged: true }]);
      expect((await db.query("select count(*)::int as n from public.share_links where edition_id = $1 and revoked_at is null", [purged.ed])).rows[0].n).toBe(0);
    });

    it("the registration — the window, placing, unplacing, the sign-up link — `archived` for logistics, the edition's admin and a global admin", async () => {
      for (const who of [P("logistics"), P("admin"), ADMIN]) {
        expect(await once(who, "select public.kk_set_window($1, now() - interval '1 hour', now() + interval '400 days')", [purged.ed]), who).toBe("archived");
        expect(await once(who, "select public.issue_link($1, 'kk_signup')", [purged.ed]), who).toBe("archived");
        expect(await once(who, "select public.kk_place($1, $2)", [purged.group, purged.trainee]), who).toBe("archived");
        expect(await once(who, "select public.kk_unplace($1, $2)", [purged.ed, purged.trainee]), who).toBe("archived");
      }
      // content: never theirs — told so first
      expect(await once(P("content"), "select public.issue_link($1, 'kk_signup')", [purged.ed])).toBe("forbidden");
    });

    it("issue_link of every scope: `archived` for the edition's admin and a global admin — the escort's and the schedule's links too", async () => {
      for (const who of [P("admin"), ADMIN]) {
        expect(await once(who, "select public.issue_link($1, 'schedule')", [purged.ed]), who).toBe("archived");
        expect(await once(who, "select public.issue_link($1, 'escort', $2)", [purged.ed, purged.trainee]), who).toBe("archived");
      }
      expect(await once(P("logistics"), "select public.issue_link($1, 'schedule')", [purged.ed])).toBe("forbidden");
    });

    it("so the sign-up form stays shut: the revoked link opens nothing", async () => {
      await inTx(async (run) => {
        await run("owner", "set local role anon");
        expect(await code(run("owner", "select public.kk_form($1)", [purged.kkToken]))).toBe("link_invalid");
      });
    });
  });

  describe("the review: a logistics delete never undoes what only the admins write", () => {
    const L = () => member("live", "logistics");
    const A = () => member("live", "admin");
    const remove = (run: Run, who: string, trainee: number) => run(who, "delete from public.roster where id = $1 returning id", [trainee]);

    it("a memorial time's liaison: logistics delete nothing (the slot keeps its liaison); the edition's admin deletes", async () => {
      await inTx(async (run) => {
        await run("owner", "update public.lessons set escort_roster_id = $2 where id = $1", [fx.live.memorial, fx.live.t2]);
        expect((await remove(run, L(), fx.live.t2)).rowCount).toBe(0);
        expect((await run("owner", "select escort_roster_id from public.lessons where id = $1", [fx.live.memorial])).rows.map((r) => Number(r.escort_roster_id))).toEqual([fx.live.t2]);
        expect((await remove(run, A(), fx.live.t2)).rowCount).toBe(1);
        expect((await run("owner", "select escort_roster_id from public.lessons where id = $1", [fx.live.memorial])).rows).toEqual([{ escort_roster_id: null }]);
      });
    });

    it("a מכריכה לכריכה leader: logistics delete nothing (the group keeps its leader); the edition's admin deletes", async () => {
      await inTx(async (run) => {
        await run("owner", "insert into public.kk_leaders (group_id, kind, roster_id) values ($1, 'trainee', $2)", [fx.live.group, fx.live.t2]);
        expect((await remove(run, L(), fx.live.t2)).rowCount).toBe(0);
        expect((await run("owner", "select count(*)::int as n from public.kk_leaders where roster_id = $1", [fx.live.t2])).rows[0].n).toBe(1);
        expect((await remove(run, A(), fx.live.t2)).rowCount).toBe(1);
        expect((await run("owner", "select count(*)::int as n from public.kk_leaders where roster_id = $1", [fx.live.t2])).rows[0].n).toBe(0);
      });
    });

    it("anyone else's ties stay logistics' to take: an escort of a lesson, a sign-up — and a liaison of ANOTHER trainee is no tie", async () => {
      await inTx(async (run) => {
        await run("owner", "update public.lessons set escort_roster_id = $2 where id = $1", [fx.live.memorial, fx.live.t2]);
        // t1 escorts a lesson (not a memorial time) and is signed up for the week
        expect((await remove(run, L(), fx.live.t1)).rowCount).toBe(1);
      });
    });
  });

  describe("the review: a trainee's name never carries a phone or an e-mail", () => {
    const bad = ["חניך/ה לבדיקה 000-000-0071", "someone@example.org", "חניך/ה לבדיקה +972-00-000-0073"];

    it("insert and rename refused (contact_in_text) for every role that writes, a global admin and the owner too", async () => {
      for (const who of [...ROLES.map((r) => member("live", r)), ADMIN, "owner"]) {
        for (const name of bad) {
          expect(await once(who, "insert into public.roster (edition_id, full_name) values ($1, $2)", [ed.live, name]), `${who} · ${name}`).toBe("contact_in_text");
          expect(await once(who, "update public.roster set full_name = $2 where id = $1", [fx.live.t2, name]), `${who} · ${name}`).toBe("contact_in_text");
        }
      }
    });

    it("a name with a number that is no phone is a name", async () => {
      expect(await once(member("live", "content"), "insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה בן 18')", [ed.live])).toBe("ok");
      expect(await once(member("live", "logistics"), "update public.roster set full_name = 'חניך/ה לבדיקה 3' where id = $1", [fx.live.t2])).toBe("ok");
    });
  });

  describe("the catalog", () => {
    it("is v21 or later (v25 now); no new SECURITY DEFINER function for a browser; the two helpers in app, not executable by any API role, their search_path pinned", async () => {
      expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(25);
      const helpers = (await db.query(
        `select p.proname, p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as cfg,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app' and p.proname in ('require_escort_writer', 'require_kk_registrar') order by 1`,
      )).rows;
      expect(helpers).toEqual([
        { proname: "require_escort_writer", prosecdef: true, cfg: "search_path=\"\"", auth: false, anon: false },
        { proname: "require_kk_registrar", prosecdef: true, cfg: "search_path=\"\"", auth: false, anon: false },
      ]);
      // the review: the roster's guard — a trigger function in app, definer, its search_path pinned, no API role's to run
      expect((await db.query(
        `select p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as cfg, has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth,
                has_function_privilege('anon', p.oid, 'EXECUTE') as anon
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'roster_guard'`,
      )).rows).toEqual([{ prosecdef: true, cfg: "search_path=\"\"", auth: false, anon: false }]);
      expect((await db.query("select tgname, pg_get_triggerdef(oid) as d from pg_trigger where tgrelid = 'public.roster'::regclass and not tgisinternal")).rows).toEqual([
        { tgname: "roster_guard", d: "CREATE TRIGGER roster_guard BEFORE INSERT OR UPDATE ON public.roster FOR EACH ROW EXECUTE FUNCTION app.roster_guard()" },
      ]);
      // kk_locked_group: one signature (the boolean one dropped)
      expect((await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'kk_locked_group'")).rows)
        .toEqual([{ a: "p_group bigint, p_who text" }]);
    });
  });
});
