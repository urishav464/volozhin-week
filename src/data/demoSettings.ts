// The settings screens in demo mode: the same operations as SupabaseSettings,
// in memory, refusing what the database refuses with the same codes (a second
// address in the same edition, deleting someone with history, the default
// room, a used category…). Synthetic people only.
import type { Category, DutyPhrase, Edition, Room, TeamMember, Week } from "../domain/types";
import { nameKey } from "../domain/nameKey";
import { cleanColor, cleanEditionPatch, cleanGender, cleanName, cleanNewEdition, cleanNewMember, cleanTraineeName } from "../settings/validate";
import { CommandError, type GridRules } from "./commands";
import { GLOBAL_ONLY_ROLES, isLogisticsRole, type Role } from "./types";
import type { Engine, PoolShared } from "./engine";
import type { DemoMilestone } from "./demoOutputs";
import {
  type EditionPatch, type EscortedLesson, type MemberPatch, type MemberRow, type NewEdition, type NewMember, type PurgeReport, type RosterEntry, type SettingsPort, type StartPreview, resort,
} from "./settings";
import type { Note } from "./knowledge";
import { prepKindOf } from "./rota";
import { byCohortOrder } from "../domain/rota";
import { isMealOf } from "../domain/shopping";
import { TEMPLATE_2026 } from "../domain/template2026";

const fail = (code: string): never => {
  throw new CommandError(code);
};

/** What DemoPort shares with its settings: every edition's engine, and the cross-edition lists. */
export interface DemoStore {
  readonly myEmail: string;
  readonly engines: Map<number, Engine>;
  /** The pool's contacts and log (the demo's activity). */
  readonly shared: PoolShared;
  members: MemberRow[];
  roster: (RosterEntry & { edition_id: number })[];
  categories: Category[];
  /** The editions' milestones (start_edition carries the last real edition's over). */
  milestones: DemoMilestone[];
  /** The knowledge base's notes (the dry run counts the cross-year ones that stay). */
  notes: Note[];
  /** Has this member written a note, added or marked a milestone, or saved a snapshot (app.member_has_history, v8)? */
  authored(memberId: number): boolean;
  /** A new edition's week: the 2026 grid, one default room, the shared pool. */
  addEngine(edition: Edition, room: Room): void;
  /** Pushes the shared lists into every engine and tells open screens. */
  changed(): void;
}

const nextId = (rows: { id: number }[]) => Math.max(0, ...rows.map((r) => r.id)) + 1;

export class DemoSettings implements SettingsPort {
  constructor(private readonly s: DemoStore) {}

  private weeks(): Week[] {
    return [...this.s.engines.values()].map((e) => e.week);
  }

  private me(): MemberRow[] {
    return this.s.members.filter((m) => m.active && m.email === this.s.myEmail);
  }

  private isGlobalAdmin(): boolean {
    return this.me().some((m) => m.role === "admin" && m.edition_id == null);
  }

  private adminOf(editionId: number | null): boolean {
    return this.isGlobalAdmin() || (editionId != null && this.me().some((m) => m.role === "admin" && m.edition_id === editionId));
  }

  /** app.my_role: an admin row wins, then an all-editions row; none — null. */
  private roleIn(editionId: number): MemberRow["role"] | null {
    const rows = this.me().filter((m) => m.edition_id == null || m.edition_id === editionId);
    rows.sort((a, b) => Number(b.role === "admin") - Number(a.role === "admin") || Number(b.edition_id == null) - Number(a.edition_id == null));
    return rows[0]?.role ?? null;
  }

  /** Neither an imported archive nor archived (the roster policies' «live»). */
  private liveEdition(editionId: number): boolean {
    const e = this.s.engines.get(editionId)?.week.edition;
    return !!e && e.kind !== "archive" && e.status !== "archived";
  }

  /** roster_insert / roster_update (v21): an admin, or content or logistics (either role) while the edition is live. */
  private mayWriteRoster(editionId: number): boolean {
    const role = this.roleIn(editionId);
    return role === "admin" || ((role === "content" || isLogisticsRole(role)) && this.liveEdition(editionId));
  }

