// Schema v25 — the transports are logistics' own, and the approval is the payment's alone (DECISIONS «גרסה 25»), in the
// database, as the roles a browser gets. Synthetic only.
//   * a transport's state, with no approval step: none · «התבקשה» (a kind, not arranged) · «סודרה» (lessons.
//     transport_arranged — a driver and a time set by logistics);
//   * who does what — the matrix: request, change, withdraw (set_transport_request: the handler or an edition admin,
//     while it is not arranged), arrange, un-arrange, cancel (set_transport_driver: logistics of the edition, both roles,
//     or a global admin — never an edition admin), read the details (get_transport_details), the list
//     (get_transports_for) and decide a payment (decide_payments, v22's rule) — × the handler, another content member,
//     an edition admin, logistics, «צוות לוגיסטיקה», another edition's logistics, an archived edition's logistics, an
//     inactive member, a global admin and anon; every rule both ways;
//   * once arranged, the request side is refused (`transport_arranged`) — the handler, the edition's admin, the
//     reopen — until logistics un-arranges it;
//   * the payment alone: set_payment(lesson, version, amount) — 'pending' only with an amount; a transport's change
//     never touches the approval; decide_payments decides payments only;
//   * logistics read a transport from the moment it is asked, whatever the payment's approval;
//   * the catalog: set_payment's old signature and set_transport_details are gone, transport_details.arranged too.
// (The migration from v24 is tests/sql/upgrade.test.ts; the engine's twin is tests/parity, scenariosV25.)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import { SCHEMA, dropDatabase, freshDatabase, google } from "./db";

const ADMIN = "admin@example.org"; // every edition
const ED_ADMIN = "edition.admin@example.org";
const H = "handler@example.org"; // content; handles the speakers of the live lessons below
const C = "content@example.org"; // content — another trainee
const L = "logistics@example.org";
const S = "staff@example.org"; // «צוות לוגיסטיקה»
const INACTIVE = "inactive@example.org"; // logistics of the live edition, deactivated
const O_L = "other.logistics@example.org"; // logistics of another live, real edition
const O_C = "other.content@example.org";
const P_L = "practice.logistics@example.org"; // a practice week
const P_H = "practice.content@example.org";
const OLD_L = "old.logistics@example.org"; // last year's edition, archived
const OLD_H = "old.content@example.org";
// Synthetic: no scanner takes these for a real address, name or phone.
const ADDRESS = "כתובת איסוף לדוגמה";
const DRIVER = "נהג/ת לדוגמה";
const PHONE = "555 0100 25";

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

const json = (v: unknown) => JSON.stringify(v);

