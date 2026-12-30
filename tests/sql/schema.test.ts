// supabase/schema.sql against a real PostgreSQL 16, as the roles a browser
// gets. Runs twice: under the old Supabase defaults (public roles granted
// everything) and the new ones (nothing) — the schema's own REVOKE/GRANT list
// must produce the same result under both.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";
import { REALTIME_TABLES } from "../../src/data/realtime";
import { SCHEMA, as, dropDatabase, emailPassword, freshDatabase, google, linkedPassword, sqlstate, type Regime } from "./db";

const ADMIN = "Admin.Person@Example.org"; // mixed case on purpose: stored and matched lower-case
const CONTENT = "content.person@example.org";
const STRANGER = "stranger@example.org";
const OTHER_YEAR = "other.year@example.org";
const EDITION_ADMIN = "edition.admin@example.org";
const PEER_ADMIN = "peer.admin@example.org";

// What each API role may execute — the complete list. A new browser-callable
// function means updating this on purpose. v6 (the speaker pool) added
// answer_handover … vet_speakers to the public list, and may_see_contacts —
// the contacts policy's predicate, which the policy runs as the browser's role.
// v7 (from placement to arrival) added decide_payments, get_transport_details,
// mark_confirm_sent, set_confirm_template, set_duty_phrases, set_escort,
// set_paid, set_payment, set_sources and set_transport_details, and
// may_see_transport — the transport details policy's predicate.
// v8 (outputs and knowledge) added get_contacts_for — the outputs' phones, in
// one invoker call under the contacts policy.
// v9 (links without an account, מכריכה לכריכה) gave anon — for the first time —
// the six link functions, keyed by a token alone (tests/sql/links.test.ts), and
// the signed-in roles issue_link, revoke_link, load_kk and the kk writes.
// v10 (sources and the reader) added register_source_file, remove_source_file,
// set_reader_cover and set_reader_headers, and the three predicates the
// policies on storage.objects call as the browser's role: may_read_source,
// may_upload_source, may_delete_source (tests/sql/sources.test.ts).
// v11 (memorial times and logistics) added the fallen's writes (save_fallen,
// delete_fallen), their families' contacts (get_fallen_contacts — invoker,
// set_fallen_contacts), the memorial slots and plans (add/remove_memorial_slot,
// add/update/place/delete_memorial_plan, set_memorial_policy), the logistics
// screen's transports (get_transports_for — invoker), and the two policies'
// predicates, may_see_fallen and may_see_fallen_contacts (tests/sql/memorial.test.ts).
// v12 had two parts. The import of 5786 added import_commit and import_lookup — a global admin's, each
// checking it (tests/sql/import.test.ts) — and get_import_note (invoker: lesson_import_notes under the
// transport details' policy); every helper of the import stays in app, executable by no API role.
// After the week added «איך עבר» — save_lesson_review, load_reviews (invoker),
// speaker_reviews — the summary's edition_returning, purge_edition_private and
// start_edition_preview (the dry run); start_edition took a new argument
// (tests/sql/after.test.ts). No new app.* function is a browser's to run.
// v14 (the speakers rethought) replaced set_availability (a part of a day, the
// handler's) with set_slot_availability (one lesson row, any editor), and added
// set_call_template — «נקודות לשיחה», an edition admin's (tests/sql/speakers.test.ts,
// tests/sql/stages.test.ts).
// v15 (מכריכה לכריכה by the week) gave kk_add_group (p_edition, p_fields) and
// kk_unplace (p_edition, p_roster) new signatures; the old ones are dropped, so
// each name is still one function here — an overload left over would show twice.
// v16 («תורנויות», the campus duty roster) added load_rota and get_rota_contacts —
// both invoker, under the tables' policies — and set_rota_contact (a group head's
// phone) and set_rota_shifts (an edition admin's); and the two policies'
// predicates, may_write_rota and may_see_rota_contacts. app.rota_shift_active runs
// inside the assignments' guard only (tests/sql/rota.test.ts).
// v18 (the reset's data foundation) added five definer functions for the signed-in
// roles — set_day_owners and mark_day_seen (the days' owners), set_availability_ranges
// (availability written as time ranges), set_transport_request and set_transport_driver
// (the transport details in two parts) — and no app.* function; anon's surface is as
// it was: ping and the six link functions (tests/sql/reset.test.ts).
// v19 (the logistics home, and what the guests' site reads) added three definer
// functions — set_reader_sent («נשלח לדפוס»), set_speaker_photo and set_public_ok —
// and get_speaker_photo (invoker, under speaker_photos' policy); register_source_file
// took p_kind, its old signature dropped (still one function). No app.* function
// (app.photo_ok runs inside set_speaker_photo only); anon's surface is as it was —
// the guests read through schedule_view alone (tests/sql/v19.test.ts).
// v20 (the owner's logistics and presentations feedback) replaced set_rota_contact's signature — (p_kind, p_id,
// p_phone): a group head's phone or a cohort's staff contact's, still the one definer function, the old one dropped
// with its grant — and added rota_split_cohort (INVOKER: the caller's RLS and the guards, so no Advisor warning) and
// app.may_see_cohort_contacts (INVOKER: the cohorts' contacts' policy, run as the browser's role). No new definer
// function for any role; anon's surface is as it was — escort_view gained a key, not a door (tests/sql/v20.test.ts).
// v21 (the logistics areas' permissions) changed who passes inside existing functions and policies — set_escort,
// kk_set_window, kk_place, kk_unplace, issue_link, revoke_link, the roster's and share_links' policies — and added
// app.require_escort_writer and app.require_kk_registrar, run inside definer functions only: no list here changed
// (tests/sql/v21.test.ts).
// v22 («צוות לוגיסטיקה») changed who passes inside existing functions and policies — decide_payments above all — and
// added app.is_logistics_role, run inside definer functions only (the policies write the two roles out): no list here
// changed (tests/sql/v22.test.ts).
// v24 (meals, the caterer and shopping runs) added four tables of «תורנויות» written directly under RLS, and
// app.rota_is_meal, run inside their guards and start_edition only: no list of functions here changed — the tables'
// grants are below (tests/sql/rota.test.ts, tests/sql/food.test.ts).
// v25 (the transports logistics' own, the approval the payment's alone) DROPPED set_transport_details — a definer
// function no screen called, and a way around «only logistics arranges» — and replaced set_payment's signature (the
// amount alone; still one function, the old one dropped with its grant); app.require_transport_logistics runs inside
// set_transport_driver only. One definer function fewer for the signed-in roles (tests/sql/v25.test.ts).
// v26 (the week built speaker-first) DROPPED v18's set_day_owners and mark_day_seen (the day pairs left the
// database) and replaced the signatures of set_approach_status («לחזור ב-») and set_grid_rules (stale_days) — each
// still one function, the old one dropped with its grant. Three tables are written directly under RLS
// (speaker_recommendations, logistics_area_owners, logistics_visits — their grants below); app.touch_approach and
// app.touch_lesson run inside definer functions only, and the guards' functions are no API role's. Two definer
// functions fewer for the signed-in roles (tests/sql/v26.test.ts).
const ANON_FUNCTIONS = ["escort_pickup", "escort_tick", "escort_view", "kk_form", "kk_signup", "ping", "schedule_view"];
// v29 added one definer function: set_second_handler (a second handler beside the first; it asks who calls).
const AUTH_PUBLIC_FUNCTIONS = [
  "add_memorial_plan", "add_memorial_slot", "answer_handover", "claim_speaker", "close_lesson", "create_speaker", "decide_payments", "delete_fallen",
  "delete_memorial_plan", "edition_returning", "get_contacts_for", "get_fallen_contacts", "get_import_note", "get_rota_contacts", "get_speaker_contacts", "get_speaker_photo", "get_transport_details", "get_transports_for", "hand_over",
  "import_commit", "import_lookup", "issue_link", "kk_add_group", "kk_delete_group", "kk_place", "kk_set_window", "kk_unplace",
  "kk_update_group", "load_kk", "load_reviews", "load_rota", "load_week", "mark_confirm_sent", "move_lesson", "ping", "place_memorial_plan", "propose", "purge_edition_private",
  "register_source_file",
  "remove_memorial_slot", "remove_source_file", "reopen_lesson", "reshape", "revoke_link", "rota_split_cohort", "save_fallen", "save_lesson_review", "schema_version", "set_approach_status",
  "set_availability_ranges",
  "set_book_order", "set_call_template", "set_confirm_template", "set_default_room", "set_duty_phrases", "set_escort", "set_fallen_contacts",
  "set_grid_rules", "set_memorial_policy", "set_my_profile", "set_paid", "set_payment", "set_pitch", "set_public_ok", "set_reader_cover", "set_reader_headers", "set_reader_sent",
  "set_rota_contact", "set_rota_shifts", "set_second_handler", "set_slot_availability", "set_sources", "set_speaker_contacts", "set_speaker_photo", "set_transport_driver", "set_transport_request",
  "speaker_activity", "speaker_history",
  "speaker_matches", "speaker_reviews", "start_edition", "start_edition_preview", "team", "unpropose", "update_lesson", "update_memorial_plan", "update_speaker", "vet_speakers", "whoami",
];
const AUTH_APP_FUNCTIONS = [
  "can_see_edition", "is_global_admin", "is_member", "may_delete_source", "may_read_source", "may_see_cohort_contacts", "may_see_contacts", "may_see_fallen", "may_see_fallen_contacts",
  "may_see_rota_contacts", "may_see_transport", "may_upload_source", "may_write_rota", "my_email", "my_member_id", "my_role", "name_key",
];

