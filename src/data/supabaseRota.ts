// «תורנויות» against the real database (docs/CONTRACT.md «תורנויות»): direct writes under RLS with guard triggers
// (supabase/schema.sql «תורנויות»), public.load_rota to read, and the phones (the heads', v20 the cohorts' contacts')
// through get_rota_contacts / set_rota_contact; v20 «חלוקה לקבוצות» through rota_split_cohort (invoker). Every refusal
// comes back as a CommandError with a code from src/errors.ts.
//
// Every write is cleaned first with src/data/rota.ts's cleaners (≡ the guards), so a refusal from the server is its
// backstop. A write by id asks for the row back (`select("id")`): RLS filtering it away answers nothing → `forbidden`.
// Postgres codes, per table: 23505 its unique index's code (rota_letter_taken, rota_group_taken, rota_duty_exists,
// rota_group_busy); 23503 on a DELETE `in_use` (a cohort with groups), on an INSERT/UPDATE `stale` (the cohort, group or
// duty it points at is gone); «החלת ההצעה» maps both to `stale` (the screen computes the suggestion again).
//
// Two writes need the edition's row besides: «מתי בקמפוס» inserts only the shifts the week has (rotaSlots needs the
// edition's opening, close and cuts — read once, `editions` by id, then ONE insert), and a pasted list of preparations
// goes after the last (its `sort` read once, then ONE insert).
//
// v23: a cohort's staff numbers by their columns (the six; the rule between them on a whole set before the wire, the
// guard's otherwise), and a preparation's cohort (`cohort_id` — the tasks of one insert given to one cohort) in place of
// its group.
//
// v24 «אוכל וקניות»: a meal's settings by its key (the edition, the day, the start): an UPDATE first — no row back is
// none there yet (or not the caller's: the INSERT that follows is then RLS's 42501, `forbidden`) — then the INSERT, and
// an INSERT another device made meanwhile (23505) is updated after all. A menu's items and a run's own lines are one
// insert each after the last of their meal or run (its `sort` read once); a run's «נקנה» mark is ONE upsert that skips a
// mark already there, unticking ONE delete (none there: nothing). A run gone or another edition's is the foreign key's
// (23503 → stale).
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import { rotaSlots } from "../domain/rota";
import type { Edition } from "../domain/types";
import { CommandError } from "./commands";
import {
  checkCohortCounts, checkStaffCounts, cleanCohortFields, cleanCohortName, cleanContactName, cleanCount, cleanDay, cleanDescription, cleanDutyIds, cleanDutyName, cleanGroupNumber,
  cleanGroupSize, cleanHeadName, cleanHeadPhone, cleanLetter, cleanFlag, cleanMinPeople, cleanNeed, cleanNote, cleanPrepKind, cleanPrepRows, cleanPrepText,
  cleanQty, cleanShift, cleanShifts, cleanSplitSizes, cleanStaffName, cleanStaffTimes, cleanStaffWho, type CohortPatch, type DutyPatch, type GroupPatch,
  type NewAssignment, type NewCohort, type NewDuty, type NewGroup, type NewPrepRow, type NewStaffShift, type PrepKind, type PrepPatch, type PresenceScope,
  type RotaContactRow, type RotaContactTarget, type RotaData, type RotaGroup, type RotaPort, type RotaShiftsSetting, type ShiftIndex, STAFF_NUMBERS,
  type StaffCounts, type StaffPatch,
  // v24
  cleanBaseN, cleanDiet, cleanItemName, cleanItemQty, cleanLineKey, cleanLineName, cleanLineQty, cleanMealItem, cleanMealKey, cleanMealKind, cleanRunDay, cleanRunName, cleanRunTime, cleanShopLine,
  cleanShopRun, cleanUnit, type MealDiet, type MealItemPatch, type MealKey, type MealPatch, type NewMealItem, type NewShopLine, type NewShopRun,
  type LodgingPatch, type NewLodging, type NewStay, cleanLodging, cleanPeople, cleanStay, ROTA_LIMITS, type RunDay, type ShopLinePatch, type ShopRunPatch,
} from "./rota";
import { callRpc } from "./supabaseCommands";
import { refusal } from "./supabaseSettings";
import type { Day } from "../domain/time";

type Q = PromiseLike<{ data: unknown; error: PostgrestError | null }>;

const fail = (code: string): never => {
  throw new CommandError(code);
};

