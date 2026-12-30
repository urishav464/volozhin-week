// The «הגדרות» screens' storage operations — reached as `port.settings`, with
// the same two implementations as the grid: SupabasePort (direct writes under
// RLS, two small functions) and DemoPort (in memory, the same refusals). A
// refusal is a CommandError whose code src/errors.ts turns into Hebrew. What
// each write may touch, and why, is in supabase/schema.sql's «Settings» section.
import type { Day } from "../domain/time";
import type { Category, DutyPhrase, Edition, Gender, Room, TeamMember } from "../domain/types";
import type { GridRules } from "./commands";
import type { Role } from "./types";

/** A row of public.members as an admin sees it (RLS shows only the editions they administer). */
export interface MemberRow {
  id: number;
  email: string;
  display_name: string;
  gender: Gender | null;
  role: Role;
  edition_id: number | null; // null = every edition
  active: boolean;
}

export interface NewMember {
  email: string;
  display_name: string;
  gender: Gender | null;
  role: Role;
  edition_id: number;
}

export type MemberPatch = Partial<Pick<MemberRow, "display_name" | "gender" | "role" | "active">>;

/** One of the year's trainees — a name only, never a contact detail. */
export interface RosterEntry {
  id: number;
  full_name: string;
  name_key: string;
  gender: Gender | null;
}

export interface NewEdition {
  label: string;
  start_date: string | null; // the opening Sunday, yyyy-mm-dd; null = TBD
  first_day_from: number | null; // Sunday's opening minute; null = TBD
}

export type EditionPatch = Partial<Pick<Edition, "start_date" | "first_day_from">>;

/** What public.purge_edition_private deleted (counts — never a value), and when the edition was first purged. */
export interface PurgeReport {
  transport_details: number;
  /** Lessons whose import note (last year's sheet, the import of 5786 — an archive's lessons only) was cleared. */
  import_notes: number;
  links_revoked: number;
  link_hits: number;
  /** v16: the group heads' phones deleted (rota_group_contacts); the groups and their heads' names stay. */
  rota_contacts: number;
  purged_at: string;
}

/**
 * The dry run of start_edition (public.start_edition_preview): the editions it would archive, where the wording and
 * the milestones would come from and how many, the grid rows, the members it would deactivate (with the option) and
 * the admins who stay — and what stays across the years as it is. Counts and labels only.
 */
export interface StartPreview {
  archive: { id: number; label: string }[];
  carry_from: { id: number; label: string } | null;
  grid_rows: number;
  milestones: number;
  confirm_template: boolean;
  /** v14: the instructor's own «נקודות לשיחה», when saved (absent = the built-in text, nothing to carry). */
  call_template: boolean;
  duty_phrases: number;
  /** v16 «תורנויות»: carry_from's duties and Saturday-night preparations (counts), and whether its shifts were set. */
  rota_duties: number;
  rota_prep_tasks: number;
  rota_shifts: boolean;
  /** v20: carry_from's cohorts (a letter, a name, «יכול להסיע», the order) and the duties they help in (counts). */
  rota_cohorts: number;
  rota_cohort_duties: number;
  /** v24: carry_from's base menus' items and its shopping runs (each with its own lines) — counts. */
  rota_meal_items: number;
  rota_shop_runs: number;
  /** v31: the buildings of «לינה». */
  rota_lodgings: number;
  /** v17: whether carry_from has its own title list (settings.titles, a non-empty array) — it carries over. */
  titles: boolean;
  deactivate: number;
  admins_stay: number;
  stays: { speakers: number; categories: number; fallen: number; notes: number };
}

/** A lesson a trainee escorts — what deleting them from the roster would leave without an escort. */
export interface EscortedLesson {
  id: number;
  /** A memorial time's escort is its family's liaison: the admins' to set — logistics never delete them (v21's review). */
  kind: "lesson" | "memorial";
  day: Day;
  start_min: number;
  end_min: number;
  title: string | null;
}

