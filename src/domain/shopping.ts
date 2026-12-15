// «אוכל וקניות» (schema v24) — the pure part: which meal is the caterer's and which is cooked here, how many eat in each
// (mealCounts' total, src/exports/rota.ts — trainees, the cohorts' staff and Ein Prat's «הצעה»), what each shopping run
// covers, its list multiplied out of the meals' base menus, the caterer's message and a pasted menu read into rows. The
// owner's words: «לתת כמות בסיסית למס' אנשים מסוים לארוחה מסוימת … להגיד מתי היא צריכה לצאת … ושהמערכת תדע להכפיל לפי
// כמות האנשים מול הכמות הבסיסית»; lunch is the caterer's, told each day how many eat.
//
// The rules, each one place:
//   a meal       a fixed grid row whose label is a meal's (/ארוח/) on a day it has (isMealOf ≡ app.rota_is_meal); its
//                kind is the one set, else a lunch («צהריים») is the caterer's («הצעה») and any other cooked here.
//   a run        covers the COOKED meals from its moment to the next run's (the last: to the week's end) — moments on
//                one line, day × 1440 + minute, «מוצ״ש» day −1; two runs at one moment: the first covers nothing. A cooked
//                meal before the first run is no run's (`before`).
//   a line       an item of the meals a run covers: Σ quantity × diners ÷ base N — its diners everyone (the total),
//                «צמחוני/טבעוני» (veg only + both) or «ללא גלוטן» (gf only + both) —, the same item, unit and diet
//                (shopLineKey: spelled alike, the unit's common spellings one; a diet's item never joins everyone's and
//                says whose — lineName) one line, added up exactly, then rounded UP once: to a tenth for ק״ג and ליטר, to
//                a whole for any other unit or none. A meal with no base N, or whose diners (of that diet) are TBD, makes
//                its lines TBD — each says which meal and why.
// Nothing here invents a number: what is not known is TBD (null).
import type { MealDiet, MealKind, RotaData, RotaMealItem, RotaShopExtra, RotaShopRun, RunDay } from "../data/rota";
import type { DietSplit } from "./rota";
import { DAY_NAMES, dateOf, type Day, fmt, LRM, nightLabel, shortDate } from "./time";
import type { Edition, GridRow } from "./types";

// ------------------------------------------------------------------ meals

/** A grid row is a meal when it is a fixed row whose label says so («ארוחת בוקר / חבורות») — mealCounts' rule. */
export const isMealRow = (r: Pick<GridRow, "kind" | "label">): boolean => r.kind === "fixed" && /ארוח/.test(r.label);

/** Is (day, start) one of these rows' meals — a meal row starting then, with the day among its days (≡ app.rota_is_meal)? */
export function isMealOf(rows: readonly Pick<GridRow, "kind" | "label" | "start_min" | "days">[], day: number, start: number): boolean {
  return rows.some((r) => isMealRow(r) && r.start_min === start && (r.days as readonly number[]).includes(day));
}

/** A lunch: the caterer's by default («הצעה»). */
export const isLunch = (label: string): boolean => /צהריים/.test(label);

/** «ארוחת צהריים» of «ארוחת צהריים / חבורות» — the meal's own name, before the slash (none: «ארוחה»). */
export function mealName(label: string): string {
  return label.split("/")[0].trim() || "ארוחה";
}

/** «ארוחת ערב, שני» / «ארוחת חצות, ליל שני–שלישי» — a meal as a line names it. */
export function mealTitle(m: Pick<MealLike, "day" | "start" | "label">): string {
  return `${mealName(m.label)}, ${nightLabel(m.day, m.start) ?? DAY_NAMES[m.day]}`;
}

/** The kind of a meal: the one set; none — a lunch is the caterer's and anything else cooked here, «הצעה» (`suggested`). */
export function mealKindOf(label: string, set: MealKind | null | undefined): { kind: MealKind; suggested: boolean } {
  if (set === "catering" || set === "cook") return { kind: set, suggested: false };
  return { kind: isLunch(label) ? "catering" : "cook", suggested: true };
}

