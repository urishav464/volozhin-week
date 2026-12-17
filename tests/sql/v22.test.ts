// Schema v22 — «צוות לוגיסטיקה» (DECISIONS «גרסה 22») — in the database, as the roles a browser gets:
//   * members.role takes `logistics_staff`; only a global admin adds one, makes someone one, or changes, deactivates or
//     deletes one — an edition's admin manages content and logistics rows alone (members_admin_write), as with an
//     admin's row: otherwise the edition's admins, who no longer decide, could name who does;
//   * decide_payments — a payment (and, v22–v24, the transport asked with it; since v25 the payment alone) —
//     a global admin anywhere, or a `logistics_staff` member of the lesson's own real edition that is not archived.
//     An edition's admin, a logistics trainee, content, another edition's staff: `forbidden`; an outsider `not_member`;
//   * everything else a `logistics` member may or may not do, a `logistics_staff` member may or may not do the same —
//     the same answer, operation by operation, in a live, a practice, an archived and an imported archive edition (the
//     rota, the drivers, «שולם», the transports' read, the heads' and the cohorts' phones, the roster, מכריכה לכריכה's
//     registration, the sign-up link, the book orders, «נשלח לדפוס», the escorts; and what neither does: the grid, the
//     sources, the reviews, the groups, the other links);
//   * every rule that names 'logistics' names 'logistics_staff' beside it — through app.is_logistics_role in the
//     definer functions, written out in the policies and the one invoker predicate (they run as the browser's role,
//     and the helper is no API role's to execute).
// Synthetic only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const KINDS = ["live", "practice", "archived", "archive"] as const;
type Kind = (typeof KINDS)[number];
const ROLES = ["content", "logistics", "logistics_staff", "admin"] as const;
type Role = (typeof ROLES)[number];
const member = (kind: Kind, role: Role) => `${role}.${kind}@example.org`;
const STRANGER = "stranger@example.org";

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
  /** A closed lesson whose payment and round trip wait for a decision. */
  pending: number;
  /** A closed lesson whose payment and transport were approved. */
  approved: number;
  memorial: number;
  t1: number;
  t2: number;
  group: number;
  cohort: number;
  rotaGroup: number;
  kkLink: number;
  scheduleLink: number;
}

