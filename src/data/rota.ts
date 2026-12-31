// «תורנויות» (schema v16) — the campus duty roster, reached as `port.rota`: the cohorts on campus («מכינות») and when
// each is there, their groups (a code, a size, a group head), the duties, who does which duty in each shift, the staff's
// shifts and the Saturday-night preparations («מוצ"ש–ראשון»). docs/CONTRACT.md «תורנויות» is the contract.
//
// v20: a cohort's trainees and its three diet numbers (the meals), its staff contact (a name the team reads; the phone
// is personal data, the heads' phones' rule), the duties each cohort helps in (`cohortDuties` — a cohort that helps in
// none has no groups: `cohort_not_helping`), a cohort split into groups in one call (`splitCohort`), and no «אחראי/ת
// משמרת» (a staff shift has no kind).
//
// v23: a cohort's own staff («צוות המכינה»: how many, their three diet numbers, the men and the women who need lodging —
// `checkStaffCounts`), and a Saturday-night task is a cohort's (`cohort_id`; v16–v22 gave it a group).
//
// v24 «אוכל וקניות»: each meal's settings (its kind — the caterer's or cooked here —, its base N, «נשלח» to the caterer),
// its base menu (an item, a quantity for N, a unit, a diet), the shopping runs (when someone goes) and each run's own
// rows (a line typed by hand, or a «נקנה» mark of a computed line). The computing is src/domain/shopping.ts's. A
// Saturday-night row is a task alone again: v19's shopping list moved to a run «מוצ״ש» (cleanPrepKind refuses an item).
//
// v31 «לינה»: the buildings people sleep in (a caravan or a yurt, its beds, whose it is) and how many of a cohort sleep in
// each on each night — counts, never a name. The owner's rules are checkStay's and checkLodgingChange's (≡ the guards).
//
// Two implementations, as every port: SupabaseRota (src/data/supabaseRota.ts — direct writes under RLS with guard
// triggers, the knowledge notes' way; the heads' phones through two functions) and DemoRota (src/data/demoRota.ts — in
// memory, the same refusals). The edition's logistics team and its admins write; every member of the edition reads.
//
// A group head's phone — and (v20) a cohort's staff contact's — is personal data, the drivers' rule: its own table,
// read only by the edition's logistics and admins (a global admin, or of a real edition not archived), one call at a
// time, never in load_rota, a Week, Realtime, the offline copy or a file but behind «כולל טלפונים»;
// purge_edition_private deletes it after the week.
import { hasContact } from "../import/phone";
import type { Day } from "../domain/time";
import type { RotaShiftsSetting } from "../domain/types";
import { CommandError } from "./commands";
import { cleanBlock, cleanLine } from "./speakerRules";

export type { RotaShiftsSetting };

/** 0 = morning, 1 = afternoon, 2 = night (the edition's cuts: settings.rota_shifts; last year's by default). */
export type ShiftIndex = 0 | 1 | 2;

/** A cohort on campus that week («מכינה»): its letter starts its groups' codes («א» → א1, א2…). */
export interface RotaCohort {
  id: number;
  edition_id: number;
  letter: string;
  name: string;
  /** v20 «חניכים»: how many trainees the cohort brings (the meals count it — never the groups' sizes); null = TBD. */
  trainees: number | null;
  /**
   * v20 the diets, of the trainees: «צמחוני/טבעוני» (one dish), «ללא גלוטן», and «מהם גם וגם» — how many are both. So
   * veg-only = veg − both, gf-only = gf − both, regular = trainees − veg − gf + both (src/domain/rota.ts `dietSplit`).
   * null = TBD. both ≤ veg, both ≤ gf, veg + gf − both ≤ trainees (`rota_diets_exceed`).
   */
  diet_veg: number | null;
  diet_gf: number | null;
  diet_both: number | null;
  /** v20 «איש/אשת קשר מהצוות (משבץ/ת)»: a name the whole team reads; null = not yet. Its phone is a RotaCohortContact. */
  contact_name: string | null;
  /**
   * v23 «צוות המכינה» — the owner's «צוות שמגיע — כמה, מבחינת אוכל, בנים בנות שזקוקים ללינה»: how many staff come with the
   * cohort; their diets as the trainees' three numbers («מהם גם וגם» of both); the men and the women of them who need
   * lodging. Absent or null = TBD. staff_diet_both ≤ each, veg + gf − both ≤ staff (`rota_staff_diets_exceed`); lodge_m,
   * lodge_f and their sum ≤ staff (`rota_lodging_exceed`) — checkStaffCounts.
   */
  staff?: number | null;
  staff_diet_veg?: number | null;
  staff_diet_gf?: number | null;
  staff_diet_both?: number | null;
  staff_lodge_m?: number | null;
  staff_lodge_f?: number | null;
  sort: number;
  /** v19 «הצוות שלה יכול להסיע»: absent = false — the transport board names it (no phone, no driver). */
  can_drive?: boolean;
}

/** v20: a duty the cohort helps in (rota_cohort_duties). A cohort «helps» when it has one (src/domain/rota.ts `cohortHelps`). */
export interface RotaCohortDuty {
  cohort_id: number;
  duty_id: number;
}

/** The cohort is on campus in this shift (no row: not marked — never assumed). */
export interface RotaPresence {
  cohort_id: number;
  day: Day;
  shift: ShiftIndex;
}

/** A group: its cohort's letter + its number is its code. Its head's phone lives elsewhere (RotaContact). */
export interface RotaGroup {
  id: number;
  edition_id: number;
  cohort_id: number;
  number: number;
  /** How many trainees; null = TBD. */
  size: number | null;
  /** The group head's name, as typed; null = not yet. */
  head_name: string | null;
}

/** A duty («תורנות»): what it is, and how many groups each shift needs (null: not set). */
export interface RotaDuty {
  id: number;
  edition_id: number;
  name: string;
  description: string | null;
  need_morning: number | null;
  need_afternoon: number | null;
  need_night: number | null;
  /** At least this many people in the shift's groups together (null: no minimum). */
  min_people: number | null;
  sort: number;
}