describe("v25 — the transports are logistics' own; the approval is the payment's", () => {
  const dbName = `vw_v25_${process.pid}`;
  let db: pg.Client;
  let ed: number;
  const edition: Record<string, number> = {};
  const lesson: Record<string, number> = {};

  /** One transaction, always rolled back: each statement as the owner, anon or a Google member, under its own savepoint. */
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

  let speakers = 0;
  const speaker = async () =>
    Number(await owner("insert into public.speakers (name, gender, vetted) values ($1, 'f', 'approved') returning id", [`מרצה לדוגמה ${++speakers}`]));
  /** `email` places a new speaker and closes the lesson (the handler); then, as the owner, what the lesson asks. */
  async function closedLesson(
    email: string, e: number, day: number, start: number,
    ask: { transport?: "one_way" | "round_trip"; amount?: number; approval?: string; pickup?: boolean } = {},
  ): Promise<number> {
    const p = Number(await commitAs(email, "select (public.propose($1, $2, null, $3, $4, $5, null) ->> 'pitch_id')::bigint", [e, await speaker(), day, start, start + 90]));
    await commitAs(email, "select public.close_lesson($1)", [p]);
    const id = Number(await owner("select lesson_id from public.pitches where id = $1", [p]));
    await db.query("update public.lessons set transport = $2, pay_amount = $3, approval = $4 where id = $1", [
      id, ask.transport ?? "none", ask.amount ?? null, ask.approval ?? (ask.amount != null ? "pending" : "none"),
    ]);
    if (ask.pickup) await db.query("insert into public.transport_details (lesson_id, pickup_address, pickup_time, pickup_min) values ($1, $2, '07:15', 435)", [id, ADDRESS]);
    return id;
  }

  beforeAll(async () => {
    db = await freshDatabase(dbName, "new");
    await db.query(SCHEMA);
    await db.query(SCHEMA);
    await db.query("select app.add_admin($1)", [ADMIN]);
    ed = Number(await commitAs(ADMIN, "select public.start_edition('תשפ\"ז', '2027-02-14', 510)"));
    for (const [key, label, kind] of [["other", "מחזור אחר", "real"], ["practice", "תרגול", "practice"], ["old", "שנה קודמת", "real"]] as const) {
      const id = Number(await owner("insert into public.editions (label, kind) values ($1, $2) returning id", [label, kind]));
      edition[key] = id;
      await db.query("insert into public.rooms (edition_id, name, is_default) values ($1, 'בית מדרש', true)", [id]);
      await db.query("insert into public.grid_rows (edition_id, start_min, end_min, kind, label, days) select $1, start_min, end_min, kind, label, days from public.grid_template", [id]);
    }
    for (const [email, role, e, active] of [
      [ED_ADMIN, "admin", ed, true], [H, "content", ed, true], [C, "content", ed, true], [L, "logistics", ed, true], [S, "logistics_staff", ed, true],
      [INACTIVE, "logistics", ed, false],
      [O_L, "logistics", edition.other, true], [O_C, "content", edition.other, true],
      [P_L, "logistics", edition.practice, true], [P_H, "content", edition.practice, true],
      [OLD_L, "logistics", edition.old, true], [OLD_H, "content", edition.old, true],
    ] as const) {
      await db.query("insert into public.members (email, display_name, role, edition_id, active) values ($1, $1, $2, $3, $4)", [email, role, e, active]);
    }
    // the live edition: H's lessons — nothing asked; a transport asked (with its pickup); a payment waiting; a payment
    // rejected beside a transport; and another trainee's lesson, for the list
    lesson.none = await closedLesson(H, ed, 1, 510);
    lesson.req = await closedLesson(H, ed, 1, 600, { transport: "round_trip", pickup: true });
    lesson.pay = await closedLesson(H, ed, 2, 510, { amount: 300 });
    lesson.payReq = await closedLesson(H, ed, 2, 600, { transport: "one_way", amount: 450, approval: "rejected", pickup: true });
    // another live edition, a practice week, last year's (archived after its lessons are made)
    lesson.other = await closedLesson(O_C, edition.other, 1, 510, { transport: "round_trip", pickup: true });
    lesson.practice = await closedLesson(P_H, edition.practice, 1, 510, { transport: "round_trip", pickup: true });
    lesson.practiceNone = await closedLesson(P_H, edition.practice, 1, 600);
    lesson.old = await closedLesson(OLD_H, edition.old, 1, 510, { transport: "round_trip", pickup: true });
    lesson.oldNone = await closedLesson(OLD_H, edition.old, 1, 600);
    lesson.oldPay = await closedLesson(OLD_H, edition.old, 2, 510, { amount: 200 });
    await db.query("update public.editions set status = 'archived' where id = $1", [edition.old]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  /** As the owner inside the transaction: the transport arranged by logistics (a driver and a time). */
  const arrangeByHand = async (run: Run, id: number) => {
    await run("owner", "update public.lessons set transport_arranged = true where id = $1", [id]);
    await run("owner", "update public.transport_details set driver_name = $2, driver_phone = $3 where lesson_id = $1", [id, DRIVER, PHONE]);
  };
  const version = (id: number) => `(select version from public.lessons where id = ${Number(id)})`;
  const state = async (run: Run, id: number) =>
    (await run("owner", "select l.transport, l.transport_arranged as arranged, l.approval, t.driver_name, t.driver_phone, t.pickup_time, t.pickup_min, t.pickup_address from public.lessons l left join public.transport_details t on t.lesson_id = l.id where l.id = $1", [id])).rows[0];

  // ------------------------------------------------------------------ the matrix

  type Action = "request" | "change" | "withdraw" | "arrange" | "unarrange" | "cancel" | "read" | "list" | "decide";
  /** What each action runs, on which lesson, after what (as the owner, in the same rolled-back transaction). */
  const ACTIONS: Record<Action, (lessonOf: (k: "none" | "req" | "pay") => number, editionId: number) => { setup?: (run: Run) => Promise<void>; sql: string; params: unknown[]; read?: boolean }> = {
    request: (l) => ({ sql: "select public.set_transport_request($1, $2::jsonb)", params: [l("none"), json({ transport: "round_trip", pickup_address: ADDRESS, pickup_time: "07:30", pickup_min: 450 })] }),
    change: (l) => ({ sql: "select public.set_transport_request($1, $2::jsonb)", params: [l("req"), json({ transport: "one_way", pickup_min: 420, pickup_time: "07:00" })] }),
    withdraw: (l) => ({ sql: "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", params: [l("req")] }),
    arrange: (l) => ({ sql: "select public.set_transport_driver($1, $2::jsonb)", params: [l("req"), json({ driver_name: DRIVER, driver_phone: PHONE, pickup_time: "07:10", pickup_min: 430, arranged: true })] }),
    unarrange: (l) => ({ setup: (run) => arrangeByHand(run, l("req")), sql: "select public.set_transport_driver($1, '{\"arranged\": false}'::jsonb)", params: [l("req")] }),
    cancel: (l) => ({ sql: "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", params: [l("req")] }),
    read: (l) => ({ sql: "select public.get_transport_details($1) ->> 'pickup_address' as a", params: [l("req")], read: true }),
    list: (_l, e) => ({ sql: "select jsonb_array_length(public.get_transports_for($1)) as n", params: [e], read: true }),
    decide: (l) => ({ sql: `select public.decide_payments(array[$1::bigint], array[${version(l("pay"))}], 'approved')`, params: [l("pay")] }),
  };
  const outcome = (who: string, action: Action, where: "live" | "old" = "live") =>
    inTx(async (run) => {
      const lessonOf = (k: "none" | "req" | "pay") => (where === "old" ? { none: lesson.oldNone, req: lesson.old, pay: lesson.oldPay } : { none: lesson.none, req: lesson.req, pay: lesson.pay })[k];
      const a = ACTIONS[action](lessonOf, where === "old" ? edition.old : ed);
      try {
        if (a.setup) await a.setup(run);
      } catch (e) {
        return `setup:${await code(Promise.reject(e))}`;
      }
      try {
        const r = await run(who, a.sql, a.params);
        if (!a.read) return "ok";
        const v = Object.values(r.rows[0] ?? {})[0];
        return action === "list" ? `n=${v}` : v == null ? "hidden" : "seen";
      } catch (e) {
        return code(Promise.reject(e));
      }
    });

  const COLUMNS: Action[] = ["request", "change", "withdraw", "arrange", "unarrange", "cancel", "read", "list", "decide"];
  // the live edition's transports a caller lists: lesson.req and lesson.payReq (both H's)
  const MATRIX: Record<string, string[]> = {
    // request    change         withdraw       arrange        unarrange      cancel         read      list   decide
    [H]: ["ok", "ok", "ok", "forbidden", "forbidden", "forbidden", "seen", "n=2", "forbidden"],
    [C]: ["not_handler", "not_handler", "not_handler", "forbidden", "forbidden", "forbidden", "hidden", "n=0", "forbidden"],
    [ED_ADMIN]: ["ok", "ok", "ok", "forbidden", "forbidden", "forbidden", "seen", "n=2", "forbidden"],
    [L]: ["forbidden", "forbidden", "forbidden", "ok", "ok", "ok", "seen", "n=2", "forbidden"],
    [S]: ["forbidden", "forbidden", "forbidden", "ok", "ok", "ok", "seen", "n=2", "ok"],
    [O_L]: ["not_member", "not_member", "not_member", "not_member", "not_member", "not_member", "hidden", "n=0", "forbidden"],
    [INACTIVE]: ["not_member", "not_member", "not_member", "not_member", "not_member", "not_member", "hidden", "n=0", "not_member"],
    [ADMIN]: ["ok", "ok", "ok", "ok", "ok", "ok", "seen", "n=2", "ok"],
    anon: ["42501", "42501", "42501", "42501", "42501", "42501", "42501", "42501", "42501"],
  };

  it("the matrix in a live, real edition: each action × each caller, as the rules say", async () => {
    const got: Record<string, string[]> = {};
    for (const who of Object.keys(MATRIX)) {
      got[who] = [];
      for (const a of COLUMNS) got[who].push(await outcome(who, a));
    }
    expect(got).toEqual(MATRIX);
  });

  it("an archived edition's logistics, on its own lessons: the request side forbidden (an editor's), arranging `archived`, nothing read; its handler `archived`", async () => {
    const got: string[] = [];
    for (const a of COLUMNS) got.push(await outcome(OLD_L, a, "old"));
    expect(got).toEqual(["forbidden", "forbidden", "forbidden", "archived", "archived", "archived", "hidden", "n=0", "forbidden"]);
    expect(await outcome(OLD_H, "request", "old")).toBe("archived");
    // the global admin still arranges there (the rule of app.may_see_transport: a global admin always)
    expect(await outcome(ADMIN, "arrange", "old")).toBe("ok");
  });

  it("a practice week: its logistics arrange nothing they could not read back (`transport_hidden`); its handler asks the kind, never a pickup", async () => {
    const run1 = (who: string, sql: string, params: unknown[]) => inTx((run) => code(run(who, sql, params)));
    expect(await run1(P_L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.practice, json({ driver_name: DRIVER, pickup_min: 430, arranged: true })])).toBe("transport_hidden");
    expect(await run1(P_L, "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", [lesson.practice])).toBe("transport_hidden");
    expect(await run1(P_H, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [lesson.practiceNone])).toBe("ok");
    expect(await run1(P_H, "select public.set_transport_request($1, $2::jsonb)", [lesson.practiceNone, json({ transport: "one_way", pickup_address: ADDRESS })])).toBe("transport_hidden");
    expect(await run1(P_H, "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.practice])).toBe("ok"); // withdrawn: nothing personal written
  });

  // ------------------------------------------------------------------ the state, and what each side does to it

  describe("asking, changing and withdrawing — the request side", () => {
    it("asks: the kind and the pickup in one call — «התבקשה»; the version once; one log line naming the fields", async () => {
      await inTx(async (run) => {
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.none])).rows[0].version);
        await run(H, "select public.set_transport_request($1, $2::jsonb)", [lesson.none, json({ transport: "round_trip", pickup_address: ADDRESS, pickup_time: "07:30", pickup_min: 450 })]);
        expect(await state(run, lesson.none)).toEqual({
          transport: "round_trip", arranged: false, approval: "none", driver_name: null, driver_phone: null, pickup_time: "07:30", pickup_min: 450, pickup_address: ADDRESS,
        });
        expect(Number((await run("owner", "select version from public.lessons where id = $1", [lesson.none])).rows[0].version)).toBe(before + 1);
        expect((await run("owner", "select detail from public.activity where kind = 'transport' and entity_id = $1", [lesson.none])).rows.map((r) => r.detail)).toEqual([
          { fields: ["transport", "pickup_address", "pickup_time", "pickup_min"] },
        ]);
      });
    });

    it("a pickup with no kind is `no_transport`; a withdrawal is the kind alone; a bad word is `bad_value`", async () => {
      await inTx(async (run) => {
        expect(await code(run(H, "select public.set_transport_request($1, '{\"pickup_min\": 450}'::jsonb)", [lesson.none]))).toBe("no_transport");
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": \"none\", \"pickup_min\": 450}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": \"bus\"}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": 1}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.none]))).toBe("ok"); // nothing to withdraw: nothing
        expect(await code(run(H, "select public.set_transport_request($1, '{\"driver_name\": \"x\"}'::jsonb)", [lesson.req]))).toBe("bad_value"); // the other side's key
      });
    });

    it("changes the kind and the pickup while requested; withdraws it — the row deleted, the kind 'none'", async () => {
      await inTx(async (run) => {
        await run(H, "select public.set_transport_request($1, $2::jsonb)", [lesson.req, json({ transport: "one_way", pickup_min: 420, pickup_time: "07:00" })]);
        expect(await state(run, lesson.req)).toMatchObject({ transport: "one_way", arranged: false, pickup_min: 420, pickup_time: "07:00", pickup_address: ADDRESS });
        await run(ED_ADMIN, "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.req]);
        expect(await state(run, lesson.req)).toEqual({
          transport: "none", arranged: false, approval: "none", driver_name: null, driver_phone: null, pickup_time: null, pickup_min: null, pickup_address: null,
        });
        expect((await run("owner", "select count(*)::int as n from public.transport_details where lesson_id = $1", [lesson.req])).rows[0].n).toBe(0);
      });
    });

    it("once arranged, the request side is refused (`transport_arranged`) — the handler, the edition's admin, a global admin, a pickup alone, a withdrawal, the reopen — until logistics un-arranges it", async () => {
      await inTx(async (run) => {
        await run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ driver_name: DRIVER, arranged: true })]); // the request's own time
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", arranged: true, driver_name: DRIVER, pickup_min: 435 });
        for (const who of [H, ED_ADMIN, ADMIN]) {
          expect(await code(run(who, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [lesson.req])), who).toBe("transport_arranged");
          expect(await code(run(who, "select public.set_transport_request($1, '{\"pickup_min\": 400}'::jsonb)", [lesson.req])), who).toBe("transport_arranged");
          expect(await code(run(who, "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.req])), who).toBe("transport_arranged");
        }
        expect(await code(run(H, "select public.reopen_lesson($1)", [lesson.req]))).toBe("transport_arranged");
        // a payment beside it is the handler's to change still — the transport is not the payment
        expect(await code(run(H, `select public.set_payment($1, ${version(lesson.req)}, 500)`, [lesson.req]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ arranged: true, approval: "pending", driver_name: DRIVER });
        // logistics un-arranges: back to «התבקשה», the driver cleared, the time kept — and the handler changes it again
        await run(S, "select public.set_transport_driver($1, '{\"arranged\": false}'::jsonb)", [lesson.req]);
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", arranged: false, driver_name: null, driver_phone: null, pickup_min: 435 });
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [lesson.req]))).toBe("ok");
      });
    });

    it("the edition's admin reopens an arranged lesson (it clears the transport); the handler does not", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        expect(await code(run(H, "select public.reopen_lesson($1)", [lesson.req]))).toBe("transport_arranged");
        expect(await code(run(ED_ADMIN, "select public.reopen_lesson($1)", [lesson.req]))).toBe("ok");
        expect((await run("owner", "select state, transport, transport_arranged from public.lessons where id = $1", [lesson.req])).rows[0]).toEqual({ state: "draft", transport: "none", transport_arranged: false });
      });
    });
  });

  describe("arranging, un-arranging and cancelling — logistics' side", () => {
    it("arranges with a driver and a time: «סודרה», the version once; a driver alone with no time anywhere is `bad_value`", async () => {
      await inTx(async (run) => {
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version);
        await run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ driver_name: DRIVER, driver_phone: PHONE, pickup_time: "07:10", pickup_min: 430, arranged: true })]);
        expect(await state(run, lesson.req)).toEqual({
          transport: "round_trip", arranged: true, approval: "none", driver_name: DRIVER, driver_phone: PHONE, pickup_time: "07:10", pickup_min: 430, pickup_address: ADDRESS,
        });
        expect(Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version)).toBe(before + 1);
        expect((await run("owner", "select detail from public.activity where kind = 'transport' and entity_id = $1", [lesson.req])).rows.map((r) => r.detail)).toEqual([
          { fields: ["driver_name", "driver_phone", "arranged", "pickup_time", "pickup_min"] },
        ]);
        // while arranged: the phone or the time edited, the state kept; a time or a name taken away: refused
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"driver_phone\": null}'::jsonb)", [lesson.req]))).toBe("ok");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"pickup_min\": null}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"driver_name\": \"  \"}'::jsonb)", [lesson.req]))).toBe("bad_value");
      });
      await inTx(async (run) => {
        // a kind alone, no pickup row at all: no time — not arranged
        await run(H, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [lesson.none]);
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.none, json({ driver_name: DRIVER, arranged: true })]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"pickup_min\": 400, \"arranged\": true}'::jsonb)", [lesson.none]))).toBe("bad_value"); // no driver
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.none, json({ driver_name: DRIVER, pickup_min: 400, arranged: true })]))).toBe("ok");
        expect(await state(run, lesson.none)).toMatchObject({ transport: "one_way", arranged: true, driver_name: DRIVER, pickup_min: 400, pickup_address: null });
      });
    });

    it("a driver is set by arranging: on a requested row, a driver without «סודרה» is `bad_value`; the time may be set before", async () => {
      await inTx(async (run) => {
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ driver_name: DRIVER })]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ driver_phone: PHONE, arranged: false })]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"pickup_min\": 400, \"pickup_time\": \"06:40\"}'::jsonb)", [lesson.req]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ arranged: false, driver_name: null, pickup_min: 400, pickup_time: "06:40" });
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"arranged\": false}'::jsonb)", [lesson.req]))).toBe("ok"); // as it is: nothing
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"cancel\": true, \"arranged\": false}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"cancel\": false}'::jsonb)", [lesson.req]))).toBe("bad_value");
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.req]))).toBe("bad_value"); // cancel's word
        expect(await code(run(L, "select public.set_transport_driver($1, '{\"driver_name\": \"x\", \"driver_phone\": \"12-34\", \"arranged\": true}'::jsonb)", [lesson.req]))).toBe("bad_phone");
      });
    });

    it("un-arranges: «התבקשה» again, the name and the phone cleared, the address and the time kept, the version once", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version);
        await run(L, "select public.set_transport_driver($1, '{\"arranged\": false}'::jsonb)", [lesson.req]);
        expect(await state(run, lesson.req)).toEqual({
          transport: "round_trip", arranged: false, approval: "none", driver_name: null, driver_phone: null, pickup_time: "07:15", pickup_min: 435, pickup_address: ADDRESS,
        });
        expect(Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version)).toBe(before + 1);
        expect((await run("owner", "select detail from public.activity where kind = 'transport' and entity_id = $1", [lesson.req])).rows.map((r) => r.detail)).toEqual([
          { fields: ["driver_name", "driver_phone", "arranged"] },
        ]);
      });
    });

    it("cancels, requested or arranged: the kind 'none', the row deleted, the payment untouched", async () => {
      for (const arranged of [false, true]) {
        await inTx(async (run) => {
          if (arranged) await arrangeByHand(run, lesson.payReq);
          await run(S, "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", [lesson.payReq]);
          expect(await state(run, lesson.payReq)).toEqual({
            transport: "none", arranged: false, approval: "rejected", driver_name: null, driver_phone: null, pickup_time: null, pickup_min: null, pickup_address: null,
          });
          expect(await code(run(S, "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", [lesson.payReq]))).toBe("no_transport");
        });
      }
    });
  });

  // ------------------------------------------------------------------ the review of d90a386

  describe("the review", () => {
    const roomOf = async (run: Run, id: number) => Number((await run("owner", "select room_id from public.lessons where id = $1", [id])).rows[0].room_id);
    const logs = async (run: Run, id: number) =>
      (await run("owner", "select detail from public.activity where kind = 'transport' and entity_id = $1 order by id", [id])).rows.map((r) => r.detail);

    it("M1 (second review): the lock holds on a move — the handler, and a practice week's, are refused `transport_arranged` before anything is written; a room-only move is anyone's", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req); // H's, Monday 10:00
        const room = await roomOf(run, lesson.req);
        const other = Number((await run("owner", "insert into public.rooms (edition_id, name) values ($1, 'חדר לבדיקה') returning id", [ed])).rows[0].id);
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version);
        // another day, another start: refused — nothing moved, the driver kept, nothing logged
        expect(await code(run(H, "select public.move_lesson($1, 3, 510, 600, $2)", [lesson.req, room]))).toBe("transport_arranged");
        expect(await code(run(H, "select public.move_lesson($1, 1, 690, 780, $2)", [lesson.req, room]))).toBe("transport_arranged");
        // away and back is no way round it: the first leg is refused
        expect(await code(run(H, "select public.move_lesson($1, 1, 600, 690, $2)", [lesson.req, room]))).toBe("ok"); // where it is: a room-only move
        expect((await run("owner", "select day, start_min, version from public.lessons where id = $1", [lesson.req])).rows[0]).toEqual({ day: 1, start_min: 600, version: before + 1 });
        expect(await state(run, lesson.req)).toMatchObject({ arranged: true, driver_name: DRIVER, driver_phone: PHONE });
        // another room, the same time: the handler's, still arranged, nothing logged
        expect(await code(run(H, "select public.move_lesson($1, 1, 600, 690, $2)", [lesson.req, other]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ arranged: true, driver_name: DRIVER, driver_phone: PHONE });
        expect(await logs(run, lesson.req)).toEqual([]);
        // and the request side stays shut
        expect(await code(run(H, "select public.set_transport_request($1, '{\"transport\": \"none\"}'::jsonb)", [lesson.req]))).toBe("transport_arranged");
      });
      await inTx(async (run) => {
        // a practice week's handler: a driver the global admin arranged is not wiped by a drag
        await run(ADMIN, "select public.set_transport_driver($1, $2::jsonb)", [lesson.practice, json({ driver_name: DRIVER, driver_phone: PHONE, arranged: true })]);
        expect(await code(run(P_H, "select public.move_lesson($1, 2, 510, 600, $2)", [lesson.practice, await roomOf(run, lesson.practice)]))).toBe("transport_arranged");
        expect(await state(run, lesson.practice)).toMatchObject({ arranged: true, driver_name: DRIVER, driver_phone: PHONE });
      });
    });

    it("M1: an admin's move — the edition's or the global — to another day or start un-arranges: «התבקשה», the driver cleared, the address and the time kept, the version once, one log line", async () => {
      for (const [who, day, start] of [[ED_ADMIN, 3, 510], [ADMIN, 1, 690]] as const) {
        await inTx(async (run) => {
          await arrangeByHand(run, lesson.req);
          const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version);
          expect(await code(run(who, "select public.move_lesson($1, $2, $3, $3 + 90, $4)", [lesson.req, day, start, await roomOf(run, lesson.req)])), who).toBe("ok");
          expect(await state(run, lesson.req)).toEqual({
            transport: "round_trip", arranged: false, approval: "none", driver_name: null, driver_phone: null, pickup_time: "07:15", pickup_min: 435, pickup_address: ADDRESS,
          });
          expect(Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version)).toBe(before + 1);
          expect(await logs(run, lesson.req)).toEqual([{ fields: ["driver_name", "driver_phone", "arranged"], via: "move" }]);
          // the handler's to change again; a requested one moves as before, the handler's too, nothing logged
          expect(await code(run(H, "select public.set_transport_request($1, '{\"pickup_min\": 420, \"pickup_time\": \"07:00\"}'::jsonb)", [lesson.req]))).toBe("ok");
          expect(await code(run(H, "select public.move_lesson($1, 4, 510, 600, $2)", [lesson.req, await roomOf(run, lesson.req)]))).toBe("ok");
          expect(await logs(run, lesson.req)).toHaveLength(2); // the move's line and the request's — none for the requested one's move
        });
      }
    });

    it("L3: logistics fix an arranged transport's address and kind — the driver kept; `none` is cancel's; nobody else", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        const before = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version);
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ pickup_address: "כתובת מתוקנת לבדיקה", transport: "one_way" })]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ transport: "one_way", arranged: true, driver_name: DRIVER, driver_phone: PHONE, pickup_address: "כתובת מתוקנת לבדיקה", pickup_min: 435 });
        expect(Number((await run("owner", "select version from public.lessons where id = $1", [lesson.req])).rows[0].version)).toBe(before + 1); // the kind changed
        expect(await logs(run, lesson.req)).toEqual([{ fields: ["transport", "pickup_address"] }]);
        // a global admin too, and «צוות לוגיסטיקה»; an address cleared
        expect(await code(run(S, "select public.set_transport_driver($1, '{\"pickup_address\": null}'::jsonb)", [lesson.req]))).toBe("ok");
        expect(await code(run(ADMIN, "select public.set_transport_driver($1, '{\"transport\": \"round_trip\"}'::jsonb)", [lesson.req]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", arranged: true, pickup_address: null, driver_name: DRIVER });
        // refused: the word none (cancel's), another word, a non-text address, one too long; and every other caller
        for (const bad of [{ transport: "none" }, { transport: "both" }, { transport: 1 }, { pickup_address: 7 }, { pickup_address: "א".repeat(201) }]) {
          expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json(bad)])), json(bad)).toBe("bad_value");
        }
        for (const [who, refusal] of [[H, "forbidden"], [ED_ADMIN, "forbidden"], [C, "forbidden"], [O_L, "not_member"], [INACTIVE, "not_member"]] as const) {
          expect(await code(run(who, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ pickup_address: "כתובת אחרת לבדיקה" })])), who).toBe(refusal);
        }
        expect(await code(run("anon", "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ transport: "one_way" })]))).toBe("42501");
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", pickup_address: null });
      });
      await inTx(async (run) => {
        // on a requested one too (logistics plan first) — and on none, nothing to fix
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.req, json({ transport: "one_way", pickup_address: "כתובת מתוקנת לבדיקה" })]))).toBe("ok");
        expect(await state(run, lesson.req)).toMatchObject({ transport: "one_way", arranged: false, pickup_address: "כתובת מתוקנת לבדיקה" });
        expect(await code(run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.none, json({ transport: "one_way" })]))).toBe("no_transport");
      });
    });

    it("L4: the edition's admin reopening an arranged lesson writes the transport's line — the removal on the lesson's timeline", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        expect(await code(run(ED_ADMIN, "select public.reopen_lesson($1)", [lesson.req]))).toBe("ok");
        expect((await run("owner", "select actor::int as actor, detail from public.activity where kind = 'transport' and entity_id = $1", [lesson.req])).rows).toEqual([
          { actor: Number((await run("owner", "select id from public.members where email = $1", [ED_ADMIN])).rows[0].id), detail: { fields: ["transport"], via: "reopen" } },
        ]);
      });
    });
  });

  // ------------------------------------------------------------------ the payment alone

  describe("the payment alone", () => {
    it("set_payment(lesson, version, amount): 'pending' only with an amount, none → 'none'; the transport untouched", async () => {
      await inTx(async (run) => {
        await run(H, `select public.set_payment($1, ${version(lesson.req)}, 300)`, [lesson.req]);
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", approval: "pending", pickup_address: ADDRESS });
        await run(H, `select public.set_payment($1, ${version(lesson.req)}, null)`, [lesson.req]);
        expect(await state(run, lesson.req)).toMatchObject({ transport: "round_trip", approval: "none", pickup_address: ADDRESS });
        // the same amount again: nothing — unless it was rejected, then it is asked again
        const v = Number((await run("owner", "select version from public.lessons where id = $1", [lesson.payReq])).rows[0].version);
        await run(H, "select public.set_payment($1, $2, 450)", [lesson.payReq, v]);
        expect((await run("owner", "select approval, version from public.lessons where id = $1", [lesson.payReq])).rows[0]).toEqual({ approval: "pending", version: v + 1 });
        await run(H, "select public.set_payment($1, $2, 450)", [lesson.payReq, v + 1]);
        expect((await run("owner", "select approval, version from public.lessons where id = $1", [lesson.payReq])).rows[0]).toEqual({ approval: "pending", version: v + 1 });
      });
    });

    it("v30: «no payment» is saved (pay_none) — once; an amount or a reopen clears it, and it never stands beside an amount", async () => {
      await inTx(async (run) => {
        const row = async () => (await run("owner", "select pay_amount, pay_none, approval, version from public.lessons where id = $1", [lesson.none])).rows[0];
        const v = Number((await row()).version);
        expect(await row()).toMatchObject({ pay_amount: null, pay_none: false });
        await run(H, "select public.set_payment($1, $2, null)", [lesson.none, v]);
        expect(await row()).toEqual({ pay_amount: null, pay_none: true, approval: "none", version: v + 1 });
        await run(H, "select public.set_payment($1, $2, null)", [lesson.none, v + 1]);
        expect(await row()).toMatchObject({ pay_none: true, version: v + 1 });
        await run(H, "select public.set_payment($1, $2, 200)", [lesson.none, v + 1]);
        expect(await row()).toEqual({ pay_amount: 200, pay_none: false, approval: "pending", version: v + 2 });
        await run(H, "select public.set_payment($1, $2, null)", [lesson.none, v + 2]);
        await run(H, "select public.reopen_lesson($1)", [lesson.none]);
        expect(await row()).toMatchObject({ pay_amount: null, pay_none: false });
      });
      expect(await inTx((run) => code(run("owner", "update public.lessons set pay_amount = 100, pay_none = true where id = $1", [lesson.none])))).toBe("23514");
    });

    it("a transport's change never touches the approval: an approved payment stays approved when the transport is asked, changed, arranged or cancelled", async () => {
      await inTx(async (run) => {
        await run("owner", "update public.lessons set approval = 'approved' where id = $1", [lesson.pay]);
        await run(H, "select public.set_transport_request($1, $2::jsonb)", [lesson.pay, json({ transport: "round_trip", pickup_min: 450 })]);
        await run(H, "select public.set_transport_request($1, '{\"transport\": \"one_way\"}'::jsonb)", [lesson.pay]);
        await run(L, "select public.set_transport_driver($1, $2::jsonb)", [lesson.pay, json({ driver_name: DRIVER, arranged: true })]);
        expect(await state(run, lesson.pay)).toMatchObject({ approval: "approved", transport: "one_way", arranged: true });
        await run(L, "select public.set_transport_driver($1, '{\"cancel\": true}'::jsonb)", [lesson.pay]);
        expect(await state(run, lesson.pay)).toMatchObject({ approval: "approved", transport: "none", arranged: false });
      });
    });

    it("decide_payments decides payments: a transport with no amount is nothing to decide (`stale`), and a decision leaves the transport as it is", async () => {
      await inTx(async (run) => {
        expect(await code(run(S, `select public.decide_payments(array[$1::bigint], array[${version(lesson.req)}], 'approved')`, [lesson.req]))).toBe("stale");
        await run(H, `select public.set_payment($1, ${version(lesson.payReq)}, 450)`, [lesson.payReq]); // asked again
        await run(S, `select public.decide_payments(array[$1::bigint], array[${version(lesson.payReq)}], 'approved')`, [lesson.payReq]);
        expect(await state(run, lesson.payReq)).toMatchObject({ approval: "approved", transport: "one_way", arranged: false, pickup_address: ADDRESS });
      });
    });

    it("the old signatures are gone: set_payment with a transport, set_transport_details", async () => {
      await inTx(async (run) => {
        expect(await code(run(H, `select public.set_payment($1, ${version(lesson.pay)}, 300, 'none')`, [lesson.pay]))).toBe("42883");
        expect(await code(run(ADMIN, "select public.set_transport_details($1, null, null, null, null, true)", [lesson.req]))).toBe("42883");
      });
    });
  });

  // ------------------------------------------------------------------ who reads

  describe("who reads a transport", () => {
    it("logistics from the moment it is asked, whatever the payment's approval — a rejected payment's transport too; nothing when none is asked", async () => {
      const seen = (who: string) =>
        inTx(async (run) => (await run(who, "select app.may_see_transport($1) as r, app.may_see_transport($2) as pr, app.may_see_transport($3) as p", [lesson.req, lesson.payReq, lesson.pay])).rows[0]);
      for (const who of [L, S]) expect(await seen(who), who).toEqual({ r: true, pr: true, p: false });
      expect(await seen(C)).toEqual({ r: false, pr: false, p: false });
      expect(await seen(ED_ADMIN)).toEqual({ r: true, pr: true, p: true });
      expect(await seen(H)).toEqual({ r: true, pr: true, p: true });
    });

    it("get_transports_for: requested and arranged, each with its state and no approval", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        const rows = (await run(L, "select public.get_transports_for($1) as t", [ed])).rows[0].t;
        expect(rows).toEqual([
          { lesson_id: lesson.req, pickup_address: ADDRESS, pickup_time: "07:15", driver_name: DRIVER, driver_phone: PHONE, arranged: true, state: "arranged", pickup_min: 435 },
          { lesson_id: lesson.payReq, pickup_address: ADDRESS, pickup_time: "07:15", driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: 435 },
        ]);
        // and the one lesson's read says arranged the same way
        expect((await run(H, "select public.get_transport_details($1) as d", [lesson.req])).rows[0].d).toEqual({
          pickup_address: ADDRESS, pickup_time: "07:15", driver_name: DRIVER, driver_phone: PHONE, arranged: true,
        });
      });
    });

    it("load_week carries the state (transport_arranged) and never the driver, the phone or the address", async () => {
      await inTx(async (run) => {
        await arrangeByHand(run, lesson.req);
        const w = (await run(C, "select public.load_week($1) as w", [ed])).rows[0].w;
        const l = w.lessons.find((x: { id: number }) => Number(x.id) === lesson.req);
        expect(l).toMatchObject({ transport: "round_trip", transport_arranged: true });
        const text = JSON.stringify(w);
        for (const word of [DRIVER, PHONE, ADDRESS, "driver_name", "pickup_address", "\"arranged\""]) expect(text).not.toContain(word);
      });
    });
  });

  // ------------------------------------------------------------------ the catalog

  describe("the catalog", () => {
    it("is v25 or later (v29 now); set_payment is the amount alone; set_transport_details is gone; transport_details has no arranged; lessons.transport_arranged needs a transport", async () => {
      expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(31);
      const sigs = async (name: string) =>
        (await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [name])).rows.map((r) => r.a);
      expect(await sigs("set_payment")).toEqual(["p_lesson bigint, p_version integer, p_pay_amount numeric"]);
      expect(await sigs("set_transport_details")).toEqual([]);
      expect((await db.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'transport_details' order by ordinal_position")).rows.map((r) => r.column_name)).toEqual([
        "lesson_id", "pickup_address", "pickup_time", "driver_name", "driver_phone", "pickup_min",
      ]);
      expect((await db.query("select pg_get_constraintdef(oid) as c from pg_constraint where conrelid = 'public.lessons'::regclass and conname = 'lessons_transport_arranged_check'")).rows).toEqual([
        { c: "CHECK (((transport <> 'none'::text) OR (NOT transport_arranged)))" },
      ]);
      expect(await inTx((run) => code(run("owner", "update public.lessons set transport_arranged = true where id = $1", [lesson.none])))).toBe("23514");
      // the new helper: definer, pinned, no API role's to run
      expect((await db.query(
        `select p.prosecdef, coalesce(array_to_string(p.proconfig, ','), '') as cfg,
                has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth, has_function_privilege('anon', p.oid, 'EXECUTE') as anon
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.proname = 'require_transport_logistics'`,
      )).rows).toEqual([{ prosecdef: true, cfg: "search_path=\"\"", auth: false, anon: false }]);
    });
  });
});
