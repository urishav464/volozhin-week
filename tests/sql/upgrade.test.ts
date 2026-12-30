// The owner re-runs the whole of supabase/schema.sql in the SQL Editor on a
// database that already holds an older version and its data. This runs exactly
// that, from the last three versions' bases read from git history — v30 (dd40bec), v31 (a00aeff) and
// v32 (11f4c88, what production runs); each new version adds the commit production runs and drops the oldest
// (CLAUDE.md; v13–v29 were dropped once production ran v32 and v33 came, and their branches below stay as the
// record of what each run converts) — under both default-privilege regimes the
// other tests model: the old file with some data in it — last year's week with
// its transport details, links, a member, availability (v13's by part of a day,
// in every shape the conversion meets; v14's and v15's per slot) and מכריכה
// לכריכה (v13–v14 in its per-session shape: a track, a group, its leader, a
// sign-up, a book order; v15 by the week: a group with its book, place, leader,
// a sign-up and a book order; the window and the sign-up link) — then this file
// twice. Afterwards the data is all there (v13's availability per slot, by the
// conversion's rule), the old kk structure is gone (v13–v14) or kept as it was
// (v15) while the window and the link stay, «תורנויות» (v16) is there and empty,
// the days' owners (v18) are there and empty and every transport detail is as it
// was, its new pickup_min unset — and what v18 itself writes after the first run
// (an owner who looked at their day, a pickup time in minutes) is still there
// after the second. v19 adds its columns to the old rows with their defaults (no speaker approved for the
// guests' site, every file a source, every preparation a task, every cohort helping and none driving), a fifth
// type to the bucket's list, and keeps what it writes after the first run — a photo, an approval to appear,
// «נשלח לדפוס» (v24: its item of the shopping list is the old version's own data now, below). v20 converts the cohorts' help into the duties they help in (v19's flag:
// a helping cohort every duty, one that did not none; v16–v18, before the flag: every cohort every duty), drops the
// free-typed diets, the flag and a staff shift's kind (a lead's row stays, as a shift), leaves the new numbers TBD, and
// keeps what it writes after the first run — a cohort's numbers and staff contact, its phone, a set of duties. v21 changes
// who may write (policies and functions only, no table): every row stays as it was, and on the upgraded database the
// edition's logistics member writes what v21 lets them — a trainee, the sign-up window, a placing, the sign-up link —
// and still not what it does not (a schedule link, a group). v22 widens the members' role check in place (by its name, once)
// and changes who decides a payment: on the upgraded database a «צוות לוגיסטיקה» member is added and decides, the
// edition's logistics trainee no longer does, and every member row is as it was. v23 moves each Saturday-night task of
// a group (v16 on) to that group's cohort and drops the group's column, leaves every cohort's staff numbers TBD, and keeps
// what it writes after the first run — a cohort's staff numbers, a task given to a cohort. v24 moves v19–v23's items of the
// shopping list (an item, bought, with its quantity, written by the old version) into a run «מוצ״ש» as its own lines, once,
// and keeps what it writes after the first run — a meal's settings, a menu item, a run with a line and a mark — while the
// second run moves nothing again. v25 makes the transports logistics' own, once: the old version's requests (a transport
// alone — waiting, approved, arranged with a driver or without one, rejected — and a payment beside a transport, rejected
// or approved and arranged) become «התבקשה» or «סודרה» with no approval of their own, a payment keeps its own, nothing
// personal is lost, transport_details.arranged moves to the lesson and goes — and the second run changes none of it (a v25
// base holds them already in that shape). v26 drops the day pairs — the old version's owners (seeded on the base, with a
// line of the log) go with their table and two functions, the log keeps its line — dates each old approach's
// touched_at by its own last line of the log, leaves «לחזור ב-» and the lessons' asked-at times unset, and keeps what it
// writes after the first run — a recommendation, an area's owner, a visit, a follow-up date. And the catalog — every table, column, constraint, index, trigger, policy,
// function body, privilege and the Realtime publication — is exactly a fresh
// install's, so nothing a fresh database is tested for can differ on the owner's.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { photoBase64 } from "../../src/testing/photos";
import { SCHEMA, dropDatabase, freshDatabase, type Regime } from "./db";

interface Base {
  /** The commit whose schema.sql is this version. The sql job checks out the whole history for it. */
  commit: string;
  version: number;
}

/** The last three versions (CLAUDE.md): a new version adds the commit production runs and drops the oldest. */
const BASES: Base[] = [
  { commit: "dd40bec", version: 30 }, // «no payment» saved, a call's long note
  { commit: "a00aeff", version: 31 }, // «לינה»
  { commit: "11f4c88", version: 32 }, // Sunday morning alone, the staff's clock from 06:15 — what production runs before v33
];

const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/**
 * v25: the old version's requests, each [key, amount, transport, approval, details (`arranged` as the old column, a driver
 * or not)] — and what the run makes of each (MOVED_TO): [approval, transport, arranged, the approval's note kept]. A
 * transport alone has no approval any more; a payment keeps its own; «סודרה» only where the old row was arranged WITH a driver.
 */
const MOVED: [string, number | null, string, string, { arranged: boolean; driver: boolean } | null][] = [
  ["tPending", null, "round_trip", "pending", { arranged: false, driver: false }],
  ["tApprovedArranged", null, "one_way", "approved", { arranged: true, driver: true }],
  ["tArrangedNoDriver", null, "round_trip", "approved", { arranged: true, driver: false }],
  ["tApprovedWithDriver", null, "round_trip", "approved", { arranged: false, driver: true }],
  ["tRejected", null, "round_trip", "rejected", { arranged: false, driver: false }],
  ["ptRejected", 300, "one_way", "rejected", { arranged: false, driver: false }],
  ["ptApprovedArranged", 400, "round_trip", "approved", { arranged: true, driver: true }],
  ["pPending", 250, "none", "pending", null],
  ["pApproved", 200, "none", "approved", null],
  // the review (M2): a request refused, arranged meanwhile with a driver — never «סודרה» (its driver would show on the
  // escort's link); a pending one arranged stays «סודרה», as the rule is written
  ["tRejectedArranged", null, "round_trip", "rejected", { arranged: true, driver: true }],
  ["ptRejectedArranged", 350, "one_way", "rejected", { arranged: true, driver: true }],
  ["tPendingArranged", null, "one_way", "pending", { arranged: true, driver: true }],
  ["ptPendingArranged", 150, "round_trip", "pending", { arranged: true, driver: true }],
];
const MOVED_TO: Record<string, [string, string, boolean, boolean]> = {
  tPending: ["none", "round_trip", false, false],
  tApprovedArranged: ["none", "one_way", true, false],
  tArrangedNoDriver: ["none", "round_trip", false, false],
  tApprovedWithDriver: ["none", "round_trip", false, false],
  tRejected: ["none", "round_trip", false, false],
  ptRejected: ["rejected", "one_way", false, true],
  ptApprovedArranged: ["approved", "round_trip", true, true],
  pPending: ["pending", "none", false, false],
  pApproved: ["approved", "none", false, true],
  tRejectedArranged: ["none", "round_trip", false, false],
  ptRejectedArranged: ["rejected", "one_way", false, true],
  tPendingArranged: ["none", "one_way", true, false],
  ptPendingArranged: ["pending", "round_trip", true, false],
};

/** «תורנויות» (v16; v20's two tables): every table, empty after the run but for what the test wrote. */
const ROTA_TABLES = [
  "rota_cohorts", "rota_presence", "rota_groups", "rota_group_contacts", "rota_duties", "rota_assignments", "rota_staff_shifts", "rota_prep_tasks", "rota_cohort_duties", "rota_cohort_contacts",
  "rota_meal_settings", "rota_meal_items", "rota_shop_runs", "rota_shop_extras", // v24
  "rota_lodgings", "rota_lodging_stays", // v31
];