export interface SettingsPort {
  // מחזור
  /**
   * A new real edition; the live real one goes to the archive. `deactivateTeam` (v12): the archived editions' members
   * who are not admins are deactivated (never deleted) — the screen offers it on, «הצעה».
   */
  startEdition(e: NewEdition, opts?: { deactivateTeam?: boolean }): Promise<number>;
  /** The dry run: what startEdition would archive, copy and deactivate — writes nothing (a global admin). */
  previewStart(deactivateTeam: boolean): Promise<StartPreview>;
  /**
   * After the week (a global admin): the edition's transport details deleted, its links revoked, `confirm` its label
   * exactly (`confirm_mismatch`); only once the week is over or the edition archived (`week_not_over`). Idempotent.
   */
  purgeEdition(editionId: number, confirm: string): Promise<PurgeReport>;
  updateEdition(id: number, patch: EditionPatch): Promise<void>;
  // צוות
  /** The members of one edition, or (null) the all-editions rows. */
  members(editionId: number | null): Promise<MemberRow[]>;
  /** Names and roles of everyone who works on an edition, all-editions admins included — no e-mails. */
  team(editionId: number): Promise<TeamMember[]>;
  addMember(m: NewMember): Promise<MemberRow>;
  updateMember(id: number, patch: MemberPatch): Promise<void>;
  /** Refused with `member_has_history` once the member has done anything — deactivate instead. */
  deleteMember(id: number): Promise<void>;
  /** The caller's own name and gender, on every row of theirs. */
  setMyProfile(p: { display_name: string; gender: Gender | null }): Promise<void>;
  // חניכים
  roster(editionId: number): Promise<RosterEntry[]>;
  /** Adds the names not already there (by name key); returns how many were added. */
  addRoster(editionId: number, names: { full_name: string; gender: Gender | null }[]): Promise<number>;
  updateRoster(id: number, patch: { full_name?: string; gender?: Gender | null }): Promise<void>;
  /** Deleting a trainee who escorts lessons leaves those lessons without an escort (on delete set null) — list them first. */
  deleteRoster(id: number): Promise<void>;
  /** The lessons this trainee escorts, by time. */
  rosterEscorts(editionId: number, rosterId: number): Promise<EscortedLesson[]>;
  /** Does this trainee lead a מכריכה לכריכה group? (Deleting them takes them out of it — an admin's to do, v21's review.) */
  rosterLeadsKk(editionId: number, rosterId: number): Promise<boolean>;
  // חדרים
  rooms(editionId: number): Promise<Room[]>;
  addRoom(editionId: number, name: string): Promise<void>;
  renameRoom(id: number, name: string): Promise<void>;
  setDefaultRoom(id: number): Promise<void>;
  /** `ids` in their new order; only rows whose place changed are written. */
  reorderRooms(editionId: number, ids: number[]): Promise<void>;
  deleteRoom(id: number): Promise<void>;
  // קטגוריות (cross-year)
  categories(): Promise<Category[]>;
  addCategory(c: { name: string; color: string }): Promise<void>;
  updateCategory(id: number, patch: Partial<Pick<Category, "name" | "color" | "active">>): Promise<void>;
  reorderCategories(ids: number[]): Promise<void>;
  deleteCategory(id: number): Promise<void>;
  // תבניות (milestone 3): the instructor's own wording, never seeded — an admin of the edition
  /** The summary message's template (src/domain/message.ts); empty or null removes it. */
  setConfirmTemplate(editionId: number, body: string | null): Promise<void>;
  /** The escorts' duty phrases (src/domain/escorts.ts); an empty list removes them. */
  setDutyPhrases(editionId: number, phrases: DutyPhrase[]): Promise<void>;
  /** v14: «נקודות לשיחה» (src/domain/callPoints.ts); empty or null goes back to the instructor's built-in text. */
  setCallTemplate(editionId: number, body: string | null): Promise<void>;
  /**
   * v26: the edition's rules — the grid's two and «תקוע»'s days (set_grid_rules, the very call of the day panel's «כללי
   * הרשת»); null removes one (its «הצעה» default returns). An admin of the edition.
   */
  setGridRules(editionId: number, rules: GridRules): Promise<void>;
}

/** New sort values (1…n) for `ids` in order — only those that change. */
export function resort<T extends { id: number; sort: number }>(rows: T[], ids: number[]): { id: number; sort: number }[] {
  return ids.flatMap((id, i) => {
    const r = rows.find((x) => x.id === id);
    return r && r.sort !== i + 1 ? [{ id, sort: i + 1 }] : [];
  });
}
