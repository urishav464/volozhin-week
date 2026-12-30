// «תורנויות»: the rules both implementations hold (docs/CONTRACT.md «תורנויות»), as one table of cases run on the
// database (tests/sql/rota.test.ts — each op as the INSERT/UPDATE/RPC the Supabase port sends, as a logistics member
// of a live real edition) and on the demo (src/data/rotaPorts.test.ts — the DemoRota method). Synthetic values only.
//
// Every case starts from ROTA_FIXTURE in an empty edition: cohort «א» (A), its group 1 (G1) and group 2 (G2), cohort «נ»
// (N), the duty «מטבח» (D1) and «נקיון» (D2), and G2 on D2 on Monday morning. `expect` is "ok" or the refusal's code.
//
// v19: a cohort's two flags (`helps_rota`, `can_drive` — addCohort's and updateCohort's args, sent as the columns), and
// `addPrepRows` — one insert of rows of one `kind` («task» or «item», sent as it is: the guard checks it) with their
// quantities (`qty`, an item's); its `prep`, on an "ok", is the edition's whole list afterwards (the fixture has none),
// in order — what the guard wrote: a task's quantity is null. A quantity is cleaned whatever the kind (a phone in a
// task's refuses too). `updatePrep`: one row «פריט לדוגמה» of `kind` (quantity «1») is there before the case starts
// (written as the owner, through the guard); the case updates it with `args`.
//
// v20: the fixture's cohorts carry their numbers (A: 15 trainees, 3 «צמחוני/טבעוני», 2 «ללא גלוטן», 1 both; N and Z
// TBD) and the duties they help in (`cohortDuties`: A in D1 and D2, N in D1, Z — cohort «ז» — in none, and no groups);
// `setCohortDuties` replaces a cohort's set (`duties`: refs, «MISSING» an id no duty has), `splitCohort` replaces its
// groups (on an "ok", `groups` is the cohort's [number, size] afterwards), `setCohortContact` writes a cohort's staff
// contact's phone. `helps_rota`, the diets' labels and a staff shift's kind are gone.
//
// v23: cohort A carries its staff's numbers too (4 staff, 1 «צמחוני/טבעוני», 1 «ללא גלוטן», none both; 2 men and 1 woman
// who need lodging; N and Z TBD) — the cases hold the staff's rules (rota_staff_diets_exceed, rota_lodging_exceed) beside
// the trainees'; a Saturday-night task is a cohort's: `addPrepFor` — one insert of rows of `kind` given to `cohort` (a ref,
// or null), `setPrepCohort` — one row of `kind` («פריט לדוגמה», written before the case as `updatePrep`'s) given to
// `cohort`; on an "ok", `cohorts` is the cohort of each of the edition's rows afterwards, in order (an item's always null).
//
// v24 (the food): the fixture has Monday's dinner cooked for 50 (its settings), an item of its menu (MI), a shopping run
// «מוצ״ש» (R) with a line of its own (L) and a «נקנה» mark of a computed line — ROTA_FIXTURE.food. The new ops send what
// the Supabase port sends (raw on the database: the guards are the backstop) — `setMeal` (an UPDATE by the meal's key,
// then an INSERT when none was there; `sent` as any time, which the guard replaces with its own), `addMealItems`,
// `updateMealItem` (MI), `addShopRun`, `updateShopRun` (R), `addShopLines`, `updateShopLine` (L), `setBought` (a mark
// upserted, or deleted) — and on an "ok", `food` is the edition's food afterwards, each list in load_rota's order (only
// the lists given are compared). A Saturday-night item is refused since v24 (`bad_value`): the shopping list is a run's.
//
// v31 «לינה»: the fixture has three buildings — H1 (men's, 8 beds), H2 (women's, beds TBD) and Y (a yurt, either's, 10) — and
// ST: 5 of «א»'s men, trainees, in H1 on Monday night. The ops send the raw values: `addLodgings` (after the last),
// `updateLodging`, `deleteLodging`, `addStays` (refs for the building and the cohort; one insert, all or nothing),
// `setStayPeople` and `deleteStay` (ST) — and on an "ok", `lodging` is the edition's lodging afterwards (the lists given).
import type { NewAssignment, NewCohort, NewDuty, NewGroup, NewStaffShift, PrepKind, RotaShiftsSetting } from "../data/rota";

/** The id no row has, for a ref «MISSING». */
export const MISSING_ID = 999_999;

export const ROTA_FIXTURE = {
  cohorts: [
    {
      ref: "A", letter: "א", name: "מכינה לדוגמה א", trainees: 15, diet_veg: 3, diet_gf: 2, diet_both: 1, contact_name: "איש/אשת קשר לדוגמה", sort: 1,
      staff: 4, staff_diet_veg: 1, staff_diet_gf: 1, staff_diet_both: 0, staff_lodge_m: 2, staff_lodge_f: 1,
    },
    {
      ref: "N", letter: "נ", name: "מכינה לדוגמה נ", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 2,
      staff: null, staff_diet_veg: null, staff_diet_gf: null, staff_diet_both: null, staff_lodge_m: null, staff_lodge_f: null,
    },
    {
      ref: "Z", letter: "ז", name: "מכינה לדוגמה ז", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 3,
      staff: null, staff_diet_veg: null, staff_diet_gf: null, staff_diet_both: null, staff_lodge_m: null, staff_lodge_f: null,
    },
  ],
  groups: [
    { ref: "G1", cohort: "A", number: 1, size: 8, head_name: "ראש/ת קבוצה לדוגמה 1" },
    { ref: "G2", cohort: "A", number: 2, size: 7, head_name: null },
  ],
  duties: [
    { ref: "D1", name: "מטבח", description: null, need_morning: 1, need_afternoon: 1, need_night: 1, min_people: null, sort: 1 },
    { ref: "D2", name: "נקיון", description: null, need_morning: 1, need_afternoon: 1, need_night: null, min_people: null, sort: 2 },
  ],
  assignments: [{ day: 1, shift: 0, duty: "D2", group: "G2" }],
  /** v20: the duties each cohort helps in (Z none). Written before the groups: a group needs a cohort that helps. */
  cohortDuties: [
    { cohort: "A", duty: "D1" },
    { cohort: "A", duty: "D2" },
    { cohort: "N", duty: "D1" },
  ],
  /** v24: Monday's dinner (the template's 19:00 row) cooked for 50, an item of its menu, a run «מוצ״ש» with a line of its own and a mark. */
  food: {
    meal: { day: 1, start_min: 1140, kind: "cook", base_n: 50 },
    item: { ref: "MI", day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 6, unit: 'ק"ג', diet: null },
    run: { ref: "R", name: "מוצ״ש", day: -1, time_min: 1260 },
    line: { ref: "L", name: "פריט נוסף לדוגמה", qty: "2", unit: null },
    mark: 'פריט לדוגמה|ק"ג',
  },
  /** v31 «לינה»: the buildings, and 5 of «א»'s men in H1 on Monday night. */
  lodging: {
    buildings: [
      { ref: "H1", name: "קרוואן לדוגמה 1", kind: "caravan", gender: "m", beds: 8, map_x: 200, map_y: 300, map_angle: -30, sort: 1 },
      { ref: "H2", name: "קרוואן לדוגמה 2", kind: "caravan", gender: "f", beds: null, map_x: null, map_y: null, map_angle: null, sort: 2 },
      { ref: "Y", name: "יורטה לדוגמה", kind: "yurt", gender: null, beds: 10, map_x: 900, map_y: 100, map_angle: 0, sort: 3 },
    ],
    stay: { ref: "ST", lodging: "H1", day: 1, cohort: "A", who: "trainees", gender: "m", people: 5 },
  },
} as const;