/** A group on a duty in one shift. One duty per group per shift (a unique index). */
export interface RotaAssignment {
  id: number;
  edition_id: number;
  day: Day;
  shift: ShiftIndex;
  duty_id: number;
  group_id: number;
  /** «suggested» until anyone touches it (the guard makes an edited one «hand»); «ניקוי השיבוצים המוצעים» removes those. */
  source: "hand" | "suggested";
}

/**
 * A staff shift («משמרות צוות»): a person — a team member (member_id, and `name` their name when picked) or a name as
 * typed — or a whole cohort's staff (cohort_id: «צוות מכינת נ»); exactly one of `name` and `cohort_id`. No phone. (v20:
 * no kind — there is no «אחראי/ת משמרת».)
 */
export interface RotaStaffShift {
  id: number;
  edition_id: number;
  day: Day;
  start_min: number;
  end_min: number;
  member_id: number | null;
  name: string | null;
  cohort_id: number | null;
  note: string | null;
}

/** v19: a Saturday-night row is a task («משימות») or an item to buy («רשימת קניות»). */
export type PrepKind = "task" | "item";

/** A Saturday-night preparation («מוצ"ש–ראשון»): its number is its place in the list. */
export interface RotaPrepTask {
  id: number;
  edition_id: number;
  text: string;
  /** v23: the cohort whose task it is («מה על מכינת X לעשות במוצ"ש»); null = none yet, and always on an item. */
  cohort_id: number | null;
  /** A task: done; an item: «נקנה». */
  done: boolean;
  sort: number;
  /** v19: absent = "task". */
  kind?: PrepKind;
  /** v19: an item's quantity as typed (≤ 40, no contact); always null on a task. Absent = null. */
  qty?: string | null;
}

/** What `addPrepTasks` takes: a text, or (an item) a text and its quantity. */
export type NewPrepRow = string | { text: string; qty?: string | null };

// ------------------------------------------------------------------ v24: אוכל וקניות

/**
 * v24: a meal's kind — the caterer's («קייטרינג») or cooked here («מכינים»). Not set (null): derived — a lunch is the
 * caterer's («הצעה»), any other meal cooked here (src/domain/shopping.ts mealKindOf).
 */
export type MealKind = "catering" | "cook";

/** v24: a menu item for one diet — «צמחוני/טבעוני» (veg) or «ללא גלוטן» (gf), multiplied by that diet's diners («גם וגם» in both); null: everyone. */
export type MealDiet = "veg" | "gf";

/**
 * v24: a meal of the week — a fixed row of the grid whose label is a meal's («ארוח…», mealCounts') on a day — by its day
 * and its row's start: the same from year to year (the grid is the template's), never the row's id.
 */
export interface MealKey {
  day: Day;
  start_min: number;
}

/** v24: a meal's settings (one per meal, made on its first write). */
export interface RotaMealSetting {
  id: number;
  edition_id: number;
  day: Day;
  start_min: number;
  /** null: not set — derived (mealKindOf). */
  kind: MealKind | null;
  /** How many people the meal's base quantities are for; null = TBD. */
  base_n: number | null;
  /** «נשלח» to the caterer: when (the database's clock); null = not yet. Never carried to next year. */
  catering_sent_at: string | null;
}

/** v24: an item of a meal's base menu — its quantity for the meal's base N. */
export interface RotaMealItem {
  id: number;
  edition_id: number;
  day: Day;
  start_min: number;
  name: string;
  /** > 0, two decimals at most. */
  qty: number;
  /** As typed («ק״ג», «יח׳»); null: none. */
  unit: string | null;
  /** null: everyone. */
  diet: MealDiet | null;
  sort: number;
}

/** v24: a shopping run's day — −1 is «מוצ״ש» (the Saturday night before the week), 0–4 the week's days. */
export type RunDay = -1 | Day;

/** v24: a shopping run («יציאת קניות»): it covers the cooked meals from its time to the next run's (computed, never stored). */
export interface RotaShopRun {
  id: number;
  edition_id: number;
  name: string;
  day: RunDay;
  /** The day's minutes, 06:15 … 06:30 the next morning (375–1830, v32), a multiple of 5. */
  time_min: number;
}

/**
 * v24: a run's own row — a line typed by hand (`line`: an item, its quantity as typed, a unit, «נקנה») or the «נקנה» mark
 * of a computed line (`mark`: its key — shopLineKey —, always bought; unticking deletes it). One mark per run and key.
 */
export interface RotaShopExtra {
  id: number;
  edition_id: number;
  run_id: number;
  kind: "line" | "mark";
  name: string | null;
  qty: string | null;
  unit: string | null;
  line_key: string | null;
  bought: boolean;
  sort: number;
}

/** v24: a meal's settings to write — the kind (null: back to the suggestion), base N (null: TBD), «נשלח» (true: now; false: cleared). */
export interface MealPatch {
  kind?: MealKind | null;
  base_n?: number | null;
  sent?: boolean;
}
export type NewMealItem = { name: string; qty: number; unit?: string | null; diet?: MealDiet | null };
export type MealItemPatch = Partial<NewMealItem & { sort: number }>;
export type NewShopRun = Pick<RotaShopRun, "name" | "day" | "time_min">;
export type ShopRunPatch = Partial<NewShopRun>;
export type NewShopLine = { name: string; qty?: string | null; unit?: string | null };
export type ShopLinePatch = Partial<NewShopLine & { bought: boolean; sort: number }>;

// ------------------------------------------------------------------ v31: לינה

/** v33 «place»: only a name on the map (a hall) — no beds, whose or stays. */
export type LodgingKind = "caravan" | "yurt" | "place";
/** Whose bed: a cohort's trainees, or its staff — never in one building on one night. */
export type StayWho = "trainees" | "staff";

/** v31: a building people sleep in. */
export interface RotaLodging {
  id: number;
  edition_id: number;
  name: string;
  kind: LodgingKind;
  /** null: men or women — never both on one night. */
  gender: "m" | "f" | null;
  /** null = TBD: nothing is held against it. */
  beds: number | null;
  /** v33: its centre on the drawn map (0–1000 from the left, from the top) and its angle (−90–90); all null: not on the map. */
  map_x: number | null;
  map_y: number | null;
  map_angle: number | null;
  sort: number;
}