export const MEAL_KIND_LABEL: Record<MealKind, string> = { catering: "קייטרינג", cook: "מכינים" };
export const DIET_LABEL: Record<MealDiet, string> = { veg: "צמחוני/טבעוני", gf: "ללא גלוטן" };

/** A meal of the week as the food page has it — mealCounts' MealCount is one: its day, its hours, its label, who eats. */
export interface MealLike {
  day: Day;
  start: number;
  end: number;
  label: string;
  /** Everyone who eats, by diet (`trainees` is how many): TBD (null) where unknown. */
  total: DietSplit;
}

/** A meal with its settings and its base menu. */
export type MealPlan<M extends MealLike = MealLike> = M & {
  kind: MealKind;
  /** The kind is the suggestion (none was set). */
  suggested: boolean;
  /** How many people the base quantities are for; null = TBD. */
  base_n: number | null;
  /** «נשלח» to the caterer; null = not yet. */
  sentAt: string | null;
  /** The base menu, in its order. */
  items: RotaMealItem[];
};

/** Each meal with its settings (by day and start) and its items (by their order). */
export function mealPlans<M extends MealLike>(meals: readonly M[], data: Pick<RotaData, "meals" | "mealItems">): MealPlan<M>[] {
  return meals.map((m) => {
    const set = data.meals.find((s) => s.day === m.day && s.start_min === m.start);
    const items = data.mealItems.filter((i) => i.day === m.day && i.start_min === m.start).sort((a, b) => a.sort - b.sort || a.id - b.id);
    return { ...m, ...mealKindOf(m.label, set?.kind), base_n: set?.base_n ?? null, sentAt: set?.catering_sent_at ?? null, items };
  });
}

/** How many eat a dish of this diet: everyone (the total), «צמחוני/טבעוני» (veg only + both) or «ללא גלוטן» (gf only + both); null = TBD. */
export function dinersFor(total: DietSplit, diet: MealDiet | null): number | null {
  if (diet == null) return total.trainees;
  const only = diet === "veg" ? total.veg_only : total.gf_only;
  return only == null || total.both == null ? null : only + total.both;
}

// ------------------------------------------------------------------ runs

/** A run's day as a line says it: «מוצ״ש», «ראשון» … «חמישי». */
export const RUN_DAY_NAMES: Record<RunDay, string> = { [-1]: "מוצ״ש", ...DAY_NAMES } as Record<RunDay, string>;

/** The days a run may be on, in order. */
export const RUN_DAYS: readonly RunDay[] = [-1, 0, 1, 2, 3, 4];

/** A moment of the week on one line: day × 1440 + the day's minute (מוצ״ש: day −1). */
export const weekMoment = (day: number, min: number): number => day * 1440 + min;

/** «מוצ״ש ‎21:00» — a run's day and time inside a Hebrew string (an LRM before the time). */
export function runWhen(r: Pick<RotaShopRun, "day" | "time_min">): string {
  return `${RUN_DAY_NAMES[r.day]} ${LRM}${fmt(r.time_min)}`;
}

/** The runs in their order: by day, time, then the one made first. */
export function runsInOrder(runs: readonly RotaShopRun[]): RotaShopRun[] {
  return [...runs].sort((a, b) => weekMoment(a.day, a.time_min) - weekMoment(b.day, b.time_min) || a.id - b.id);
}

/** What one run covers: the cooked meals from its moment to the next run's (`next`; null — to the week's end). */
export interface RunCover<M extends MealLike = MealLike> {
  run: RotaShopRun;
  next: RotaShopRun | null;
  meals: MealPlan<M>[];
}

/**
 * Each run's cooked meals — from its moment (inclusive) to the next run's (exclusive), the last to the week's end — and
 * the cooked meals before the first run (no run's: `before`). With no run, every cooked meal is before.
 */