/** v31: the edition's lodging after a case — only the lists a case gives are compared. */
export interface LodgingState {
  /** name, kind, whose, beds, map column and row — in order. */
  buildings?: [string, string, string | null, number | null, number | null, number | null, number | null][];
  /** building, night, cohort's letter, who, men or women, how many — by night and building. */
  stays?: [string, number, string, string, string, number][];
}
/** A stay to write, by refs. */
export interface StayArgs {
  lodging: Ref;
  day: number;
  cohort: Ref;
  who: unknown;
  gender: unknown;
  people: unknown;
}

/** v24: the edition's food after a case, each list in load_rota's order — only the lists a case gives are compared. */
export interface FoodState {
  /** day, start, kind, base N, «נשלח» (whether set). */
  meals?: [number, number, string | null, number | null, boolean][];
  /** day, start, name, quantity, unit, diet. */
  items?: [number, number, string, number, string | null, string | null][];
  /** name, day, time. */
  runs?: [string, number, number][];
  /** a line's name, quantity, unit, «נקנה». */
  lines?: [string, string | null, string | null, boolean][];
  /** the marks' keys. */
  marks?: string[];
}

const DINNER = { day: 1, start_min: 1140 } as const;
const LUNCH = { day: 1, start_min: 795 } as const;
const MI: [number, number, string, number, string | null, string | null] = [1, 1140, "פריט לדוגמה", 6, 'ק"ג', null];

/** A reference into the fixture («A», «G1», «D2»…) where an id goes. */
export type Ref = string;

export type RotaCase =
  | { name: string; op: "addCohort"; args: NewCohort; expect: string }
  | { name: string; op: "updateCohort"; ref: Ref; args: Record<string, unknown>; expect: string }
  | { name: string; op: "deleteCohort"; ref: Ref; expect: string }
  | { name: string; op: "addGroup"; args: Omit<NewGroup, "cohort_id"> & { cohort: Ref }; expect: string }
  | { name: string; op: "addDuty"; args: NewDuty; expect: string }
  | { name: string; op: "assign"; args: Omit<NewAssignment, "duty_id" | "group_id"> & { duty: Ref; group: Ref }; expect: string }
  | { name: string; op: "applySuggestion"; args: (Omit<NewAssignment, "duty_id" | "group_id"> & { duty: Ref; group: Ref })[]; expect: string }
  | { name: string; op: "addStaffShift"; args: Omit<NewStaffShift, "cohort_id"> & { cohort?: Ref | null }; expect: string }
  | { name: string; op: "addPrepTasks"; args: string[]; expect: string }
  | {
      name: string;
      op: "addPrepRows";
      kind: unknown;
      args: { text: string; qty?: string | null }[];
      expect: string;
      prep?: { text: string; kind: PrepKind; qty: string | null }[];
    }
  | { name: string; op: "updatePrep"; kind: PrepKind; args: { qty?: string | null; kind?: unknown }; expect: string; prep?: { text: string; kind: PrepKind; qty: string | null }[] }
  | { name: string; op: "setShifts"; args: RotaShiftsSetting | null; expect: string }
  | { name: string; op: "setContact"; ref: Ref; args: string | null; expect: string }
  // v20
  | { name: string; op: "setCohortDuties"; ref: Ref; duties: Ref[]; expect: string; after?: Ref[] }
  | { name: string; op: "splitCohort"; ref: Ref; args: number[]; expect: string; groups?: [number, number | null][] }
  | { name: string; op: "setCohortContact"; ref: Ref; args: string | null; expect: string }
  // v23
  | { name: string; op: "addPrepFor"; kind: PrepKind; cohort: Ref | null; args: string[]; expect: string; cohorts?: (Ref | null)[] }
  | { name: string; op: "setPrepCohort"; kind: PrepKind; cohort: Ref | null; expect: string; cohorts?: (Ref | null)[] }
  // v24
  | { name: string; op: "setMeal"; meal: { day: number; start_min: number }; args: { kind?: unknown; base_n?: unknown; sent?: boolean }; expect: string; food?: FoodState }
  | { name: string; op: "addMealItems"; meal: { day: number; start_min: number }; args: Record<string, unknown>[]; expect: string; food?: FoodState }
  | { name: string; op: "updateMealItem"; args: Record<string, unknown>; expect: string; food?: FoodState }
  | { name: string; op: "addShopRun"; args: Record<string, unknown>; expect: string; food?: FoodState }
  | { name: string; op: "updateShopRun"; args: Record<string, unknown>; expect: string; food?: FoodState }
  | { name: string; op: "addShopLines"; run: Ref; args: Record<string, unknown>[]; expect: string; food?: FoodState }
  | { name: string; op: "updateShopLine"; args: Record<string, unknown>; expect: string; food?: FoodState }
  | { name: string; op: "setBought"; run: Ref; key: string; bought: boolean; expect: string; food?: FoodState }
  // v31
  | { name: string; op: "addLodgings"; args: Record<string, unknown>[]; expect: string; lodging?: LodgingState }
  | { name: string; op: "updateLodging"; ref: Ref; args: Record<string, unknown>; expect: string; lodging?: LodgingState }
  | { name: string; op: "deleteLodging"; ref: Ref; expect: string; lodging?: LodgingState }
  | { name: string; op: "addStays"; args: StayArgs[]; expect: string; lodging?: LodgingState }
  | { name: string; op: "setStayPeople"; args: unknown; expect: string; lodging?: LodgingState }
  | { name: string; op: "deleteStay"; expect: string; lodging?: LodgingState };