function schemaAt(base: Base): string {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  try {
    return execFileSync("git", ["show", `${base.commit}:supabase/schema.sql`], { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  } catch (e) {
    throw new Error(`the v${base.version} schema is read from git history (${base.commit}); a shallow checkout has none — fetch-depth: 0 (${(e as Error).message})`);
  }
}

/** Everything about the database's shape and permissions, one line each — two databases with equal lists are the same schema. */
const FINGERPRINT = `
  select 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') || ' ' || coalesce(is_generated, '') || ' ' || coalesce(generation_expression, '')
    from information_schema.columns where table_schema in ('public', 'app')
  union all
  select 'con ' || conrelid::regclass::text || ' ' || conname || ' ' || pg_get_constraintdef(oid)
    from pg_constraint where connamespace = 'public'::regnamespace
  union all
  select 'idx ' || indexdef from pg_indexes where schemaname = 'public'
  union all
  select 'trg ' || tgrelid::regclass::text || ' ' || pg_get_triggerdef(oid) from pg_trigger where not tgisinternal and tgrelid::regclass::text like 'public.%'
  union all
  select 'rls ' || c.relname || ' ' || c.relrowsecurity || ' ' || c.relforcerowsecurity
    from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  union all
  select 'pol ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || permissive || ' ' || array_to_string(roles, ',') || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '')
    from pg_policies where schemaname in ('public', 'storage')
  union all
  select 'fn ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ') ' || p.prosecdef || ' ' || p.provolatile::text || ' '
         || coalesce(array_to_string(p.proconfig, ','), '') || ' ' || md5(p.prosrc)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public', 'app')
  union all
  select 'exec ' || r.rolname || ' ' || n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')'
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace cross join (values ('anon'), ('authenticated'), ('public')) r(rolname)
   where n.nspname in ('public', 'app')
     and case when r.rolname = 'public' then exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE')
              else has_function_privilege(r.rolname, p.oid, 'EXECUTE') end
  union all
  select 'tbl ' || grantee || ' ' || table_name || ' ' || privilege_type
    from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated')
  union all
  select 'colgrant ' || grantee || ' ' || table_name || '.' || column_name || ' ' || privilege_type
    from information_schema.column_privileges where table_schema = 'public' and grantee in ('anon', 'authenticated')
  union all
  select 'pub ' || tablename from pg_publication_tables where pubname = 'supabase_realtime'
  union all
  select 'schema ' || nspname || ' ' || has_schema_privilege('anon', oid, 'USAGE') || ' ' || has_schema_privilege('authenticated', oid, 'USAGE')
    from pg_namespace where nspname in ('public', 'app')
  order by 1`;

async function fingerprint(db: pg.Client): Promise<string[]> {
  return (await db.query(FINGERPRINT)).rows.map((r) => Object.values(r)[0] as string);
}

const CASES = BASES.flatMap((base) => (["old", "new"] as Regime[]).map((regime) => ({ ...base, regime })));

describe.each(CASES)("re-running schema.sql on a v$version database ($commit), under $regime Supabase defaults", (base) => {
  const { version, regime } = base;
  const upgraded = `vw_upgrade_${version}_${regime}_${process.pid}`;
  const fresh = `vw_fresh_${version}_${regime}_${process.pid}`;
  let db: pg.Client;
  let ref: pg.Client;
  let ed: number;
  let s1: number;
  let s2: number;
  let s3: number; // v19: claimed between the two runs — its approach approved for the guests' site, its photo stored
  let adminId: number;
  let kkToken: string;
  let kkWindow: unknown;
  /** v25: the edition of the old version's requests, and each lesson by its MOVED key. */
  const moved: Record<string, number> = {};
  const notices: string[][] = [[], []]; // what each of the two runs said

  /** As the global admin, in one committed transaction. */
  async function asAdmin<T>(fn: () => Promise<T>): Promise<T> {
    await db.query("begin");
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: "00000000-0000-4000-8000-000000000001", role: "authenticated", email: "admin@example.org", app_metadata: { provider: "google" } })]);
    const out = await fn();
    await db.query("commit");
    return out;
  }

  beforeAll(async () => {
    db = await freshDatabase(upgraded, regime);
    const old = schemaAt(base);
    expect(old).toContain(`as $$ select ${version} $$`);
    await db.query(old);
    // last year's data, as the old version kept it
    await db.query("select app.add_admin('admin@example.org')");
    s1 = Number((await db.query("insert into public.speakers (name, gender, vetted) values ('מרצה לבדיקה', 'f', 'approved') returning id")).rows[0].id);
    s2 = Number((await db.query("insert into public.speakers (name, gender, vetted) values ('מרצה שנייה לבדיקה', 'm', 'pending') returning id")).rows[0].id);
    ed = await asAdmin(async () => {
      const id = Number((await db.query("select public.start_edition('תשפ\"ז', '2027-02-14', 510) as id")).rows[0].id);   // Sunday opens 08:30, Thursday closes 19:00
      await db.query("select public.claim_speaker($1, $2)", [id, s1]);
      await db.query("select public.claim_speaker($1, $2)", [id, s2]);
      return id;
    });
    if (version === 13) {
      // v13's own command: Monday's morning (06:30–13:00) «לא», with a note — the row and its log line
      await asAdmin(() => db.query("select public.set_availability($1, $2, 1, 'morning', 'cannot', 'לא בבקרים')", [ed, s1]));
      // every other shape the old table can hold (day, from, to, kind, note) — what the conversion must read right
      for (const [speaker, day, from, to, kind, note] of [
        [s1, 2, 1200, 1830, "can", "ערב ולילה"], // Tuesday evening and night: five whole rows
        [s1, 3, 700, 1200, "cannot", null], // Wednesday, across two parts: every row it touches
        [s1, 3, 390, 780, "can", null], // Wednesday's morning — but 11:30 is «לא» already: «לא» wins
        [s1, 0, 390, 600, "cannot", null], // Sunday before the opening: only 08:30 is a row that day
        [s1, 4, 1140, 1440, "can", null], // Thursday after the close: no row at all
        [s1, 1, 870, 930, "can", null], // half of Monday's 14:30 row: says nothing about the row
        [s1, 4, 510, 780, "can", "בבוקר"], // Thursday's morning, but not 10:00 — and 10:00 keeps no word of the «can»
        [s1, 4, 600, 690, "cannot", null],
        [s2, 0, 390, 780, "can", "דוגמה"], // another speaker, Sunday's morning: from the opening on
      ] as const) {
        await db.query(
          "insert into public.availability (approach_id, day, from_min, to_min, kind, note) select id, $3, $4, $5, $6, $7 from public.approaches where edition_id = $1 and speaker_id = $2",
          [ed, speaker, day, from, to, kind, note],
        );
      }
    } else {
      // v14's own command: Monday 08:30 «לא», with a note
      await asAdmin(() =>
        db.query("select public.set_slot_availability($1, $2, 1, (select id from public.grid_rows where edition_id = $1 and start_min = 510), 'cannot', 'לא בבקרים')", [ed, s1]),
      );
    }
    const trainee = Number((await db.query("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה לבדיקה') returning id", [ed])).rows[0].id);
    await asAdmin(async () => {
      await db.query("select public.kk_set_window($1, now() - interval '1 day', now() + interval '30 days')", [ed]);
      kkToken = (await db.query("select public.issue_link($1, 'kk_signup') as l", [ed])).rows[0].l.token;
      const fields = { title: "ספר לבדיקה", capacity: 3, leaders: [{ kind: "staff", label: "צוות לבדיקה" }] };
      const group = Number((version >= 15
        // v15: a group for the whole week (its book, a place, its leader) — what the run must keep as it is
        ? await db.query("select public.kk_add_group($1, $2) as id", [ed, JSON.stringify({ ...fields, place: "מקום לבדיקה" })])
        // as v9–v14 kept it — groups per session (the drop is what the instructor confirmed: no edition held any)
        : await db.query("select public.kk_add_group($1, 1, 1290, $2) as id", [ed, JSON.stringify(fields)])).rows[0].id);
      await db.query("select public.kk_place($1, $2)", [group, trainee]);
      await db.query("select public.set_book_order($1, 3, true)", [group]);
    });
    kkWindow = (await db.query("select settings -> 'kk_window' as w from public.editions where id = $1", [ed])).rows[0].w;
    await db.query("insert into public.lessons (edition_id, kind, day, start_min, end_min, room_id, title) select $1, 'memorial', 0, 780, 795, id, 'זמן זיכרון' from public.rooms where edition_id = $1", [ed]);
    await db.query(
      "insert into public.source_files (edition_id, lesson_id, cover, storage_path, display_name, mime, size_bytes, page_count) values ($1, null, true, $2, 'שער.pdf', 'application/pdf', 100, 1)",
      [ed, `${ed}/cover/00000000-0000-4000-8000-000000000000-cover.pdf`],
    );
    // after-the-week data: a content member, a link and a lesson's transport details (synthetic words only)
    await db.query("insert into public.members (email, display_name, role, edition_id) values ('content@example.org', 'חבר/ת צוות', 'content', $1)", [ed]);
    await db.query("insert into public.share_links (edition_id, scope, token_hash, expires_at) values ($1, 'schedule', extensions.digest('a-token-for-the-upgrade', 'sha256'), now() + interval '1 day')", [ed]);
    await db.query("insert into public.transport_details (lesson_id, pickup_address, driver_name) select id, 'כתובת לדוגמה', 'נהג/ת לדוגמה' from public.lessons where edition_id = $1", [ed]);
    if (version >= 16 && version < 20) {
      // «תורנויות» as v16–v18 kept it: a cohort and a preparation, which v19 gives their defaults; v20: a duty (the cohort
      // helped: it helps in it), a group, diets as typed and a lead's staff shift — which v20 drops (the shift stays)
      await db.query("insert into public.rota_cohorts (edition_id, letter, name, diets) values ($1, 'א', 'מכינה לבדיקה', '[{\"label\": \"צמחוני\", \"count\": 2}]')", [ed]);
      await db.query("insert into public.rota_prep_tasks (edition_id, text) values ($1, 'הכנה לבדיקה')", [ed]);
      await db.query("insert into public.rota_duties (edition_id, name) values ($1, 'מטבח לבדיקה')", [ed]);
      await db.query("insert into public.rota_groups (edition_id, cohort_id, number, size) select $1, id, 1, 8 from public.rota_cohorts where edition_id = $1", [ed]);
      await db.query("insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name, kind) values ($1, 1, 510, 870, 'צוות לבדיקה', 'lead')", [ed]);
      // v23: the preparation is the group's — v23 gives it the group's cohort
      await db.query("update public.rota_prep_tasks set group_id = (select id from public.rota_groups where edition_id = $1) where edition_id = $1", [ed]);
    }
    if (version >= 20) {
      // the same as v20 itself keeps it (and v21, which changed no table): no diets as typed, the duty the cohort helps in as a row of its own (a group only
      // in a cohort that helps), a staff shift with no kind
      await db.query("insert into public.rota_cohorts (edition_id, letter, name) values ($1, 'א', 'מכינה לבדיקה')", [ed]);
      await db.query("insert into public.rota_prep_tasks (edition_id, text) values ($1, 'הכנה לבדיקה')", [ed]);
      await db.query("insert into public.rota_duties (edition_id, name) values ($1, 'מטבח לבדיקה')", [ed]);
      await db.query(
        "insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) select $1, c.id, d.id from public.rota_cohorts c, public.rota_duties d where c.edition_id = $1 and d.edition_id = $1",
        [ed],
      );
      await db.query("insert into public.rota_groups (edition_id, cohort_id, number, size) select $1, id, 1, 8 from public.rota_cohorts where edition_id = $1", [ed]);
      await db.query("insert into public.rota_staff_shifts (edition_id, day, start_min, end_min, name) values ($1, 1, 510, 870, 'צוות לבדיקה')", [ed]);
      if (version < 23) {
        // v23: the preparation is the group's — v23 gives it the group's cohort
        await db.query("update public.rota_prep_tasks set group_id = (select id from public.rota_groups where edition_id = $1) where edition_id = $1", [ed]);
      } else {
        // v23 itself: the preparation is the cohort's
        await db.query("update public.rota_prep_tasks set cohort_id = (select id from public.rota_cohorts where edition_id = $1) where edition_id = $1", [ed]);
      }
    }
    if (version === 19) {
      // v19's flag: a cohort that did not help — v20 gives it no duty (and it has no groups)
      await db.query("insert into public.rota_cohorts (edition_id, letter, name, helps_rota) values ($1, 'נ', 'מכינה שלא עוזרת', false)", [ed]);
    }
    if (version >= 19 && version < 24) {
      // v19–v23's shopping list: an item, bought, with its quantity — v24 moves it into a run «מוצ״ש» as its own line
      await db.query("insert into public.rota_prep_tasks (edition_id, text, kind, qty, done, sort) values ($1, 'פריט לבדיקה', 'item', '3 (לבדיקה)', true, 7)", [ed]);
    }
    if (version >= 24) {
      // v24 (and v25) itself holds that item already moved: the run «מוצ״ש» and its line (the guard refuses an item since)
      const run = Number((await db.query("insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'מוצ״ש', -1, 1260) returning id", [ed])).rows[0].id);
      await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, name, qty, bought) values ($1, $2, 'line', 'פריט לבדיקה', '3 (לבדיקה)', true)", [ed, run]);
    }
    // v25: the old version's requests, in an edition of their own (so the week above keeps its one lesson) — every shape
    // a payment and a transport asked together could take, the details with `arranged` as the old column kept it
    moved.edition = Number((await db.query("insert into public.editions (label, kind) values ('מחזור להעברה', 'real') returning id")).rows[0].id);
    const movedRoom = Number((await db.query("insert into public.rooms (edition_id, name, is_default) values ($1, 'בית מדרש', true) returning id", [moved.edition])).rows[0].id);
    for (const [i, [key, amount, transport, approvalBefore, details]] of MOVED.entries()) {
      // a v25 base holds each request as v25 left it (MOVED_TO), the state on the lesson; an older one as it was
      const [approval, , arranged, noted] = version >= 25 ? MOVED_TO[key] : [approvalBefore, transport, false, ["approved", "rejected"].includes(approvalBefore)];
      const id = Number((await db.query(
        `insert into public.lessons (edition_id, state, day, start_min, end_min, room_id, pay_amount, transport, approval, approval_note, approved_at${version >= 25 ? ", transport_arranged" : ""})
         values ($1, 'closed', $2, $3, $3 + 90, $4, $5, $6, $7, case when $8 then 'הערה לבדיקה' end, case when $7 in ('approved', 'rejected') then now() end${version >= 25 ? ", $9" : ""})
         returning id`,
        [moved.edition, i % 5, 510 + 90 * Math.floor(i / 5), movedRoom, amount, transport, approval, noted, ...(version >= 25 ? [arranged] : [])],
      )).rows[0].id);
      moved[key] = id;
      if (details) {
        await db.query(
          version >= 25
            ? "insert into public.transport_details (lesson_id, pickup_address, driver_name, driver_phone) values ($1, 'כתובת לבדיקה', $2, $3)"
            : "insert into public.transport_details (lesson_id, pickup_address, driver_name, driver_phone, arranged) values ($1, 'כתובת לבדיקה', $2, $3, $4)",
          [id, details.driver ? "נהג/ת לבדיקה" : null, details.driver ? "555 0100 81" : null, ...(version >= 25 ? [] : [details.arranged])],
        );
      }
    }
    // v26: the old version's day pairs — Monday's owner (a line of the log) who has looked at the day; v26 drops them
    // (a v26 base has none: the log's line is written as v18–v25 wrote it)
    if (version < 26) {
      await asAdmin(() => db.query("select public.set_day_owners($1, 1, array[(select id from public.members where email = 'content@example.org')])", [ed]));
      await db.query("update public.day_owners set seen_at = '2027-02-01T08:00:00Z' where edition_id = $1", [ed]);
    } else {
      await db.query("insert into public.activity (edition_id, entity, entity_id, kind, detail) values ($1, 'editions', $1, 'day_owners', '{\"day\": 1}')", [ed]);
    }
    // v26: s2's latest line is a pitch's (propose / unpropose / set_pitch log under «pitches», with the approach's id) —
    // three days after its own last line; and a pitch line naming no approach the backfill can read, later still
    await db.query(
      `insert into public.activity (at, edition_id, entity, entity_id, kind, detail)
       select (select max(x.at) from public.activity x where x.entity = 'approaches' and x.entity_id = a.id) + interval '3 days',
              a.edition_id, 'pitches', 990001, 'insert', jsonb_build_object('state', 'candidate', 'lesson', null, 'approach', a.id)
         from public.approaches a where a.edition_id = $1 and a.speaker_id = $2`, [ed, s2]);
    await db.query("insert into public.activity (at, edition_id, entity, entity_id, kind, detail) values (now() + interval '9 days', $1, 'pitches', 990002, 'update', '{\"state\": \"withdrawn\", \"approach\": \"not a number\"}')", [ed]);
    for (const [i, run] of notices.entries()) {
      const heard = (n: { message?: string }) => run.push(n.message ?? "");
      db.on("notice", heard);
      // v33: a building on v31's coarse map — kept, off the drawn map
      if (i === 0 && version >= 31) await db.query("insert into public.rota_lodgings (edition_id, name, gender, beds, map_col, map_row) values ($1, 'קרוואן מלפני v33', 'f', 6, 3, 2)", [ed]);
      await db.query(SCHEMA);
      db.off("notice", heard);
      if (i === 0) {
        // what v18 itself writes, between the two runs: a pickup time in minutes — the second run must leave it as it is
        // (v18's day owners: dropped by v26, above)
        await db.query("update public.transport_details set pickup_min = 435");
        // what v19 itself writes, between the two runs: a third speaker claimed, approved for the guests' site, with a
        // photo; «נשלח לדפוס» — the second run must leave every one as it is (v19's item: the old version's data, above)
        s3 = Number((await db.query("insert into public.speakers (name, gender, vetted) values ('מרצה שלישית לבדיקה', 'f', 'approved') returning id")).rows[0].id);
        await asAdmin(async () => {
          const a = Number((await db.query("select public.claim_speaker($1, $2) as id", [ed, s3])).rows[0].id);
          await db.query("select public.set_public_ok($1, 1, true)", [a]);
          await db.query("select public.set_speaker_photo($1, $2, $3)", [ed, s3, photoBase64("clean")]);
          await db.query("select public.set_reader_sent($1, true)", [ed]);
        });
        // what v29 itself writes: a second handler
        await db.query("update public.approaches a set second_member_id = (select min(m.id) from public.members m where m.id <> a.owner_member_id) where edition_id = $1 and speaker_id = $2", [ed, s3]);
        // what v20 itself writes, between the two runs: a cohort with its numbers and staff contact, its phone, the duty it
        // helps in — the second run must leave every one as it is (and convert nothing again)
        const c = Number((await db.query("insert into public.rota_cohorts (edition_id, letter, name, trainees, diet_veg, diet_gf, diet_both, contact_name) values ($1, 'ש', 'מכינה חדשה לבדיקה', 20, 3, 2, 1, 'איש/אשת קשר לבדיקה') returning id", [ed])).rows[0].id);
        const d = Number((await db.query("insert into public.rota_duties (edition_id, name) values ($1, 'נקיון לבדיקה') returning id", [ed])).rows[0].id);
        await db.query("insert into public.rota_cohort_duties (edition_id, cohort_id, duty_id) values ($1, $2, $3)", [ed, c, d]);
        await db.query("insert into public.rota_cohort_contacts (cohort_id, edition_id, phone) values ($1, $2, '555 0100 91')", [c, ed]);
        // what v23 itself writes, between the two runs: that cohort's staff numbers and a task given to it — the second run
        // must leave both as they are (and move nothing again)
        await db.query("update public.rota_cohorts set staff = 5, staff_diet_veg = 1, staff_diet_gf = 1, staff_diet_both = 0, staff_lodge_m = 2, staff_lodge_f = 3 where id = $1", [c]);
        await db.query("insert into public.rota_prep_tasks (edition_id, text, cohort_id) values ($1, 'משימה של ש לבדיקה', $2)", [ed, c]);
        // what v24 itself writes, between the two runs: Monday's dinner cooked for 40, an item of its menu, a run on Monday
        // with a line and a mark — the second run must leave every one as it is (and move nothing again)
        await db.query("insert into public.rota_meal_settings (edition_id, day, start_min, kind, base_n) values ($1, 1, 1140, 'cook', 40)", [ed]);
        await db.query("insert into public.rota_meal_items (edition_id, day, start_min, name, qty, unit, diet) values ($1, 1, 1140, 'פריט תפריט לבדיקה', 2.5, $2, 'gf')", [ed, 'ק"ג']);
        const run = Number((await db.query("insert into public.rota_shop_runs (edition_id, name, day, time_min) values ($1, 'שני לבדיקה', 1, 600) returning id", [ed])).rows[0].id);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, name, qty) values ($1, $2, 'line', 'שורה לבדיקה', '1')", [ed, run]);
        await db.query("insert into public.rota_shop_extras (edition_id, run_id, kind, line_key) values ($1, $2, 'mark', $3)", [ed, run, 'פריט תפריט לבדיקה|ק"ג']);
        // what v31 itself writes, between the two runs: a building and the cohort's night in it — the second run keeps both
        const lodging = Number((await db.query("insert into public.rota_lodgings (edition_id, name, gender, beds) values ($1, 'קרוואן לבדיקה', 'm', 8) returning id", [ed])).rows[0].id);
        await db.query("insert into public.rota_lodging_stays (edition_id, lodging_id, day, cohort_id, who, gender, people) values ($1, $2, 0, $3, 'trainees', 'm', 6)", [ed, lodging, c]);
        // what v26 itself writes, between the two runs: a recommendation suggested to the content member, a logistics member
        // owning «מכינות ותורנויות», the admin's visit to the logistics home, a follow-up date — the second run keeps each
        await db.query("insert into public.members (email, display_name, role, edition_id) values ('area.owner@example.org', 'אחראי/ת לבדיקה', 'logistics', $1)", [ed]);
        await asAdmin(async () => {
          await db.query("insert into public.speaker_recommendations (edition_id, speaker_id, priority, note, suggested_to) values ($1, $2, 'high', 'נושא לבדיקה', (select id from public.members where email = 'content@example.org'))", [ed, s2]);
          await db.query("insert into public.logistics_area_owners (edition_id, area, member_id) values ($1, 'rota', (select id from public.members where email = 'area.owner@example.org'))", [ed]);
          await db.query("insert into public.logistics_visits (edition_id) values ($1)", [ed]);
          await db.query("select public.set_approach_status(id, version, status, null, '2027-02-10', true) from public.approaches where edition_id = $1 and speaker_id = $2", [ed, s1]);
        });
      }
    }
    ref = await freshDatabase(fresh, regime);
    await ref.query(SCHEMA);
    adminId = Number((await db.query("select id from public.members where email = 'admin@example.org'")).rows[0].id);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, upgraded);
    if (ref) await dropDatabase(ref, fresh);
  });

  it("is v33, with «תורנויות»'s tables there — empty but for the rows written into them", async () => {
    expect((await db.query("select public.schema_version() as v")).rows[0].v).toBe(33);
    // the old version's rota (v16 on; v19 its cohort that did not help; v19 on its item, moved by v24 into a run), and
    // v20's, v23's and v24's own written between the two runs
    const old = version >= 16 ? 1 : 0;
    const item = version >= 19 ? 1 : 0;
    const written: Record<string, number> = {
      rota_cohorts: old + (version === 19 ? 1 : 0) + 1, rota_prep_tasks: old + 1, rota_duties: old + 1, rota_groups: old, rota_staff_shifts: old,
      rota_cohort_duties: old + 1, rota_cohort_contacts: 1,
      rota_meal_settings: 1, rota_meal_items: 1, rota_shop_runs: item + 1, rota_shop_extras: item + 2,
      rota_lodgings: (version >= 31 ? 1 : 0) + 1, rota_lodging_stays: 1,
    };
    for (const t of ROTA_TABLES) {
      expect((await db.query(`select count(*)::int as n from public.${t}`)).rows[0].n, t).toBe(written[t] ?? 0);
    }
    expect((await db.query("select name, kind, gender, beds, map_x, map_y, map_angle from public.rota_lodgings order by id")).rows).toEqual([
      ...(version >= 31 ? [{ name: "קרוואן מלפני v33", kind: "caravan", gender: "f", beds: 6, map_x: null, map_y: null, map_angle: null }] : []),
      { name: "קרוואן לבדיקה", kind: "caravan", gender: "m", beds: 8, map_x: null, map_y: null, map_angle: null },
    ]);
    // nothing carried into the old edition's settings: its shifts are last year's
    expect((await db.query("select settings ? 'rota_shifts' as k from public.editions where id = $1", [ed])).rows[0].k).toBe(false);
    // v17 writes no title list into an edition: one with none keeps reading the default list
    expect((await db.query("select settings ? 'titles' as k from public.editions where id = $1", [ed])).rows[0].k).toBe(false);
  });

  it(version === 13
    ? "turns v13's availability by part of a day into marks per slot: «לא» wins every row it touches, «יכול/ה» only a row it covers whole"
    : `keeps v${version}'s availability per slot as it was`, async () => {
    if (version >= 14) {
      expect((await db.query(
        "select v.speaker_id, v.day, r.start_min, v.kind, v.note from public.slot_availability v join public.grid_rows r on r.id = v.row_id",
      )).rows.map((r) => ({ ...r, speaker_id: Number(r.speaker_id) }))).toEqual([{ speaker_id: s1, day: 1, start_min: 510, kind: "cannot", note: "לא בבקרים" }]);
      return;
    }
    const who = (id: number) => (id === s1 ? "s1" : id === s2 ? "s2" : String(id));
    const slots = (
      await db.query(
        `select v.speaker_id, v.day, r.start_min, v.kind, v.note, v.updated_by, r.edition_id = v.edition_id as same_edition
           from public.slot_availability v join public.grid_rows r on r.id = v.row_id
          order by v.speaker_id, v.day, r.start_min`,
      )
    ).rows;
    expect(slots.every((r) => r.same_edition && r.updated_by === null)).toBe(true); // nobody's act
    expect(slots.map((r) => `${who(Number(r.speaker_id))} ${r.day} ${r.start_min} ${r.kind} ${r.note ?? "-"}`)).toEqual([
      "s1 0 510 cannot -",
      "s1 1 390 cannot לא בבקרים", "s1 1 510 cannot לא בבקרים", "s1 1 600 cannot לא בבקרים", "s1 1 690 cannot לא בבקרים",
      "s1 2 1200 can ערב ולילה", "s1 2 1350 can ערב ולילה", "s1 2 1470 can ערב ולילה", "s1 2 1560 can ערב ולילה", "s1 2 1650 can ערב ולילה",
      "s1 3 390 can -", "s1 3 510 can -", "s1 3 600 can -", "s1 3 690 cannot -", "s1 3 870 cannot -", "s1 3 960 cannot -", "s1 3 1050 cannot -",
      "s1 4 510 can בבוקר", "s1 4 600 cannot -", "s1 4 690 can בבוקר",
      "s2 0 510 can דוגמה", "s2 0 600 can דוגמה", "s2 0 690 can דוגמה",
    ]);
    // the old table and its command are gone; the log keeps what v13 wrote; the approaches are as they were
    expect((await db.query("select to_regclass('public.availability') as t")).rows[0].t).toBeNull();
    expect((await db.query("select count(*)::int as n from pg_proc where proname = 'set_availability'")).rows[0].n).toBe(0);
    expect((await db.query("select detail from public.activity where entity = 'approaches' and kind = 'availability'")).rows.map((r) => r.detail)).toEqual([
      { speaker: s1, day: 1, part: "morning", kind: "cannot" },
    ]);
    expect((await db.query("select status, version from public.approaches where edition_id = $1 and speaker_id <> $2 order by speaker_id", [ed, s3])).rows).toEqual([
      { status: "claimed", version: 1 },
      { status: "claimed", version: 1 },
    ]);
  });

  it(version >= 15
    ? "keeps מכריכה לכריכה's week-long group as it was — its book, place, leader, sign-up and book order — with the window and the sign-up link"
    : "drops מכריכה לכריכה's per-session structure — once, saying what it dropped — and keeps the window and the sign-up link", async () => {
    if (version >= 15) {
      expect([...notices[0], ...notices[1]].filter((m) => m.includes("per-session"))).toEqual([]);
      expect((await db.query("select title, place, capacity, open from public.kk_groups where edition_id = $1", [ed])).rows).toEqual([
        { title: "ספר לבדיקה", place: "מקום לבדיקה", capacity: 3, open: true },
      ]);
      expect((await db.query("select l.kind, l.label from public.kk_leaders l join public.kk_groups g on g.id = l.group_id where g.edition_id = $1", [ed])).rows).toEqual([
        { kind: "staff", label: "צוות לבדיקה" },
      ]);
      expect((await db.query("select via from public.kk_signups where edition_id = $1", [ed])).rows).toEqual([{ via: "staff" }]);
      expect((await db.query("select copies, ordered_at is not null as ordered from public.book_orders")).rows).toEqual([{ copies: 3, ordered: true }]);
      expect((await db.query("select settings -> 'kk_window' as w from public.editions where id = $1", [ed])).rows[0].w).toEqual(kkWindow);
      await db.query("begin");
      try {
        await db.query("set local role anon");
        const f = (await db.query("select public.kk_form($1) as f", [kkToken])).rows[0].f;
        expect(f).toMatchObject({ open: true, groups: [{ title: "ספר לבדיקה", place: "מקום לבדיקה", full: false }], roster: [{ full_name: "חניך/ה לבדיקה" }] });
        expect(f.sessions).toHaveLength(8);
      } finally {
        await db.query("rollback");
      }
      return;
    }
    expect(notices[0].filter((m) => m.includes("per-session"))).toEqual([
      "מכריכה לכריכה by the week (v15): dropping the per-session tables — 1 tracks, 1 groups, 1 leaders, 1 sign-ups, 1 book orders",
    ]);
    expect(notices[1].filter((m) => m.includes("per-session"))).toEqual([]); // the second run finds nothing to drop
    expect((await db.query("select to_regclass('public.kk_tracks') as t")).rows[0].t).toBeNull();
    expect((await db.query("select count(*)::int as n from pg_proc where proname = 'kk_track_on_grid'")).rows[0].n).toBe(0);
    const signatures = async (fn: string) =>
      (await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows.map((r) => r.a);
    expect(await signatures("kk_add_group")).toEqual(["p_edition bigint, p_fields jsonb"]);
    expect(await signatures("kk_unplace")).toEqual(["p_edition bigint, p_roster bigint"]);
    for (const t of ["kk_groups", "kk_leaders", "kk_signups", "book_orders"]) {
      expect((await db.query(`select count(*)::int as n from public.${t}`)).rows[0].n, t).toBe(0);
    }
    expect((await db.query("select settings -> 'kk_window' as w from public.editions where id = $1", [ed])).rows[0].w).toEqual(kkWindow);
    expect((await db.query("select scope, revoked_at from public.share_links where edition_id = $1 order by scope", [ed])).rows).toEqual([
      { scope: "kk_signup", revoked_at: null },
      { scope: "schedule", revoked_at: null },
    ]);
    // the link opens the new form, its window still open
    await db.query("begin");
    try {
      await db.query("set local role anon");
      const f = (await db.query("select public.kk_form($1) as f", [kkToken])).rows[0].f;
      expect(f).toMatchObject({ open: true, groups: [], roster: [{ full_name: "חניך/ה לבדיקה" }] });
      expect(f.sessions).toHaveLength(8);
    } finally {
      await db.query("rollback");
    }
  });

  it("keeps v18's pickup time in minutes (written between the runs) — and v26 drops its day pairs: the old version's owners go with the table and its two functions, the log keeps its line", async () => {
    expect((await db.query("select to_regclass('public.day_owners') as t")).rows[0].t).toBeNull();
    expect((await db.query("select detail from public.activity where kind = 'day_owners'")).rows).toHaveLength(1);
    // the old row's words as they were; the minutes written after the first run still there
    expect((await db.query("select t.pickup_address, t.pickup_time, t.driver_name, t.driver_phone, t.pickup_min from public.transport_details t join public.lessons l on l.id = t.lesson_id where l.edition_id = $1", [ed])).rows).toEqual([
      { pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: "נהג/ת לדוגמה", driver_phone: null, pickup_min: 435 },
    ]);
    // the new commands are there, each once — and v25 dropped set_transport_details
    const count = async (fn: string) => (await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows[0].n;
    for (const fn of ["set_availability_ranges", "set_transport_request", "set_transport_driver", "set_payment", "set_slot_availability", "decide_payments", "get_transports_for"]) {
      expect(await count(fn), fn).toBe(1);
    }
    for (const fn of ["set_transport_details", "set_day_owners", "mark_day_seen"]) expect(await count(fn), fn).toBe(0);
  });

  it("adds v19's own: the old rows' new columns at their defaults, pptx in the bucket's list — and a second run keeps what v19 wrote", async () => {
    // the old rows: no public words, no approval to appear, no note for guests, every file a source
    expect((await db.query("select public_bio from public.speakers where id = any ($1) order by id", [[s1, s2]])).rows).toEqual([{ public_bio: null }, { public_bio: null }]);
    expect((await db.query("select public_ok from public.approaches where edition_id = $1 and speaker_id = any ($2) order by speaker_id", [ed, [s1, s2]])).rows).toEqual([
      { public_ok: false }, { public_ok: false },
    ]);
    expect((await db.query("select public_note from public.lessons where edition_id = $1", [ed])).rows).toEqual([{ public_note: null }]);
    expect((await db.query("select kind from public.source_files")).rows).toEqual([{ kind: "source" }]);
    if (version >= 16) {
      expect((await db.query("select can_drive from public.rota_cohorts where letter = 'א'")).rows).toEqual([{ can_drive: false }]);
    }
    expect((await db.query("select text, kind, qty from public.rota_prep_tasks order by id")).rows).toEqual([
      ...(version >= 16 ? [{ text: "הכנה לבדיקה", kind: "task", qty: null }] : []),
      { text: "משימה של ש לבדיקה", kind: "task", qty: null }, // v23's own (v19's item: a run's line now — v24's own test)
    ]);
    // the bucket: the old four types and pptx after them (a fresh install's order), still private
    expect((await db.query("select public, allowed_mime_types from storage.buckets where id = 'sources'")).rows).toEqual([
      { public: false, allowed_mime_types: ["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", PPTX] },
    ]);
    // the type check widened in place, the PowerPoint rule beside it
    expect((await db.query("select pg_get_constraintdef(oid) as c from pg_constraint where conname = 'source_files_mime_check'")).rows[0].c).toContain(PPTX);
    expect((await db.query("select pg_get_constraintdef(oid) as c from pg_constraint where conname = 'source_files_pptx_kind'")).rows).toEqual([
      { c: `CHECK (((mime <> '${PPTX}'::text) OR (kind = 'presentation'::text)))` },
    ]);
    // what v19 wrote between the two runs survived the second: the photo (the same bytes), the approval, «נשלח לדפוס»
    const photo = (await db.query("select encode(image, 'base64') as b, uploaded_by, app.photo_ok(image) as ok from public.speaker_photos where speaker_id = $1", [s3])).rows;
    expect(photo.map((r) => ({ b: String(r.b).replace(/\n/g, ""), by: Number(r.uploaded_by), ok: r.ok }))).toEqual([{ b: photoBase64("clean"), by: adminId, ok: true }]);
    expect((await db.query("select public_ok, version from public.approaches where edition_id = $1 and speaker_id = $2", [ed, s3])).rows).toEqual([{ public_ok: true, version: 2 }]);
    // v29: the old approaches have no second handler; the one named after the first run stays
    expect((await db.query("select speaker_id = $2 as named, second_member_id is not null as second from public.approaches where edition_id = $1 group by 1, 2 order by 1", [ed, s3])).rows).toEqual([
      { named: false, second: false }, { named: true, second: true },
    ]);
    const sent = (await db.query("select settings -> 'reader_sent' as s from public.editions where id = $1", [ed])).rows[0].s;
    expect(sent).toEqual({ at: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/), by: adminId });
    expect((await db.query("select kind, detail from public.activity where entity = 'speakers' and entity_id = $1 and kind = 'photo'", [s3])).rows).toEqual([
      { kind: "photo", detail: { set: true } },
    ]);
    // the new commands are there, each once; register_source_file has its one new signature
    const count = async (fn: string) => (await db.query("select count(*)::int as n from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows[0].n;
    for (const fn of ["set_reader_sent", "set_speaker_photo", "get_speaker_photo", "set_public_ok", "register_source_file", "schedule_view"]) {
      expect(await count(fn), fn).toBe(1);
    }
    expect((await db.query("select pg_get_function_identity_arguments('public.register_source_file'::regproc) as a")).rows[0].a).toBe(
      "p_edition bigint, p_lesson bigint, p_path text, p_display_name text, p_pages integer, p_kind text",
    );
  });

  it("adds v20's own: the cohorts' help converted to the duties they help in, the diets, the flag and the staff's kind gone, the numbers TBD — and a second run keeps what v20 wrote", async () => {
    const cols = (await db.query("select table_name || '.' || column_name as c from information_schema.columns where table_schema = 'public' and table_name in ('rota_cohorts', 'rota_staff_shifts')")).rows.map((r) => r.c);
    for (const gone of ["rota_cohorts.diets", "rota_cohorts.helps_rota", "rota_staff_shifts.kind"]) expect(cols, gone).not.toContain(gone);
    const helps = (await db.query(
      "select c.letter || ':' || d.name as x from public.rota_cohort_duties x join public.rota_cohorts c on c.id = x.cohort_id join public.rota_duties d on d.id = x.duty_id order by 1",
    )).rows.map((r) => r.x);
    // v16–v19's helping cohort: every duty of its edition; v19's that did not: none; v20's own, written between the runs: as written
    expect(helps).toEqual([...(version >= 16 ? ["א:מטבח לבדיקה"] : []), "ש:נקיון לבדיקה"]);
    if (version >= 16) {
      expect((await db.query("select trainees, diet_veg, diet_gf, diet_both, contact_name from public.rota_cohorts where letter = 'א'")).rows).toEqual([
        { trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null },
      ]);
      expect((await db.query("select name, start_min, end_min from public.rota_staff_shifts")).rows).toEqual([{ name: "צוות לבדיקה", start_min: 510, end_min: 870 }]); // the lead's row, a shift now
      expect((await db.query("select number, size from public.rota_groups")).rows).toEqual([{ number: 1, size: 8 }]);
    }
    expect((await db.query("select trainees, diet_veg, diet_gf, diet_both, contact_name from public.rota_cohorts where letter = 'ש'")).rows).toEqual([
      { trainees: 20, diet_veg: 3, diet_gf: 2, diet_both: 1, contact_name: "איש/אשת קשר לבדיקה" },
    ]);
    expect((await db.query("select phone from public.rota_cohort_contacts")).rows).toEqual([{ phone: "555 0100 91" }]);
    // the new functions there, each once; set_rota_contact's one signature
    const sigs = async (fn: string) => (await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [fn])).rows.map((r) => r.a);
    expect(await sigs("set_rota_contact")).toEqual(["p_kind text, p_id bigint, p_phone text"]);
    expect(await sigs("rota_split_cohort")).toEqual(["p_edition bigint, p_cohort bigint, p_sizes integer[]"]);
    expect((await db.query("select count(*)::int as n from pg_proc where proname = 'rota_clean_diets'")).rows[0].n).toBe(0);
  });

  it("adds v23's own: each old task moved to its group's cohort, the group's column gone with its key and index, every cohort's staff TBD — and a second run keeps what v23 wrote", async () => {
    const cols = (await db.query("select column_name as c from information_schema.columns where table_schema = 'public' and table_name = 'rota_prep_tasks'")).rows.map((r) => r.c);
    expect(cols).toContain("cohort_id");
    expect(cols).not.toContain("group_id");
    expect((await db.query("select conname, pg_get_constraintdef(oid) as d from pg_constraint where conrelid = 'public.rota_prep_tasks'::regclass and contype = 'f' order by conname")).rows).toEqual([
      { conname: "rota_prep_tasks_cohort_fk", d: "FOREIGN KEY (cohort_id, edition_id) REFERENCES rota_cohorts(id, edition_id) ON DELETE SET NULL (cohort_id)" },
      { conname: "rota_prep_tasks_edition_id_fkey", d: "FOREIGN KEY (edition_id) REFERENCES editions(id) ON DELETE CASCADE" },
    ]);
    expect((await db.query("select indexname from pg_indexes where tablename = 'rota_prep_tasks' order by 1")).rows.map((r) => r.indexname)).toEqual([
      "rota_prep_tasks_cohort", "rota_prep_tasks_edition", "rota_prep_tasks_pkey",
    ]);
    const tasks = (await db.query(
      "select t.text, t.kind, c.letter from public.rota_prep_tasks t left join public.rota_cohorts c on c.id = t.cohort_id order by t.id",
    )).rows;
    // v16–v22's task of a group: its group's cohort; the item: none; v23's own, written between the runs: as written
    expect(tasks).toEqual([
      ...(version >= 16 ? [{ text: "הכנה לבדיקה", kind: "task", letter: "א" }] : []),
      { text: "משימה של ש לבדיקה", kind: "task", letter: "ש" },
    ]);
    const staff = "select staff, staff_diet_veg, staff_diet_gf, staff_diet_both, staff_lodge_m, staff_lodge_f from public.rota_cohorts where letter = $1";
    if (version >= 16) {
      expect((await db.query(staff, ["א"])).rows).toEqual([{ staff: null, staff_diet_veg: null, staff_diet_gf: null, staff_diet_both: null, staff_lodge_m: null, staff_lodge_f: null }]);
    }
    expect((await db.query(staff, ["ש"])).rows).toEqual([{ staff: 5, staff_diet_veg: 1, staff_diet_gf: 1, staff_diet_both: 0, staff_lodge_m: 2, staff_lodge_f: 3 }]);
    // the guard holds the staff's rules on the upgraded database too
    const refused = async (sql: string) => {
      await db.query("savepoint s");
      try {
        await db.query(sql);
        return "ok";
      } catch (e) {
        return (e as { message: string }).message;
      } finally {
        await db.query("rollback to savepoint s");
      }
    };
    await db.query("begin");
    try {
      expect(await refused("update public.rota_cohorts set staff = 4 where letter = 'ש'")).toBe("rota_lodging_exceed");
      expect(await refused("update public.rota_cohorts set staff_diet_both = 2 where letter = 'ש'")).toBe("rota_staff_diets_exceed");
    } finally {
      await db.query("rollback");
    }
  });

  it("adds v24's own: v19–v23's item moved into a run «מוצ״ש» as its line, «נקנה» and its quantity kept, once — and a second run keeps what v24 wrote", async () => {
    const runs = (await db.query("select name, day, time_min from public.rota_shop_runs order by id")).rows;
    expect(runs).toEqual([...(version >= 19 ? [{ name: "מוצ״ש", day: -1, time_min: 1260 }] : []), { name: "שני לבדיקה", day: 1, time_min: 600 }]);
    const extras = (await db.query("select r.name as run, x.kind, x.name, x.qty, x.line_key, x.bought from public.rota_shop_extras x join public.rota_shop_runs r on r.id = x.run_id order by x.id")).rows;
    expect(extras).toEqual([
      // the item, moved by the first run — the second found none (one line, not two)
      ...(version >= 19 ? [{ run: "מוצ״ש", kind: "line", name: "פריט לבדיקה", qty: "3 (לבדיקה)", line_key: null, bought: true }] : []),
      { run: "שני לבדיקה", kind: "line", name: "שורה לבדיקה", qty: "1", line_key: null, bought: false },
      { run: "שני לבדיקה", kind: "mark", name: null, qty: null, line_key: 'פריט תפריט לבדיקה|ק"ג', bought: true },
    ]);
    expect((await db.query("select day, start_min, kind, base_n, catering_sent_at from public.rota_meal_settings")).rows).toEqual([{ day: 1, start_min: 1140, kind: "cook", base_n: 40, catering_sent_at: null }]);
    expect((await db.query("select name, qty::text as qty, unit, diet from public.rota_meal_items")).rows).toEqual([{ name: "פריט תפריט לבדיקה", qty: "2.5", unit: 'ק"ג', diet: "gf" }]);
    expect((await db.query("select count(*)::int as n from public.rota_prep_tasks where kind = 'item'")).rows[0].n).toBe(0);
    // and the guard refuses an item on the upgraded database too
    await db.query("begin");
    try {
      await expect(db.query("insert into public.rota_prep_tasks (edition_id, text, kind) values ($1, 'פריט', 'item')", [ed])).rejects.toThrow("bad_value");
    } finally {
      await db.query("rollback");
    }
  });

  it("adds v21's own: the old edition's logistics member writes the roster, the window, a placing and the sign-up link — never a schedule link or a group", async () => {
    await db.query("begin");
    try {
      await db.query("insert into public.members (email, display_name, role, edition_id) values ('logistics@example.org', 'לוגיסטיקה לבדיקה', 'logistics', $1)", [ed]);
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", email: "logistics@example.org", app_metadata: { provider: "google" } })]);
      const step = async (sql: string, params: unknown[] = []) => {
        await db.query("savepoint s");
        try {
          await db.query(sql, params);
          await db.query("release savepoint s");
          return "ok";
        } catch (e) {
          await db.query("rollback to savepoint s");
          const err = e as { code?: string; message: string };
          return err.code === "P0001" ? err.message : (err.code ?? "error");
        }
      };
      expect(await step("insert into public.roster (edition_id, full_name) values ($1, 'חניך/ה מהלוגיסטיקה')", [ed])).toBe("ok");
      expect(await step("select public.kk_set_window($1, now() - interval '1 day', now() + interval '20 days')", [ed])).toBe("ok");
      expect(await step("select public.kk_place((select id from public.kk_groups where edition_id = $1 limit 1), (select id from public.roster where full_name = 'חניך/ה מהלוגיסטיקה'))", [ed])).toBe(version >= 15 ? "ok" : "stale");
      expect(await step("select public.issue_link($1, 'kk_signup')", [ed])).toBe("ok");
      expect(await step("select public.issue_link($1, 'schedule')", [ed])).toBe("forbidden");
      expect(await step("select public.kk_add_group($1, '{}')", [ed])).toBe("forbidden");
    } finally {
      await db.query("rollback");
    }
  });

  it("adds v22's own: the role check widened in place, once — «צוות לוגיסטיקה» added and deciding; the logistics trainee and the edition's admin no longer decide", async () => {
    // one check on the role, by its name — replaced, never a second beside the old one
    expect((await db.query("select conname, pg_get_constraintdef(oid) as c from pg_constraint where conrelid = 'public.members'::regclass and pg_get_constraintdef(oid) like '%role%'")).rows).toEqual([
      { conname: "members_role_check", c: "CHECK ((role = ANY (ARRAY['admin'::text, 'content'::text, 'logistics'::text, 'logistics_staff'::text])))" },
    ]);
    expect((await db.query("select email, role, active from public.members where email <> 'area.owner@example.org' order by email")).rows).toEqual([   // v26's own: aside
      { email: "admin@example.org", role: "admin", active: true },
      { email: "content@example.org", role: "content", active: true },
    ]);
    await db.query("begin");
    try {
      await db.query("insert into public.members (email, display_name, role, edition_id) values ('logistics@example.org', 'לוגיסטיקה לבדיקה', 'logistics', $1), ('staff@example.org', 'צוות לוגיסטיקה לבדיקה', 'logistics_staff', $1)", [ed]);
      const room = Number((await db.query("select id from public.rooms where edition_id = $1 limit 1", [ed])).rows[0].id);
      const lesson = Number((await db.query(
        "insert into public.lessons (edition_id, state, day, start_min, end_min, room_id, pay_amount, transport, approval) values ($1, 'closed', 2, 510, 600, $2, 300, 'none', 'pending') returning id",
        [ed, room],
      )).rows[0].id);
      const step = async (who: string, sql: string, params: unknown[] = []) => {
        await db.query("savepoint s");
        try {
          await db.query("set local role authenticated");
          await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", email: who, app_metadata: { provider: "google" } })]);
          await db.query(sql, params);
          await db.query("release savepoint s");
          return "ok";
        } catch (e) {
          await db.query("rollback to savepoint s");
          const err = e as { code?: string; message: string };
          return err.code === "P0001" ? err.message : (err.code ?? "error");
        } finally {
          await db.query("reset role");
        }
      };
      const decide = "select public.decide_payments(array[$1::bigint], array[(select version from public.lessons where id = $1)], 'approved')";
      // the edition start_edition made (real, live): its logistics trainee and its content member are refused; the staff decide
      expect(await step("logistics@example.org", decide, [lesson])).toBe("forbidden");
      expect(await step("content@example.org", decide, [lesson])).toBe("forbidden");
      expect(await step("staff@example.org", decide, [lesson])).toBe("ok");
      expect((await db.query("select approval, m.email from public.lessons l join public.members m on m.id = l.approved_by where l.id = $1", [lesson])).rows).toEqual([
        { approval: "approved", email: "staff@example.org" },
      ]);
      expect(await step("staff@example.org", "select public.set_paid($1, true)", [lesson])).toBe("ok"); // and mark it paid, as logistics does
    } finally {
      await db.query("rollback");
    }
  });

  it("keeps every other row it held, and seeds nothing — «נקודות לשיחה» stay the code's own text until edited", async () => {
    // (and «נשלח לדפוס», which v19 wrote between the two runs)
    expect((await db.query("select settings from public.editions where id = $1", [ed])).rows[0].settings).toEqual({
      lesson_minutes: 75, row_minutes: 90, kk_window: kkWindow, reader_sent: { at: expect.any(String), by: adminId },
    });
    expect((await db.query("select count(*)::int as n from public.roster where edition_id = $1", [ed])).rows[0].n).toBe(1);
    expect((await db.query("select kind, title from public.lessons where edition_id = $1", [ed])).rows).toEqual([{ kind: "memorial", title: "זמן זיכרון" }]);
    expect((await db.query("select display_name, fallen_id from public.source_files")).rows).toEqual([{ display_name: "שער.pdf", fallen_id: null }]);
    expect((await db.query("select purged_at from public.editions where id = $1", [ed])).rows).toEqual([{ purged_at: null }]);
    expect((await db.query("select active from public.members where email = 'content@example.org'")).rows).toEqual([{ active: true }]);
    expect((await db.query("select t.pickup_address, t.driver_name from public.transport_details t join public.lessons l on l.id = t.lesson_id where l.edition_id = $1", [ed])).rows).toEqual([{ pickup_address: "כתובת לדוגמה", driver_name: "נהג/ת לדוגמה" }]);
    // start_edition keeps its one signature
    expect((await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'start_edition'")).rows).toEqual([
      { a: "p_label text, p_start_date date, p_first_day_from integer, p_room text, p_deactivate_team boolean" },
    ]);
  });

  it("v25: makes the old requests' transports logistics' own, once — «התבקשה» or «סודרה» (arranged with a driver), no approval of a transport alone, a payment's own kept — nothing personal lost, the second run changing nothing", async () => {
    const rows = (await db.query(
      `select l.id, l.approval, l.approval_note is not null as noted, l.transport, l.transport_arranged as arranged, l.version,
              t.pickup_address, t.driver_name
         from public.lessons l left join public.transport_details t on t.lesson_id = l.id where l.edition_id = $1`,
      [moved.edition],
    )).rows;
    const by = new Map(rows.map((r) => [Number(r.id), r]));
    for (const [key, amount, , approvalBefore, details] of MOVED) {
      const r = by.get(moved[key])!;
      const [approval, transport, arranged, noted] = MOVED_TO[key];
      expect({ approval: r.approval, transport: r.transport, arranged: r.arranged, noted: r.noted }, key).toEqual({ approval, transport, arranged, noted });
      // every word of the old row kept — the address, the driver (a driver left on a requested one too)
      expect(r.pickup_address, key).toBe(details ? "כתובת לבדיקה" : null);
      expect(r.driver_name, key).toBe(details?.driver ? "נהג/ת לבדיקה" : null);
      // a version per change, once: the second run moved nothing again (a v25 base: nothing to move at all)
      const changes = version >= 25 ? 0 : (arranged ? 1 : 0) + (amount == null && approvalBefore !== "none" ? 1 : 0);
      expect(r.version, key).toBe(1 + changes);
    }
    // the column moved and went; the lessons' check holds every row
    expect((await db.query("select count(*)::int as n from information_schema.columns where table_schema = 'public' and table_name = 'transport_details' and column_name = 'arranged'")).rows[0].n).toBe(0);
    expect((await db.query("select count(*)::int as n from public.lessons where transport_arranged and transport = 'none'")).rows[0].n).toBe(0);
    // and logistics of that edition read every transport asked, whatever its payment's approval
    await db.query("begin");
    try {
      await db.query("insert into public.members (email, display_name, role, edition_id) values ('moved.logistics@example.org', 'לוגיסטיקה לבדיקה', 'logistics', $1)", [moved.edition]);
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "authenticated", email: "moved.logistics@example.org", app_metadata: { provider: "google" } })]);
      const list = (await db.query("select public.get_transports_for($1) as t", [moved.edition])).rows[0].t as { lesson_id: number; state: string }[];
      const asked = MOVED.filter(([, , transport]) => transport !== "none").map(([key]) => [moved[key], MOVED_TO[key][2] ? "arranged" : "requested"]);
      const order = (a: (string | number)[], b: (string | number)[]) => Number(a[0]) - Number(b[0]);
      expect(list.map((x) => [Number(x.lesson_id), x.state]).sort(order)).toEqual(asked.sort(order));
    } finally {
      await db.query("rollback");
      await db.query("reset role");
    }
  });

  it("adds v26's own: each old approach touched when its last line of the log says, no follow-up or asked-at time on an old row — and a second run keeps what v26 wrote", async () => {
    // the old approaches (s1, s2 — claimed on the base): touched_at is the time of their last line of the log — s1's own
    // (v26's follow-up between the runs touched it again), s2's a pitch's, three days after its own (not «תקוע» since the claim)
    const touched = (await db.query(
      `select a.speaker_id, a.touched_at = (select max(x.at) from public.activity x where x.entity = 'approaches' and x.entity_id = a.id and x.at <= a.touched_at) as by_log,
              a.touched_at = (select max(x.at) from public.activity x where x.entity = 'pitches' and x.detail ->> 'approach' = a.id::text) as by_pitch
         from public.approaches a where a.edition_id = $1 and a.speaker_id = any ($2) order by a.speaker_id`, [ed, [s1, s2]])).rows;
    // (a v26 base keeps touched_at itself — the backfill ran on its own base: s2's is its own last line, the pitch's line
    // written straight into the log after it never touched it)
    expect(touched.map((r) => [r.by_log, r.by_pitch])).toEqual(version >= 26 ? [[true, null], [true, false]] : [[true, null], [false, true]]);
    // no follow-up on an old row (s1's is v26's own, below); no asked-at time on an old lesson
    expect((await db.query("select to_char(follow_up_on, 'YYYY-MM-DD') as f from public.approaches where edition_id = $1 and speaker_id <> $2 order by speaker_id", [ed, s1])).rows.map((r) => r.f)).toEqual([null, null]);
    expect((await db.query("select count(*)::int as n from public.lessons where transport_asked_at is not null or pay_asked_at is not null")).rows[0].n).toBe(0);
    // v30: no old lesson is taken for «בלי תשלום» saved
    expect((await db.query("select count(*)::int as n from public.lessons where pay_none")).rows[0].n).toBe(0);
    // what v26 wrote between the two runs survived the second
    expect((await db.query("select r.priority, r.note, m.email, r.created_by from public.speaker_recommendations r join public.members m on m.id = r.suggested_to where r.edition_id = $1 and r.speaker_id = $2", [ed, s2])).rows).toEqual([
      { priority: "high", note: "נושא לבדיקה", email: "content@example.org", created_by: String(adminId) },
    ]);
    expect((await db.query("select o.area, m.email from public.logistics_area_owners o join public.members m on m.id = o.member_id where o.edition_id = $1", [ed])).rows).toEqual([{ area: "rota", email: "area.owner@example.org" }]);
    expect((await db.query("select member_id from public.logistics_visits where edition_id = $1", [ed])).rows).toEqual([{ member_id: String(adminId) }]);
    expect((await db.query("select to_char(follow_up_on, 'YYYY-MM-DD') as f from public.approaches where edition_id = $1 and speaker_id = $2", [ed, s1])).rows).toEqual([{ f: "2027-02-10" }]);
  });

  it("ends with exactly a fresh install's catalog: tables, constraints, policies, functions, privileges, Realtime", async () => {
    const [a, b] = [await fingerprint(db), await fingerprint(ref)];
    expect(a.length).toBeGreaterThan(500);
    expect(a).toContain("pub slot_availability");
    expect(a).toContain("idx CREATE UNIQUE INDEX kk_leaders_trainee ON public.kk_leaders USING btree (roster_id) WHERE (roster_id IS NOT NULL)");
    expect(a).toContain("con rota_assignments rota_assignments_one_duty UNIQUE (edition_id, day, shift, group_id)");
    // v18: the pickup time in minutes; v26: no day owners — and its three tables, none of them published
    expect(a).toContain("con transport_details transport_details_pickup_min_check CHECK (((pickup_min >= 0) AND (pickup_min <= 1830)))");
    expect(a.filter((x) => x.includes("day_owners"))).toEqual([]);
    expect(a).toContain("con speaker_recommendations speaker_recommendations_edition_id_speaker_id_key UNIQUE (edition_id, speaker_id)");
    expect(a).toContain("con logistics_area_owners logistics_area_owners_pkey PRIMARY KEY (edition_id, area)");
    expect(a).toContain("con logistics_visits logistics_visits_pkey PRIMARY KEY (edition_id, member_id)");
    expect(a).toContain("col approaches.touched_at timestamp with time zone NO now() NEVER ");
    for (const t of ["speaker_recommendations", "logistics_area_owners", "logistics_visits"]) expect(a).not.toContain(`pub ${t}`);
    // v19: the photos' table, read by every member and never published; the old type check replaced, not doubled
    expect(a).toContain("pol public.speaker_photos speaker_photos_read PERMISSIVE authenticated SELECT ( SELECT app.is_member() AS is_member) ");
    expect(a).not.toContain("pub speaker_photos");
    expect(a.filter((x) => x.startsWith("con source_files source_files_mime_check "))).toHaveLength(1);
    expect(a.filter((x) => !b.includes(x))).toEqual([]);
    expect(b.filter((x) => !a.includes(x))).toEqual([]);
  });
});