  /**
   * roster_delete (v21, «הצעה»): an admin; or logistics while the edition is live, of a trainee who is neither a memorial
   * time's liaison nor a מכריכה לכריכה leader (both the admins' to set — the delete would undo them; the review).
   */
  private mayDeleteRoster(row: { id: number; edition_id: number }): boolean {
    const role = this.roleIn(row.edition_id);
    if (role === "admin") return true;
    const lessons = this.s.engines.get(row.edition_id)?.week.lessons ?? [];
    const liaison = lessons.some((l) => l.kind === "memorial" && l.escort_roster_id === row.id);
    const leader = this.s.shared.kk.leaders.some((x) => x.roster_id === row.id);
    return isLogisticsRole(role) && this.liveEdition(row.edition_id) && !liaison && !leader;
  }

  /**
   * members_admin_write: an edition's admin manages that edition's content and logistics rows only — never an admin's,
   * and (v22) never «צוות לוגיסטיקה» (GLOBAL_ONLY_ROLES: who decides the payments is a global admin's to name).
   */
  private mayManage(row: { edition_id: number | null; role: Role }): boolean {
    return this.isGlobalAdmin() || (row.edition_id != null && !GLOBAL_ONLY_ROLES.includes(row.role) && this.adminOf(row.edition_id));
  }

  private done<T>(v: T): T {
    this.s.changed();
    return structuredClone(v);
  }

  // ------------------------------------------------------------- מחזור

  /** The real edition the wording and milestones carry over from: the live one, else the newest (start_edition). */
  private carryFrom(): Edition | undefined {
    return this.weeks()
      .filter((w) => w.edition.kind === "real")
      .sort((a, b) => Number(b.edition.status !== "archived") - Number(a.edition.status !== "archived") || b.edition.id - a.edition.id)[0]?.edition;
  }

  /** The editions start_edition archives: the real ones not archived yet. */
  private liveReal(): Edition[] {
    return this.weeks()
      .map((w) => w.edition)
      .filter((e) => e.kind === "real" && e.status !== "archived")
      .sort((a, b) => a.id - b.id);
  }