const H1: NonNullable<LodgingState["buildings"]>[number] = ["קרוואן לדוגמה 1", "caravan", "m", 8, 200, 300, -30];
const H2: NonNullable<LodgingState["buildings"]>[number] = ["קרוואן לדוגמה 2", "caravan", "f", null, null, null, null];
const Y: NonNullable<LodgingState["buildings"]>[number] = ["יורטה לדוגמה", "yurt", null, 10, 900, 100, 0];
const ST: NonNullable<LodgingState["stays"]>[number] = ["קרוואן לדוגמה 1", 1, "א", "trainees", "m", 5];
const stay = (lodging: Ref, over: Partial<StayArgs> = {}): StayArgs => ({ lodging, day: 1, cohort: "N", who: "trainees", gender: "m", people: 3, ...over });

const staff = (over: Partial<NewStaffShift> = {}): Omit<NewStaffShift, "cohort_id"> => ({
  day: 1, start_min: 510, end_min: 780, member_id: null, name: "איש/אשת צוות לדוגמה", note: null, ...over,
});

/** The edition is a real one, live, with `first_day_from` 510 (Sunday opens 08:30) and `last_day_until` 1140 (Thursday 19:00). */
export const ROTA_CASES: RotaCase[] = [
  // cohorts
  { name: "a cohort", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב" }, expect: "ok" },
  { name: "the same letter twice", op: "addCohort", args: { letter: "א", name: "עוד מכינה" }, expect: "rota_letter_taken" },
  { name: "a letter with a digit", op: "addCohort", args: { letter: "א1", name: "מכינה" }, expect: "bad_value" },
  { name: "a letter too long", op: "addCohort", args: { letter: "אבגד", name: "מכינה" }, expect: "bad_value" },
  { name: "no name", op: "addCohort", args: { letter: "ג", name: "   " }, expect: "name_required" },
  { name: "a phone in a cohort's name", op: "addCohort", args: { letter: "ג", name: "מכינה 000-000-0055" }, expect: "rota_contact_in_text" },
  { name: "a cohort with groups is not deleted", op: "deleteCohort", ref: "A", expect: "in_use" },
  { name: "a cohort without groups is (its duties go with it)", op: "deleteCohort", ref: "N", expect: "ok" },
  // v19: «הצוות שלה יכול להסיע»
  { name: "a cohort whose staff can drive", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", can_drive: true }, expect: "ok" },
  { name: "the flag null", op: "addCohort", args: { letter: "ג", name: "מכינה לדוגמה ג", can_drive: null as unknown as boolean }, expect: "bad_value" },
  { name: "the flag turned on", op: "updateCohort", ref: "A", args: { can_drive: true }, expect: "ok" },
  { name: "the flag set to null", op: "updateCohort", ref: "A", args: { can_drive: null }, expect: "bad_value" },
  // v20: the trainees, the three diet numbers and the staff contact's name
  {
    name: "a cohort with its numbers and contact", op: "addCohort",
    args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 23, diet_veg: 4, diet_gf: 3, diet_both: 2, contact_name: " איש/אשת קשר לדוגמה ב " }, expect: "ok",
  },
  { name: "every number TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: null, diet_veg: null, diet_gf: null, diet_both: null }, expect: "ok" },
  { name: "the diets known, the trainees TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_veg: 400, diet_gf: 400, diet_both: 0 }, expect: "ok" },
  { name: "the trainees over 1000", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 1001 }, expect: "bad_value" },
  { name: "a diet number below 0", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_gf: -1 }, expect: "bad_value" },
  { name: "a diet number not whole", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_veg: 1.5 }, expect: "bad_value" },
  { name: "both more than the vegetarians", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_veg: 1, diet_both: 2 }, expect: "rota_diets_exceed" },
  { name: "both more than the gluten-free", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_gf: 1, diet_both: 2 }, expect: "rota_diets_exceed" },
  {
    name: "the diets more than the trainees", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 5, diet_veg: 4, diet_gf: 3, diet_both: 1 },
    expect: "rota_diets_exceed",
  },
  // the review: one diet number above the trainees can never fit, whatever is typed later (both ≤ each, so veg + gf − both ≥ either)
  { name: "the vegetarians more than the trainees, the gluten-free TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 40, diet_veg: 80, diet_both: 0 }, expect: "rota_diets_exceed" },
  { name: "the gluten-free more than the trainees, «גם וגם» TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 40, diet_veg: 30, diet_gf: 41 }, expect: "rota_diets_exceed" },
  { name: "one diet number within the trainees, the rest TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 40, diet_veg: 30, diet_both: 0 }, expect: "ok" },
  { name: "the trainees lowered under one diet number, the others TBD", op: "updateCohort", ref: "A", args: { trainees: 40, diet_veg: 50, diet_gf: null, diet_both: null }, expect: "rota_diets_exceed" },
  { name: "the diets exactly the trainees", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", trainees: 6, diet_veg: 4, diet_gf: 3, diet_both: 1 }, expect: "ok" },
  { name: "a phone in the contact's name", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", contact_name: "איש קשר 000-000-0055" }, expect: "rota_contact_in_text" },
  { name: "the contact's name too long", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", contact_name: "א".repeat(81) }, expect: "bad_value" },
  { name: "the trainees lowered under the diets", op: "updateCohort", ref: "A", args: { trainees: 3 }, expect: "rota_diets_exceed" },
  { name: "both raised over the vegetarians", op: "updateCohort", ref: "A", args: { diet_both: 4 }, expect: "rota_diets_exceed" },
  { name: "all four, together", op: "updateCohort", ref: "A", args: { trainees: 20, diet_veg: 6, diet_gf: 5, diet_both: 2 }, expect: "ok" },
  { name: "the trainees back to TBD", op: "updateCohort", ref: "A", args: { trainees: null }, expect: "ok" },
  { name: "the contact's name cleared", op: "updateCohort", ref: "A", args: { contact_name: "  " }, expect: "ok" },
  // v23: the cohort's staff — how many, their diets, who needs lodging
  {
    name: "a cohort with its staff's numbers", op: "addCohort",
    args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 5, staff_diet_veg: 2, staff_diet_gf: 1, staff_diet_both: 1, staff_lodge_m: 3, staff_lodge_f: 2 }, expect: "ok",
  },
  { name: "the staff TBD, the lodging known", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: null, staff_lodge_m: 400, staff_lodge_f: 400 }, expect: "ok" },
  { name: "the staff over 1000", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 1001 }, expect: "bad_value" },
  { name: "the women who need lodging below 0", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff_lodge_f: -1 }, expect: "bad_value" },
  { name: "the men who need lodging not whole", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff_lodge_m: 0.5 }, expect: "bad_value" },
  { name: "the staff's «גם וגם» more than its vegetarians", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff_diet_veg: 1, staff_diet_both: 2 }, expect: "rota_staff_diets_exceed" },
  { name: "the staff's gluten-free more than the staff", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 2, staff_diet_gf: 3 }, expect: "rota_staff_diets_exceed" },
  {
    name: "the staff's diets more than the staff", op: "addCohort",
    args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 3, staff_diet_veg: 2, staff_diet_gf: 2, staff_diet_both: 0 }, expect: "rota_staff_diets_exceed",
  },
  { name: "the men who need lodging more than the staff, the women TBD", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 2, staff_lodge_m: 3 }, expect: "rota_lodging_exceed" },
  { name: "men and women who need lodging more than the staff", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 4, staff_lodge_m: 3, staff_lodge_f: 2 }, expect: "rota_lodging_exceed" },
  { name: "men and women who need lodging exactly the staff", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 5, staff_lodge_m: 3, staff_lodge_f: 2 }, expect: "ok" },
  {
    name: "the trainees' rule before the staff's", op: "addCohort",
    args: { letter: "ב", name: "מכינה לדוגמה ב", diet_veg: 1, diet_both: 2, staff: 1, staff_lodge_m: 2 }, expect: "rota_diets_exceed",
  },
  { name: "the staff's diets before the lodging", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", staff: 1, staff_diet_veg: 2, staff_lodge_m: 2 }, expect: "rota_staff_diets_exceed" },
  { name: "a staff number out of range before any rule", op: "addCohort", args: { letter: "ב", name: "מכינה לדוגמה ב", diet_veg: 1, diet_both: 2, staff_diet_gf: 1001 }, expect: "bad_value" },
  { name: "the staff lowered under its lodging", op: "updateCohort", ref: "A", args: { staff: 2 }, expect: "rota_lodging_exceed" },
  { name: "the staff's «גם וגם» raised over its vegetarians", op: "updateCohort", ref: "A", args: { staff_diet_both: 2 }, expect: "rota_staff_diets_exceed" },
  {
    name: "the staff's six, together", op: "updateCohort", ref: "A",
    args: { staff: 6, staff_diet_veg: 2, staff_diet_gf: 2, staff_diet_both: 1, staff_lodge_m: 3, staff_lodge_f: 3 }, expect: "ok",
  },
  { name: "the staff back to TBD", op: "updateCohort", ref: "A", args: { staff: null }, expect: "ok" },
  // v20: the duties a cohort helps in
  { name: "one duty fewer", op: "setCohortDuties", ref: "A", duties: ["D1"], expect: "ok", after: ["D1"] },
  { name: "another set", op: "setCohortDuties", ref: "N", duties: ["D2", "D1", "D2"], expect: "ok", after: ["D1", "D2"] },
  { name: "none, for a cohort without groups", op: "setCohortDuties", ref: "N", duties: [], expect: "ok", after: [] },
  { name: "none, for a cohort with groups", op: "setCohortDuties", ref: "A", duties: [], expect: "in_use" },
  { name: "a cohort that helped in none, now in one", op: "setCohortDuties", ref: "Z", duties: ["D2"], expect: "ok", after: ["D2"] },
  { name: "a duty that is not there", op: "setCohortDuties", ref: "A", duties: ["D1", "MISSING"], expect: "stale" },
  { name: "a cohort that is not there", op: "setCohortDuties", ref: "MISSING", duties: ["D1"], expect: "stale" },
  // v20: «חלוקה לקבוצות»
  { name: "a cohort split into three", op: "splitCohort", ref: "A", args: [8, 8, 7], expect: "ok", groups: [[1, 8], [2, 8], [3, 7]] },
  { name: "a split into one", op: "splitCohort", ref: "N", args: [12], expect: "ok", groups: [[1, 12]] },
  // the last review: FEWER groups than before — the old higher-numbered ones (G2, with the fixture's assignment) go too
  { name: "a cohort of two groups split into one", op: "splitCohort", ref: "A", args: [15], expect: "ok", groups: [[1, 15]] },
  { name: "no sizes", op: "splitCohort", ref: "A", args: [], expect: "bad_value" },
  { name: "a size over 200", op: "splitCohort", ref: "A", args: [8, 201], expect: "bad_value" },
  { name: "a size below 0", op: "splitCohort", ref: "A", args: [-1], expect: "bad_value" },
  { name: "a hundred groups", op: "splitCohort", ref: "A", args: Array.from({ length: 100 }, () => 1), expect: "bad_value" },
  { name: "a cohort that helps in no duty", op: "splitCohort", ref: "Z", args: [5, 5], expect: "cohort_not_helping" },
  { name: "a cohort that is not there", op: "splitCohort", ref: "MISSING", args: [5], expect: "stale" },
  // groups
  { name: "a group", op: "addGroup", args: { cohort: "A", number: 3, size: 9, head_name: null }, expect: "ok" },
  { name: "a group of a cohort that helps in no duty (v20)", op: "addGroup", args: { cohort: "Z", number: 1, size: 9 }, expect: "cohort_not_helping" },
  { name: "a bad number comes first", op: "addGroup", args: { cohort: "Z", number: 0 }, expect: "bad_value" },
  { name: "a group's number twice in a cohort", op: "addGroup", args: { cohort: "A", number: 1 }, expect: "rota_group_taken" },
  { name: "the same number in another cohort", op: "addGroup", args: { cohort: "N", number: 1 }, expect: "ok" },
  { name: "number 0", op: "addGroup", args: { cohort: "A", number: 0 }, expect: "bad_value" },
  { name: "a size over 200", op: "addGroup", args: { cohort: "A", number: 4, size: 201 }, expect: "bad_value" },
  { name: "a phone in a head's name", op: "addGroup", args: { cohort: "A", number: 4, head_name: "ראש/ת קבוצה 0000000055" }, expect: "rota_contact_in_text" },
  // duties
  { name: "a duty", op: "addDuty", args: { name: "פינת קפה", need_morning: 1 }, expect: "ok" },
  { name: "a duty's name again, spelled otherwise", op: "addDuty", args: { name: "  מטבח " }, expect: "rota_duty_exists" },
  { name: "a need over 20", op: "addDuty", args: { name: "בית מדרש", need_morning: 21 }, expect: "bad_value" },
  { name: "a minimum of 0", op: "addDuty", args: { name: "בית מדרש", min_people: 0 }, expect: "bad_value" },
  { name: "an e-mail in a description", op: "addDuty", args: { name: "בית מדרש", description: "לכתוב ל-someone@example.org" }, expect: "rota_contact_in_text" },
  // assignments
  { name: "a group on a duty", op: "assign", args: { day: 1, shift: 0, duty: "D1", group: "G1" }, expect: "ok" },
  { name: "a group in two duties in one shift", op: "assign", args: { day: 1, shift: 0, duty: "D1", group: "G2" }, expect: "rota_group_busy" },
  { name: "Thursday night (the week closes at 19:00)", op: "assign", args: { day: 4, shift: 2, duty: "D1", group: "G1" }, expect: "outside_week" },
  { name: "Thursday afternoon (it begins before the close)", op: "assign", args: { day: 4, shift: 1, duty: "D1", group: "G1" }, expect: "ok" },
  { name: "Sunday morning (it ends after the 08:30 opening)", op: "assign", args: { day: 0, shift: 0, duty: "D1", group: "G1" }, expect: "ok" },
  { name: "a day out of the week", op: "assign", args: { day: 5 as 4, shift: 0, duty: "D1", group: "G1" }, expect: "bad_value" },
  { name: "a suggestion of two", op: "applySuggestion", args: [{ day: 2, shift: 0, duty: "D1", group: "G1" }, { day: 2, shift: 1, duty: "D1", group: "G2" }], expect: "ok" },
  { name: "a suggestion with a row taken meanwhile: none goes in", op: "applySuggestion", args: [{ day: 2, shift: 0, duty: "D1", group: "G1" }, { day: 1, shift: 0, duty: "D1", group: "G2" }], expect: "stale" },
  // staff shifts
  { name: "a staff shift", op: "addStaffShift", args: staff(), expect: "ok" },
  { name: "a cohort's whole staff", op: "addStaffShift", args: { ...staff({ name: null }), cohort: "N" }, expect: "ok" },
  { name: "neither a name nor a cohort", op: "addStaffShift", args: staff({ name: null }), expect: "name_required" },
  { name: "both a name and a cohort", op: "addStaffShift", args: { ...staff(), cohort: "N" }, expect: "bad_value" },
  { name: "an end before the start", op: "addStaffShift", args: staff({ start_min: 780, end_min: 510 }), expect: "bad_value" },
  { name: "a time not a multiple of 5", op: "addStaffShift", args: staff({ start_min: 512 }), expect: "bad_value" },
  { name: "a phone in a note", op: "addStaffShift", args: staff({ note: "הקפצת מרצה, טל' 1234567" }), expect: "rota_contact_in_text" },
  // preparations
  { name: "a pasted list", op: "addPrepTasks", args: ["חדר צוות לדוגמה", "פינת קפה לדוגמה לסדר"], expect: "ok" },
  { name: "a phone in a task", op: "addPrepTasks", args: ["להתקשר ל-000-000-0055"], expect: "rota_contact_in_text" },
  // v19: tasks and a shopping list — v24: the shopping list is a run's, an item refused
  { name: "a shopping list with quantities (v24: refused — the runs' now)", op: "addPrepRows", kind: "item", args: [{ text: "פריט לדוגמה 1", qty: "2 (לדוגמה)" }, { text: "פריט לדוגמה 2" }], expect: "bad_value" },
  {
    name: "a task's quantity is dropped", op: "addPrepRows", kind: "task", args: [{ text: "משימה לדוגמה", qty: "3" }], expect: "ok",
    prep: [{ text: "משימה לדוגמה", kind: "task", qty: null }],
  },
  { name: "a phone in a task's quantity", op: "addPrepRows", kind: "task", args: [{ text: "משימה לדוגמה", qty: "הקפצת מרצה, טל' 1234567" }], expect: "rota_contact_in_text" },
  { name: "a task made an item (v24: refused)", op: "updatePrep", kind: "task", args: { kind: "item" }, expect: "bad_value" },
  { name: "a task's quantity, updated: dropped", op: "updatePrep", kind: "task", args: { qty: "3" }, expect: "ok", prep: [{ text: "פריט לדוגמה", kind: "task", qty: null }] },
  { name: "a phone in a task's quantity, updated", op: "updatePrep", kind: "task", args: { qty: "טל' 1234567" }, expect: "rota_contact_in_text" },
  { name: "an unknown kind", op: "addPrepRows", kind: "thing", args: [{ text: "פריט לדוגמה" }], expect: "bad_value" },
  { name: "no kind", op: "addPrepRows", kind: null, args: [{ text: "פריט לדוגמה" }], expect: "bad_value" },
  { name: "an empty row before an unknown kind (the text first)", op: "addPrepRows", kind: "thing", args: [{ text: "   " }], expect: "name_required" },
  { name: "a quantity too long, cleaned whatever the kind", op: "addPrepRows", kind: "task", args: [{ text: "משימה לדוגמה", qty: "א".repeat(41) }], expect: "bad_value" },
  { name: "a phone in an item's text, before its kind", op: "addPrepRows", kind: "item", args: [{ text: "להתקשר ל-000-000-0055", qty: "1" }], expect: "rota_contact_in_text" },
  // v23: a task is a cohort's
  { name: "tasks given to a cohort", op: "addPrepFor", kind: "task", cohort: "A", args: ["משימה לדוגמה 1", "משימה לדוגמה 2"], expect: "ok", cohorts: ["A", "A"] },
  { name: "tasks with no cohort yet", op: "addPrepFor", kind: "task", cohort: null, args: ["משימה לדוגמה"], expect: "ok", cohorts: [null] },
  { name: "an item given to a cohort (v24: refused)", op: "addPrepFor", kind: "item", cohort: "A", args: ["פריט לדוגמה"], expect: "bad_value" },
  { name: "tasks for a cohort that is not there", op: "addPrepFor", kind: "task", cohort: "MISSING", args: ["משימה לדוגמה"], expect: "stale" },
  { name: "a task moved to a cohort", op: "setPrepCohort", kind: "task", cohort: "N", expect: "ok", cohorts: ["N"] },
  { name: "a task's cohort taken off", op: "setPrepCohort", kind: "task", cohort: null, expect: "ok", cohorts: [null] },
  { name: "a task moved to a cohort that is not there", op: "setPrepCohort", kind: "task", cohort: "MISSING", expect: "stale" },
  // v24: a meal's settings — the row made on its first write; a key that is no meal of the edition's grid refused
  { name: "a meal back to the suggestion", op: "setMeal", meal: DINNER, args: { kind: null }, expect: "ok", food: { meals: [[1, 1140, null, 50, false]] } },
  { name: "a meal's base N", op: "setMeal", meal: DINNER, args: { base_n: 60 }, expect: "ok", food: { meals: [[1, 1140, "cook", 60, false]] } },
  { name: "a base N back to TBD", op: "setMeal", meal: DINNER, args: { base_n: null }, expect: "ok", food: { meals: [[1, 1140, "cook", null, false]] } },
  { name: "a lunch sent to the caterer: its row made", op: "setMeal", meal: LUNCH, args: { sent: true }, expect: "ok", food: { meals: [[1, 795, null, null, true], [1, 1140, "cook", 50, false]] } },
  { name: "a lunch made a meal cooked here", op: "setMeal", meal: LUNCH, args: { kind: "cook", base_n: 40 }, expect: "ok", food: { meals: [[1, 795, "cook", 40, false], [1, 1140, "cook", 50, false]] } },
  { name: "«נשלח» cleared", op: "setMeal", meal: DINNER, args: { sent: false }, expect: "ok", food: { meals: [[1, 1140, "cook", 50, false]] } },
  { name: "Thursday's dinner, after the close: still a meal of the grid", op: "setMeal", meal: { day: 4, start_min: 1140 }, args: { base_n: 10 }, expect: "ok" },
  { name: "a lesson's row is no meal", op: "setMeal", meal: { day: 1, start_min: 510 }, args: { base_n: 10 }, expect: "bad_value" },
  { name: "a day out of the week", op: "setMeal", meal: { day: 5, start_min: 1140 }, args: { base_n: 10 }, expect: "bad_value" },
  { name: "a base N of 0", op: "setMeal", meal: DINNER, args: { base_n: 0 }, expect: "bad_value" },
  { name: "a base N over 1000", op: "setMeal", meal: DINNER, args: { base_n: 1001 }, expect: "bad_value" },
  { name: "an unknown kind of meal", op: "setMeal", meal: DINNER, args: { kind: "buffet" }, expect: "bad_value" },
  // v24: a meal's menu
  {
    name: "a menu's items, after the meal's last", op: "addMealItems", meal: DINNER,
    args: [{ name: " עגבניות ", qty: 2.5, unit: ' ק"ג ' }, { name: "לחם ללא גלוטן", qty: 1, unit: null, diet: "gf" }], expect: "ok",
    food: { items: [MI, [1, 1140, "עגבניות", 2.5, 'ק"ג', null], [1, 1140, "לחם ללא גלוטן", 1, null, "gf"]] },
  },
  { name: "a menu item of a lunch", op: "addMealItems", meal: LUNCH, args: [{ name: "פריט לדוגמה", qty: 1 }], expect: "ok", food: { items: [[1, 795, "פריט לדוגמה", 1, null, null], MI] } },
  { name: "a menu item of no meal", op: "addMealItems", meal: { day: 1, start_min: 600 }, args: [{ name: "פריט לדוגמה", qty: 1 }], expect: "bad_value" },
  { name: "a quantity of 0", op: "addMealItems", meal: DINNER, args: [{ name: "פריט לדוגמה", qty: 0 }], expect: "bad_value" },
  { name: "a quantity of three decimals", op: "addMealItems", meal: DINNER, args: [{ name: "פריט לדוגמה", qty: 1.234 }], expect: "bad_value" },
  { name: "a quantity over 100000", op: "addMealItems", meal: DINNER, args: [{ name: "פריט לדוגמה", qty: 100000.5 }], expect: "bad_value" },
  { name: "an item with no name", op: "addMealItems", meal: DINNER, args: [{ name: "  ", qty: 1 }], expect: "name_required" },
  { name: "an item's name too long", op: "addMealItems", meal: DINNER, args: [{ name: "א".repeat(81), qty: 1 }], expect: "bad_value" },
  { name: "a phone in an item", op: "addMealItems", meal: DINNER, args: [{ name: "פריט 000-000-0055", qty: 1 }], expect: "rota_contact_in_text" },
  { name: "a unit too long", op: "addMealItems", meal: DINNER, args: [{ name: "פריט לדוגמה", qty: 1, unit: "א".repeat(21) }], expect: "bad_value" },
  { name: "an unknown diet", op: "addMealItems", meal: DINNER, args: [{ name: "פריט לדוגמה", qty: 1, diet: "vegan" }], expect: "bad_value" },
  { name: "a menu item's quantity and unit", op: "updateMealItem", args: { qty: 2.25, unit: " יח׳ ", diet: "veg" }, expect: "ok", food: { items: [[1, 1140, "פריט לדוגמה", 2.25, "יח׳", "veg"]] } },
  { name: "a menu item's quantity below 0", op: "updateMealItem", args: { qty: -1 }, expect: "bad_value" },
  { name: "a menu item's name emptied", op: "updateMealItem", args: { name: " " }, expect: "name_required" },
  // v24: the shopping runs
  { name: "a run", op: "addShopRun", args: { name: " שני ", day: 1, time_min: 600 }, expect: "ok", food: { runs: [["מוצ״ש", -1, 1260], ["שני", 1, 600]] } },
  { name: "a run after midnight (the night of a day)", op: "addShopRun", args: { name: "לילה", day: 2, time_min: 1500 }, expect: "ok", food: { runs: [["מוצ״ש", -1, 1260], ["לילה", 2, 1500]] } },
  { name: "a run with no name", op: "addShopRun", args: { name: " ", day: 1, time_min: 600 }, expect: "name_required" },
  { name: "a run before מוצ״ש", op: "addShopRun", args: { name: "יציאה", day: -2, time_min: 600 }, expect: "bad_value" },
  { name: "a run after the week", op: "addShopRun", args: { name: "יציאה", day: 5, time_min: 600 }, expect: "bad_value" },
  { name: "a run's time not a multiple of 5", op: "addShopRun", args: { name: "יציאה", day: 1, time_min: 602 }, expect: "bad_value" },
  { name: "a run's time past the next morning", op: "addShopRun", args: { name: "יציאה", day: 1, time_min: 1835 }, expect: "bad_value" },
  { name: "a phone in a run's name", op: "addShopRun", args: { name: "טל' 1234567", day: 1, time_min: 600 }, expect: "rota_contact_in_text" },
  { name: "a run moved", op: "updateShopRun", args: { day: 0, time_min: 1260 }, expect: "ok", food: { runs: [["מוצ״ש", 0, 1260]] } },
  { name: "a run moved before 06:15", op: "updateShopRun", args: { time_min: 370 }, expect: "bad_value" },
  // v24: a run's own lines and «נקנה»
  {
    name: "a run's own lines", op: "addShopLines", run: "R", args: [{ name: " שקיות ", qty: " 2 חבילות ", unit: null }, { name: "כוסות" }], expect: "ok",
    food: { lines: [["פריט נוסף לדוגמה", "2", null, false], ["שקיות", "2 חבילות", null, false], ["כוסות", null, null, false]] },
  },
  { name: "a line of 200 characters (v19's items moved here are)", op: "addShopLines", run: "R", args: [{ name: "א".repeat(200) }], expect: "ok" },
  { name: "a line too long", op: "addShopLines", run: "R", args: [{ name: "א".repeat(201) }], expect: "bad_value" },
  { name: "a line with no name", op: "addShopLines", run: "R", args: [{ name: "" }], expect: "name_required" },
  { name: "a phone in a line's quantity", op: "addShopLines", run: "R", args: [{ name: "פריט", qty: "טל' 1234567" }], expect: "rota_contact_in_text" },
  { name: "a line of a run that is not there", op: "addShopLines", run: "MISSING", args: [{ name: "פריט" }], expect: "stale" },
  { name: "a line bought", op: "updateShopLine", args: { bought: true }, expect: "ok", food: { lines: [["פריט נוסף לדוגמה", "2", null, true]] } },
  { name: "a line's name emptied", op: "updateShopLine", args: { name: "" }, expect: "name_required" },
  { name: "a computed line bought", op: "setBought", run: "R", key: "עגבניות|ק\"ג", bought: true, expect: "ok", food: { marks: ['פריט לדוגמה|ק"ג', 'עגבניות|ק"ג'] } },
  { name: "a mark again changes nothing", op: "setBought", run: "R", key: 'פריט לדוגמה|ק"ג', bought: true, expect: "ok", food: { marks: ['פריט לדוגמה|ק"ג'] } },
  { name: "a mark taken off", op: "setBought", run: "R", key: 'פריט לדוגמה|ק"ג', bought: false, expect: "ok", food: { marks: [] } },
  { name: "a mark of a run that is not there", op: "setBought", run: "MISSING", key: "פריט|", bought: true, expect: "stale" },
  { name: "a mark with no key", op: "setBought", run: "R", key: " ", bought: true, expect: "name_required" },
  { name: "a mark's key too long", op: "setBought", run: "R", key: "א".repeat(121), bought: true, expect: "bad_value" },
  // v31 «לינה»: the buildings
  {
    name: "two buildings, after the last", op: "addLodgings", expect: "ok",
    args: [{ name: " קרוואן  לדוגמה 3 ", kind: "caravan", gender: null, beds: 6, map_x: 0, map_y: 1000 }, { name: "יורטה לדוגמה 2", kind: "yurt", gender: "f", beds: null, map_x: null, map_y: null }],
    lodging: { buildings: [H1, H2, Y, ["קרוואן לדוגמה 3", "caravan", null, 6, 0, 1000, 0], ["יורטה לדוגמה 2", "yurt", "f", null, null, null, null]] },
  },
  { name: "a building with no name", op: "addLodgings", args: [{ name: " ", kind: "caravan" }], expect: "name_required" },
  { name: "a building's name too long", op: "addLodgings", args: [{ name: "א".repeat(41), kind: "caravan" }], expect: "bad_value" },
  { name: "a phone in a building's name", op: "addLodgings", args: [{ name: "קרוואן 000-000-0055", kind: "caravan" }], expect: "rota_contact_in_text" },
  { name: "an unknown kind of building", op: "addLodgings", args: [{ name: "אוהל", kind: "tent" }], expect: "bad_value" },
  { name: "a building of neither", op: "addLodgings", args: [{ name: "קרוואן", kind: "caravan", gender: "x" }], expect: "bad_value" },
  { name: "no beds at all", op: "addLodgings", args: [{ name: "קרוואן", kind: "caravan", beds: 0 }], expect: "bad_value" },
  { name: "half a place on the map", op: "addLodgings", args: [{ name: "קרוואן", kind: "caravan", map_x: 3 }], expect: "bad_value" },
  { name: "a building off the map", op: "addLodgings", args: [{ name: "קרוואן", kind: "caravan", map_x: 1001, map_y: 1 }], expect: "bad_value" },
  { name: "an angle past a quarter turn", op: "addLodgings", args: [{ name: "קרוואן", kind: "caravan", map_x: 1, map_y: 1, map_angle: 91 }], expect: "bad_value" },
  // v33: «place» — a name on the map
  { name: "a hall's name on the map", op: "addLodgings", args: [{ name: "אולם לדוגמה", kind: "place", map_x: 10, map_y: 20, map_angle: 90 }], expect: "ok", lodging: { buildings: [H1, H2, Y, ["אולם לדוגמה", "place", null, null, 10, 20, 90]] } },
  { name: "a hall with beds", op: "addLodgings", args: [{ name: "אולם", kind: "place", beds: 4 }], expect: "bad_value" },
  { name: "a building with beds made a name", op: "updateLodging", ref: "H1", args: { kind: "place" }, expect: "bad_value" },
  { name: "a building people sleep in made a name", op: "updateLodging", ref: "H1", args: { kind: "place", gender: null, beds: null }, expect: "rota_lodging_place" },
  { name: "a building moved on the map", op: "updateLodging", ref: "H2", args: { map_x: 5, map_y: 6, map_angle: 7 }, expect: "ok", lodging: { buildings: [H1, ["קרוואן לדוגמה 2", "caravan", "f", null, 5, 6, 7], Y] } },
  { name: "a building's name taken: nothing of the list added", op: "addLodgings", args: [{ name: "קרוואן לדוגמה 3", kind: "caravan" }, { name: "קרוואן לדוגמה 1", kind: "caravan" }], expect: "rota_lodging_exists" },
  { name: "a building renamed, its beds known, taken off the map", op: "updateLodging", ref: "H1", args: { name: "אחר לדוגמה", beds: 5, map_x: null, map_y: null }, expect: "ok", lodging: { buildings: [["אחר לדוגמה", "caravan", "m", 5, null, null, null], H2, Y] } },
  { name: "a building renamed to another's", op: "updateLodging", ref: "H1", args: { name: "קרוואן לדוגמה 2" }, expect: "rota_lodging_exists" },
  { name: "fewer beds than sleep in it", op: "updateLodging", ref: "H1", args: { beds: 4 }, expect: "rota_lodging_full" },
  { name: "a men's building made the women's while men sleep in it", op: "updateLodging", ref: "H1", args: { gender: "f" }, expect: "rota_lodging_mixed" },
  { name: "a men's building made either's", op: "updateLodging", ref: "H1", args: { gender: null }, expect: "ok" },
  { name: "a building of trainees made a yurt", op: "updateLodging", ref: "H1", args: { kind: "yurt" }, expect: "ok" },
  { name: "a building deleted, and who sleeps in it", op: "deleteLodging", ref: "H1", expect: "ok", lodging: { buildings: [H2, Y], stays: [] } },
  { name: "a cohort with no trainees known", op: "addStays", args: [stay("Y", { cohort: "Z" })], expect: "ok", lodging: { stays: [ST, ["יורטה לדוגמה", 1, "ז", "trainees", "m", 3]] } },
  // who sleeps where
  { name: "another cohort's men in the beds left", op: "addStays", args: [stay("H1")], expect: "ok", lodging: { stays: [ST, ["קרוואן לדוגמה 1", 1, "נ", "trainees", "m", 3]] } },
  { name: "one more than the beds", op: "addStays", args: [stay("H1", { people: 4 })], expect: "rota_lodging_full" },
  { name: "the other nights have their own beds", op: "addStays", args: [stay("H1", { day: 0, people: 8 }), stay("H1", { day: 2, people: 8 })], expect: "ok", lodging: { stays: [["קרוואן לדוגמה 1", 0, "נ", "trainees", "m", 8], ST, ["קרוואן לדוגמה 1", 2, "נ", "trainees", "m", 8]] } },
  { name: "several nights, one of them full: none written", op: "addStays", args: [stay("H1", { day: 0, people: 4 }), stay("H1", { people: 4 })], expect: "rota_lodging_full" },
  { name: "two rows of one insert over the beds", op: "addStays", args: [stay("Y", { people: 6 }), stay("Y", { cohort: "Z", people: 6 })], expect: "rota_lodging_full" },
  { name: "beds TBD hold nothing", op: "addStays", args: [stay("H2", { gender: "f", people: 30 })], expect: "ok" },
  { name: "women in the men's building", op: "addStays", args: [stay("H1", { day: 2, gender: "f" })], expect: "rota_lodging_mixed" },
  { name: "men and women in either's building on one night", op: "addStays", args: [stay("Y"), stay("Y", { cohort: "Z", gender: "f" })], expect: "rota_lodging_mixed" },
  { name: "men one night and women the next", op: "addStays", args: [stay("Y"), stay("Y", { day: 2, gender: "f" })], expect: "ok" },
  { name: "staff in a yurt", op: "addStays", args: [stay("Y", { who: "staff" })], expect: "rota_lodging_yurt_staff" },
  { name: "staff beside trainees", op: "addStays", args: [stay("H1", { who: "staff", people: 1 })], expect: "rota_lodging_staff_apart" },
  { name: "the staff of two cohorts together", op: "addStays", args: [stay("H1", { day: 2, who: "staff", people: 2 }), stay("H1", { day: 2, cohort: "A", who: "staff", people: 1 })], expect: "ok" },
  { name: "the same cohort again", op: "addStays", args: [stay("H1", { cohort: "A", people: 1 })], expect: "duplicate" },
  { name: "a building that is not there", op: "addStays", args: [stay("MISSING")], expect: "stale" },
  { name: "a cohort that is not there", op: "addStays", args: [stay("H1", { cohort: "MISSING" })], expect: "stale" },
  { name: "nobody", op: "addStays", args: [stay("H1", { people: 0 })], expect: "bad_value" },
  { name: "a night out of the week", op: "addStays", args: [stay("H1", { day: 5 })], expect: "bad_value" },
  { name: "guests of no kind", op: "addStays", args: [stay("H1", { who: "guests" })], expect: "bad_value" },
  { name: "how many, up to the beds", op: "setStayPeople", args: 8, expect: "ok", lodging: { stays: [["קרוואן לדוגמה 1", 1, "א", "trainees", "m", 8]] } },
  { name: "how many, past the beds", op: "setStayPeople", args: 9, expect: "rota_lodging_full" },
  { name: "how many: none", op: "setStayPeople", args: 0, expect: "bad_value" },
  { name: "a line taken off", op: "deleteStay", expect: "ok", lodging: { buildings: [H1, H2, Y], stays: [] } },
  // the shifts
  { name: "other cuts and names", op: "setShifts", args: { cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] }, expect: "forbidden" },
  { name: "back to last year's", op: "setShifts", args: null, expect: "forbidden" },
  // the heads' phones
  { name: "a head's phone", op: "setContact", ref: "G1", args: "000-000-0001", expect: "ok" },
  { name: "a phone of five digits", op: "setContact", ref: "G1", args: "12-345", expect: "bad_phone" },
  { name: "a phone removed", op: "setContact", ref: "G1", args: null, expect: "ok" },
  // v20: a cohort's staff contact's phone
  { name: "a cohort contact's phone", op: "setCohortContact", ref: "A", args: " 000-000-0002 ", expect: "ok" },
  { name: "a cohort contact's phone of five digits", op: "setCohortContact", ref: "A", args: "12-345", expect: "bad_phone" },
  { name: "a cohort contact's phone removed", op: "setCohortContact", ref: "A", args: null, expect: "ok" },
  { name: "a cohort that is not there", op: "setCohortContact", ref: "MISSING", args: "000-000-0002", expect: "stale" },
];

/** The same shifts' cases as an edition's admin (a logistics member may not set them: «forbidden» above). */
export const ROTA_ADMIN_CASES: RotaCase[] = [
  { name: "other cuts and names", op: "setShifts", args: { cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] }, expect: "ok" },
  { name: "cuts out of order", op: "setShifts", args: { cuts: [1320, 840], labels: ["בוקר", "צהריים", "לילה"] }, expect: "bad_value" },
  { name: "a cut not a multiple of 5", op: "setShifts", args: { cuts: [842, 1320], labels: ["בוקר", "צהריים", "לילה"] }, expect: "bad_value" },
  { name: "an empty name", op: "setShifts", args: { cuts: [840, 1320], labels: ["בוקר", " ", "לילה"] }, expect: "name_required" },
  { name: "back to last year's", op: "setShifts", args: null, expect: "ok" },
];