/** v31: how many of a cohort sleep in a building on a night (the day it starts on). */
export interface RotaLodgingStay {
  id: number;
  edition_id: number;
  lodging_id: number;
  day: Day;
  cohort_id: number;
  who: StayWho;
  gender: "m" | "f";
  people: number;
}

export type NewLodging = Pick<RotaLodging, "name"> & Partial<Pick<RotaLodging, "kind" | "gender" | "beds" | "map_x" | "map_y" | "map_angle">>;
export type LodgingPatch = Partial<Pick<RotaLodging, "name" | "kind" | "gender" | "beds" | "map_x" | "map_y" | "map_angle" | "sort">>;
export type NewStay = Omit<RotaLodgingStay, "id" | "edition_id">;

/** Everything the rota screens read (public.load_rota) — never a phone. */
export interface RotaData {
  cohorts: RotaCohort[];
  /** v20: the duties each cohort helps in, by cohort and duty. */
  cohortDuties: RotaCohortDuty[];
  presence: RotaPresence[];
  groups: RotaGroup[];
  duties: RotaDuty[];
  assignments: RotaAssignment[];
  staff: RotaStaffShift[];
  prep: RotaPrepTask[];
  /** v24: each meal's settings, by day and start. */
  meals: RotaMealSetting[];
  /** v24: the meals' base menus, by meal and their order. */
  mealItems: RotaMealItem[];
  /** v24: the shopping runs, by day and time. */
  shopRuns: RotaShopRun[];
  /** v24: the runs' own lines and «נקנה» marks, by run and order. */
  shopExtras: RotaShopExtra[];
  /** v31: the buildings, by order; absent = none (load always gives both). */
  lodgings?: RotaLodging[];
  /** v31: who sleeps where, by night and building. */
  lodgingStays?: RotaLodgingStay[];
}

export const EMPTY_ROTA: RotaData = {
  cohorts: [], cohortDuties: [], presence: [], groups: [], duties: [], assignments: [], staff: [], prep: [], meals: [], mealItems: [], shopRuns: [], shopExtras: [],
  lodgings: [], lodgingStays: [],
};

/** A group head's phone (public.get_rota_contacts) — only for those who may see it. */
export interface RotaContact {
  group_id: number;
  head_phone: string;
}

/** v20: a cohort's staff contact's phone (public.get_rota_contacts, after the heads') — only for those who may see it. */
export interface RotaCohortContact {
  cohort_id: number;
  phone: string;
}

/** One row of public.get_rota_contacts: a head's phone, or a cohort's contact's (`isHeadContact` / `isCohortContact`). */
export type RotaContactRow = RotaContact | RotaCohortContact;

export const isHeadContact = (c: RotaContactRow): c is RotaContact => "group_id" in c;
export const isCohortContact = (c: RotaContactRow): c is RotaCohortContact => "cohort_id" in c;

/** Whose phone `setContact` writes: a group's head, or a cohort's staff contact. */
export type RotaContactTarget = { group: number } | { cohort: number };

/** v23: the staff's six numbers («צוות המכינה»), in the columns' order. */
export const STAFF_NUMBERS = ["staff", "staff_diet_veg", "staff_diet_gf", "staff_diet_both", "staff_lodge_m", "staff_lodge_f"] as const;
export type StaffNumber = (typeof STAFF_NUMBERS)[number];

/** The cohort's own fields a form writes (v20: the numbers and the contact's name; v23: the staff's numbers). */
type CohortFields = "trainees" | "diet_veg" | "diet_gf" | "diet_both" | "contact_name" | "sort" | "can_drive" | StaffNumber;
export type NewCohort = Pick<RotaCohort, "letter" | "name"> & Partial<Pick<RotaCohort, CohortFields>>;
export type CohortPatch = Partial<Pick<RotaCohort, "letter" | "name" | CohortFields>>;
export type NewGroup = Pick<RotaGroup, "cohort_id" | "number"> & Partial<Pick<RotaGroup, "size" | "head_name">>;
export type GroupPatch = Partial<Pick<RotaGroup, "number" | "size" | "head_name">>;
export type NewDuty = Pick<RotaDuty, "name"> & Partial<Omit<RotaDuty, "id" | "edition_id" | "name">>;
export type DutyPatch = Partial<Omit<RotaDuty, "id" | "edition_id">>;
export type NewAssignment = Pick<RotaAssignment, "day" | "shift" | "duty_id" | "group_id">;
export type NewStaffShift = Omit<RotaStaffShift, "id" | "edition_id">;
export type StaffPatch = Partial<NewStaffShift>;
export type PrepPatch = Partial<Pick<RotaPrepTask, "text" | "cohort_id" | "done" | "sort" | "kind" | "qty">>;
/** Which presence cells a «כל השבוע» / «כל היום» / one cell button sets: a day and a shift narrow it. */
export interface PresenceScope {
  day?: Day;
  shift?: ShiftIndex;
}

export interface RotaPort {
  /** One edition's rota (public.load_rota); an edition the member cannot see → not_member. */
  load(editionId: number): Promise<RotaData>;

  /** v20: answers the new cohort's id (for its duties: setCohortDuties). */
  addCohort(editionId: number, c: NewCohort): Promise<number>;
  updateCohort(id: number, patch: CohortPatch): Promise<void>;
  /** A cohort with groups → in_use. v23: its Saturday-night tasks stay, without a cohort. */
  deleteCohort(id: number): Promise<void>;
  /**
   * v20: the duties the cohort helps in, replaced by this set (duplicates ignored) — the missing rows inserted first,
   * then the others deleted, so a cohort with groups never passes through none. An empty set while it has groups →
   * in_use (delete its groups first: the screen asks); a duty or cohort not the edition's → stale.
   */
  setCohortDuties(editionId: number, cohortId: number, dutyIds: number[]): Promise<void>;
  /**
   * v20 «חלוקה לקבוצות» (public.rota_split_cohort): the cohort's groups replaced — in one transaction — by groups 1…n
   * of these sizes (their assignments and heads' phones go with the old ones; v23: the cohort's tasks stay). The new
   * groups, by number. No sizes, more than 99 or one outside 0–200 → bad_value; a cohort that helps in no duty →
   * cohort_not_helping.
   */
  splitCohort(editionId: number, cohortId: number, sizes: number[]): Promise<RotaGroup[]>;
  /**
   * Marks the cohort on campus (or not) in every shift of the scope that the week has (rotaSlots): one statement —
   * present inserts the missing rows, absent deletes the scope's rows.
   */
  setPresence(editionId: number, cohortId: number, scope: PresenceScope, present: boolean): Promise<void>;