describe("v22", () => {
  const dbName = `vw_v22_${process.pid}`;
  let db: pg.Client;
  const ed = {} as Record<Kind, number>;
  const fx = {} as Record<Kind, Fixture>;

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
  /** One read as `who` (rolled back): «ok:» and its rows, or the refusal. */
  const read = (who: string, sql: string, params: unknown[] = []) =>
    inTx(async (run) => {
      try {
        return `ok:${JSON.stringify((await run(who, sql, params)).rows)}`;
      } catch (e) {
        return code(Promise.reject(e));
      }
    });
  /** How many rows a write touched, as `who` (rolled back) — RLS filters an UPDATE or a DELETE silently. */
  const touched = (who: string, sql: string, params: unknown[] = []) => inTx(async (run) => `rows:${(await run(who, sql, params)).rowCount ?? 0}`).catch((e) => code(Promise.reject(e)));
  const id = async (sql: string, params: unknown[] = []) => Number(Object.values((await db.query(sql, params)).rows[0])[0]);
  const version = (lesson: number) => `(select version from public.lessons where id = ${Number(lesson)})`;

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
      const lesson = (start: number, amount: number, transport: string, approval: string) =>
        id("insert into public.lessons (edition_id, state, day, start_min, end_min, room_id, pay_amount, transport, approval) values ($1, 'closed', 1, $2, $2 + 90, $3, $4, $5, $6) returning id", [e, start, room, amount, transport, approval]);
      const pending = await lesson(510, 300, "round_trip", "pending");
      const approved = await lesson(600, 200, "one_way", "approved");
      for (const l of [pending, approved]) await db.query("insert into public.transport_details (lesson_id, pickup_address) values ($1, 'כתובת לדוגמה')", [l]);
      const memorial = await id("insert into public.lessons (edition_id, kind, day, start_min, end_min, room_id, title) values ($1, 'memorial', 0, 780, 795, $2, 'זמן זיכרון') returning id", [e, room]);
      const t1 = await id("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה 1') returning id", [e]);
      const t2 = await id("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה 2') returning id", [e]);
      const group = await id("insert into public.kk_groups (edition_id, title, place, capacity) values ($1, 'ספר לבדיקה', 'מקום לבדיקה', 5) returning id", [e]);
      await db.query("insert into public.kk_signups (edition_id, group_id, roster_id, via) values ($1, $2, $3, 'staff')", [e, group, t1]);
      const cohort = await id("insert into public.rota_cohorts (edition_id, letter, name) values ($1, 'א', 'מכינה לבדיקה') returning id", [e]);
      const duty = await id("insert into public.rota_duties (edition_id, name) values ($1, 'מטבח לבדיקה') returning id", [e]);
      await db.query("insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3)", [e, cohort, duty]);
      const rotaGroup = await id("insert into public.rota_groups (edition_id, cohort_id, number, size) values ($1, $2, 1, 8) returning id", [e, cohort]);
      const link = (scope: string, token: string) =>
        id("insert into public.share_links (edition_id, scope, token_hash, expires_at) values ($1, $2, extensions.digest($3, 'sha256'), now() + interval '10 days') returning id", [e, scope, `${token}-${kind}`]);
      fx[kind] = {
        room, pending, approved, memorial, t1, t2, group, cohort, rotaGroup,
        kkLink: await link("kk_signup", "a-kk-token-for-the-test"),
        scheduleLink: await link("schedule", "a-schedule-token-for-the-test"),
      };
    }
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  describe("decide_payments: a global admin, or «צוות לוגיסטיקה» of the lesson's own real, live edition", () => {
    const decide = (who: string, kind: Kind, decision = "approved", lesson = fx[kind].pending) =>
      once(who, `select public.decide_payments(array[$1::bigint], array[${version(lesson)}], $2, 'הערה לדוגמה')`, [lesson, decision]);

    it("logistics_staff of a live real edition approves and rejects; a practice week, an archived edition, an archive: forbidden", async () => {
      for (const kind of KINDS) {
        for (const decision of ["approved", "rejected"]) {
          expect(await decide(member(kind, "logistics_staff"), kind, decision), `${kind} · ${decision}`).toBe(kind === "live" ? "ok" : "forbidden");
        }
      }
    });

    it("an edition's admin, a logistics trainee and content: forbidden everywhere — their own edition's live week too", async () => {
      for (const kind of KINDS) {
        for (const role of ["admin", "logistics", "content"] as const) {
          expect(await decide(member(kind, role), kind), `${role} · ${kind}`).toBe("forbidden");
          expect(await decide(member(kind, role), kind, "rejected"), `${role} · ${kind} · rejected`).toBe("forbidden");
        }
      }
    });

    it("a global admin, anywhere", async () => {
      for (const kind of KINDS) expect(await decide(ADMIN, kind), kind).toBe("ok");
    });

    it("another edition's «צוות לוגיסטיקה»: forbidden at the lesson; an outsider: not_member", async () => {
      for (const kind of ["practice", "archived", "archive"] as const) expect(await decide(member(kind, "logistics_staff"), "live"), kind).toBe("forbidden");
      expect(await decide(STRANGER, "live")).toBe("not_member");
    });

    it("the answer is the lessons': a member asks — nothing is nothing, a bad word is bad_value, a lesson not theirs to decide is forbidden (the review: no gate on a row of another edition)", async () => {
      for (const role of ["content", "logistics", "admin", "logistics_staff"] as const) {
        const who = member("live", role);
        expect(await once(who, "select public.decide_payments('{}', '{}', 'approved')"), role).toBe("ok"); // nothing to decide
        expect(await decide(who, "live", "maybe"), role).toBe("bad_value"); // the word, before any lesson
        expect(await once(who, "select public.decide_payments(array[$1::bigint], array[0], 'approved')", [fx.live.pending]), role).toBe(role === "logistics_staff" ? "stale" : "forbidden");
        expect(await once(who, "select public.decide_payments(array[-1::bigint], array[1], 'approved')"), role).toBe("stale"); // a lesson that is not there
      }
      const S = member("live", "logistics_staff");
      expect(await decide(S, "live", "approved", fx.live.approved)).toBe("stale"); // decided already
      expect(await once(STRANGER, "select public.decide_payments('{}', '{}', 'approved')")).toBe("not_member");
    });

    it("the decision is written as theirs: approved_by their member row, the note, a new version — the transport as it was (v25: no approval of its own)", async () => {
      await inTx(async (run) => {
        const S = member("live", "logistics_staff");
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [fx.live.pending])).rows[0].version);
        await run(S, "select public.decide_payments(array[$1::bigint], array[$2::integer], 'approved', '  אושר (נתון לדוגמה)  ')", [fx.live.pending, before]);
        const me = Number((await run("owner", "select id from public.members where email = $1", [S])).rows[0].id);
        const after = (await run("owner", "select approval, approval_note, approved_by, updated_by, version, transport from public.lessons where id = $1", [fx.live.pending])).rows[0];
        expect({ ...after, approved_by: Number(after.approved_by), updated_by: Number(after.updated_by) }).toEqual({
          approval: "approved", approval_note: "אושר (נתון לדוגמה)", approved_by: me, updated_by: me, version: before + 1, transport: "round_trip",
        });
      });
    });

    it("the review: a staff row is per edition — an all-editions «צוות לוגיסטיקה» row decides nowhere; the edition's own row decides there, whatever all-editions row the person has", async () => {
      const ALL = "staff.everywhere@example.org";
      const MIXED = "mixed.staff@example.org";
      await inTx(async (run) => {
        await run("owner", "insert into public.members (email, display_name, role, edition_id) values ($1, $1, 'logistics_staff', null)", [ALL]);
        // the mixed person: an all-editions content row (app.my_role picks it first) and the live edition's staff row
        await run("owner", "insert into public.members (email, display_name, role, edition_id) values ($1, $1, 'content', null), ($1, $1, 'logistics_staff', $2)", [MIXED, ed.live]);
        const decideIn = (who: string, kind: Kind) =>
          code(run(who, `select public.decide_payments(array[$1::bigint], array[${version(fx[kind].pending)}], 'approved')`, [fx[kind].pending]));
        // an all-editions staff row: no edition's own — refused in the live week as anywhere (it read app.my_role before)
        for (const kind of KINDS) expect(await decideIn(ALL, kind), `all-editions · ${kind}`).toBe("forbidden");
        // the mixed person: their live row decides there (approved_by that row); nowhere else
        for (const kind of ["practice", "archived", "archive"] as const) expect(await decideIn(MIXED, kind), `mixed · ${kind}`).toBe("forbidden");
        expect(await decideIn(MIXED, "live")).toBe("ok");
        const row = Number((await run("owner", "select id from public.members where email = $1 and edition_id = $2", [MIXED, ed.live])).rows[0].id);
        expect((await run("owner", "select approval, approved_by from public.lessons where id = $1", [fx.live.pending])).rows.map((r) => [r.approval, Number(r.approved_by)])).toEqual([["approved", row]]);
        // staff of another edition in the live one, after the decision: still forbidden — who, before the version
        expect(await decideIn(member("practice", "logistics_staff"), "live")).toBe("forbidden");
      });
      await inTx(async (run) => {
        // and before it: staff of B are refused in A
        expect(await code(run(member("practice", "logistics_staff"), `select public.decide_payments(array[$1::bigint], array[${version(fx.live.pending)}], 'approved')`, [fx.live.pending]))).toBe("forbidden");
      });
    });

    it("a deactivated «צוות לוגיסטיקה» member decides nothing", async () => {
      await inTx(async (run) => {
        await run("owner", "update public.members set active = false where email = $1", [member("live", "logistics_staff")]);
        expect(await code(run(member("live", "logistics_staff"), `select public.decide_payments(array[$1::bigint], array[${version(fx.live.pending)}], 'approved')`, [fx.live.pending]))).toBe("not_member");
      });
    });
  });

  describe("everything else: «צוות לוגיסטיקה» answers exactly as logistics does, in every kind of edition", () => {
    /** Each operation by its name: what it runs for an edition's kind, and how its outcome is read. */
    type Op = { how: "once" | "read" | "touched"; sql: (kind: Kind) => [string, unknown[]] };
    const OPS: Record<string, Op> = {
      "set_paid": { how: "once", sql: (k) => ["select public.set_paid($1, true)", [fx[k].approved]] },
      // v25: arranging takes a driver and a time; a transport is arranged whatever its payment's approval
      "set_transport_driver": { how: "once", sql: (k) => ["select public.set_transport_driver($1, '{\"driver_name\": \"נהג/ת לדוגמה\", \"pickup_min\": 435, \"arranged\": true}')", [fx[k].approved]] },
      "set_transport_driver beside a payment waiting": { how: "once", sql: (k) => ["select public.set_transport_driver($1, '{\"driver_name\": \"נהג/ת לדוגמה\", \"pickup_min\": 435, \"arranged\": true}')", [fx[k].pending]] },
      "a transport cancelled": { how: "once", sql: (k) => ["select public.set_transport_driver($1, '{\"cancel\": true}')", [fx[k].pending]] },
      "set_transport_request": { how: "once", sql: (k) => ["select public.set_transport_request($1, '{\"pickup_min\": 435}')", [fx[k].pending]] },
      "get_transport_details": { how: "read", sql: (k) => ["select public.get_transport_details($1) ->> 'pickup_address' as a", [fx[k].pending]] },
      "get_transports_for": { how: "read", sql: (k) => ["select jsonb_array_length(public.get_transports_for($1)) as n", [ed[k]]] },
      "transport_details' rows": { how: "read", sql: () => ["select count(*)::int as n from public.transport_details", []] },
      "may_see_transport": { how: "read", sql: (k) => ["select app.may_see_transport($1) as p, app.may_see_transport($2) as a", [fx[k].pending, fx[k].approved]] },
      "a duty added": { how: "once", sql: (k) => ["insert into public.rota_duties (edition_id, name) values ($1, 'ניקיון לבדיקה')", [ed[k]]] },
      "a cohort renamed": { how: "touched", sql: (k) => ["update public.rota_cohorts set name = 'מכינה אחרת לבדיקה' where id = $1", [fx[k].cohort]] },
      "a group deleted": { how: "touched", sql: (k) => ["delete from public.rota_groups where id = $1", [fx[k].rotaGroup]] },
      "may_write_rota": { how: "read", sql: (k) => ["select app.may_write_rota($1) as w", [ed[k]]] },
      "set_rota_shifts": { how: "once", sql: (k) => ["select public.set_rota_shifts($1, '{\"cuts\": [870, 1350], \"labels\": [\"בוקר\", \"צהריים\", \"לילה\"]}')", [ed[k]]] },
      "rota_split_cohort": { how: "once", sql: (k) => ["select public.rota_split_cohort($1, $2, array[4, 4])", [ed[k], fx[k].cohort]] },
      "a head's phone set": { how: "once", sql: (k) => ["select public.set_rota_contact('group', $1, '555 0100 11')", [fx[k].rotaGroup]] },
      "a cohort's phone set": { how: "once", sql: (k) => ["select public.set_rota_contact('cohort', $1, '555 0100 12')", [fx[k].cohort]] },
      "the heads' and cohorts' phones read": { how: "read", sql: (k) => ["select app.may_see_rota_contacts($1) as g, app.may_see_cohort_contacts($2) as c", [fx[k].rotaGroup, fx[k].cohort]] },
      "get_rota_contacts": { how: "read", sql: (k) => ["select jsonb_typeof(public.get_rota_contacts($1)) as t", [ed[k]]] },
      "a trainee added": { how: "once", sql: (k) => ["insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה חדש/ה לבדיקה')", [ed[k]]] },
      "a trainee renamed": { how: "touched", sql: (k) => ["update public.roster set full_name = 'שם אחר לבדיקה' where id = $1", [fx[k].t2]] },
      "a trainee deleted": { how: "touched", sql: (k) => ["delete from public.roster where id = $1", [fx[k].t2]] },
      "kk_set_window": { how: "once", sql: (k) => ["select public.kk_set_window($1, now() - interval '1 day', now() + interval '3 days')", [ed[k]]] },
      "kk_place": { how: "once", sql: (k) => ["select public.kk_place($1, $2)", [fx[k].group, fx[k].t2]] },
      "kk_unplace": { how: "once", sql: (k) => ["select public.kk_unplace($1, $2)", [ed[k], fx[k].t1]] },
      "issue_link kk_signup": { how: "once", sql: (k) => ["select public.issue_link($1, 'kk_signup')", [ed[k]]] },
      "revoke_link kk_signup": { how: "once", sql: (k) => ["select public.revoke_link($1)", [fx[k].kkLink]] },
      "the links' rows": { how: "read", sql: () => ["select scope from public.share_links order by scope", []] },
      "set_book_order": { how: "once", sql: (k) => ["select public.set_book_order($1, 3, true)", [fx[k].group]] },
      "set_reader_sent": { how: "once", sql: (k) => ["select public.set_reader_sent($1, true)", [ed[k]]] },
      "set_escort": { how: "once", sql: (k) => [`select public.set_escort($1, ${version(fx[k].approved)}, $2, false, 'הערה למלווה')`, [fx[k].approved, fx[k].t2]] },
      // what neither may do
      "set_payment (the grid's editors)": { how: "once", sql: (k) => [`select public.set_payment($1, ${version(fx[k].pending)}, 100)`, [fx[k].pending]] },
      "a memorial slot's liaison": { how: "once", sql: (k) => [`select public.set_escort($1, ${version(fx[k].memorial)}, $2, false)`, [fx[k].memorial, fx[k].t2]] },
      "issue_link schedule": { how: "once", sql: (k) => ["select public.issue_link($1, 'schedule')", [ed[k]]] },
      "revoke_link schedule": { how: "once", sql: (k) => ["select public.revoke_link($1)", [fx[k].scheduleLink]] },
      "kk_add_group": { how: "once", sql: (k) => ["select public.kk_add_group($1, '{\"title\": \"ספר אחר\"}')", [ed[k]]] },
      "a source uploaded": { how: "read", sql: (k) => ["select app.may_upload_source($1) as u", [`${ed[k]}/${fx[k].approved}/00000000-0000-4000-8000-000000000000-a.pdf`]] },
      "save_lesson_review": { how: "once", sql: (k) => ["select public.save_lesson_review($1, 0, 'טוב', null, 'yes', false, 5)", [fx[k].approved]] },
      "load_reviews": { how: "read", sql: (k) => ["select public.load_reviews($1)", [ed[k]]] },
      "edition_returning": { how: "read", sql: (k) => ["select public.edition_returning($1)", [ed[k]]] },
      "lesson_reviews' rows": { how: "read", sql: () => ["select count(*)::int as n from public.lesson_reviews", []] },
      "set_confirm_template": { how: "once", sql: (k) => ["select public.set_confirm_template($1, 'נוסח לדוגמה')", [ed[k]]] },
      // v26: the day owners' set_day_owners is dropped; the edition admins' grid rules (stale_days among them) stand in
      "set_grid_rules": { how: "once", sql: (k) => ["select public.set_grid_rules($1, null, null, 7)", [ed[k]]] },
    };
    const outcome = (who: string, op: Op, kind: Kind) => {
      const [sql, params] = op.sql(kind);
      return op.how === "once" ? once(who, sql, params) : op.how === "read" ? read(who, sql, params) : touched(who, sql, params);
    };

    it("operation by operation, kind by kind: the same answer", async () => {
      const differ: string[] = [];
      for (const kind of KINDS) {
        for (const [name, op] of Object.entries(OPS)) {
          const [l, s] = [await outcome(member(kind, "logistics"), op, kind), await outcome(member(kind, "logistics_staff"), op, kind)];
          if (l !== s) differ.push(`${name} · ${kind}: logistics ${l}, logistics_staff ${s}`);
        }
      }
      expect(differ).toEqual([]);
    });

    it("and in a live edition, what logistics does «צוות לוגיסטיקה» does — never a no on both sides", async () => {
      const S = member("live", "logistics_staff");
      const ok = ["set_paid", "set_transport_driver", "set_transport_driver beside a payment waiting", "a transport cancelled", "a duty added", "a head's phone set", "a cohort's phone set", "a trainee added", "kk_set_window", "kk_place", "kk_unplace",
        "issue_link kk_signup", "revoke_link kk_signup", "set_book_order", "set_reader_sent", "set_escort"];
      for (const name of ok) expect(await outcome(S, OPS[name], "live"), name).toBe("ok");
      expect(await outcome(S, OPS["a cohort renamed"], "live")).toBe("rows:1");
      expect(await outcome(S, OPS["a trainee renamed"], "live")).toBe("rows:1");
      expect(await outcome(S, OPS["a trainee deleted"], "live")).toBe("rows:1");
      expect(await outcome(S, OPS["get_transports_for"], "live")).toBe('ok:[{"n":2}]'); // the one that waits and the approved one
      expect(await outcome(S, OPS["get_transport_details"], "live")).toBe('ok:[{"a":"כתובת לדוגמה"}]');
      expect(await outcome(S, OPS["may_see_transport"], "live")).toBe('ok:[{"p":true,"a":true}]');
      expect(await outcome(S, OPS["the heads' and cohorts' phones read"], "live")).toBe('ok:[{"g":true,"c":true}]');
      expect(await outcome(S, OPS["may_write_rota"], "live")).toBe('ok:[{"w":true}]');
      expect(await outcome(S, OPS["the links' rows"], "live")).toBe('ok:[{"scope":"kk_signup"}]');
      // and what logistics never does, neither does «צוות לוגיסטיקה»
      for (const name of ["set_payment (the grid's editors)", "a memorial slot's liaison", "issue_link schedule", "revoke_link schedule", "kk_add_group", "save_lesson_review", "edition_returning", "set_confirm_template", "set_grid_rules", "set_transport_request", "set_rota_shifts"]) {
        expect(await outcome(S, OPS[name], "live"), name).toBe("forbidden");
      }
      expect(await outcome(S, OPS["a source uploaded"], "live")).toBe('ok:[{"u":false}]');
      expect(await outcome(S, OPS["lesson_reviews' rows"], "live")).toBe('ok:[{"n":0}]');
    });

    it("whoami and team() say the role as it is", async () => {
      const S = member("live", "logistics_staff");
      expect(await read(S, "select public.whoami() -> 'memberships' -> 0 ->> 'role' as r")).toBe('ok:[{"r":"logistics_staff"}]');
      const team = await inTx(async (run) => (await run(member("live", "content"), "select display_name, role from public.team($1) order by display_name", [ed.live])).rows);
      expect(team).toContainEqual({ display_name: S, role: "logistics_staff" });
    });
  });

  describe("members: «צוות לוגיסטיקה» is a global admin's to name — an edition's admin manages content and logistics alone", () => {
    const A = () => member("live", "admin");
    const S = () => member("live", "logistics_staff");
    const L = () => member("live", "logistics");

    it("the role is one of the four; anything else is refused by the check", async () => {
      expect(await once("owner", "insert into public.members (email, role, edition_id) values ('new.staff@example.org', 'logistics_staff', $1)", [ed.live])).toBe("ok");
      expect(await once("owner", "insert into public.members (email, role, edition_id) values ('new.other@example.org', 'staff', $1)", [ed.live])).toBe("23514");
    });

    it("an edition's admin: adds content and logistics — never «צוות לוגיסטיקה»", async () => {
      expect(await once(A(), "insert into public.members (email, display_name, role, edition_id) values ('new.l@example.org', 'חדש/ה', 'logistics', $1)", [ed.live])).toBe("ok");
      expect(await once(A(), "insert into public.members (email, display_name, role, edition_id) values ('new.s@example.org', 'חדש/ה', 'logistics_staff', $1)", [ed.live])).toBe("42501");
    });

    it("an edition's admin: makes no one «צוות לוגיסטיקה», and changes, deactivates or deletes no «צוות לוגיסטיקה» row", async () => {
      expect(await touched(A(), "update public.members set role = 'logistics_staff' where email = $1", [L()])).toBe("42501");
      expect(await touched(A(), "update public.members set display_name = 'שם אחר' where email = $1", [S()])).toBe("rows:0");
      expect(await touched(A(), "update public.members set active = false where email = $1", [S()])).toBe("rows:0");
      expect(await touched(A(), "update public.members set role = 'logistics' where email = $1", [S()])).toBe("rows:0");
      expect(await touched(A(), "delete from public.members where email = $1", [S()])).toBe("rows:0");
      // a logistics row stays theirs
      expect(await touched(A(), "update public.members set display_name = 'שם אחר' where email = $1", [L()])).toBe("rows:1");
      // and they still see the row (the team's list)
      expect(await read(A(), "select role from public.members where email = $1", [S()])).toBe('ok:[{"role":"logistics_staff"}]');
    });

    it("a global admin: adds one, makes someone one, and back", async () => {
      expect(await once(ADMIN, "insert into public.members (email, display_name, role, edition_id) values ('new.s@example.org', 'חדש/ה', 'logistics_staff', $1)", [ed.live])).toBe("ok");
      expect(await touched(ADMIN, "update public.members set role = 'logistics_staff' where email = $1", [L()])).toBe("rows:1");
      expect(await touched(ADMIN, "update public.members set role = 'logistics', active = false where email = $1", [S()])).toBe("rows:1");
    });

    it("«צוות לוגיסטיקה» manages nobody", async () => {
      expect(await once(S(), "insert into public.members (email, display_name, role, edition_id) values ('new.c@example.org', 'חדש/ה', 'content', $1)", [ed.live])).toBe("42501");
      expect(await touched(S(), "update public.members set display_name = 'שם אחר' where email = $1", [L()])).toBe("rows:0");
    });
  });

  describe("the catalog", () => {
    it("is v22 or later (v26 now); app.is_logistics_role pinned, immutable, no API role's to run; members' role check has the four", async () => {
      expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(27);
      expect((await db.query(
        `select p.prosecdef, p.provolatile, coalesce(array_to_string(p.proconfig, ','), '') as cfg,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth, has_function_privilege('anon', p.oid, 'EXECUTE') as anon,
                pg_get_function_identity_arguments(p.oid) as args
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'is_logistics_role'`,
      )).rows).toEqual([{ prosecdef: false, provolatile: "i", cfg: "search_path=\"\"", auth: false, anon: false, args: "p_role text" }]);
      const yes = (await db.query("select r, app.is_logistics_role(r) as y from unnest(array['admin', 'content', 'logistics', 'logistics_staff', null]) as r")).rows;
      expect(yes).toEqual([
        { r: "admin", y: false }, { r: "content", y: false }, { r: "logistics", y: true }, { r: "logistics_staff", y: true }, { r: null, y: false },
      ]);
      expect((await db.query("select pg_get_constraintdef(oid) as c from pg_constraint where conrelid = 'public.members'::regclass and conname = 'members_role_check'")).rows).toEqual([
        { c: "CHECK ((role = ANY (ARRAY['admin'::text, 'content'::text, 'logistics'::text, 'logistics_staff'::text])))" },
      ]);
    });

    it("every function body and policy that names 'logistics' names 'logistics_staff' as often — none treats the two apart", async () => {
      const lonely = (await db.query(String.raw`
        with src as (
          select 'fn ' || n.nspname || '.' || p.proname as what, p.prosrc as body
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app')
          union all
          select 'pol ' || schemaname || '.' || tablename || '.' || policyname, coalesce(qual, '') || ' ' || coalesce(with_check, '')
            from pg_policies where schemaname in ('public', 'storage'))
        select what,
               (select count(*) from regexp_matches(body, '''logistics''', 'g'))::int as l,
               (select count(*) from regexp_matches(body, '''logistics_staff''', 'g'))::int as s
          from src
         where body ~ '''logistics'''
         order by 1`)).rows.filter((r) => r.l > r.s);
      expect(lonely).toEqual([]);
    });
  });
});