export function runCoverage<M extends MealLike>(runs: readonly RotaShopRun[], plans: readonly MealPlan<M>[]): { covers: RunCover<M>[]; before: MealPlan<M>[] } {
  const ordered = runsInOrder(runs);
  const cooked = plans.filter((p) => p.kind === "cook");
  const at = (p: MealLike) => weekMoment(p.day, p.start);
  const covers = ordered.map((run, i): RunCover<M> => {
    const next = ordered[i + 1] ?? null;
    const from = weekMoment(run.day, run.time_min);
    const to = next ? weekMoment(next.day, next.time_min) : Number.POSITIVE_INFINITY;
    return { run, next, meals: cooked.filter((p) => at(p) >= from && at(p) < to) };
  });
  const first = ordered[0];
  const before = first ? cooked.filter((p) => at(p) < weekMoment(first.day, first.time_min)) : cooked;
  return { covers, before };
}

// ------------------------------------------------------------------ the lines

/** Folded for comparing: one spelling of ״/״ and ׳/', white space as one, no case. */
const fold = (s: string): string =>
  s.normalize("NFC").replace(/[״“”]/g, '"').replace(/[׳‘’`]/g, "'").replace(/\s+/g, " ").trim().toLowerCase();

/** The common spellings of a unit, each as one (ק״ג = קג = קילו; ליטר = ל׳; גרם = ג׳; יח׳ = יחידה). */
const UNIT_ALIASES: Record<string, string> = {
  'ק"ג': 'ק"ג', קג: 'ק"ג', קילו: 'ק"ג', קילוגרם: 'ק"ג', kg: 'ק"ג',
  ליטר: "ליטר", ליטרים: "ליטר", "ל'": "ליטר", l: "ליטר", lt: "ליטר", ltr: "ליטר",
  גרם: "גרם", "ג'": "גרם", gr: "גרם", g: "גרם",
  "יח'": "יח'", יח: "יח'", יחידה: "יח'", יחידות: "יח'",
};

/** A unit as compared: folded, a dot at its end off, its common spellings one; none → "". */
export function unitKey(unit: string | null | undefined): string {
  const u = fold(unit ?? "").replace(/\.$/, "");
  return UNIT_ALIASES[u] ?? u;
}

/**
 * A line's key — its item, unit and diet as compared («עגבניות|ק"ג», «לחם|יח'|gf»): the same item in two meals is one line;
 * a «נקנה» mark keeps it. Everyone's key has no diet part (as before v24's review: a mark already made still matches); a
 * diet's item is its own line, never added into everyone's. At most 80 + 1 + 20 + 1 + 3 = 105 — a mark's 120 holds it.
 */
export function shopLineKey(name: string, unit: string | null | undefined, diet?: MealDiet | null): string {
  return `${fold(name)}|${unitKey(unit)}${diet ? `|${diet}` : ""}`;
}

/** The step a line is rounded up to: a tenth for ק״ג and ליטר (one decimal), else a whole unit. */
export function unitStep(unit: string | null | undefined): number {
  const k = unitKey(unit);
  return k === 'ק"ג' || k === "ליטר" ? 0.1 : 1;
}

/**
 * Up to the unit's step (unitStep). Only a float's dust is forgiven (1e-9 of a step): 0.1 + 0.2 ק״ג (0.30000000000000004)
 * is 0.3, not 0.4 — anything real above a step rounds up (6.000000001 ק״ג is 6.1; 6.0000001 with no unit is 7).
 */
export function roundUp(value: number, unit: string | null | undefined): number {
  const step = unitStep(unit);
  const n = Math.ceil(value / step - 1e-9);
  return step < 1 ? Number((n * step).toFixed(1)) : n;
}

/** A quantity as a line writes it: «2.5», «3» (a tenth only where it is one). */
export function fmtQty(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/** One line of a run's list. */
export interface ShopLine {
  key: string;
  /** The item and the unit as first written (the meals' order). */
  name: string;
  unit: string | null;
  /** Whose: null = everyone; a diet's item is its own line (shopLineKey), shown with its diet (lineName). */
  diet: MealDiet | null;
  /** Rounded up (roundUp); null = TBD (`missing` says why). */
  qty: number | null;
  /** Before rounding; null = TBD. */
  exact: number | null;
  /** Why TBD: one line per meal and cause («ארוחת ערב, שני: חסר לכמה אנשים הכמויות»). */
  missing: string[];
  /** The meals it is for, in order (mealTitle). */
  meals: string[];
}

/** Why a meal cannot be multiplied: its base N, or (for this diet) how many eat. */
function missingOf(p: MealPlan, diet: MealDiet | null): string | null {
  if (p.base_n == null) return `${mealTitle(p)}: חסר לכמה אנשים הכמויות`;
  if (dinersFor(p.total, diet) == null) return `${mealTitle(p)}: ${diet == null ? "מספר הסועדים" : `מספר הסועדים ה${diet === "veg" ? "צמחוניים/טבעוניים" : "ללא גלוטן"}`} עוד לא ידוע`;
  return null;
}

/**
 * A run's list: every item of the meals given (a run's cooked meals), multiplied — quantity × diners ÷ base N — and added
 * up by line (shopLineKey) exactly, then rounded up once; TBD where a meal it comes from is (its reasons, each once). In
 * the item's alphabetical order (Hebrew).
 */
export function shopLines(meals: readonly MealPlan[]): ShopLine[] {
  const lines = new Map<string, ShopLine & { sum: number; tbd: boolean }>();
  for (const p of meals) {
    for (const item of p.items) {
      const key = shopLineKey(item.name, item.unit, item.diet);
      const line = lines.get(key) ?? { key, name: item.name, unit: item.unit, diet: item.diet, qty: null, exact: null, missing: [], meals: [], sum: 0, tbd: false };
      lines.set(key, line);
      const title = mealTitle(p);
      if (!line.meals.includes(title)) line.meals.push(title);
      const why = missingOf(p, item.diet);
      if (why != null) {
        line.tbd = true;
        if (!line.missing.includes(why)) line.missing.push(why);
        continue;
      }
      line.sum += (item.qty * dinersFor(p.total, item.diet)!) / p.base_n!;
    }
  }
  return [...lines.values()]
    .map(({ sum, tbd, ...l }) => (tbd ? l : { ...l, exact: sum, qty: roundUp(sum, l.unit) }))
    .sort((a, b) => a.name.localeCompare(b.name, "he") || a.key.localeCompare(b.key));
}

/** A run's «נקנה» marks, by line key. */
export function boughtKeys(extras: readonly RotaShopExtra[], runId: number): Set<string> {
  return new Set(extras.filter((x) => x.run_id === runId && x.kind === "mark" && x.line_key != null).map((x) => x.line_key!));
}

/** A run's own lines (typed by hand), in their order. */
export function runLines(extras: readonly RotaShopExtra[], runId: number): RotaShopExtra[] {
  return extras.filter((x) => x.run_id === runId && x.kind === "line").sort((a, b) => a.sort - b.sort || a.id - b.id);
}

/** «לחם (ללא גלוטן)» — a computed line's item, and whose when it is a diet's (DIET_LABEL); everyone's is the name alone. */
export function lineName(l: Pick<ShopLine, "name" | "diet">): string {
  return l.diet ? `${l.name} (${DIET_LABEL[l.diet]})` : l.name;
}

/** «6 ק״ג» / «TBD» — a computed line's quantity and unit. */
export function lineAmount(l: Pick<ShopLine, "qty" | "unit">): string {
  return l.qty == null ? "TBD" : `${fmtQty(l.qty)}${l.unit ? ` ${l.unit}` : ""}`;
}

/**
 * A run's list as a text to paste (WhatsApp): its heading, a line per computed item («עגבניות: 6 ק״ג», «לחם (ללא גלוטן):
 * 1 יח'», TBD with what is missing), then the lines typed into it — «(נקנה)» after what was bought.
 */
export function shopText(run: Pick<RotaShopRun, "name" | "day" | "time_min">, lines: readonly ShopLine[], own: readonly RotaShopExtra[], bought: ReadonlySet<string>, editionLabel?: string | null): string {
  const head = `קניות: ${run.name} (${runWhen(run)})${editionLabel ? `, שבוע וולוז'ין ${editionLabel}` : ""}`;
  const done = (b: boolean) => (b ? " (נקנה)" : "");
  const computed = lines.map((l) => `- ${lineName(l)}: ${lineAmount(l)}${l.qty == null && l.missing.length ? ` (חסר: ${l.missing.join("; ")})` : ""}${done(bought.has(l.key))}`);
  const typed = own.map((x) => `- ${x.name}${x.qty || x.unit ? `: ${[x.qty, x.unit].filter(Boolean).join(" ")}` : ""}${done(x.bought)}`);
  const body = [...computed, ...(typed.length ? ["נוסף:", ...typed] : [])];
  return [head, ...(body.length ? body : ["אין פריטים."])].join("\n");
}

// ------------------------------------------------------------------ the caterer

const tbd = (n: number | null) => (n == null ? "TBD" : String(n));

/** «יום שני 15.2» (the date while it is known) / «ליל שני–שלישי» — a meal's day as the caterer's message says it. */
export function mealDayWords(edition: Partial<Pick<Edition, "start_date">>, m: Pick<MealLike, "day" | "start">): string {
  const night = nightLabel(m.day, m.start);
  if (night) return night;
  const date = dateOf(edition.start_date ?? null, m.day);
  return `יום ${DAY_NAMES[m.day]}${date ? ` ${shortDate(date)}` : ""}`;
}

/**
 * The caterer's message for one meal: «ארוחת צהריים, יום שני 15.2: 63 סועדים — צמחוני/טבעוני 5 · ללא גלוטן 2 · גם וגם 1 ·
 * רגיל 55» — everyone who eats (mealCounts' total: trainees, the cohorts' staff, Ein Prat's «הצעה»), the diets apart
 * («גם וגם» once); TBD where unknown.
 */
export function cateringText(m: Pick<MealLike, "day" | "start" | "label" | "total">, edition: Partial<Pick<Edition, "start_date">>): string {
  const t = m.total;
  return `${mealName(m.label)}, ${mealDayWords(edition, m)}: ${tbd(t.trainees)} סועדים — צמחוני/טבעוני ${tbd(t.veg_only)} · ללא גלוטן ${tbd(t.gf_only)} · גם וגם ${tbd(t.both)} · רגיל ${tbd(t.regular)}`;
}

/** The caterer's meals of a day, in order. */
export function cateringOf<M extends MealLike>(plans: readonly MealPlan<M>[], day: Day): MealPlan<M>[] {
  return plans.filter((p) => p.day === day && p.kind === "catering");
}

// ------------------------------------------------------------------ a pasted menu

/** A row of a pasted menu, as the preview shows it to fix: every field as text (the cleaners judge it on saving). */
export interface PastedItem {
  name: string;
  /** As typed («1,5» is one and a half). */
  qty: string;
  unit: string;
  diet: "" | MealDiet;
}

/**
 * A number as a pasted line writes it: «6», «1.5», «1,5» — or «1,500» / «1,000,000», a thousands' comma, read whole so
 * that it reaches the row as typed and qtyOf refuses it (never 1.5). Always used inside a group.
 */
const NUM = String.raw`(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+(?:[.,]\d+)?)`;
const NUM_ONLY = new RegExp(`^${NUM}$`);
/** «1,500», «12,345», «1,000,000» — commas between groups of three: a thousands' separator, never a decimal one. */
const THOUSANDS = /^\d{1,3}(?:,\d{3})+$/;

/** A quantity typed with a thousands' comma («1,500») — the screens say so in its own words (qtyOf makes it NaN). */
export const isThousands = (s: string): boolean => THOUSANDS.test(s.trim());

/** «6 ק״ג» → 6 and ק״ג; «ק״ג 6» → the same; «6» → 6 alone; anything else: no quantity, the text as its unit. */
function qtyAndUnit(s: string): { qty: string; unit: string } {
  const t = s.trim();
  const first = new RegExp(`^(${NUM})\\s*(.*)$`).exec(t);
  if (first) return { qty: first[1], unit: first[2].trim() };
  const last = new RegExp(`^(.*?)\\s*(${NUM})$`).exec(t);
  if (last) return { qty: last[2], unit: last[1].trim() };
  return { qty: "", unit: t };
}

/** «צמחוני:», «טבעוני:», «צמחוני/טבעוני:», «ללא גלוטן:» at a line's start: the item is that diet's. */
const DIET_PREFIX = /^(צמחוני(?:\/טבעוני)?|טבעוני|ללא[\s-]גלוטן)\s*:\s*/;

/**
 * A pasted menu, a row per line (empty lines dropped; a numbering «1.» or «2)» or a bullet «-» at a line's start off),
 * in any of the ways people write it — none needs a tab:
 *   «עגבניות — 6 ק״ג» (a dash with spaces around it: the last one), «עגבניות, 6 ק״ג» (the last comma, when a number
 *   follows), «עגבניות 6 ק״ג» (the number at the end, its unit after it), or a spreadsheet's two or three columns
 *   («עגבניות⇥6 ק״ג», «עגבניות⇥6⇥ק״ג»; a number first and the item second is read the other way round);
 *   «ללא גלוטן: לחם 2» — the item that diet's.
 * A line with none of these is the item alone, its quantity empty for the preview to fill. More than 200 rows → the
 * first 200 (the preview says so: `PASTE_LIMIT`).
 */
export function parseMenuPaste(text: string): PastedItem[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/^\s*(?:\d{1,3}\s*[.)]|[-•*·])\s+/, "").trim())
    .filter(Boolean)
    .map(parseMenuLine);
}

export const PASTE_LIMIT = 200;

function parseMenuLine(line: string): PastedItem {
  let diet: PastedItem["diet"] = "";
  const d = DIET_PREFIX.exec(line);
  let rest = line;
  if (d) {
    diet = d[1].startsWith("ללא") ? "gf" : "veg";
    rest = line.slice(d[0].length);
  }
  const item = (name: string, qu: { qty: string; unit: string }): PastedItem => ({ name: name.trim(), qty: qu.qty, unit: qu.unit, diet });
  if (rest.includes("\t")) {
    const cells = rest.split("\t").map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 3) {
      if (NUM_ONLY.test(cells[1])) return item(cells[0], { qty: cells[1], unit: cells.slice(2).join(" ") });
      if (NUM_ONLY.test(cells[2])) return item(cells[0], { qty: cells[2], unit: cells[1] });
      return item(cells[0], qtyAndUnit(cells.slice(1).join(" ")));
    }
    if (cells.length === 2) {
      if (NUM_ONLY.test(cells[0]) && !NUM_ONLY.test(cells[1])) return item(cells[1], { qty: cells[0], unit: "" });
      return item(cells[0], qtyAndUnit(cells[1]));
    }
    return item(cells[0] ?? "", { qty: "", unit: "" });
  }
  const dash = /^(.*\S)\s+[—–-]\s+(.*)$/.exec(rest);
  if (dash) return item(dash[1], qtyAndUnit(dash[2]));
  // the last comma that is not a decimal one («1,5» — a digit on both sides)
  let comma = -1;
  for (let i = rest.length - 1; i > 0 && comma < 0; i--) if (rest[i] === "," && !(/\d/.test(rest[i - 1]) && /\d/.test(rest[i + 1] ?? ""))) comma = i;
  if (comma > 0 && new RegExp(`^\\s*${NUM}`).test(rest.slice(comma + 1))) return item(rest.slice(0, comma), qtyAndUnit(rest.slice(comma + 1)));
  const end = new RegExp(`^(.+?)\\s+(${NUM})\\s*([^\\d]*)$`).exec(rest);
  if (end) return item(end[1], { qty: end[2], unit: end[3].trim() });
  return item(rest, { qty: "", unit: "" });
}

/**
 * A quantity as typed («1,5», «2,25») as a number; empty or not a number → NaN (the cleaner refuses it: bad_value). A
 * thousands' comma («1,500») is NaN too — the row is retyped («1500»), never read as 1.5.
 */
export function qtyOf(s: string): number {
  if (isThousands(s)) return Number.NaN;
  const t = s.trim().replace(",", ".");
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : Number.NaN;
}