  /** v20: a cohort that helps in no duty → cohort_not_helping (also when a group is moved into one). */
  addGroup(editionId: number, g: NewGroup): Promise<void>;
  updateGroup(id: number, patch: GroupPatch): Promise<void>;
  /** Its assignments and its head's phone go with it (v23: a preparation is a cohort's, never a group's). */
  deleteGroup(id: number): Promise<void>;

  addDuty(editionId: number, d: NewDuty): Promise<void>;
  updateDuty(id: number, patch: DutyPatch): Promise<void>;
  /** Its assignments go with it. */
  deleteDuty(id: number): Promise<void>;

  /** By hand: the group is busy in that shift → rota_group_busy; a shift the week has not → outside_week. */
  assign(editionId: number, a: NewAssignment): Promise<void>;
  /** «העברה לכאן»: the same group and shift, another duty (made «hand»). */
  moveAssignment(id: number, dutyId: number): Promise<void>;
  unassign(id: number): Promise<void>;
  /** «החלת ההצעה»: ONE insert of every row, «suggested» — all or nothing; a row taken meanwhile → stale. */
  applySuggestion(editionId: number, rows: NewAssignment[]): Promise<void>;
  /** «ניקוי השיבוצים המוצעים»: ONE delete of the edition's «suggested» rows; how many went. */
  clearSuggested(editionId: number): Promise<number>;

  addStaffShift(editionId: number, s: NewStaffShift): Promise<void>;
  updateStaffShift(id: number, patch: StaffPatch): Promise<void>;
  deleteStaffShift(id: number): Promise<void>;

  /**
   * One or more (a pasted list) of one kind — ONE insert, appended after the last of the edition (both kinds share the
   * numbering), in order. A task's quantity is dropped (null); `kind` absent = "task". v23: `cohortId` — the cohort the
   * tasks are given to (absent or null: none yet; an item's is always null); one not the edition's → stale. v24: an item
   * → bad_value (the shopping list is the runs').
   */
  addPrepTasks(editionId: number, rows: NewPrepRow[], kind?: PrepKind, cohortId?: number | null): Promise<void>;
  /** v23: a task's cohort (null: none); an item's is always null (the guard clears it); a cohort not the edition's → stale. */
  updatePrepTask(id: number, patch: PrepPatch): Promise<void>;
  deletePrepTask(id: number): Promise<void>;

  /** The shifts' cuts and names (an edition's admin; public.set_rota_shifts); null → last year's. */
  setShifts(editionId: number, s: RotaShiftsSetting | null): Promise<void>;

  /**
   * The phones the member may see (public.get_rota_contacts): the heads', by group, then (v20) the cohorts' staff
   * contacts', by cohort — none for the others, never a refusal.
   */
  contacts(editionId: number): Promise<RotaContactRow[]>;
  /** A head's phone, or (v20) a cohort's contact's (public.set_rota_contact); null or blank removes it. Not allowed → rota_contact_hidden. */
  setContact(target: RotaContactTarget, phone: string | null): Promise<void>;

  // v24: אוכל וקניות
  /**
   * A meal's settings (the row made on its first write): its kind (null: back to the suggestion), its base N (null: TBD),
   * «נשלח» (true: the database stamps now; false: cleared). A key that is not one of the edition's meals → bad_value.
   */
  setMeal(editionId: number, meal: MealKey, patch: MealPatch): Promise<void>;
  /** One or more items of a meal's menu (a paste) — ONE insert, after the meal's last, in order. */
  addMealItems(editionId: number, meal: MealKey, rows: NewMealItem[]): Promise<void>;
  updateMealItem(id: number, patch: MealItemPatch): Promise<void>;
  deleteMealItem(id: number): Promise<void>;
  /** Answers the new run's id. */
  addShopRun(editionId: number, r: NewShopRun): Promise<number>;
  updateShopRun(id: number, patch: ShopRunPatch): Promise<void>;
  /** Its own lines and marks go with it. */
  deleteShopRun(id: number): Promise<void>;
  /** One or more lines typed into a run — ONE insert, after the run's last, in order; a run not the edition's → stale. */
  addShopLines(editionId: number, runId: number, rows: NewShopLine[]): Promise<void>;
  /** A line's fields or «נקנה» (a mark is never updated: setBought). */
  updateShopLine(id: number, patch: ShopLinePatch): Promise<void>;
  deleteShopLine(id: number): Promise<void>;
  /** «נקנה» of a computed line (its key, shopLineKey): true writes the run's mark (once — again changes nothing), false deletes it. */
  setBought(editionId: number, runId: number, lineKey: string, bought: boolean): Promise<void>;

  // v31: לינה
  /** One or more buildings (a paste) — ONE insert, after the edition's last, in order; a name there already → rota_lodging_exists. */
  addLodgings(editionId: number, rows: NewLodging[]): Promise<void>;
  /** A change who sleeps there does not allow → checkLodgingChange's code. */
  updateLodging(id: number, patch: LodgingPatch): Promise<void>;
  /** Who sleeps in it goes with it. */
  deleteLodging(id: number): Promise<void>;
  /** One or more nights — ONE insert, all or nothing: a night that breaks a rule → checkStay's code. */
  addStays(editionId: number, rows: NewStay[]): Promise<void>;
  setStayPeople(id: number, people: number): Promise<void>;
  deleteStay(id: number): Promise<void>;
  /** Several nights' lines at once, in ONE delete («ניקוי השיבוץ»). */
  deleteStays(ids: number[]): Promise<void>;
}