/** An integer column (sort): PostgreSQL's integer, else bad_value — never sent. */
const cleanSort = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && Math.abs(v) <= 2_147_483_647 ? v : fail("bad_value"));
const cleanBool = (v: unknown): boolean => (typeof v === "boolean" ? v : fail("bad_value"));
/** One end of a staff shift alone: 06:15 … 06:30 next morning, a multiple of 5. */
const staffMinute = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v >= 375 && v <= 1830 && v % 5 === 0 ? v : fail("bad_value"));

/** Postgres → the contract's codes for a rota write: `unique` its index's code; 23503 → `fk` (stale on a write, in_use on a delete). */
function rotaRefusal(error: PostgrestError, unique: string, fk: "stale" | "in_use"): Error {
  return error.code === "23503" ? new CommandError(fk) : refusal(error, unique);
}

/** A write RLS may filter: no row back → forbidden. Answers the row's id (the query selects it). */
async function one(q: Q, unique = "duplicate", fk: "stale" | "in_use" = "stale"): Promise<number> {
  const { data, error } = await q;
  if (error) throw rotaRefusal(error, unique, fk);
  if (!Array.isArray(data) || data.length === 0) throw new CommandError("forbidden");
  return Number((data[0] as { id?: unknown }).id);
}

const num = (v: unknown) => Number(v);
const numOrNull = (v: unknown) => (v == null ? null : Number(v));
const strOrNull = (v: unknown) => (v == null ? null : String(v));

/** load_rota's answer as the port's types: exactly their keys, numbers as numbers (a bigint may arrive as a string). */
const readGroup = (g: Record<string, unknown>): RotaGroup => ({
  id: num(g.id), edition_id: num(g.edition_id), cohort_id: num(g.cohort_id), number: num(g.number), size: numOrNull(g.size), head_name: strOrNull(g.head_name),
});

function readRota(d: Record<string, unknown[] | undefined>): RotaData {
  const rows = (k: string) => (Array.isArray(d[k]) ? (d[k] as Record<string, unknown>[]) : []);
  return {
    cohorts: rows("cohorts").map((c) => ({
      id: num(c.id), edition_id: num(c.edition_id), letter: String(c.letter), name: String(c.name),
      // v20: the meals' numbers and the staff contact's name (null = TBD)
      trainees: numOrNull(c.trainees), diet_veg: numOrNull(c.diet_veg), diet_gf: numOrNull(c.diet_gf), diet_both: numOrNull(c.diet_both),
      contact_name: strOrNull(c.contact_name),
      // v23: the staff's six (null = TBD)
      staff: numOrNull(c.staff), staff_diet_veg: numOrNull(c.staff_diet_veg), staff_diet_gf: numOrNull(c.staff_diet_gf), staff_diet_both: numOrNull(c.staff_diet_both),
      staff_lodge_m: numOrNull(c.staff_lodge_m), staff_lodge_f: numOrNull(c.staff_lodge_f),
      sort: num(c.sort ?? 0),
      // v19 — a row from before reads as the column's default
      can_drive: c.can_drive === true,
    })),
    cohortDuties: rows("cohortDuties").map((x) => ({ cohort_id: num(x.cohort_id), duty_id: num(x.duty_id) })),
    presence: rows("presence").map((p) => ({ cohort_id: num(p.cohort_id), day: num(p.day) as Day, shift: num(p.shift) as ShiftIndex })),
    groups: rows("groups").map(readGroup),
    duties: rows("duties").map((x) => ({
      id: num(x.id), edition_id: num(x.edition_id), name: String(x.name), description: strOrNull(x.description), need_morning: numOrNull(x.need_morning),
      need_afternoon: numOrNull(x.need_afternoon), need_night: numOrNull(x.need_night), min_people: numOrNull(x.min_people), sort: num(x.sort ?? 0),
    })),
    assignments: rows("assignments").map((a) => ({
      id: num(a.id), edition_id: num(a.edition_id), day: num(a.day) as Day, shift: num(a.shift) as ShiftIndex, duty_id: num(a.duty_id), group_id: num(a.group_id),
      source: a.source === "suggested" ? "suggested" : "hand",
    })),
    staff: rows("staff").map((s) => ({
      id: num(s.id), edition_id: num(s.edition_id), day: num(s.day) as Day, start_min: num(s.start_min), end_min: num(s.end_min), member_id: numOrNull(s.member_id),
      name: strOrNull(s.name), cohort_id: numOrNull(s.cohort_id), note: strOrNull(s.note),
    })),
    prep: rows("prep").map((t) => ({
      id: num(t.id), edition_id: num(t.edition_id), text: String(t.text), cohort_id: numOrNull(t.cohort_id), done: t.done === true, sort: num(t.sort ?? 0),
      kind: t.kind === "item" ? "item" : "task", qty: strOrNull(t.qty),
    })),
    // v24: the food (a quantity is numeric: it may arrive as a string)
    meals: rows("meals").map((m) => ({
      id: num(m.id), edition_id: num(m.edition_id), day: num(m.day) as Day, start_min: num(m.start_min),
      kind: m.kind === "catering" || m.kind === "cook" ? m.kind : null, base_n: numOrNull(m.base_n), catering_sent_at: strOrNull(m.catering_sent_at),
    })),
    mealItems: rows("mealItems").map((i) => ({
      id: num(i.id), edition_id: num(i.edition_id), day: num(i.day) as Day, start_min: num(i.start_min), name: String(i.name), qty: num(i.qty), unit: strOrNull(i.unit),
      diet: i.diet === "veg" || i.diet === "gf" ? (i.diet as MealDiet) : null, sort: num(i.sort ?? 0),
    })),
    shopRuns: rows("shopRuns").map((r) => ({ id: num(r.id), edition_id: num(r.edition_id), name: String(r.name), day: num(r.day) as RunDay, time_min: num(r.time_min) })),
    shopExtras: rows("shopExtras").map((x) => ({
      id: num(x.id), edition_id: num(x.edition_id), run_id: num(x.run_id), kind: x.kind === "mark" ? "mark" : "line", name: strOrNull(x.name), qty: strOrNull(x.qty),
      unit: strOrNull(x.unit), line_key: strOrNull(x.line_key), bought: x.bought === true, sort: num(x.sort ?? 0),
    })),
    // v31: the lodging
    lodgings: rows("lodgings").map((l) => ({
      id: num(l.id), edition_id: num(l.edition_id), name: String(l.name), kind: l.kind === "yurt" ? "yurt" : "caravan", gender: l.gender === "m" || l.gender === "f" ? l.gender : null,
      beds: numOrNull(l.beds), map_x: numOrNull(l.map_x), map_y: numOrNull(l.map_y), map_angle: numOrNull(l.map_angle), sort: num(l.sort ?? 0),
    })),
    lodgingStays: rows("lodgingStays").map((s) => ({
      id: num(s.id), edition_id: num(s.edition_id), lodging_id: num(s.lodging_id), day: num(s.day) as Day, cohort_id: num(s.cohort_id),
      who: s.who === "staff" ? "staff" : "trainees", gender: s.gender === "m" ? "m" : "f", people: num(s.people),
    })),
  };
}