describe.each<Regime>(["old", "new"])("schema under %s Supabase defaults", (regime) => {
  const dbName = `vw_schema_${regime}_${process.pid}`;
  let db: pg.Client;
  let edition: number;
  let otherEdition: number;

  beforeAll(async () => {
    db = await freshDatabase(dbName, regime);
    await db.query(SCHEMA);
    await db.query(SCHEMA); // idempotent: a second run must not fail
    await db.query("select app.add_admin($1)", [ADMIN]);
    await db.query("select app.add_admin($1)", [ADMIN]); // and neither must a second add
    const r = await db.query("insert into public.editions (label) values ('תשפ\"ז') returning id");
    edition = Number(r.rows[0].id);
    await db.query(
      "insert into public.members (email, display_name, role, edition_id) values ($1, 'חניך בדיקה', 'content', $2)",
      [CONTENT, edition],
    );
    otherEdition = Number((await db.query("insert into public.editions (label) values ('תשפ\"ו') returning id")).rows[0].id);
    await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, 'שנה אחרת', 'content', $2)", [OTHER_YEAR, otherEdition]);
    await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, 'מנהל/ת מחזור', 'admin', $2)", [EDITION_ADMIN, edition]);
    await db.query("insert into public.members (email, display_name, role, edition_id) values ($1, 'מנהל/ת נוסף/ת', 'admin', $2)", [PEER_ADMIN, edition]);
  });

  afterAll(async () => {
    if (db) await dropDatabase(db, dbName);
  });

  describe("catalog", () => {
    it("has RLS enabled on every table in public", async () => {
      const r = await db.query(`
        select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity`);
      expect(r.rows.map((x) => x.relname)).toEqual([]);
    });

    it("gives anon no privilege on any table, view or sequence", async () => {
      const r = await db.query(`
        select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
           and (has_table_privilege('anon', c.oid, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER')
                or (c.relkind = 'S' and has_sequence_privilege('anon', c.oid, 'USAGE, SELECT, UPDATE')))`);
      expect(r.rows).toEqual([]);
    });

    it("lets each API role execute exactly the listed functions", async () => {
      const exec = async (role: string, schema: string) =>
        (
          await db.query(
            `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = $2 and has_function_privilege($1, p.oid, 'EXECUTE') order by 1`,
            [role, schema],
          )
        ).rows.map((x) => x.proname);
      expect(await exec("anon", "public")).toEqual(ANON_FUNCTIONS);
      expect(await exec("anon", "app")).toEqual([]);
      expect(await exec("authenticated", "public")).toEqual(AUTH_PUBLIC_FUNCTIONS);
      expect(await exec("authenticated", "app")).toEqual(AUTH_APP_FUNCTIONS);
    });

    it("publishes to Realtime exactly the tables the grid listens to — no contacts, members, log, transport details, notes or snapshots", async () => {
      const rows = (
        await db.query(
          "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1",
        )
      ).rows.map((r) => r.tablename);
      // v14: availability per slot, in place of v6's table
      expect(rows).toEqual(["approaches", "lesson_speakers", "lessons", "pitches", "slot_availability", "speakers"]);
      expect(rows).toEqual([...REALTIME_TABLES].sort());
    });

    it("takes personal-data tables back out of Realtime if someone published them by hand", async () => {
      await db.query(
        "alter publication supabase_realtime add table public.speaker_contacts, public.members, public.roster, public.transport_details, public.export_snapshots, public.notes, public.milestones, " +
          "public.share_links, public.share_link_hits, public.escort_ticks, public.kk_groups, public.kk_leaders, public.kk_signups, public.book_orders, public.source_files, " +
          "public.fallen, public.fallen_contacts, public.memorial_plans, public.lesson_reviews, public.lesson_import_notes, " +
          // v16: every table of «תורנויות» — the group heads' phones among them
          "public.rota_cohorts, public.rota_presence, public.rota_groups, public.rota_group_contacts, public.rota_duties, public.rota_assignments, " +
          // v19: the speakers' photos; v20: the cohorts' duties and their contacts' phones (v18's days' owners: dropped in v26)
          "public.rota_staff_shifts, public.rota_prep_tasks, public.speaker_photos, public.rota_cohort_duties, public.rota_cohort_contacts, " +
          // v24: the food's four; v26: the recommendations, the areas' owners, the visits
          "public.rota_meal_settings, public.rota_meal_items, public.rota_shop_runs, public.rota_shop_extras, public.rota_lodgings, public.rota_lodging_stays, " +
          "public.speaker_recommendations, public.logistics_area_owners, public.logistics_visits",
      );
      await db.query(SCHEMA);
      const rows = (
        await db.query(
          "select tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' order by 1",
        )
      ).rows.map((r) => r.tablename);
      expect(rows).toEqual([...REALTIME_TABLES].sort());
    });

    it("pins search_path on every function in public and app — definer or invoker (Security Advisor, lint 0011)", async () => {
      const r = await db.query(`
        select n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname in ('public', 'app') and p.prokind in ('f', 'p')
           and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`);
      expect(r.rows).toEqual([]);
    });

    it("gives anon exactly six SECURITY DEFINER functions — the token-gated link functions; ping runs as the caller", async () => {
      const definer = async (role: string) =>
        (
          await db.query(
            `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname in ('public', 'app') and p.prosecdef and has_function_privilege($1, p.oid, 'EXECUTE') order by 1`,
            [role],
          )
        ).rows.map((x) => x.proname);
      expect(await definer("anon")).toEqual(["escort_pickup", "escort_tick", "escort_view", "kk_form", "kk_signup", "schedule_view"]);
      expect((await db.query("select prosecdef from pg_proc where oid = 'public.ping()'::regprocedure")).rows[0].prosecdef).toBe(false);
    });

    it("reads «תורנויות» as the caller (load_rota, get_rota_contacts: invoker, stable) — only the two writes are definer; v20's split and the cohorts' contacts' rule are invoker", async () => {
      const fn = async (sig: string) => (await db.query("select prosecdef, provolatile from pg_proc where oid = $1::regprocedure", [sig])).rows[0];
      expect(await fn("public.load_rota(bigint)")).toEqual({ prosecdef: false, provolatile: "s" });
      expect(await fn("public.get_rota_contacts(bigint)")).toEqual({ prosecdef: false, provolatile: "s" });
      expect((await fn("public.set_rota_contact(text, bigint, text)")).prosecdef).toBe(true);
      expect((await fn("public.set_rota_shifts(bigint, jsonb)")).prosecdef).toBe(true);
      // v20: the one signature of set_rota_contact (the old (bigint, text) dropped), the split as the caller, volatile
      expect((await db.query("select pg_get_function_identity_arguments(p.oid) as a from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'set_rota_contact'")).rows)
        .toEqual([{ a: "p_kind text, p_id bigint, p_phone text" }]);
      expect(await fn("public.rota_split_cohort(bigint, bigint, integer[])")).toEqual({ prosecdef: false, provolatile: "v" });
      expect(await fn("app.may_see_cohort_contacts(bigint)")).toEqual({ prosecdef: false, provolatile: "s" });
      expect((await fn("app.rota_cohort_duties_guard()")).prosecdef).toBe(false);
    });

    it("v18: its three remaining functions are definer, each one signature; the transports' read stays the caller's (v26 dropped the two of the day owners, and their table)", async () => {
      const fns = (
        await db.query(
          `select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as f, p.prosecdef
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = any ($1) order by 1`,
          [["set_day_owners", "mark_day_seen", "set_availability_ranges", "set_transport_request", "set_transport_driver"]],
        )
      ).rows;
      expect(fns).toEqual([
        { f: "set_availability_ranges(p_edition bigint, p_speaker bigint, p_days integer[], p_ranges jsonb, p_rest text)", prosecdef: true },
        { f: "set_transport_driver(p_lesson bigint, p_fields jsonb)", prosecdef: true },
        { f: "set_transport_request(p_lesson bigint, p_fields jsonb)", prosecdef: true },
      ]);
      const read = (await db.query("select prosecdef, provolatile from pg_proc where oid = 'public.get_transports_for(bigint)'::regprocedure")).rows[0];
      expect(read).toEqual({ prosecdef: false, provolatile: "s" });
      expect((await db.query("select to_regclass('public.day_owners') as t")).rows[0].t).toBeNull();
      // the pickup time in minutes: one nullable column, inside the grid's day
      expect((await db.query("select pg_get_constraintdef(oid) as c from pg_constraint where conname = 'transport_details_pickup_min_check'")).rows).toEqual([
        { c: "CHECK (((pickup_min >= 0) AND (pickup_min <= 1830)))" },
      ]);
    });

    it("v26: the replaced signatures are one each; the three new tables' policies — the team reads recommendations and owners, a visit is its member's alone; the guards and touch helpers are no API role's", async () => {
      const sig = async (name: string) =>
        (await db.query("select pg_get_function_identity_arguments(p.oid) as a, p.prosecdef from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = $1", [name])).rows;
      expect(await sig("set_approach_status")).toEqual([{ a: "p_approach bigint, p_version integer, p_status text, p_note text, p_follow_up date, p_set_follow_up boolean", prosecdef: true }]);
      expect(await sig("set_grid_rules")).toEqual([{ a: "p_edition bigint, p_gender_tolerance integer, p_max_category_per_day integer, p_stale_days integer", prosecdef: true }]);
      const pols = (await db.query(
        "select tablename, policyname, cmd from pg_policies where schemaname = 'public' and tablename in ('speaker_recommendations', 'logistics_area_owners', 'logistics_visits') order by 1, 2",
      )).rows.map((r) => `${r.tablename}.${r.policyname}:${r.cmd}`);
      expect(pols).toEqual([
        "logistics_area_owners.logistics_area_owners_delete:DELETE", "logistics_area_owners.logistics_area_owners_insert:INSERT",
        "logistics_area_owners.logistics_area_owners_read:SELECT", "logistics_area_owners.logistics_area_owners_update:UPDATE",
        "logistics_visits.logistics_visits_insert:INSERT", "logistics_visits.logistics_visits_read:SELECT", "logistics_visits.logistics_visits_update:UPDATE",
        "speaker_recommendations.speaker_recommendations_delete:DELETE", "speaker_recommendations.speaker_recommendations_insert:INSERT",
        "speaker_recommendations.speaker_recommendations_read:SELECT", "speaker_recommendations.speaker_recommendations_update:UPDATE",
      ]);
      for (const f of ["app.touch_approach(bigint, bigint)", "app.touch_lesson(bigint)", "app.speaker_recommendations_guard()", "app.logistics_area_owners_guard()", "app.logistics_visits_guard()"]) {
        for (const role of ["anon", "authenticated"]) {
          expect((await db.query("select has_function_privilege($1, $2::regprocedure, 'EXECUTE') as x", [role, f])).rows[0].x, `${role} ${f}`).toBe(false);
        }
      }
    });
  });

  describe("anon (the publishable key, no sign-in)", () => {
    it("can ping (and call the link functions — tests/sql/links.test.ts), and reach nothing else", async () => {
      await as(db, "anon", null, async (q) => {
        expect((await q("select public.ping() as v")).rows[0].v).toBe("ok");
        expect(await sqlstate(q("select * from public.members"))).toBe("42501");
        expect(await sqlstate(q("select * from public.editions"))).toBe("42501");
        expect(await sqlstate(q("select public.whoami()"))).toBe("42501");
        expect(await sqlstate(q("select app.add_admin('x@example.org')"))).toBe("42501");
        for (const t of ["share_links", "share_link_hits", "escort_ticks", "kk_groups", "kk_leaders", "kk_signups", "book_orders", "roster", "lessons", "fallen", "fallen_contacts", "memorial_plans", "lesson_reviews", "lesson_import_notes", "slot_availability",
                         "rota_cohorts", "rota_presence", "rota_groups", "rota_group_contacts", "rota_duties", "rota_assignments", "rota_staff_shifts", "rota_prep_tasks",
                         "rota_cohort_duties", "rota_cohort_contacts",
                         "rota_meal_settings", "rota_meal_items", "rota_shop_runs", "rota_shop_extras", "rota_lodgings", "rota_lodging_stays", // v24, v31
                         "transport_details", "speaker_photos",
                         "speaker_recommendations", "logistics_area_owners", "logistics_visits"]) { // v26
          expect(await sqlstate(q(`select * from public.${t}`)), t).toBe("42501");
        }
        expect(await sqlstate(q("select public.issue_link(1, 'schedule')"))).toBe("42501");
        expect(await sqlstate(q("select public.load_kk(1)"))).toBe("42501");
        expect(await sqlstate(q("select app.link_for('x', 'escort')"))).toBe("42501");
        // v12: nothing of «איך עבר», the purge or the dry run; v14: no slot of availability, no call's points
        for (const f of ["public.load_reviews(1)", "public.speaker_reviews(1)", "public.edition_returning(1)", "public.purge_edition_private(1, 'x')", "public.start_edition_preview()",
                         "public.save_lesson_review(1, 0, 'x', null, null, false, null)", "public.set_slot_availability(1, 1, 0, 1, 'can')", "public.set_call_template(1, 'x')",
                         // v16: nothing of «תורנויות»
                         "public.load_rota(1)", "public.get_rota_contacts(1)", "public.set_rota_contact('group', 1, 'x')", "public.set_rota_shifts(1, null)",
                         // v20: nothing of a cohort's split or its contact
                         "public.rota_split_cohort(1, 1, array[8])", "app.may_see_cohort_contacts(1)",
                         "app.may_write_rota(1)", "app.may_see_rota_contacts(1)", "app.rota_shift_active(1, 0, 0)",
                         // v18: nothing of the ranges or the transport's two parts (the days' owners: dropped in v26)
                         "public.set_availability_ranges(1, 1, array[0], null)",
                         "public.set_transport_request(1, '{}')", "public.set_transport_driver(1, '{}')", "public.get_transports_for(1)", "app.may_see_transport(1)",
                         // v19: nothing of a photo, the approval to appear or «נשלח לדפוס» — the guests read schedule_view alone
                         "public.get_speaker_photo(1)", "public.set_speaker_photo(1, 1, null)", "public.set_public_ok(1, 1, true)", "public.set_reader_sent(1, true)",
                         // v29: nothing of a speaker's second handler
                         "public.set_second_handler(1, 1, null)", "app.is_handler(1, 1, 1)", "app.answers_for_pitch(1, 1, 1, 1)",
                         "app.photo_ok('\\x00'::bytea)"]) {
          expect(await sqlstate(q(`select ${f}`)), f).toBe("42501");
        }
      });
    });
  });

  describe("a Google account that is not on the list", () => {
    it("sees zero rows and is told so", async () => {
      await as(db, "authenticated", google(STRANGER), async (q) => {
        expect((await q("select public.whoami() as w")).rows[0].w.status).toBe("not_member");
        expect((await q("select * from public.members")).rows).toEqual([]);
        expect((await q("select * from public.editions")).rows).toEqual([]);
        expect(await sqlstate(q("select * from public.team($1)", [edition]))).toBe("42501");
        expect(await sqlstate(q("insert into public.editions (label) values ('x')"))).toBe("42501");
        expect(await sqlstate(q("select app.add_admin('x@example.org')"))).toBe("42501");
      });
    });
  });

  describe("a listed address signed in WITHOUT Google", () => {
    it("is refused", async () => {
      await as(db, "authenticated", emailPassword(ADMIN.toLowerCase()), async (q) => {
        expect((await q("select public.whoami() as w")).rows[0].w.status).toBe("wrong_provider");
        expect((await q("select * from public.members")).rows).toEqual([]);
      });
    });
  });

  describe("the admin", () => {
    it("is recognised case-insensitively and manages members", async () => {
      await as(db, "authenticated", google(ADMIN), async (q) => {
        const w = (await q("select public.whoami() as w")).rows[0].w;
        expect(w.status).toBe("ok");
        expect(w.global_admin).toBe(true);
        expect(w.email).toBe(ADMIN.toLowerCase());
        expect(w.schema_version).toBe(33);
        expect((await q("select email from public.members order by email")).rows.map((r) => r.email)).toEqual(
          [ADMIN.toLowerCase(), CONTENT, EDITION_ADMIN, OTHER_YEAR, PEER_ADMIN].sort(),
        );
        expect((await q("select label from public.editions")).rows).toHaveLength(2);
        await q("insert into public.members (email, role, edition_id) values ('new.one@example.org', 'logistics', $1)", [edition]);
        expect(
          await sqlstate(q("insert into public.members (email, role) values ('Upper@Example.org', 'content')")),
        ).toBe("23514"); // stored lower-case only
      });
    });
  });

  describe("a content member", () => {
    it("sees only their own row, the team without e-mails, and cannot manage", async () => {
      await as(db, "authenticated", google(CONTENT), async (q) => {
        const w = (await q("select public.whoami() as w")).rows[0].w;
        expect(w.status).toBe("ok");
        expect(w.global_admin).toBe(false);
        expect(w.memberships).toMatchObject([{ edition_id: edition, role: "content" }]);
        expect(typeof w.memberships[0].member_id).toBe("number");
        expect((await q("select email from public.members")).rows.map((r) => r.email)).toEqual([CONTENT]);
        const team = await q("select * from public.team($1)", [edition]);
        expect(team.rows).toHaveLength(4); // the global admin, this member, the two edition admins
        expect(Object.keys(team.rows[0]).sort()).toEqual(["display_name", "gender", "id", "role"]);
        expect((await q("select id from public.editions")).rows.map((r) => Number(r.id))).toEqual([edition]);
        expect(
          await sqlstate(q("insert into public.members (email, role, edition_id) values ('x@example.org', 'content', $1)", [edition])),
        ).toBe("42501");
        expect(await sqlstate(q("update public.members set role = 'admin' where email = $1", [CONTENT]))).toBe("ok");
        expect((await q("select role from public.members where email = $1", [CONTENT])).rows[0].role).toBe("content");
        expect(await sqlstate(q("insert into public.editions (label) values ('x')"))).toBe("42501");
      });
    });
  });

  describe("a password session on an account that also has Google linked", () => {
    it("is refused like any non-Google sign-in", async () => {
      await as(db, "authenticated", linkedPassword(ADMIN.toLowerCase()), async (q) => {
        expect((await q("select public.whoami() as w")).rows[0].w.status).toBe("wrong_provider");
        expect((await q("select * from public.members")).rows).toEqual([]);
      });
    });
  });

  describe("editions are walled off from each other", () => {
    it("shows last year's member nothing of this year", async () => {
      await as(db, "authenticated", google(OTHER_YEAR), async (q) => {
        expect((await q("select id from public.editions")).rows.map((r) => Number(r.id))).toEqual([otherEdition]);
        expect((await q("select email from public.members")).rows.map((r) => r.email)).toEqual([OTHER_YEAR]);
        expect(await sqlstate(q("select * from public.team($1)", [edition]))).toBe("42501");
        expect((await q("select public.whoami() as w")).rows[0].w.memberships).toMatchObject([{ edition_id: otherEdition, role: "content" }]);
      });
    });
  });

  describe("an edition's admin", () => {
    it("manages that edition's team, but cannot mint, demote or delete an admin, or reach another edition", async () => {
      await as(db, "authenticated", google(EDITION_ADMIN), async (q) => {
        expect((await q("select email from public.members where edition_id = $1 order by email", [otherEdition])).rows).toEqual([]);
        expect(await sqlstate(q("insert into public.members (email, role, edition_id) values ('n@example.org', 'logistics', $1)", [edition]))).toBe("ok");
        expect(await sqlstate(q("insert into public.members (email, role, edition_id) values ('x@example.org', 'admin', $1)", [edition]))).toBe("42501");
        expect(await sqlstate(q("insert into public.members (email, role) values ('y@example.org', 'content')"))).toBe("42501");
        expect(await sqlstate(q("insert into public.members (email, role, edition_id) values ('z@example.org', 'content', $1)", [otherEdition]))).toBe("42501");
        expect(await sqlstate(q("update public.members set role = 'admin' where email = $1", [CONTENT]))).toBe("42501");
        expect((await q("update public.members set role = 'content' where email = $1 returning id", [PEER_ADMIN])).rows).toEqual([]);
        expect((await q("delete from public.members where email = $1 returning id", [PEER_ADMIN])).rows).toEqual([]);
        expect((await q("update public.editions set label = 'x' returning id")).rows).toEqual([]);
      });
    });
  });

  describe("authenticated's table privileges", () => {
    // The complete list, on purpose. editions: whole-row writes under RLS.
    // members/roster/rooms/categories (settings, v5): DELETE on the row, INSERT
    // and UPDATE only on the columns below — never an id, never rooms.is_default,
    // and a member's address and edition never change once written.
    // Everything else: SELECT only (the grid writes through functions).
    // v8: notes and milestones (admins, under RLS) like the settings tables;
    // export_snapshots INSERT by column only — never UPDATE or DELETE: a
    // snapshot is what an export held. No author, time, version or done_by is
    // ever a browser's to write (the guard triggers stamp them).
    // v16: the seven tables of «תורנויות» likewise (DELETE on the row, INSERT and
    // UPDATE by column — never an id, a row's edition once written, a presence
    // row's update or an assignment's source on an update); the group heads'
    // phones SELECT only (set_rota_contact writes them). v20: the cohorts' duties read, inserted and deleted — never
    // updated — and the cohorts' contacts' phones SELECT only (set_rota_contact writes them too). v24: the food's four
    // likewise — a meal's settings and items never moved to another meal, a run's row never to another run or kind.
    const TABLE_WRITES: Record<string, string> = {
      editions: "DELETE,INSERT,SELECT,UPDATE",
      members: "DELETE,SELECT",
      roster: "DELETE,SELECT",
      rooms: "DELETE,SELECT",
      categories: "DELETE,SELECT",
      notes: "DELETE,SELECT",
      milestones: "DELETE,SELECT",
      rota_cohorts: "DELETE,SELECT",
      rota_presence: "DELETE,SELECT",
      rota_groups: "DELETE,SELECT",
      rota_duties: "DELETE,SELECT",
      rota_assignments: "DELETE,SELECT",
      rota_staff_shifts: "DELETE,SELECT",
      rota_prep_tasks: "DELETE,SELECT",
      rota_cohort_duties: "DELETE,SELECT",
      rota_meal_settings: "DELETE,SELECT",
      rota_meal_items: "DELETE,SELECT",
      rota_shop_runs: "DELETE,SELECT",
      rota_shop_extras: "DELETE,SELECT",
      rota_lodgings: "DELETE,SELECT",
      rota_lodging_stays: "DELETE,SELECT",
      // v26: the recommendations and the areas' owners; a visit is never deleted
      speaker_recommendations: "DELETE,SELECT",
      logistics_area_owners: "DELETE,SELECT",
    };
    const COLUMN_WRITES = [
      "categories.active:INSERT,UPDATE", "categories.color:INSERT,UPDATE", "categories.name:INSERT,UPDATE", "categories.sort:INSERT,UPDATE",
      "export_snapshots.edition_id:INSERT", "export_snapshots.kind:INSERT", "export_snapshots.payload:INSERT",
      // v26: an area's owner (the row's edition and area fixed), a visit (the member and the time the guard's)
      "logistics_area_owners.area:INSERT", "logistics_area_owners.edition_id:INSERT", "logistics_area_owners.member_id:INSERT,UPDATE",
      "logistics_visits.edition_id:INSERT", "logistics_visits.visited_at:UPDATE",
      "members.active:INSERT,UPDATE", "members.display_name:INSERT,UPDATE", "members.edition_id:INSERT", "members.email:INSERT",
      "members.gender:INSERT,UPDATE", "members.role:INSERT,UPDATE",
      "milestones.days_before:INSERT,UPDATE", "milestones.done_at:UPDATE", "milestones.edition_id:INSERT", "milestones.title:INSERT,UPDATE",
      "notes.body_md:INSERT,UPDATE", "notes.edition_id:INSERT", "notes.section:INSERT,UPDATE", "notes.title:INSERT,UPDATE",
      "rooms.edition_id:INSERT", "rooms.name:INSERT,UPDATE", "rooms.sort:INSERT,UPDATE",
      "roster.edition_id:INSERT", "roster.full_name:INSERT,UPDATE", "roster.gender:INSERT,UPDATE",
      "rota_assignments.day:INSERT,UPDATE", "rota_assignments.duty_id:INSERT,UPDATE", "rota_assignments.edition_id:INSERT",
      "rota_assignments.group_id:INSERT,UPDATE", "rota_assignments.shift:INSERT,UPDATE", "rota_assignments.source:INSERT",
      "rota_cohort_duties.cohort_id:INSERT", "rota_cohort_duties.duty_id:INSERT", "rota_cohort_duties.edition_id:INSERT",
      "rota_cohorts.can_drive:INSERT,UPDATE", "rota_cohorts.contact_name:INSERT,UPDATE", "rota_cohorts.diet_both:INSERT,UPDATE", "rota_cohorts.diet_gf:INSERT,UPDATE",
      "rota_cohorts.diet_veg:INSERT,UPDATE", "rota_cohorts.edition_id:INSERT", "rota_cohorts.letter:INSERT,UPDATE", "rota_cohorts.name:INSERT,UPDATE", "rota_cohorts.sort:INSERT,UPDATE",
      // v23: the cohort's staff
      "rota_cohorts.staff:INSERT,UPDATE", "rota_cohorts.staff_diet_both:INSERT,UPDATE", "rota_cohorts.staff_diet_gf:INSERT,UPDATE", "rota_cohorts.staff_diet_veg:INSERT,UPDATE",
      "rota_cohorts.staff_lodge_f:INSERT,UPDATE", "rota_cohorts.staff_lodge_m:INSERT,UPDATE",
      "rota_cohorts.trainees:INSERT,UPDATE",
      "rota_duties.description:INSERT,UPDATE", "rota_duties.edition_id:INSERT", "rota_duties.min_people:INSERT,UPDATE", "rota_duties.name:INSERT,UPDATE",
      "rota_duties.need_afternoon:INSERT,UPDATE", "rota_duties.need_morning:INSERT,UPDATE", "rota_duties.need_night:INSERT,UPDATE", "rota_duties.sort:INSERT,UPDATE",
      "rota_groups.cohort_id:INSERT,UPDATE", "rota_groups.edition_id:INSERT", "rota_groups.head_name:INSERT,UPDATE", "rota_groups.number:INSERT,UPDATE",
      "rota_groups.size:INSERT,UPDATE",
      // v24: the food
      // v31: a building's edition fixed; of a stay only how many changes
      "rota_lodging_stays.cohort_id:INSERT", "rota_lodging_stays.day:INSERT", "rota_lodging_stays.edition_id:INSERT", "rota_lodging_stays.gender:INSERT",
      "rota_lodging_stays.lodging_id:INSERT", "rota_lodging_stays.people:INSERT,UPDATE", "rota_lodging_stays.who:INSERT",
      "rota_lodgings.beds:INSERT,UPDATE", "rota_lodgings.edition_id:INSERT", "rota_lodgings.gender:INSERT,UPDATE", "rota_lodgings.kind:INSERT,UPDATE",
      "rota_lodgings.map_angle:INSERT,UPDATE", "rota_lodgings.map_x:INSERT,UPDATE", "rota_lodgings.map_y:INSERT,UPDATE", "rota_lodgings.name:INSERT,UPDATE", "rota_lodgings.sort:INSERT,UPDATE",
      "rota_meal_items.day:INSERT", "rota_meal_items.diet:INSERT,UPDATE", "rota_meal_items.edition_id:INSERT", "rota_meal_items.name:INSERT,UPDATE",
      "rota_meal_items.qty:INSERT,UPDATE", "rota_meal_items.sort:INSERT,UPDATE", "rota_meal_items.start_min:INSERT", "rota_meal_items.unit:INSERT,UPDATE",
      "rota_meal_settings.base_n:INSERT,UPDATE", "rota_meal_settings.catering_sent_at:INSERT,UPDATE", "rota_meal_settings.day:INSERT",
      "rota_meal_settings.edition_id:INSERT", "rota_meal_settings.kind:INSERT,UPDATE", "rota_meal_settings.start_min:INSERT",
      "rota_prep_tasks.cohort_id:INSERT,UPDATE", "rota_prep_tasks.done:INSERT,UPDATE", "rota_prep_tasks.edition_id:INSERT", "rota_prep_tasks.kind:INSERT,UPDATE", // v23: a cohort, no group
      "rota_prep_tasks.qty:INSERT,UPDATE", "rota_prep_tasks.sort:INSERT,UPDATE", "rota_prep_tasks.text:INSERT,UPDATE",
      "rota_presence.cohort_id:INSERT", "rota_presence.day:INSERT", "rota_presence.edition_id:INSERT", "rota_presence.shift:INSERT",
      "rota_shop_extras.bought:INSERT,UPDATE", "rota_shop_extras.edition_id:INSERT", "rota_shop_extras.kind:INSERT", "rota_shop_extras.line_key:INSERT",
      "rota_shop_extras.name:INSERT,UPDATE", "rota_shop_extras.qty:INSERT,UPDATE", "rota_shop_extras.run_id:INSERT", "rota_shop_extras.sort:INSERT,UPDATE",
      "rota_shop_extras.unit:INSERT,UPDATE",
      "rota_shop_runs.day:INSERT,UPDATE", "rota_shop_runs.edition_id:INSERT", "rota_shop_runs.name:INSERT,UPDATE", "rota_shop_runs.time_min:INSERT,UPDATE",
      "rota_staff_shifts.cohort_id:INSERT,UPDATE", "rota_staff_shifts.day:INSERT,UPDATE", "rota_staff_shifts.edition_id:INSERT",
      "rota_staff_shifts.end_min:INSERT,UPDATE", "rota_staff_shifts.member_id:INSERT,UPDATE",
      "rota_staff_shifts.name:INSERT,UPDATE", "rota_staff_shifts.note:INSERT,UPDATE", "rota_staff_shifts.start_min:INSERT,UPDATE",
      // v26: a recommendation — never its id, edition, speaker, who or when once written
      "speaker_recommendations.edition_id:INSERT", "speaker_recommendations.note:INSERT,UPDATE", "speaker_recommendations.priority:INSERT,UPDATE",
      "speaker_recommendations.speaker_id:INSERT", "speaker_recommendations.suggested_to:INSERT,UPDATE",
    ];

    it("are SELECT everywhere it reads, row writes only on editions, column writes on the settings, knowledge and snapshot tables, never TRUNCATE/REFERENCES/TRIGGER", async () => {
      const grants = (
        await db.query(`
          select table_name, string_agg(privilege_type, ',' order by privilege_type) as p
            from information_schema.role_table_grants
           where grantee = 'authenticated' and table_schema = 'public'
           group by table_name order by table_name`)
      ).rows;
      for (const g of grants) expect(g.p, g.table_name).toBe(TABLE_WRITES[g.table_name] ?? "SELECT");
      // v26: a visit is read (its own member) and written by column only
      expect(grants.map((g) => g.table_name)).toEqual(expect.arrayContaining(["lessons", "logistics_visits", ...Object.keys(TABLE_WRITES)]));

      // Column grants beyond what the table grant already gives (editions has whole-row grants).
      const cols = (
        await db.query(`
          select c.relname || '.' || a.attname || ':' ||
                 concat_ws(',', case when has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT') then 'INSERT' end,
                                case when has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE') then 'UPDATE' end) as g
            from pg_class c join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = c.oid
           where n.nspname = 'public' and c.relkind = 'r' and a.attnum > 0 and not a.attisdropped
             and c.relname <> 'editions'
             and (has_column_privilege('authenticated', c.oid, a.attnum, 'INSERT')
                  or has_column_privilege('authenticated', c.oid, a.attnum, 'UPDATE'))
           order by 1`)
      ).rows.map((r) => r.g);
      expect(cols).toEqual(COLUMN_WRITES);
    });

    it("read share_links by column — every one but the token's hash — and never its rate-limit counts", async () => {
      const cols = (
        await db.query(`
          select a.attname from pg_attribute a
           where a.attrelid = 'public.share_links'::regclass and a.attnum > 0 and not a.attisdropped
             and has_column_privilege('authenticated', a.attrelid, a.attnum, 'SELECT') order by a.attnum`)
      ).rows.map((r) => r.attname);
      expect(cols).toEqual(["id", "edition_id", "scope", "subject_id", "created_by", "created_at", "expires_at", "revoked_at"]);
      const any = async (table: string, role: string) =>
        (await db.query(`select has_table_privilege($2, $1::regclass, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER') as p`, [table, role])).rows[0].p;
      expect(await any("public.share_links", "authenticated")).toBe(false);
      expect(await any("public.share_link_hits", "authenticated")).toBe(false);
      for (const role of ["anon", "authenticated"]) {
        expect(
          (await db.query("select has_column_privilege($1, 'public.share_links'::regclass, 'token_hash', 'SELECT, INSERT, UPDATE, REFERENCES') as p", [role])).rows[0].p,
          role,
        ).toBe(false);
      }
    });
  });
});