/** Characters and ranges, as the database's CHECKs and guard triggers count them (schema.sql «תורנויות»). */
export const ROTA_LIMITS = {
  letter: 3,
  cohortName: 80,
  /** v20: a cohort's trainees and each of its diet numbers. */
  count: 1000,
  contactName: 80,
  groupNumber: 99,
  groupSize: 200,
  headName: 80,
  dutyName: 40,
  description: 500,
  need: 20,
  minPeople: 500,
  staffName: 80,
  note: 200,
  prepText: 200,
  prepPaste: 200,
  qty: 40,
  shiftLabel: 20,
  phone: 40,
  /** v24: a menu item's name and unit, its quantity's ceiling, a meal's base N, a run's name, a run's own line and its quantity, a mark's key, a pasted menu's lines. */
  itemName: 80,
  unit: 20,
  itemQty: 100000,
  baseN: 1000,
  runName: 40,
  lineName: 200,
  lineQty: 40,
  lineKey: 120,
  menuPaste: 200,
  /** v31: a building's name, its beds (and a stay's people); v33: the drawn map's side. */
  lodgingName: 40,
  beds: 200,
  map: 1000,
} as const;

const fail = (code: string): never => {
  throw new CommandError(code);
};

/** No phone or e-mail in a text everyone reads (app.has_contact): a head's phone has its own field. */
function noContact(v: string | null): string | null {
  if (v != null && hasContact(v)) fail("rota_contact_in_text");
  return v;
}

const intIn = (v: unknown, min: number, max: number): number => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : fail("bad_value"));
const intOrNull = (v: unknown, min: number, max: number): number | null => (v == null ? null : intIn(v, min, max));

/** A cohort's letter: 1–3 letters, no digit or space (a digit would run into the group's number). */
export function cleanLetter(v: string | null | undefined): string {
  const s = cleanLine(v, ROTA_LIMITS.letter) ?? fail("name_required");
  return /[\s\d]/.test(s) ? fail("bad_value") : s;
}

export function cleanCohortName(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.cohortName)) ?? fail("name_required");
}

/** v20: a cohort's trainees or one of its diet numbers — a whole number 0–1000, or null (TBD). */
export const cleanCount = (v: unknown): number | null => intOrNull(v, 0, ROTA_LIMITS.count);

/** v20: the cohort's staff contact's name — one line ≤ 80, no phone or e-mail (its phone has its own table); blank → null. */
export function cleanContactName(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.contactName));
}

/** v20: the four numbers of a cohort, together (the guard's rule between them): each side known, else nothing to hold. */
export interface CohortCounts {
  trainees: number | null;
  diet_veg: number | null;
  diet_gf: number | null;
  diet_both: number | null;
}

/**
 * v20 (app.rota_cohorts_guard): «מהם גם וגם» ≤ «צמחוני/טבעוני» and ≤ «ללא גלוטן», each of those two ≤ the trainees, and —
 * all four known — «צמחוני/טבעוני» + «ללא גלוטן» − «גם וגם» ≤ the trainees; else rota_diets_exceed. A comparison with a
 * side TBD (null) holds nothing. The review: one diet number above the trainees can never fit, whatever is typed later
 * (both ≤ each, so veg + gf − both ≥ either) — refused at once, not on the last number typed.
 */
export function checkCohortCounts(c: CohortCounts): CohortCounts {
  const { trainees: t, diet_veg: v, diet_gf: g, diet_both: b } = c;
  if (b != null && ((v != null && b > v) || (g != null && b > g))) return fail("rota_diets_exceed");
  if (t != null && ((v != null && v > t) || (g != null && g > t))) return fail("rota_diets_exceed");
  if (t != null && v != null && g != null && b != null && v + g - b > t) return fail("rota_diets_exceed");
  return c;
}

/** v23: the staff's six numbers («צוות המכינה»), together (the guard's rules between them). */
export type StaffCounts = Record<StaffNumber, number | null>;

/**
 * v23 (app.rota_cohorts_guard, after the trainees' rule): the staff's diets by the trainees' rule against the staff — «מהם
 * גם וגם» ≤ «צמחוני/טבעוני» and ≤ «ללא גלוטן», each ≤ the staff, and (all four known) veg + gf − both ≤ the staff; else
 * rota_staff_diets_exceed. Then lodging: the men, the women — each ≤ the staff — and together (both known) ≤ the staff;
 * else rota_lodging_exceed. A side TBD (null) holds nothing; one number above the staff is refused at once (it can never
 * fit, whatever is typed later).
 */
export function checkStaffCounts(c: StaffCounts): StaffCounts {
  const { staff: s, staff_diet_veg: v, staff_diet_gf: g, staff_diet_both: b, staff_lodge_m: m, staff_lodge_f: f } = c;
  if (b != null && ((v != null && b > v) || (g != null && b > g))) return fail("rota_staff_diets_exceed");
  if (s != null && ((v != null && v > s) || (g != null && g > s))) return fail("rota_staff_diets_exceed");
  if (s != null && v != null && g != null && b != null && v + g - b > s) return fail("rota_staff_diets_exceed");
  if (s != null && ((m != null && m > s) || (f != null && f > s) || (m != null && f != null && m + f > s))) return fail("rota_lodging_exceed");
  return c;
}

/** v23: a cohort's staff numbers as stored — an absent one (a row from before v23, a fixture) is null, TBD. */
export function staffCountsOf(c: Partial<Pick<RotaCohort, StaffNumber>>): StaffCounts {
  return {
    staff: c.staff ?? null, staff_diet_veg: c.staff_diet_veg ?? null, staff_diet_gf: c.staff_diet_gf ?? null, staff_diet_both: c.staff_diet_both ?? null,
    staff_lodge_m: c.staff_lodge_m ?? null, staff_lodge_f: c.staff_lodge_f ?? null,
  };
}

/**
 * v23 (the review): the staff's numbers as they are known — `staff` 0 means every other is 0 (the guard allows nothing
 * else: each diet and each lodging ≤ the staff), whatever was left empty; otherwise as stored (staffCountsOf). The meals,
 * the lodging, the cohort's line and the logistics home read this; the database and the archive keep what was written.
 */
export function staffKnown(c: Partial<Pick<RotaCohort, StaffNumber>>): StaffCounts {
  const s = staffCountsOf(c);
  return s.staff === 0 ? (Object.fromEntries(STAFF_NUMBERS.map((k) => [k, 0])) as StaffCounts) : s;
}