  async startEdition(e: NewEdition, opts: { deactivateTeam?: boolean } = {}): Promise<number> {
    const v = cleanNewEdition(e);
    if (!this.isGlobalAdmin()) fail("forbidden");
    const weeks = this.weeks();
    if (weeks.some((w) => w.edition.label === v.label)) fail("edition_exists");
    // the live real edition's templates and duty phrases (else the newest's) carry over (start_edition, v7; the call points v14)
    const prevEdition = this.carryFrom();
    const prev = prevEdition?.settings;
    // v12: the archived editions' members who are not admins, deactivated (never deleted) — when asked
    const archived = new Set(this.liveReal().map((x) => x.id));
    if (opts.deactivateTeam === true) {
      for (const m of this.s.members) if (m.active && m.role !== "admin" && m.edition_id != null && archived.has(m.edition_id)) m.active = false;
    }
    for (const w of weeks) if (w.edition.kind === "real" && w.edition.status !== "archived") w.edition.status = "archived";
    const edition: Edition = {
      id: nextId(weeks.map((w) => w.edition)),
      label: v.label,
      kind: "real",
      start_date: v.start_date,
      first_day_from: v.first_day_from,
      last_day_until: 1140,
      status: "planning",
      settings: {
        lesson_minutes: 75,
        row_minutes: 90,
        ...(prev?.confirm_template != null ? { confirm_template: prev.confirm_template } : {}),
        ...(prev?.call_template != null ? { call_template: prev.call_template } : {}),
        ...(prev?.duty_phrases != null ? { duty_phrases: structuredClone(prev.duty_phrases) } : {}),
        // v16: the shifts' cuts and names
        ...(prev?.rota_shifts != null ? { rota_shifts: structuredClone(prev.rota_shifts) } : {}),
        // v17: the titles a speaker may carry, once set
        ...(prev?.titles != null ? { titles: structuredClone(prev.titles) } : {}),
      },
    };
    this.s.addEngine(edition, { id: nextId(weeks.flatMap((w) => w.rooms)), name: "בית מדרש", sort: 1, is_default: true });
    // v16 «תורנויות»: the duties (what each is and needs) and the Saturday-night preparations (no group, not done) —
    // never the presence, groups, heads, assignments or staff shifts; v20 and the cohorts (a letter, a name, «יכול
    // להסיע», their place) with the duties each helps in — never their trainees, diets, staff contact or its phone (v23:
    // nor their staff's numbers); v23: a task keeps its cohort, by the cohort's letter (the cohorts first)
    const rota = this.s.shared.rota;
    if (prevEdition) {
      const dutyOf = new Map<number, number>();
      for (const d of rota.duties.filter((x) => x.edition_id === prevEdition.id).sort((a, b) => a.sort - b.sort || a.id - b.id)) {
        const { id: _id, edition_id: _e, ...fields } = d;
        const id = nextId(rota.duties);
        rota.duties.push({ ...fields, id, edition_id: edition.id });
        dutyOf.set(d.id, id);
      }
      const cohortOf = new Map<number, number>();
      for (const c of rota.cohorts.filter((x) => x.edition_id === prevEdition.id).sort(byCohortOrder)) {
        const id = nextId(rota.cohorts);
        rota.cohorts.push({
          id, edition_id: edition.id, letter: c.letter, name: c.name, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null,
          sort: c.sort, can_drive: c.can_drive === true,
        });
        cohortOf.set(c.id, id);
      }
      for (const t of rota.prep.filter((x) => x.edition_id === prevEdition.id).sort((a, b) => a.sort - b.sort || a.id - b.id)) {
        // v19: a task stays a task, an item an item with its quantity — «בוצע»/«נקנה» start over; v23: a task's cohort
        const kind = prepKindOf(t);
        const cohort = kind === "task" && t.cohort_id != null ? (cohortOf.get(t.cohort_id) ?? null) : null;
        rota.prep.push({ id: nextId(rota.prep), edition_id: edition.id, text: t.text, cohort_id: cohort, done: false, sort: t.sort, kind, qty: t.qty ?? null });
      }
      const carried = rota.cohortDuties
        .filter((x) => x.edition_id === prevEdition.id && cohortOf.has(x.cohort_id) && dutyOf.has(x.duty_id))
        .map((x) => ({ edition_id: edition.id, cohort_id: cohortOf.get(x.cohort_id)!, duty_id: dutyOf.get(x.duty_id)! }))
        .sort((a, b) => a.cohort_id - b.cohort_id || a.duty_id - b.duty_id);
      rota.cohortDuties.push(...carried);
      // v24: the food — each meal's kind and base N (never «נשלח»), its menu, where the new grid has the meal; the runs
      // (a name, a day, a time) and each one's own lines (never «נקנה», nor a computed line's mark)
      const rows = this.s.engines.get(edition.id)?.week.rows ?? [];
      rota.meals ??= [];
      rota.mealItems ??= [];
      rota.shopRuns ??= [];
      rota.shopExtras ??= [];
      for (const m of rota.meals.filter((x) => x.edition_id === prevEdition.id && (x.kind != null || x.base_n != null)).sort((a, b) => a.day - b.day || a.start_min - b.start_min)) {
        if (!isMealOf(rows, m.day, m.start_min)) continue;
        rota.meals.push({ id: nextId(rota.meals), edition_id: edition.id, day: m.day, start_min: m.start_min, kind: m.kind, base_n: m.base_n, catering_sent_at: null });
      }
      for (const i of rota.mealItems.filter((x) => x.edition_id === prevEdition.id).sort((a, b) => a.day - b.day || a.start_min - b.start_min || a.sort - b.sort || a.id - b.id)) {
        if (!isMealOf(rows, i.day, i.start_min)) continue;
        rota.mealItems.push({ ...i, id: nextId(rota.mealItems), edition_id: edition.id });
      }
      for (const r of rota.shopRuns.filter((x) => x.edition_id === prevEdition.id).sort((a, b) => a.day - b.day || a.time_min - b.time_min || a.id - b.id)) {
        const id = nextId(rota.shopRuns);
        rota.shopRuns.push({ id, edition_id: edition.id, name: r.name, day: r.day, time_min: r.time_min });
        for (const x of rota.shopExtras.filter((y) => y.run_id === r.id && y.kind === "line").sort((a, b) => a.sort - b.sort || a.id - b.id)) {
          rota.shopExtras.push({ ...x, id: nextId(rota.shopExtras), edition_id: edition.id, run_id: id, bought: false });
        }
      }
      // v31: the buildings — never who slept in them
      rota.lodgings ??= [];
      for (const l of rota.lodgings.filter((x) => x.edition_id === prevEdition.id).sort((a, b) => a.sort - b.sort || a.id - b.id)) {
        rota.lodgings.push({ ...l, id: nextId(rota.lodgings), edition_id: edition.id });
      }
    }
    // v8: and its milestones — titles and W−n, none of them done
    const carried = this.s.milestones.filter((m) => prevEdition && m.edition_id === prevEdition.id).sort((a, b) => b.days_before - a.days_before || a.id - b.id);
    // milestones_guard stamps the starter (app.my_member_id: the new edition has no row yet — their global one)
    const starter = this.me().find((m) => m.role === "admin" && m.edition_id == null)?.id ?? null;
    for (const m of carried) {
      this.s.milestones.push({ id: nextId(this.s.milestones), edition_id: edition.id, title: m.title, days_before: m.days_before, done_at: null, done_by: null, created_by: starter });
    }
    return this.done(edition.id);
  }