export class SupabaseRota implements RotaPort {
  constructor(readonly sb: SupabaseClient) {}

  // ------------------------------------------------------------------ read

  async load(editionId: number): Promise<RotaData> {
    const d = (await callRpc(this.sb, "load_rota", { p_edition: editionId })) as Record<string, unknown[]> | null;
    if (d == null) fail("not_member");
    return readRota(d!);
  }

  // ------------------------------------------------------------------ cohorts

  async addCohort(editionId: number, c: NewCohort): Promise<number> {
    const row = {
      edition_id: editionId, letter: cleanLetter(c.letter), name: cleanCohortName(c.name),
      // v20: the contact's name and the four numbers (absent: null, TBD), then the rule between them
      ...cleanCohortFields(c),
      ...(c.sort !== undefined ? { sort: cleanSort(c.sort) } : {}),
      // v19: the flag, when given (absent: the column's default, false)
      ...(c.can_drive !== undefined ? { can_drive: cleanFlag(c.can_drive) } : {}),
    };
    return one(this.sb.from("rota_cohorts").insert(row).select("id"), "rota_letter_taken");
  }

  /**
   * A patch is cleaned field by field, in the guard's order; the rule between the four numbers on the patch when it has
   * all four (the screen's form sends them together) — else the guard holds it on the row; v23 the same for the staff's
   * six (checkStaffCounts), after.
   */
  async updateCohort(id: number, patch: CohortPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.letter !== undefined) p.letter = cleanLetter(patch.letter);
    if (patch.name !== undefined) p.name = cleanCohortName(patch.name);
    if (patch.contact_name !== undefined) p.contact_name = cleanContactName(patch.contact_name);
    for (const k of ["trainees", "diet_veg", "diet_gf", "diet_both", ...STAFF_NUMBERS] as const) if (patch[k] !== undefined) p[k] = cleanCount(patch[k]);
    if (["trainees", "diet_veg", "diet_gf", "diet_both"].every((k) => k in p)) {
      checkCohortCounts(p as { trainees: number | null; diet_veg: number | null; diet_gf: number | null; diet_both: number | null });
    }
    if (STAFF_NUMBERS.every((k) => k in p)) checkStaffCounts(p as StaffCounts);
    if (patch.sort !== undefined) p.sort = cleanSort(patch.sort);
    if (patch.can_drive !== undefined) p.can_drive = cleanFlag(patch.can_drive);
    await one(this.sb.from("rota_cohorts").update(p).eq("id", id).select("id"), "rota_letter_taken");
  }

  /**
   * The set replaced: ONE insert of the missing rows (ON CONFLICT DO NOTHING — no UPDATE grant), then ONE delete of the
   * rest, so a cohort with groups never has none in between. An empty set → the delete alone (in_use while it has
   * groups); a duty or cohort gone or another edition's → stale.
   */
  async setCohortDuties(editionId: number, cohortId: number, dutyIds: number[]): Promise<void> {
    const ids = cleanDutyIds(dutyIds);
    if (ids.length > 0) {
      const rows = ids.map((duty_id) => ({ edition_id: editionId, cohort_id: cohortId, duty_id }));
      const { error } = await this.sb.from("rota_cohort_duties").upsert(rows, { onConflict: "cohort_id,duty_id", ignoreDuplicates: true });
      if (error) throw rotaRefusal(error, "duplicate", "stale");
    }
    let q = this.sb.from("rota_cohort_duties").delete().eq("edition_id", editionId).eq("cohort_id", cohortId);
    if (ids.length > 0) q = q.not("duty_id", "in", `(${ids.join(",")})`);
    const { error } = await q;
    if (error) throw rotaRefusal(error, "duplicate", "in_use");
  }

  async splitCohort(editionId: number, cohortId: number, sizes: number[]): Promise<RotaGroup[]> {
    const v = cleanSplitSizes(sizes);
    const d = (await callRpc(this.sb, "rota_split_cohort", { p_edition: editionId, p_cohort: cohortId, p_sizes: v })) as Record<string, unknown>[] | null;
    return (d ?? []).map(readGroup);
  }

  async deleteCohort(id: number): Promise<void> {
    await one(this.sb.from("rota_cohorts").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  /** The shifts the week has (rotaSlots): the edition's row read once — none visible → not_member. */
  private async weekEdges(editionId: number): Promise<Pick<Edition, "first_day_from" | "last_day_until" | "settings">> {
    const { data, error } = await this.sb.from("editions").select("first_day_from,last_day_until,settings").eq("id", editionId).maybeSingle();
    if (error) throw refusal(error);
    if (!data) return fail("not_member");
    const e = data as { first_day_from: unknown; last_day_until: unknown; settings: Edition["settings"] | null };
    return { first_day_from: numOrNull(e.first_day_from), last_day_until: Number(e.last_day_until), settings: e.settings ?? {} };
  }

  async setPresence(editionId: number, cohortId: number, scope: PresenceScope, present: boolean): Promise<void> {
    const day = scope.day === undefined ? undefined : cleanDay(scope.day);
    const shift = scope.shift === undefined ? undefined : cleanShift(scope.shift);
    if (present) {
      const rows = rotaSlots(await this.weekEdges(editionId))
        .filter((s) => (day === undefined || s.day === day) && (shift === undefined || s.shift === shift))
        .map((s) => ({ edition_id: editionId, cohort_id: cohortId, day: s.day, shift: s.shift }));
      if (rows.length === 0) return;
      // one statement: the rows already there are skipped (ON CONFLICT DO NOTHING — no UPDATE grant on rota_presence)
      const { error } = await this.sb.from("rota_presence").upsert(rows, { onConflict: "cohort_id,day,shift", ignoreDuplicates: true });
      if (error) throw rotaRefusal(error, "duplicate", "stale");
      return;
    }
    let q = this.sb.from("rota_presence").delete().eq("edition_id", editionId).eq("cohort_id", cohortId);
    if (day !== undefined) q = q.eq("day", day);
    if (shift !== undefined) q = q.eq("shift", shift);
    const { error } = await q;
    if (error) throw rotaRefusal(error, "duplicate", "in_use");
  }

  // ------------------------------------------------------------------ groups

  async addGroup(editionId: number, g: NewGroup): Promise<void> {
    const row = { edition_id: editionId, cohort_id: g.cohort_id, number: cleanGroupNumber(g.number), size: cleanGroupSize(g.size ?? null), head_name: cleanHeadName(g.head_name ?? null) };
    await one(this.sb.from("rota_groups").insert(row).select("id"), "rota_group_taken");
  }

  async updateGroup(id: number, patch: GroupPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.number !== undefined) p.number = cleanGroupNumber(patch.number);
    if (patch.size !== undefined) p.size = cleanGroupSize(patch.size);
    if (patch.head_name !== undefined) p.head_name = cleanHeadName(patch.head_name);
    await one(this.sb.from("rota_groups").update(p).eq("id", id).select("id"), "rota_group_taken");
  }

  async deleteGroup(id: number): Promise<void> {
    await one(this.sb.from("rota_groups").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  // ------------------------------------------------------------------ duties

  private dutyFields(d: Partial<NewDuty>): Record<string, unknown> {
    const p: Record<string, unknown> = {};
    if (d.name !== undefined) p.name = cleanDutyName(d.name);
    if (d.description !== undefined) p.description = cleanDescription(d.description);
    if (d.need_morning !== undefined) p.need_morning = cleanNeed(d.need_morning);
    if (d.need_afternoon !== undefined) p.need_afternoon = cleanNeed(d.need_afternoon);
    if (d.need_night !== undefined) p.need_night = cleanNeed(d.need_night);
    if (d.min_people !== undefined) p.min_people = cleanMinPeople(d.min_people);
    if (d.sort !== undefined) p.sort = cleanSort(d.sort);
    return p;
  }

  async addDuty(editionId: number, d: NewDuty): Promise<void> {
    const row = { edition_id: editionId, ...this.dutyFields(d), name: cleanDutyName(d.name) };
    await one(this.sb.from("rota_duties").insert(row).select("id"), "rota_duty_exists");
  }

  async updateDuty(id: number, patch: DutyPatch): Promise<void> {
    await one(this.sb.from("rota_duties").update(this.dutyFields(patch)).eq("id", id).select("id"), "rota_duty_exists");
  }

  async deleteDuty(id: number): Promise<void> {
    await one(this.sb.from("rota_duties").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  // ------------------------------------------------------------------ assignments

  private assignmentRow(editionId: number, a: NewAssignment, source: "hand" | "suggested") {
    return { edition_id: editionId, day: cleanDay(a.day), shift: cleanShift(a.shift), duty_id: a.duty_id, group_id: a.group_id, source };
  }

  async assign(editionId: number, a: NewAssignment): Promise<void> {
    await one(this.sb.from("rota_assignments").insert(this.assignmentRow(editionId, a, "hand")).select("id"), "rota_group_busy");
  }

  async moveAssignment(id: number, dutyId: number): Promise<void> {
    // the guard makes the row «hand» (source has no UPDATE grant)
    await one(this.sb.from("rota_assignments").update({ duty_id: dutyId }).eq("id", id).select("id"), "rota_group_busy");
  }

  async unassign(id: number): Promise<void> {
    await one(this.sb.from("rota_assignments").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  async applySuggestion(editionId: number, rows: NewAssignment[]): Promise<void> {
    const body = rows.map((r) => this.assignmentRow(editionId, r, "suggested"));
    if (body.length === 0) return;
    // ONE insert: all or nothing — a row taken meanwhile (23505) or a group or duty gone (23503) is `stale`
    const { error } = await this.sb.from("rota_assignments").insert(body).select("id");
    if (error) throw error.code === "23505" || error.code === "23503" ? new CommandError("stale") : refusal(error);
  }

  async clearSuggested(editionId: number): Promise<number> {
    const { data, error } = await this.sb.from("rota_assignments").delete().eq("edition_id", editionId).eq("source", "suggested").select("id");
    if (error) throw refusal(error);
    return (data ?? []).length;
  }

  // ------------------------------------------------------------------ staff shifts

  private staffRow(s: NewStaffShift) {
    return { day: cleanDay(s.day), ...cleanStaffTimes(s.start_min, s.end_min), ...cleanStaffWho(s), note: cleanNote(s.note) };
  }

  async addStaffShift(editionId: number, s: NewStaffShift): Promise<void> {
    await one(this.sb.from("rota_staff_shifts").insert({ edition_id: editionId, ...this.staffRow(s) }).select("id"));
  }

  /**
   * A patch is cleaned field by field; the rules between fields (start before end, exactly one of a name and a cohort)
   * on the patch when it has all of their fields (the screen's form sends the whole row) — else the guard holds them.
   */
  async updateStaffShift(id: number, patch: StaffPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.day !== undefined) p.day = cleanDay(patch.day);
    if (patch.start_min !== undefined && patch.end_min !== undefined) Object.assign(p, cleanStaffTimes(patch.start_min, patch.end_min));
    else {
      if (patch.start_min !== undefined) p.start_min = staffMinute(patch.start_min);
      if (patch.end_min !== undefined) p.end_min = staffMinute(patch.end_min);
    }
    if (patch.name !== undefined && patch.cohort_id !== undefined && patch.member_id !== undefined) Object.assign(p, cleanStaffWho(patch as Required<Pick<StaffPatch, "name" | "cohort_id" | "member_id">>));
    else {
      if (patch.name !== undefined) p.name = cleanStaffName(patch.name);
      if (patch.cohort_id !== undefined) p.cohort_id = patch.cohort_id;
      if (patch.member_id !== undefined) p.member_id = patch.member_id;
    }
    if (patch.note !== undefined) p.note = cleanNote(patch.note);
    await one(this.sb.from("rota_staff_shifts").update(p).eq("id", id).select("id"));
  }

  async deleteStaffShift(id: number): Promise<void> {
    await one(this.sb.from("rota_staff_shifts").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  // ------------------------------------------------------------------ preparations

  async addPrepTasks(editionId: number, items: NewPrepRow[], kind: PrepKind = "task", cohortId: number | null = null): Promise<void> {
    const vs = cleanPrepRows(items, kind);
    if (vs.length === 0) return;
    // the edition's last, whatever its kind: the two lists share the numbering
    const { data, error } = await this.sb.from("rota_prep_tasks").select("sort").eq("edition_id", editionId).order("sort", { ascending: false }).limit(1);
    if (error) throw refusal(error);
    const last = Number((data as { sort: unknown }[] | null)?.[0]?.sort ?? 0);
    // v23: the tasks' cohort (an item's null — the guard would clear it anyway)
    const cohort = vs[0].kind === "task" ? cohortId : null;
    const rows = vs.map((v, i) => ({ edition_id: editionId, ...v, cohort_id: cohort, done: false, sort: last + 1 + i }));
    const { error: e2 } = await this.sb.from("rota_prep_tasks").insert(rows).select("id");
    if (e2) throw rotaRefusal(e2, "duplicate", "stale");
  }

  async updatePrepTask(id: number, patch: PrepPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.text !== undefined) p.text = cleanPrepText(patch.text);
    // v19: the kind, then the quantity — cleaned whatever the kind (a phone refuses), a task's then sent as null
    if (patch.kind !== undefined) p.kind = cleanPrepKind(patch.kind);
    if (patch.qty !== undefined) {
      const qty = cleanQty(patch.qty);
      p.qty = p.kind === "task" ? null : qty;
    }
    // v23: a task's cohort (the guard clears an item's; one not the edition's → 23503 → stale)
    if (patch.cohort_id !== undefined) p.cohort_id = patch.cohort_id;
    if (patch.done !== undefined) p.done = cleanBool(patch.done);
    if (patch.sort !== undefined) p.sort = cleanSort(patch.sort);
    await one(this.sb.from("rota_prep_tasks").update(p).eq("id", id).select("id"));
  }

  async deletePrepTask(id: number): Promise<void> {
    await one(this.sb.from("rota_prep_tasks").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  // ------------------------------------------------------------------ the shifts and the heads' phones

  async setShifts(editionId: number, s: RotaShiftsSetting | null): Promise<void> {
    await callRpc(this.sb, "set_rota_shifts", { p_edition: editionId, p_shifts: s == null ? null : cleanShifts(s) });
  }

  async contacts(editionId: number): Promise<RotaContactRow[]> {
    const d = (await callRpc(this.sb, "get_rota_contacts", { p_edition: editionId })) as Record<string, unknown>[] | null;
    // the heads' first, then (v20) the cohorts' contacts' — exactly their two keys each
    return (d ?? []).map((c): RotaContactRow =>
      c.group_id != null ? { group_id: Number(c.group_id), head_phone: String(c.head_phone) } : { cohort_id: Number(c.cohort_id), phone: String(c.phone) },
    );
  }

  async setContact(target: RotaContactTarget, phone: string | null): Promise<void> {
    const v = cleanHeadPhone(phone);
    const [kind, id] = "group" in target ? ["group", target.group] : ["cohort", target.cohort];
    await callRpc(this.sb, "set_rota_contact", { p_kind: kind, p_id: id, p_phone: v });
  }

  // ------------------------------------------------------------------ v24: אוכל וקניות

  /** The meal's row, updated — or, none there, made (a key no meal of the edition's: the guard's bad_value). */
  async setMeal(editionId: number, meal: MealKey, patch: MealPatch): Promise<void> {
    const key = cleanMealKey(meal);
    const p: Record<string, unknown> = {};
    if (patch.kind !== undefined) p.kind = cleanMealKind(patch.kind);
    if (patch.base_n !== undefined) p.base_n = cleanBaseN(patch.base_n);
    // «נשלח»: any time — the guard stamps the database's own
    if (patch.sent !== undefined) p.catering_sent_at = cleanBool(patch.sent) ? new Date().toISOString() : null;
    if (Object.keys(p).length === 0) return;
    const update = () => this.sb.from("rota_meal_settings").update(p).eq("edition_id", editionId).eq("day", key.day).eq("start_min", key.start_min).select("id");
    const u = await update();
    if (u.error) throw rotaRefusal(u.error, "duplicate", "stale");
    if (Array.isArray(u.data) && u.data.length > 0) return;
    const { error } = await this.sb.from("rota_meal_settings").insert({ edition_id: editionId, ...key, ...p }).select("id");
    if (!error) return;
    // made by another device meanwhile: this write is an update of it after all
    if (error.code === "23505") await one(update());
    else throw rotaRefusal(error, "duplicate", "stale");
  }

  async addMealItems(editionId: number, meal: MealKey, items: NewMealItem[]): Promise<void> {
    const key = cleanMealKey(meal);
    if (items.length > ROTA_LIMITS.menuPaste) fail("bad_value");
    const vs = items.map(cleanMealItem);
    if (vs.length === 0) return;
    const { data, error } = await this.sb.from("rota_meal_items").select("sort").eq("edition_id", editionId).eq("day", key.day).eq("start_min", key.start_min)
      .order("sort", { ascending: false }).limit(1);
    if (error) throw refusal(error);
    const last = Number((data as { sort: unknown }[] | null)?.[0]?.sort ?? 0);
    const rows = vs.map((v, i) => ({ edition_id: editionId, ...key, ...v, sort: last + 1 + i }));
    const { error: e2 } = await this.sb.from("rota_meal_items").insert(rows).select("id");
    if (e2) throw rotaRefusal(e2, "duplicate", "stale");
  }

  async updateMealItem(id: number, patch: MealItemPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.name !== undefined) p.name = cleanItemName(patch.name);
    if (patch.qty !== undefined) p.qty = cleanItemQty(patch.qty);
    if (patch.unit !== undefined) p.unit = cleanUnit(patch.unit);
    if (patch.diet !== undefined) p.diet = cleanDiet(patch.diet);
    if (patch.sort !== undefined) p.sort = cleanSort(patch.sort);
    await one(this.sb.from("rota_meal_items").update(p).eq("id", id).select("id"));
  }

  async deleteMealItem(id: number): Promise<void> {
    await one(this.sb.from("rota_meal_items").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  async addShopRun(editionId: number, r: NewShopRun): Promise<number> {
    return one(this.sb.from("rota_shop_runs").insert({ edition_id: editionId, ...cleanShopRun(r) }).select("id"));
  }

  async updateShopRun(id: number, patch: ShopRunPatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.name !== undefined) p.name = cleanRunName(patch.name);
    if (patch.day !== undefined) p.day = cleanRunDay(patch.day);
    if (patch.time_min !== undefined) p.time_min = cleanRunTime(patch.time_min);
    await one(this.sb.from("rota_shop_runs").update(p).eq("id", id).select("id"));
  }

  async deleteShopRun(id: number): Promise<void> {
    await one(this.sb.from("rota_shop_runs").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  async addShopLines(editionId: number, runId: number, lines: NewShopLine[]): Promise<void> {
    if (lines.length > ROTA_LIMITS.menuPaste) fail("bad_value");
    const vs = lines.map(cleanShopLine);
    if (vs.length === 0) return;
    const { data, error } = await this.sb.from("rota_shop_extras").select("sort").eq("run_id", runId).eq("kind", "line").order("sort", { ascending: false }).limit(1);
    if (error) throw refusal(error);
    const last = Number((data as { sort: unknown }[] | null)?.[0]?.sort ?? 0);
    const rows = vs.map((v, i) => ({ edition_id: editionId, run_id: runId, kind: "line", ...v, bought: false, sort: last + 1 + i }));
    const { error: e2 } = await this.sb.from("rota_shop_extras").insert(rows).select("id");
    if (e2) throw rotaRefusal(e2, "duplicate", "stale");
  }

  async updateShopLine(id: number, patch: ShopLinePatch): Promise<void> {
    const p: Record<string, unknown> = {};
    if (patch.name !== undefined) p.name = cleanLineName(patch.name);
    if (patch.qty !== undefined) p.qty = cleanLineQty(patch.qty);
    if (patch.unit !== undefined) p.unit = cleanUnit(patch.unit);
    if (patch.bought !== undefined) p.bought = cleanBool(patch.bought);
    if (patch.sort !== undefined) p.sort = cleanSort(patch.sort);
    // a line only — a mark matches nothing (forbidden): it is ticked and unticked by setBought
    await one(this.sb.from("rota_shop_extras").update(p).eq("id", id).eq("kind", "line").select("id"));
  }

  async deleteShopLine(id: number): Promise<void> {
    await one(this.sb.from("rota_shop_extras").delete().eq("id", id).eq("kind", "line").select("id"), "duplicate", "in_use");
  }

  async setBought(editionId: number, runId: number, lineKey: string, bought: boolean): Promise<void> {
    const key = cleanLineKey(lineKey);
    if (cleanBool(bought)) {
      // ONE upsert: a mark already there is skipped (ON CONFLICT DO NOTHING — no UPDATE of a mark's key)
      const { error } = await this.sb.from("rota_shop_extras").upsert({ edition_id: editionId, run_id: runId, kind: "mark", line_key: key, bought: true }, { onConflict: "run_id,line_key", ignoreDuplicates: true });
      if (error) throw rotaRefusal(error, "duplicate", "stale");
      return;
    }
    const { error } = await this.sb.from("rota_shop_extras").delete().eq("edition_id", editionId).eq("run_id", runId).eq("kind", "mark").eq("line_key", key);
    if (error) throw refusal(error);
  }

  // ------------------------------------------------------------------ v31: לינה

  async addLodgings(editionId: number, lodgings: NewLodging[]): Promise<void> {
    if (lodgings.length > ROTA_LIMITS.prepPaste) fail("bad_value");
    const vs = lodgings.map(cleanLodging);
    if (vs.length === 0) return;
    const { data, error } = await this.sb.from("rota_lodgings").select("sort").eq("edition_id", editionId).order("sort", { ascending: false }).limit(1);
    if (error) throw refusal(error);
    const last = Number((data as { sort: unknown }[] | null)?.[0]?.sort ?? 0);
    await one(this.sb.from("rota_lodgings").insert(vs.map((v, i) => ({ edition_id: editionId, ...v, sort: last + 1 + i }))).select("id"), "rota_lodging_exists");
  }

  async updateLodging(id: number, patch: LodgingPatch): Promise<void> {
    // each field given, by the cleaner's own rule (the map's three numbers go together)
    const v = cleanLodging({ name: "-", ...patch });
    const p: Record<string, unknown> = {};
    for (const k of ["name", "kind", "gender", "beds", "map_x", "map_y"] as const) if (patch[k] !== undefined) p[k] = v[k];
    if (patch.map_x !== undefined) p.map_angle = v.map_angle;
    if (patch.sort !== undefined) p.sort = cleanSort(patch.sort);
    await one(this.sb.from("rota_lodgings").update(p).eq("id", id).select("id"), "rota_lodging_exists");
  }

  async deleteLodging(id: number): Promise<void> {
    await one(this.sb.from("rota_lodgings").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  async addStays(editionId: number, rows: NewStay[]): Promise<void> {
    const vs = rows.map(cleanStay);
    if (vs.length === 0) return;
    await one(this.sb.from("rota_lodging_stays").insert(vs.map((v) => ({ edition_id: editionId, ...v }))).select("id"));
  }

  async setStayPeople(id: number, people: number): Promise<void> {
    await one(this.sb.from("rota_lodging_stays").update({ people: cleanPeople(people) }).eq("id", id).select("id"));
  }

  async deleteStay(id: number): Promise<void> {
    await one(this.sb.from("rota_lodging_stays").delete().eq("id", id).select("id"), "duplicate", "in_use");
  }

  async deleteStays(ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await one(this.sb.from("rota_lodging_stays").delete().in("id", ids).select("id"), "duplicate", "in_use");
  }
}