/**
 * v20: a new cohort's or a whole row's own fields, cleaned in the guard's order — the contact's name, the four numbers
 * (each 0–1000 or null) and (v23) the staff's six, then the rule between the trainees' four, then the staff's
 * (checkStaffCounts); absent numbers are null (TBD).
 */
export function cleanCohortFields(
  c: Partial<Pick<RotaCohort, "trainees" | "diet_veg" | "diet_gf" | "diet_both" | "contact_name" | StaffNumber>>,
): CohortCounts & StaffCounts & { contact_name: string | null } {
  const contact_name = cleanContactName(c.contact_name ?? null);
  const counts = {
    trainees: cleanCount(c.trainees ?? null), diet_veg: cleanCount(c.diet_veg ?? null), diet_gf: cleanCount(c.diet_gf ?? null), diet_both: cleanCount(c.diet_both ?? null),
  };
  const staff = Object.fromEntries(STAFF_NUMBERS.map((k) => [k, cleanCount(c[k] ?? null)])) as StaffCounts;
  return { contact_name, ...checkCohortCounts(counts), ...checkStaffCounts(staff) };
}

/** v20: the duties a cohort helps in, as a set — whole numbers, each once (in the order first given); not an array → bad_value. */
export function cleanDutyIds(v: unknown): number[] {
  if (!Array.isArray(v)) return fail("bad_value");
  const out: number[] = [];
  for (const x of v) {
    if (typeof x !== "number" || !Number.isSafeInteger(x) || x < 1) return fail("bad_value");
    if (!out.includes(x)) out.push(x);
  }
  return out;
}

/** v20 «חלוקה לקבוצות»'s sizes (public.rota_split_cohort): 1–99 groups, each a size 0–200; else bad_value. */
export function cleanSplitSizes(v: unknown): number[] {
  if (!Array.isArray(v) || v.length === 0 || v.length > ROTA_LIMITS.groupNumber) return fail("bad_value");
  return v.map((x) => intIn(x, 0, ROTA_LIMITS.groupSize));
}

export const cleanGroupNumber = (v: unknown) => intIn(v, 1, ROTA_LIMITS.groupNumber);
export const cleanGroupSize = (v: unknown) => intOrNull(v, 0, ROTA_LIMITS.groupSize);

export function cleanHeadName(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.headName));
}

export function cleanDutyName(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.dutyName)) ?? fail("name_required");
}

export function cleanDescription(v: string | null | undefined): string | null {
  return noContact(cleanBlock(v, ROTA_LIMITS.description));
}

export const cleanNeed = (v: unknown) => intOrNull(v, 0, ROTA_LIMITS.need);
export const cleanMinPeople = (v: unknown) => intOrNull(v, 1, ROTA_LIMITS.minPeople);

export const cleanDay = (v: unknown) => intIn(v, 0, 4) as Day;
export const cleanShift = (v: unknown) => intIn(v, 0, 2) as ShiftIndex;

/** A staff shift's times: in the day's minutes, 06:15 … 06:30 next morning (v32), start before end, multiples of 5. */
export function cleanStaffTimes(start: unknown, end: unknown): { start_min: number; end_min: number } {
  const s = intIn(start, 375, 1830);
  const e = intIn(end, 375, 1830);
  return s < e && s % 5 === 0 && e % 5 === 0 ? { start_min: s, end_min: e } : fail("bad_value");
}

export function cleanStaffName(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.staffName));
}

export function cleanNote(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.note));
}

/** Exactly one of a name (a person — a team member's or typed) and a cohort (its whole staff). */
export function cleanStaffWho(s: Pick<NewStaffShift, "member_id" | "name" | "cohort_id">): Pick<NewStaffShift, "member_id" | "name" | "cohort_id"> {
  const name = cleanStaffName(s.name);
  const cohort = s.cohort_id ?? null;
  if ((name == null) === (cohort == null)) return fail(name == null ? "name_required" : "bad_value");
  if (cohort != null && s.member_id != null) return fail("bad_value");
  return { member_id: s.member_id ?? null, name, cohort_id: cohort };
}

export function cleanPrepText(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.prepText)) ?? fail("name_required");
}

/** v19: a cohort's flag (can_drive) — a boolean; anything else, null included → bad_value (the column is NOT NULL). */
export const cleanFlag = (v: unknown): boolean => (typeof v === "boolean" ? v : fail("bad_value"));

/**
 * A Saturday-night row's kind — v24: a task alone (v19's shopping list is the shopping runs' now); an item, anything else,
 * null included → bad_value (app.rota_prep_guard).
 */
export const cleanPrepKind = (v: unknown): PrepKind => (v === "task" ? v : fail("bad_value"));

/** v19: a row's quantity — one line ≤ 40, no phone or e-mail; blank → null. Cleaned whatever the kind (a task keeps none). */
export function cleanQty(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.qty));
}

/** A row's kind as stored (absent: a task — a row from before v19). */
export const prepKindOf = (t: Pick<RotaPrepTask, "kind">): PrepKind => (t.kind === "item" ? "item" : "task");

/**
 * addPrepTasks' rows as the guard writes them, each in the guard's order: the text, the kind, the quantity — cleaned
 * whatever the kind (a phone in a task's refuses too), then kept for an item only.
 */
export function cleanPrepRows(rows: readonly NewPrepRow[], kind: unknown): { text: string; kind: PrepKind; qty: string | null }[] {
  return rows.map((r) => {
    const text = cleanPrepText(typeof r === "string" ? r : r?.text);
    const k = cleanPrepKind(kind);
    const qty = typeof r === "string" ? null : cleanQty(r?.qty ?? null);
    return { text, kind: k, qty: k === "item" ? qty : null };
  });
}

/**
 * A pasted list of preparations («הדבקת רשימה»): a line a task, its numbering taken off — a number followed by «.», «)»,
 * «-», «–», «:» or a tab (a spreadsheet's own cell) — and empty lines dropped. A number without one stays: it is the
 * task's («2 שולחנות לחדר האוכל»). A line with a phone or an e-mail refuses the whole paste (rota_contact_in_text).
 */
export function parsePrepList(text: string): string[] {
  return pastedLines(text).map(cleanPrepText);
}