  async previewStart(deactivateTeam: boolean): Promise<StartPreview> {
    if (!this.isGlobalAdmin()) fail("forbidden");
    const from = this.carryFrom();
    const live = this.liveReal();
    const ids = new Set(live.map((e) => e.id));
    const of = (admin: boolean) => this.s.members.filter((m) => m.active && (m.role === "admin") === admin && m.edition_id != null && ids.has(m.edition_id)).length;
    const pool = this.weeks()[0]?.speakers ?? [];
    return structuredClone({
      archive: live.map(({ id, label }) => ({ id, label })),
      carry_from: from ? { id: from.id, label: from.label } : null,
      grid_rows: TEMPLATE_2026.length,
      milestones: from ? this.s.milestones.filter((m) => m.edition_id === from.id).length : 0,
      confirm_template: from?.settings.confirm_template != null,
      call_template: from?.settings.call_template != null,
      duty_phrases: from?.settings.duty_phrases?.length ?? 0,
      rota_duties: from ? this.s.shared.rota.duties.filter((d) => d.edition_id === from.id).length : 0,
      rota_prep_tasks: from ? this.s.shared.rota.prep.filter((t) => t.edition_id === from.id).length : 0,
      rota_shifts: from?.settings.rota_shifts != null,
      rota_cohorts: from ? this.s.shared.rota.cohorts.filter((c) => c.edition_id === from.id).length : 0,
      rota_cohort_duties: from ? this.s.shared.rota.cohortDuties.filter((x) => x.edition_id === from.id).length : 0,
      rota_meal_items: from ? (this.s.shared.rota.mealItems ?? []).filter((x) => x.edition_id === from.id).length : 0, // v24
      rota_shop_runs: from ? (this.s.shared.rota.shopRuns ?? []).filter((x) => x.edition_id === from.id).length : 0,
      rota_lodgings: from ? (this.s.shared.rota.lodgings ?? []).filter((x) => x.edition_id === from.id && x.kind !== "place").length : 0, // v31
      titles: Array.isArray(from?.settings.titles) && from.settings.titles.length > 0,
      deactivate: deactivateTeam ? of(false) : 0,
      admins_stay: of(true),
      stays: {
        speakers: pool.filter((x) => !x.retired).length,
        categories: this.s.categories.filter((c) => c.active).length,
        fallen: this.s.shared.fallen.filter((f) => f.active).length,
        notes: this.s.notes.filter((n) => n.edition_id == null).length,
      },
    });
  }

  async purgeEdition(editionId: number, confirm: string): Promise<PurgeReport> {
    if (!this.isGlobalAdmin()) fail("forbidden");
    const e = this.s.engines.get(editionId) ?? fail("stale");
    const out = e!.purgePrivate(confirm);
    return this.done(out);
  }

  async updateEdition(id: number, patch: EditionPatch): Promise<void> {
    const p = cleanEditionPatch(patch);
    const w = this.s.engines.get(id)?.week;
    if (!w || !this.isGlobalAdmin()) fail("forbidden");
    const before = w!.edition.start_date;
    Object.assign(w!.edition, p);
    // app.editions_reconfirm: the opening date moved after messages went out — every sent one has the old date
    if (before != null && w!.edition.start_date !== before) {
      for (const l of w!.lessons) {
        if (l.state === "closed" && l.confirm_sent_at != null && !l.needs_reconfirm) Object.assign(l, { needs_reconfirm: true, version: l.version + 1 });
      }
    }
    // app.editions_link_expiry: the links' expiry follows the week's date
    this.s.engines.get(id)!.refreshLinkExpiry();
    this.done(null);
  }

  // ------------------------------------------------------------- צוות