/** A paste's lines, each without its numbering, empty ones dropped — at most ROTA_LIMITS.prepPaste (else bad_value). */
function pastedLines(text: string): string[] {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/^\s*\d{1,3}(?:\s*[.)\-–:]|\t)\s*/, "").trim())
    .filter(Boolean);
  return lines.length > ROTA_LIMITS.prepPaste ? fail("bad_value") : lines;
}

// ------------------------------------------------------------------ v24: the food's cleaners (≡ the four guards)

/** v24: a meal's key — a day 0–4 and a start 375–1830 (whether it is one of the edition's meals is the guard's: isMealOf). */
export function cleanMealKey(m: MealKey): MealKey {
  return { day: cleanDay(m?.day), start_min: intIn(m?.start_min, 375, 1830) };
}

/** v24: a meal's kind — null (not set: derived), «catering» or «cook»; anything else → bad_value. */
export const cleanMealKind = (v: unknown): MealKind | null => (v == null ? null : v === "catering" || v === "cook" ? v : fail("bad_value"));

/** v24: a meal's base N — a whole number 1–1000, or null (TBD). */
export const cleanBaseN = (v: unknown): number | null => intOrNull(v, 1, ROTA_LIMITS.baseN);

/** v24: a menu item's name — one line ≤ 80, required, no phone or e-mail. */
export function cleanItemName(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.itemName)) ?? fail("name_required");
}

/**
 * v24: a menu item's quantity — a number > 0 and ≤ 100000 with two decimals at most (the column is numeric: what a float
 * adds past them, 0.1 + 0.2, is taken off — the value sent is the two decimals'); anything else → bad_value.
 */
export function cleanItemQty(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > ROTA_LIMITS.itemQty) return fail("bad_value");
  const cents = Math.round(v * 100);
  return Math.abs(v * 100 - cents) < 1e-6 ? cents / 100 : fail("bad_value");
}

/** v24: a unit as typed — one line ≤ 20, no phone or e-mail; blank → null (none). */
export function cleanUnit(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.unit));
}

/** v24: a menu item's diet — null (everyone), «veg» or «gf»; anything else → bad_value. */
export const cleanDiet = (v: unknown): MealDiet | null => (v == null ? null : v === "veg" || v === "gf" ? v : fail("bad_value"));

/** v24: a menu item as the guard writes it, in its order: the name, the quantity, the unit, the diet. */
export function cleanMealItem(r: NewMealItem): { name: string; qty: number; unit: string | null; diet: MealDiet | null } {
  const name = cleanItemName(r?.name);
  const qty = cleanItemQty(r?.qty);
  const unit = cleanUnit(r?.unit ?? null);
  return { name, qty, unit, diet: cleanDiet(r?.diet ?? null) };
}

/** v24: a run's name — one line ≤ 40, required, no phone or e-mail. */
export function cleanRunName(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.runName)) ?? fail("name_required");
}

/** v24: a run's day — −1 (מוצ״ש) to 4. */
export const cleanRunDay = (v: unknown): RunDay => intIn(v, -1, 4) as RunDay;

/** v24: a run's time — the day's minutes 375–1830, a multiple of 5. */
export function cleanRunTime(v: unknown): number {
  const t = intIn(v, 375, 1830);
  return t % 5 === 0 ? t : fail("bad_value");
}

/** v24: a run as the guard writes it: the name, then the day and the time. */
export function cleanShopRun(r: NewShopRun): NewShopRun {
  const name = cleanRunName(r?.name);
  return { name, day: cleanRunDay(r?.day), time_min: cleanRunTime(r?.time_min) };
}

/** v24: a run's own line's item — one line ≤ 200 (v19's items moved there are up to 200), required, no phone or e-mail. */
export function cleanLineName(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.lineName)) ?? fail("name_required");
}

/** v24: a run's own line's quantity as typed — one line ≤ 40, no phone or e-mail; blank → null. */
export function cleanLineQty(v: string | null | undefined): string | null {
  return noContact(cleanLine(v, ROTA_LIMITS.lineQty));
}

/** v24: a run's own line, in the guard's order: the item, its quantity as typed, its unit (≤ 20) — no phone or e-mail in any. */
export function cleanShopLine(r: NewShopLine): { name: string; qty: string | null; unit: string | null } {
  const name = cleanLineName(r?.name);
  const qty = cleanLineQty(r?.qty ?? null);
  return { name, qty, unit: cleanUnit(r?.unit ?? null) };
}

/** v24: a «נקנה» mark's key — one line ≤ 120, required, no phone or e-mail. */
export function cleanLineKey(v: string | null | undefined): string {
  return noContact(cleanLine(v, ROTA_LIMITS.lineKey)) ?? fail("name_required");
}

// ------------------------------------------------------------------ v31: the lodging's cleaners and rules (≡ the two guards)

const oneOf = <T extends string>(v: unknown, all: readonly T[]): T => (all.includes(v as T) ? (v as T) : fail("bad_value"));

/** A building as the guard writes it: the name, then its kind, whose it is, its beds, its place on the map (both numbers or neither). */
export function cleanLodging(r: NewLodging): Omit<RotaLodging, "id" | "edition_id" | "sort"> {
  const name = noContact(cleanLine(r?.name, ROTA_LIMITS.lodgingName)) ?? fail("name_required");
  const kind = r.kind === undefined ? "caravan" : oneOf(r.kind, ["caravan", "yurt", "place"] as const);
  const gender = r.gender == null ? null : oneOf(r.gender, ["m", "f"] as const);
  const beds = intOrNull(r.beds, 1, ROTA_LIMITS.beds);
  if (kind === "place" && (gender != null || beds != null)) fail("bad_value");
  const map_x = intOrNull(r.map_x, 0, ROTA_LIMITS.map);
  const map_y = intOrNull(r.map_y, 0, ROTA_LIMITS.map);
  const angle = intOrNull(r.map_angle, -90, 90);
  if ((map_x == null) !== (map_y == null)) fail("bad_value");
  return { name, kind, gender, beds, map_x, map_y, map_angle: map_x == null ? null : (angle ?? 0) };
}

export const cleanPeople = (v: unknown): number => intIn(v, 1, ROTA_LIMITS.beds);

export function cleanStay(s: NewStay): NewStay {
  return {
    lodging_id: s.lodging_id, day: cleanDay(s.day), cohort_id: s.cohort_id, who: oneOf(s.who, ["trainees", "staff"] as const), gender: oneOf(s.gender, ["m", "f"] as const),
    people: cleanPeople(s.people),
  };
}

type Placed = Pick<RotaLodgingStay, "day" | "who" | "gender" | "people">;

/**
 * v31 (app.rota_lodging_stays_guard): may these people sleep in this building that night, beside `others` (the rest of the
 * building's rows, any night)? In order: a «place», staff in a yurt, men and women together, trainees and staff together, the beds.
 */
export function checkStay(l: Pick<RotaLodging, "kind" | "gender" | "beds">, others: readonly Placed[], s: Placed): void {
  const there = others.filter((o) => o.day === s.day);
  if (l.kind === "place") fail("rota_lodging_place");
  if (s.who === "staff" && l.kind === "yurt") fail("rota_lodging_yurt_staff");
  if ((l.gender != null && l.gender !== s.gender) || there.some((o) => o.gender !== s.gender)) fail("rota_lodging_mixed");
  if (there.some((o) => o.who !== s.who)) fail("rota_lodging_staff_apart");
  if (l.beds != null && there.reduce((n, o) => n + o.people, s.people) > l.beds) fail("rota_lodging_full");
}

/** v31 (app.rota_lodgings_guard): the building as changed still holds everyone who sleeps in it. */
export function checkLodgingChange(l: Pick<RotaLodging, "kind" | "gender" | "beds">, stays: readonly Placed[]): void {
  if (l.kind === "place" && stays.length > 0) fail("rota_lodging_place");
  if (l.kind === "yurt" && stays.some((s) => s.who === "staff")) fail("rota_lodging_yurt_staff");
  if (l.gender != null && stays.some((s) => s.gender !== l.gender)) fail("rota_lodging_mixed");
  const { beds } = l;
  if (beds != null && stays.some((s) => stays.reduce((n, o) => (o.day === s.day ? n + o.people : n), 0) > beds)) fail("rota_lodging_full");
}

/**
 * v31 «הדבקת רשימה»: a building per line, by commas or a spreadsheet's columns — name, whose («בנים» / «בנות» / empty),
 * beds (empty or TBD: not known), and, if given, its place on the map (v33: from the left, from the top, the angle).
 * «יורט» in the name makes it a yurt; «שם במפה» in place of whose: only a name on the map.
 */
export function parseLodgings(text: string): NewLodging[] {
  const lines = text.split(/\r\n?|\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length > ROTA_LIMITS.prepPaste) fail("bad_value");
  const n = (v: string | undefined) => (!v || /^tbd$/i.test(v) ? null : /^-?\d+$/.test(v) ? Number(v) : fail("bad_value"));
  return lines.map((line) => {
    const [name, whose = "", beds, x, y, angle, ...rest] = line.split(line.includes("\t") ? "\t" : ",").map((x) => x.trim());
    if (rest.length > 0 || !["", "בנים", "בנות", "שם במפה"].includes(whose)) fail("bad_value");
    return cleanLodging({
      name, kind: whose === "שם במפה" ? "place" : /יורט/.test(name) ? "yurt" : "caravan", gender: whose === "בנים" ? "m" : whose === "בנות" ? "f" : null, beds: n(beds), map_x: n(x), map_y: n(y), map_angle: n(angle),
    });
  });
}

/** settings.rota_shifts: 375 < first cut < second cut < 1830, multiples of 5; three names, one line each. */
export function cleanShifts(s: RotaShiftsSetting): RotaShiftsSetting {
  if (!s || !Array.isArray(s.cuts) || s.cuts.length !== 2 || !Array.isArray(s.labels) || s.labels.length !== 3) return fail("bad_value");
  const [a, b] = s.cuts;
  if (!(Number.isInteger(a) && Number.isInteger(b) && a > 375 && a < b && b < 1830 && a % 5 === 0 && b % 5 === 0)) return fail("bad_value");
  const labels = s.labels.map((l) => noContact(cleanLine(l, ROTA_LIMITS.shiftLabel)) ?? fail("name_required")) as [string, string, string];
  return { cuts: [a, b], labels };
}

/** A head's phone — and (v20) a cohort's contact's (set_rota_contact): one line ≤ 40 with at least 6 digits; blank → null (removes it). */
export function cleanHeadPhone(v: string | null | undefined): string | null {
  const s = cleanLine(v, ROTA_LIMITS.phone);
  if (s == null) return null;
  return (s.match(/[0-9]/g) ?? []).length >= 6 ? s : fail("bad_phone");
}

/**
 * Last year's four duties (the logistics workbook of 5786), described in the instructor's own words (5.11.2026) — what
 * «התורנויות של אשתקד» adds to an empty list. The needs are what last year's sheet shows («הצעה»): one group a shift,
 * the beit midrash four.
 */
export const LAST_YEAR_DUTIES: readonly NewDuty[] = [
  {
    name: "בית מדרש",
    description: "האחריות שלהם ללמוד, כדי לוודא שתמיד יש חניכים בשיעורים ולא יוצא מצב שיש שיעורים ריקים.",
    need_morning: 4,
    need_afternoon: 4,
    need_night: 4,
    min_people: null,
    sort: 1,
  },
  {
    name: "פינת קפה",
    description: "אחריות לנקיון, סדר, ומילוי מלאים של עוגיות, עוגות וקפה.",
    need_morning: 1,
    need_afternoon: 1,
    need_night: 1,
    min_people: null,
    sort: 2,
  },
  {
    name: "מטבח",
    description: "הכנת האוכל בבוקר ובערב, פתיחת גסטרונומים מהקייטרינג בצהריים, וניקוי חדר האוכל על כל המשתמע מכך. עובדים עם הטבח/ית.",
    need_morning: 1,
    need_afternoon: 1,
    need_night: 1,
    min_people: null,
    sort: 3,
  },
  {
    name: "נקיון",
    description: "נקיון בית המדרש, השירותים והרחבה בחוץ.",
    need_morning: 1,
    need_afternoon: 1,
    need_night: 1,
    min_people: null,
    sort: 4,
  },
];