  async members(editionId: number | null): Promise<MemberRow[]> {
    // members_select: one's own rows, and the rows of editions one administers.
    const visible = this.s.members.filter((m) => m.email === this.s.myEmail || (m.edition_id == null ? this.isGlobalAdmin() : this.adminOf(m.edition_id)));
    return structuredClone(visible.filter((m) => m.edition_id === editionId).sort((a, b) => a.display_name.localeCompare(b.display_name, "he") || a.id - b.id));
  }

  async team(editionId: number): Promise<TeamMember[]> {
    return this.s.members
      .filter((m) => m.active && (m.edition_id === editionId || m.edition_id == null))
      .map(({ id, display_name, gender, role }) => ({ id, display_name, gender, role }))
      .sort((a, b) => a.display_name.localeCompare(b.display_name, "he"));
  }

  async addMember(m: NewMember): Promise<MemberRow> {
    const v = cleanNewMember(m);
    if (!this.mayManage(v)) fail("forbidden");
    if (this.s.members.some((x) => x.email === v.email && x.edition_id === v.edition_id)) fail("member_exists");
    const row: MemberRow = { id: nextId(this.s.members), ...v, active: true };
    this.s.members.push(row);
    return this.done(row);
  }

  private member(id: number): MemberRow {
    const m = this.s.members.find((x) => x.id === id);
    // RLS: a row one may not manage is simply not there to change.
    if (!m || !this.mayManage(m)) fail("forbidden");
    return m!;
  }

  async updateMember(id: number, patch: MemberPatch): Promise<void> {
    const m = this.member(id);
    const next = { ...m, ...patch };
    if ("display_name" in patch) next.display_name = cleanName(patch.display_name, 80);
    if ("gender" in patch) next.gender = cleanGender(patch.gender);
    if (!this.mayManage(next)) fail("forbidden");
    if (m.email === this.s.myEmail && m.role === "admin" && (next.role !== "admin" || !next.active)) fail("self_lockout");
    Object.assign(m, next);
    this.done(null);
  }

  async deleteMember(id: number): Promise<void> {
    const m = this.member(id);
    if (m.email === this.s.myEmail && m.role === "admin") fail("self_lockout");
    // app.member_has_history, for everything the demo keeps: the pool's log
    // (the grid's own commands are not logged in memory), approaches, pitches,
    // who updated a lesson, approved its payment or sent its message, who vetted
    // a speaker. Speakers' created_by is not in the demo's week.
    const used =
      this.s.shared.log.some((r) => r.actor === id) ||
      this.weeks().some(
        (w) =>
          w.approaches.some((a) => a.owner_member_id === id || a.second_member_id === id) ||
          w.pitches.some((p) => p.proposed_by === id) ||
          w.lessons.some((l) => l.updated_by === id || l.approved_by === id || l.confirm_sent_by === id) ||
          w.speakers.some((s) => s.vetted_by === id) ||
          w.sourceFiles.some((f) => f.uploaded_by === id),
      ) ||
      // v19: a speaker's photo remembers who uploaded it (speaker_photos.uploaded_by)
      Object.values(this.s.shared.photos ?? {}).some((p) => p.uploaded_by === id) ||
      this.s.authored(id);
    if (used) fail("member_has_history");
    this.s.members = this.s.members.filter((x) => x.id !== id);
    // v26: logistics_area_owners.member_id … on delete cascade — owning an area is no history, the area loses them;
    // speaker_recommendations.suggested_to … on delete set null — a recommendation stays, suggested to nobody
    for (const w of this.weeks()) {
      w.areaOwners = (w.areaOwners ?? []).filter((o) => o.member_id !== id);
      for (const r of w.recommendations ?? []) if (r.suggested_to === id) r.suggested_to = null;
    }
    this.done(null);
  }

  async setMyProfile(p: { display_name: string; gender: "m" | "f" | null }): Promise<void> {
    const name = cleanName(p.display_name, 80);
    const gender = cleanGender(p.gender);
    const mine = this.me();
    if (mine.length === 0) fail("not_member");
    if (!mine.some((m) => m.role === "admin")) fail("forbidden"); // admins only, as set_my_profile()
    for (const m of this.s.members) if (m.email === this.s.myEmail) Object.assign(m, { display_name: name, gender });
    this.done(null);
  }

  // ------------------------------------------------------------- חניכים

  async roster(editionId: number): Promise<RosterEntry[]> {
    return this.s.roster
      .filter((r) => r.edition_id === editionId)
      .map(({ id, full_name, name_key, gender }) => ({ id, full_name, name_key, gender }))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "he"));
  }

  async addRoster(editionId: number, names: { full_name: string; gender: "m" | "f" | null }[]): Promise<number> {
    if (!this.mayWriteRoster(editionId)) fail("forbidden");
    const clean = names.map((n) => ({ full_name: cleanTraineeName(n.full_name), gender: cleanGender(n.gender) }));
    let added = 0;
    for (const n of clean) {
      const key = nameKey(n.full_name);
      if (this.s.roster.some((r) => r.edition_id === editionId && r.name_key === key)) continue; // ON CONFLICT DO NOTHING
      this.s.roster.push({ id: nextId(this.s.roster), edition_id: editionId, name_key: key, ...n });
      added++;
    }
    return this.done(added);
  }

  /** A row the policy lets the caller change (`may`), else `forbidden` — as an UPDATE or DELETE that RLS filtered to nothing. */
  private rosterRow(id: number, may: (row: RosterEntry & { edition_id: number }) => boolean) {
    const r = this.s.roster.find((x) => x.id === id);
    if (!r || !may(r)) fail("forbidden");
    return r!;
  }

  async updateRoster(id: number, patch: { full_name?: string; gender?: "m" | "f" | null }): Promise<void> {
    const r = this.rosterRow(id, (row) => this.mayWriteRoster(row.edition_id));
    const next = { ...r };
    if ("full_name" in patch) {
      next.full_name = cleanTraineeName(patch.full_name);
      next.name_key = nameKey(next.full_name);
      if (this.s.roster.some((x) => x.id !== id && x.edition_id === r.edition_id && x.name_key === next.name_key)) fail("roster_exists");
    }
    if ("gender" in patch) next.gender = cleanGender(patch.gender);
    Object.assign(r, next);
    this.done(null);
  }

  async deleteRoster(id: number): Promise<void> {
    const r = this.rosterRow(id, (row) => this.mayDeleteRoster(row));
    this.s.roster = this.s.roster.filter((x) => x.id !== id);
    // lessons_escort_roster_fk: on delete set null — and their ticks go (app.lessons_escort_ticks)
    const w = this.s.engines.get(r.edition_id)?.week;
    for (const l of w?.lessons ?? []) {
      if (l.escort_roster_id !== id) continue;
      l.escort_roster_id = null;
      w!.escortTicks = w!.escortTicks.filter((t) => t.lesson_id !== l.id);
    }
    // on delete cascade: their escort's link, their sign-up for the week, their leader rows (v9; v15) — the group stays
    const sh = this.s.shared;
    sh.links = sh.links.filter((l) => l.subject_id !== id);
    sh.kk.signups = sh.kk.signups.filter((x) => x.roster_id !== id);
    sh.kk.leaders = sh.kk.leaders.filter((x) => x.roster_id !== id);
    this.done(null);
  }

  async rosterEscorts(editionId: number, rosterId: number): Promise<EscortedLesson[]> {
    const lessons = this.s.engines.get(editionId)?.week.lessons ?? [];
    return lessons
      .filter((l) => l.escort_roster_id === rosterId)
      .map(({ id, kind, day, start_min, end_min, title }) => ({ id, kind, day, start_min, end_min, title }))
      .sort((a, b) => a.day - b.day || a.start_min - b.start_min || a.id - b.id);
  }

  async rosterLeadsKk(_editionId: number, rosterId: number): Promise<boolean> {
    return this.s.shared.kk.leaders.some((x) => x.roster_id === rosterId);
  }

  // ------------------------------------------------------------- חדרים

  private week(editionId: number): Week {
    const w = this.s.engines.get(editionId)?.week;
    if (!w || !this.adminOf(editionId)) fail("forbidden");
    return w!;
  }

  private roomAt(id: number): { w: Week; room: Room } {
    for (const w of this.weeks()) {
      const room = w.rooms.find((r) => r.id === id);
      if (room) {
        if (!this.adminOf(w.edition.id)) break;
        return { w, room };
      }
    }
    return fail("forbidden");
  }

  async rooms(editionId: number): Promise<Room[]> {
    const w = this.s.engines.get(editionId)?.week;
    return structuredClone([...(w?.rooms ?? [])].sort((a, b) => a.sort - b.sort || a.id - b.id));
  }

  async addRoom(editionId: number, name: string): Promise<void> {
    const n = cleanName(name, 60);
    const w = this.week(editionId);
    if (w.rooms.some((r) => r.name === n)) fail("room_exists");
    w.rooms.push({ id: nextId(this.weeks().flatMap((x) => x.rooms)), name: n, sort: Math.max(0, ...w.rooms.map((r) => r.sort)) + 1, is_default: !w.rooms.some((r) => r.is_default) });
    this.done(null);
  }

  async renameRoom(id: number, name: string): Promise<void> {
    const n = cleanName(name, 60);
    const { w, room } = this.roomAt(id);
    if (w.rooms.some((r) => r.id !== id && r.name === n)) fail("room_exists");
    room.name = n;
    this.done(null);
  }

  async setDefaultRoom(id: number): Promise<void> {
    const { w } = this.roomAt(id);
    for (const r of w.rooms) r.is_default = r.id === id;
    this.done(null);
  }

  async reorderRooms(editionId: number, ids: number[]): Promise<void> {
    const w = this.week(editionId);
    for (const { id, sort } of resort(w.rooms, ids)) w.rooms.find((r) => r.id === id)!.sort = sort;
    this.done(null);
  }

  async deleteRoom(id: number): Promise<void> {
    const { w, room } = this.roomAt(id);
    if (room.is_default) fail("room_default");
    if (w.lessons.some((l) => l.room_id === id)) fail("room_in_use");
    w.rooms = w.rooms.filter((r) => r.id !== id);
    this.done(null);
  }

  // ------------------------------------------------------------- קטגוריות

  async categories(): Promise<Category[]> {
    return structuredClone([...this.s.categories].sort((a, b) => a.sort - b.sort || a.id - b.id));
  }

  private category(id: number): Category {
    const c = this.s.categories.find((x) => x.id === id);
    if (!c || !this.isGlobalAdmin()) fail("forbidden");
    return c!;
  }

  async addCategory(c: { name: string; color: string }): Promise<void> {
    const name = cleanName(c.name, 60);
    const color = cleanColor(c.color);
    if (!this.isGlobalAdmin()) fail("forbidden");
    if (this.s.categories.some((x) => x.name === name)) fail("category_exists");
    this.s.categories.push({ id: nextId(this.s.categories), name, color, sort: Math.max(0, ...this.s.categories.map((x) => x.sort)) + 1, active: true });
    this.done(null);
  }

  async updateCategory(id: number, patch: Partial<Pick<Category, "name" | "color" | "active">>): Promise<void> {
    const c = this.category(id);
    const next = { ...c, ...patch };
    if ("name" in patch) next.name = cleanName(patch.name, 60);
    if ("color" in patch) next.color = cleanColor(patch.color ?? "");
    if (this.s.categories.some((x) => x.id !== id && x.name === next.name)) fail("category_exists");
    Object.assign(c, next);
    this.done(null);
  }

  async reorderCategories(ids: number[]): Promise<void> {
    if (!this.isGlobalAdmin()) fail("forbidden");
    for (const { id, sort } of resort(this.s.categories, ids)) this.s.categories.find((c) => c.id === id)!.sort = sort;
    this.done(null);
  }

  async deleteCategory(id: number): Promise<void> {
    this.category(id);
    if (this.weeks().some((w) => w.lessons.some((l) => l.category_id === id))) fail("category_in_use");
    this.s.categories = this.s.categories.filter((c) => c.id !== id);
    this.done(null);
  }

  // ------------------------------------------------------------- תבניות (on the edition's engine: the same rules as the database)

  private engineOf(editionId: number): Engine {
    return this.s.engines.get(editionId) ?? fail("not_member");
  }

  async setConfirmTemplate(editionId: number, body: string | null): Promise<void> {
    this.engineOf(editionId).setConfirmTemplate(body);
    this.done(null);
  }

  async setDutyPhrases(editionId: number, phrases: DutyPhrase[]): Promise<void> {
    this.engineOf(editionId).setDutyPhrases(phrases);
    this.done(null);
  }

  async setCallTemplate(editionId: number, body: string | null): Promise<void> {
    this.engineOf(editionId).setCallTemplate(body);
    this.done(null);
  }

  async setGridRules(editionId: number, rules: GridRules): Promise<void> {
    this.engineOf(editionId).setGridRules(rules);
    this.done(null);
  }
}
