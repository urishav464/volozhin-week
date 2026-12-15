// src/domain/shopping.ts (schema v24, «אוכל וקניות»): the multiplication (quantity × diners ÷ base N), the rounding up (a
// tenth for ק״ג and ליטר, a whole otherwise), one line for an item in two meals, a diet's items by that diet's diners,
// TBD that says which meal; what each run covers (מוצ״ש, two runs at one moment, the last to the week's end, the meals
// before the first); the caterer's message; and a pasted menu in every way the owner's team writes one — no tab needed.
// Synthetic values only.
import { describe, expect, it } from "vitest";
import type { RotaData, RotaMealItem, RotaShopRun } from "../data/rota";
import type { DietSplit } from "./rota";
import {
  boughtKeys, cateringOf, cateringText, dinersFor, fmtQty, isMealOf, mealKindOf, type MealLike, mealPlans, mealTitle, parseMenuPaste, qtyOf, roundUp, runCoverage,
  runLines, runWhen, shopLineKey, shopLines, shopText, unitKey, unitStep,
} from "./shopping";
import type { Day } from "./time";

const split = (trainees: number | null, veg_only: number | null = 0, gf_only: number | null = 0, both: number | null = 0): DietSplit => ({
  trainees, veg_only, gf_only, both,
  regular: trainees == null || veg_only == null || gf_only == null || both == null ? null : trainees - veg_only - gf_only - both,
});

/** A meal as mealCounts gives it: the template's four (07:00 בוקר, 13:15 צהריים, 19:00 ערב, 00:00 חצות). */
const meal = (day: Day, start: number, total: DietSplit = split(50)): MealLike => ({
  day,
  start,
  end: start + 60,
  label: { 420: "ארוחת בוקר / חבורות", 795: "ארוחת צהריים / חבורות", 1140: "ארוחת ערב / חבורות", 1440: "ארוחת חצות וניגונים / חבורות" }[start] ?? "ארוחה",
  total,
});

let nextId = 1;
const item = (day: Day, start: number, name: string, qty: number, unit: string | null, diet: RotaMealItem["diet"] = null): RotaMealItem => ({
  id: nextId++, edition_id: 1, day, start_min: start, name, qty, unit, diet, sort: nextId,
});
const setting = (day: Day, start: number, base_n: number | null, kind: "catering" | "cook" | null = null) => ({
  id: nextId++, edition_id: 1, day, start_min: start, kind, base_n, catering_sent_at: null,
});
const run = (id: number, day: RotaShopRun["day"], time_min: number, name = `יציאה ${id}`): RotaShopRun => ({ id, edition_id: 1, name, day, time_min });
const data = (meals: RotaData["meals"], mealItems: RotaMealItem[]): Pick<RotaData, "meals" | "mealItems"> => ({ meals, mealItems });

describe("a meal", () => {
  it("is a fixed row whose label is a meal's, on a day it has — as app.rota_is_meal", () => {
    const rows = [
      { kind: "fixed" as const, label: "ארוחת ערב / חבורות", start_min: 1140, days: [0, 1, 2, 3] as Day[] },
      { kind: "lesson" as const, label: "ארוחה", start_min: 600, days: [0, 1, 2, 3, 4] as Day[] },
    ];
    expect(isMealOf(rows, 1, 1140)).toBe(true);
    expect(isMealOf(rows, 4, 1140)).toBe(false); // not on Thursday
    expect(isMealOf(rows, 1, 1145)).toBe(false);
    expect(isMealOf(rows, 1, 600)).toBe(false); // a lesson row is no meal
  });

  it("is the caterer's when it is a lunch and nothing was set («הצעה»), cooked here otherwise; what is set wins", () => {
    expect(mealKindOf("ארוחת צהריים / חבורות", null)).toEqual({ kind: "catering", suggested: true });
    expect(mealKindOf("ארוחת ערב / חבורות", undefined)).toEqual({ kind: "cook", suggested: true });
    expect(mealKindOf("ארוחת צהריים / חבורות", "cook")).toEqual({ kind: "cook", suggested: false });
    expect(mealKindOf("ארוחת בוקר / חבורות", "catering")).toEqual({ kind: "catering", suggested: false });
    expect(mealTitle(meal(1, 1140))).toBe("ארוחת ערב, שני");
    expect(mealTitle(meal(1, 1440))).toBe("ארוחת חצות וניגונים, ליל שני–שלישי");
  });

  it("a diet's dish is for that diet's diners — «גם וגם» in both; everyone's for all; TBD where a part is", () => {
    const t = split(60, 5, 3, 2);
    expect([dinersFor(t, null), dinersFor(t, "veg"), dinersFor(t, "gf")]).toEqual([60, 7, 5]);
    expect(dinersFor(split(60, null, 3, 2), "veg")).toBeNull();
    expect(dinersFor(split(60, null, 3, 2), "gf")).toBe(5);
    expect(dinersFor(split(null, 5, 3, 2), null)).toBeNull();
  });

  it("gets its settings by day and start, and its items in their order", () => {
    const plans = mealPlans([meal(1, 1140), meal(1, 795)], data([setting(1, 1140, 50)], [item(1, 1140, "ב", 1, null), item(1, 1140, "א", 2, null), item(2, 1140, "ג", 1, null)]));
    expect(plans.map((p) => [p.label, p.kind, p.suggested, p.base_n, p.items.map((i) => i.name)])).toEqual([
      ["ארוחת ערב / חבורות", "cook", true, 50, ["ב", "א"]],
      ["ארוחת צהריים / חבורות", "catering", true, null, []],
    ]);
  });
});

describe("the multiplication", () => {
  it("quantity × diners ÷ base N, rounded up to a whole unit — or a tenth for ק״ג and ליטר", () => {
    const plans = mealPlans([meal(1, 1140, split(63))], data([setting(1, 1140, 50)], [
      item(1, 1140, "עגבניות", 6, 'ק"ג'), // 7.56 → 7.6
      item(1, 1140, "לחמים", 10, "יח'"), // 12.6 → 13
      item(1, 1140, "חלב", 4, "ליטר"), // 5.04 → 5.1
      item(1, 1140, "ביצים", 50, null), // 63
    ]));
    expect(shopLines(plans).map((l) => [l.name, l.qty, l.unit])).toEqual([
      ["ביצים", 63, null],
      ["חלב", 5.1, "ליטר"],
      ["לחמים", 13, "יח'"],
      ["עגבניות", 7.6, 'ק"ג'],
    ]);
  });

  it("an exact result is not rounded past itself — a float's dust is not a tenth more", () => {
    expect(roundUp(6, 'ק"ג')).toBe(6);
    expect(roundUp(0.1 + 0.2, 'ק"ג')).toBe(0.3);
    expect(roundUp(3.0000000001, null)).toBe(3);
    expect(roundUp(3.01, null)).toBe(4);
    expect(roundUp(2.41, "קילו")).toBe(2.5);
    // the review: only dust is forgiven (1e-9 of a step) — the comment's examples, as they are
    expect(0.1 + 0.2).not.toBe(0.3);
    expect([roundUp(6.000000001, 'ק"ג'), roundUp(6.0000001, null)]).toEqual([6.1, 7]);
    expect(shopLines(mealPlans([meal(1, 1140, split(10, 0, 0, 0))], data([setting(1, 1140, 10)], [item(1, 1140, "קמח", 0.1, 'ק"ג'), item(1, 1140, "קמח", 0.2, 'ק"ג')]))).map((l) => [l.qty, l.exact])).toEqual([[0.3, 0.1 + 0.2]]);
    expect([unitStep('ק"ג'), unitStep("ק״ג"), unitStep("קג"), unitStep("ליטר"), unitStep("ל׳"), unitStep("גרם"), unitStep(null), unitStep("חבילה")]).toEqual([0.1, 0.1, 0.1, 0.1, 0.1, 1, 1, 1]);
    expect([fmtQty(7.6), fmtQty(13), fmtQty(0.3)]).toEqual(["7.6", "13", "0.3"]);
  });

  it("the same item and unit in two meals is one line, added up before rounding; another unit is another line", () => {
    const plans = mealPlans([meal(1, 1140, split(30)), meal(2, 420, split(30))], data([setting(1, 1140, 20), setting(2, 420, 40)], [
      item(1, 1140, "עגבניות", 1, "ק״ג"), // 1.5
      item(2, 420, " עגבניות ", 1, 'ק"ג'), // 0.75 — spelled with spaces and another ״: the same line
      item(2, 420, "עגבניות", 3, "יח׳"), // 2.25 → 3, its own line
    ]));
    const lines = shopLines(plans);
    // by the item, then by the unit as compared (יח׳ before ק״ג)
    expect(lines.map((l) => [l.name, l.unit, l.exact, l.qty, l.meals])).toEqual([
      ["עגבניות", "יח׳", 2.25, 3, ["ארוחת בוקר, שלישי"]],
      ["עגבניות", "ק״ג", 2.25, 2.3, ["ארוחת ערב, שני", "ארוחת בוקר, שלישי"]],
    ]);
    expect(shopLineKey("עגבניות", "ק״ג")).toBe(shopLineKey(" עגבניות", "קילו"));
    expect(unitKey("יחידות")).toBe(unitKey("יח'"));
  });

  it("a diet's item is multiplied by that diet's diners", () => {
    const plans = mealPlans([meal(1, 1140, split(60, 5, 3, 2))], data([setting(1, 1140, 10)], [
      item(1, 1140, "לחם ללא גלוטן", 2, "יח'", "gf"), // 2 × 5 / 10 = 1
      item(1, 1140, "טופו", 1, 'ק"ג', "veg"), // 1 × 7 / 10 = 0.7
      item(1, 1140, "לחם", 1, "יח'"), // 1 × 60 / 10 = 6
    ]));
    expect(shopLines(plans).map((l) => [l.name, l.qty])).toEqual([["טופו", 0.7], ["לחם", 6], ["לחם ללא גלוטן", 1]]);
  });

  it("a meal with no base N, or whose diners are TBD, makes its lines TBD and says which meal — the others stay known", () => {
    const plans = mealPlans([meal(1, 1140, split(60, null, 3, 2)), meal(2, 420, split(40)), meal(2, 1140, split(null))], data(
      [setting(1, 1140, 10), setting(2, 1140, 20)],
      [
        item(1, 1140, "טופו", 1, 'ק"ג', "veg"), // veg TBD
        item(1, 1140, "לחם ללא גלוטן", 2, "יח'", "gf"), // gf known: 1
        item(2, 420, "לחם", 1, "יח'"), // no base N on Tuesday's breakfast
        item(1, 1140, "לחם", 1, "יח'"), // known here — but the line is TBD for Tuesday's
        item(2, 1140, "אורז", 1, 'ק"ג'), // diners TBD
      ],
    ));
    const lines = Object.fromEntries(shopLines(plans).map((l) => [l.name, l]));
    expect(lines["לחם ללא גלוטן"].qty).toBe(1);
    expect(lines["טופו"]).toMatchObject({ qty: null, exact: null, missing: ["ארוחת ערב, שני: מספר הסועדים הצמחוניים/טבעוניים עוד לא ידוע"] });
    expect(lines["לחם"]).toMatchObject({ qty: null, missing: ["ארוחת בוקר, שלישי: חסר לכמה אנשים הכמויות"] });
    expect(lines["אורז"]).toMatchObject({ qty: null, missing: ["ארוחת ערב, שלישי: מספר הסועדים עוד לא ידוע"] });
  });

  it("no meals, no lines; zero diners, zero", () => {
    expect(shopLines([])).toEqual([]);
    const plans = mealPlans([meal(1, 1140, split(30, 0, 0, 0))], data([setting(1, 1140, 10)], [item(1, 1140, "טופו", 1, 'ק"ג', "veg")]));
    expect(shopLines(plans)[0].qty).toBe(0);
  });
});

describe("the review: a diet's item is its own line, and says whose", () => {
  // the reviewer's repro: a pasted menu for 50, the meal eating 60 — 5 vegetarian only, 3 gluten-free only, 2 both
  const pasted = parseMenuPaste("לחם 10 יח'\nללא גלוטן: לחם 2 יח'\nצמחוני: שניצל 5 ק\"ג\nשניצל 10 ק\"ג");
  const items = pasted.map((r, i) => ({ id: 100 + i, edition_id: 1, day: 1 as Day, start_min: 1140, name: r.name, qty: qtyOf(r.qty), unit: r.unit || null, diet: r.diet || null, sort: i }));
  const plans = mealPlans([meal(1, 1140, split(60, 5, 3, 2))], data([setting(1, 1140, 50)], items));

  it("never merges with everyone's line of the same name and unit — each its own line, its diet carried", () => {
    // everyone's bread 10 × 60 / 50 = 12; gluten-free bread 2 × 5 / 50 = 0.2 → 1; vegetarian schnitzel 5 × 7 / 50 = 0.7; everyone's 12
    expect(shopLines(plans).map((l) => [l.name, l.diet, l.qty, l.unit])).toEqual([
      ["לחם", null, 12, "יח'"],
      ["לחם", "gf", 1, "יח'"],
      ["שניצל", null, 12, 'ק"ג'],
      ["שניצל", "veg", 0.7, 'ק"ג'],
    ]);
  });

  it("its key adds the diet — everyone's key as it was (a «נקנה» mark already made still matches)", () => {
    expect(shopLineKey("לחם", "יח'")).toBe("לחם|יח'");
    expect(shopLineKey("לחם", "יח'", null)).toBe("לחם|יח'");
    expect(shopLineKey("לחם", "יח'", "gf")).toBe("לחם|יח'|gf");
    expect(new Set(shopLines(plans).map((l) => l.key)).size).toBe(4);
    // the longest key fits a mark's 120: an item of 80, a unit of 20, a diet
    expect(shopLineKey("א".repeat(80), "ב".repeat(20), "veg").length).toBeLessThanOrEqual(120);
  });

  it("the copied text names the diet beside the item — a unique name too", () => {
    const text = shopText(run(1, -1, 1260, "מוצ״ש"), shopLines(plans), [], new Set());
    expect(text).toContain("- לחם: 12 יח'");
    expect(text).toContain("- לחם (ללא גלוטן): 1 יח'");
    expect(text).toContain("- שניצל (צמחוני/טבעוני): 0.7 ק\"ג");
    const only = mealPlans([meal(1, 1140, split(60, 5, 3, 2))], data([setting(1, 1140, 50)], [item(1, 1140, "טופו", 1, 'ק"ג', "veg")]));
    expect(shopText(run(1, -1, 1260, "מוצ״ש"), shopLines(only), [], new Set())).toContain("- טופו (צמחוני/טבעוני): 0.2 ק\"ג");
  });
});

describe("the runs", () => {
  // cooked: Sunday's dinner and night meal, Monday's breakfast, dinner and night, Tuesday's breakfast …; lunches are the caterer's
  const plans = mealPlans(
    ([0, 1, 2, 3, 4] as Day[]).flatMap((d) => [420, 795, 1140, 1440].map((s) => meal(d, s))),
    data([], []),
  );
  const names = (c: { meals: MealLike[] }) => c.meals.map((m) => `${m.day}:${m.start}`);

  it("each covers the cooked meals from its moment to the next run's, מוצ״ש first and the last to the week's end", () => {
    const { covers, before } = runCoverage([run(3, 3, 600), run(1, -1, 1260), run(2, 1, 600)], plans);
    expect(covers.map((c) => [c.run.id, c.next?.id ?? null])).toEqual([[1, 2], [2, 3], [3, null]]);
    expect(names(covers[0])).toEqual(["0:420", "0:1140", "0:1440", "1:420"]); // Saturday night → Monday 10:00
    expect(names(covers[1])).toEqual(["1:1140", "1:1440", "2:420", "2:1140", "2:1440", "3:420"]); // Monday 10:00 → Wednesday 10:00 (no lunch)
    expect(names(covers[2])).toEqual(["3:1140", "3:1440", "4:420", "4:1140", "4:1440"]); // to the week's end
    expect(before).toEqual([]);
  });

  it("a meal at the run's very moment is that run's; the cooked meals before the first run are no run's", () => {
    const { covers, before } = runCoverage([run(1, 1, 1140)], plans);
    expect(names(covers[0])[0]).toBe("1:1140");
    expect(before.map((m) => `${m.day}:${m.start}`)).toEqual(["0:420", "0:1140", "0:1440", "1:420"]);
  });

  it("two runs at one moment: the first covers nothing; no run — every cooked meal is before", () => {
    const { covers, before } = runCoverage([run(2, 0, 600), run(1, 0, 600)], plans);
    expect(covers.map((c) => [c.run.id, c.meals.length])).toEqual([[1, 0], [2, 14]]); // Sunday's breakfast is before them
    expect(before.map((m) => `${m.day}:${m.start}`)).toEqual(["0:420"]);
    expect(runCoverage([], plans).before).toHaveLength(15);
  });

  it("a meal set to the caterer is no run's; a lunch set to be cooked is", () => {
    const set = mealPlans([meal(1, 795), meal(1, 1140)], data([setting(1, 795, null, "cook"), setting(1, 1140, null, "catering")], []));
    expect(runCoverage([run(1, -1, 1260)], set).covers[0].meals.map((m) => m.start)).toEqual([795]);
  });

  it("is said «מוצ״ש ‎21:00», its list copied as text with what is bought and its own lines", () => {
    const r = run(1, -1, 1260, "מוצ״ש");
    expect(runWhen(r)).toBe("מוצ״ש ‎21:00");
    const lines = shopLines(mealPlans([meal(0, 1140, split(20))], data([setting(0, 1140, 10)], [item(0, 1140, "עגבניות", 1, 'ק"ג'), item(0, 1140, "פיתות", 2, null)])));
    const own = [
      { id: 9, edition_id: 1, run_id: 1, kind: "line" as const, name: "שקיות זבל", qty: "2", unit: "חבילות", line_key: null, bought: true, sort: 1 },
      { id: 10, edition_id: 1, run_id: 1, kind: "mark" as const, name: null, qty: null, unit: null, line_key: shopLineKey("פיתות", null), bought: true, sort: 0 },
      { id: 11, edition_id: 1, run_id: 2, kind: "line" as const, name: "אחר", qty: null, unit: null, line_key: null, bought: false, sort: 1 },
    ];
    const bought = boughtKeys(own, 1);
    expect([...bought]).toEqual(["פיתות|"]);
    expect(runLines(own, 1).map((x) => x.name)).toEqual(["שקיות זבל"]);
    expect(shopText(r, lines, runLines(own, 1), bought, "תשפ\"ז")).toBe(
      ["קניות: מוצ״ש (מוצ״ש ‎21:00), שבוע וולוז'ין תשפ\"ז", "- עגבניות: 2 ק\"ג", "- פיתות: 4 (נקנה)", "נוסף:", "- שקיות זבל: 2 חבילות (נקנה)"].join("\n"),
    );
    expect(shopText(r, [], [], new Set())).toBe("קניות: מוצ״ש (מוצ״ש ‎21:00)\nאין פריטים.");
  });
});

describe("the caterer", () => {
  it("«ארוחת צהריים, יום שני 15.2: N סועדים — צמחוני/טבעוני a · ללא גלוטן b · גם וגם c · רגיל d»", () => {
    expect(cateringText(meal(1, 795, split(63, 5, 2, 1)), { start_date: "2027-02-14" })).toBe("ארוחת צהריים, יום שני 15.2: 63 סועדים — צמחוני/טבעוני 5 · ללא גלוטן 2 · גם וגם 1 · רגיל 55");
    // no date yet: the day's name alone; TBD where unknown
    expect(cateringText(meal(0, 795, split(40, null, 2, 1)), { start_date: null })).toBe("ארוחת צהריים, יום ראשון: 40 סועדים — צמחוני/טבעוני TBD · ללא גלוטן 2 · גם וגם 1 · רגיל TBD");
    expect(cateringText(meal(1, 1440, split(10)), {})).toBe("ארוחת חצות וניגונים, ליל שני–שלישי: 10 סועדים — צמחוני/טבעוני 0 · ללא גלוטן 0 · גם וגם 0 · רגיל 10");
  });

  it("a day's caterer's meals: its lunch unless set otherwise", () => {
    const plans = mealPlans([meal(1, 420), meal(1, 795), meal(1, 1140), meal(2, 795)], data([setting(1, 1140, null, "catering")], []));
    expect(cateringOf(plans, 1).map((p) => p.start)).toEqual([795, 1140]);
    expect(cateringOf(plans, 2).map((p) => p.start)).toEqual([795]);
  });
});

describe("a pasted menu", () => {
  it("reads «פריט — כמות יחידה», «פריט, כמות יחידה» and «פריט כמות יחידה» (the number at the end)", () => {
    expect(parseMenuPaste("עגבניות — 6 ק״ג\nמלפפונים, 4 ק\"ג\nביצים 30\nחלב 3% 2 ליטר\nגבינה לבנה - 5 יח׳")).toEqual([
      { name: "עגבניות", qty: "6", unit: "ק״ג", diet: "" },
      { name: "מלפפונים", qty: "4", unit: 'ק"ג', diet: "" },
      { name: "ביצים", qty: "30", unit: "", diet: "" },
      { name: "חלב 3%", qty: "2", unit: "ליטר", diet: "" },
      { name: "גבינה לבנה", qty: "5", unit: "יח׳", diet: "" },
    ]);
  });

  it("reads a spreadsheet's two or three columns — tab-separated, as a copy from it pastes — with no instruction to press anything", () => {
    expect(parseMenuPaste("עגבניות\t6\tק״ג\nפיתות\t40\nטחינה\t2 ק״ג\n12\tשקיות\nאורז\tק\"ג\t3")).toEqual([
      { name: "עגבניות", qty: "6", unit: "ק״ג", diet: "" },
      { name: "פיתות", qty: "40", unit: "", diet: "" },
      { name: "טחינה", qty: "2", unit: "ק״ג", diet: "" },
      { name: "שקיות", qty: "12", unit: "", diet: "" },
      { name: "אורז", qty: "3", unit: 'ק"ג', diet: "" },
    ]);
  });

  it("drops empty lines and a numbering or a bullet; keeps a decimal comma; a diet's prefix makes the item that diet's", () => {
    expect(parseMenuPaste("1. חלב, 1,5 ליטר\r\n\n2) קמח 2.5 ק״ג\n- סוכר 1\nללא גלוטן: לחם 2 יח׳\nצמחוני/טבעוני: טופו — 1 ק״ג\n   ")).toEqual([
      { name: "חלב", qty: "1,5", unit: "ליטר", diet: "" },
      { name: "קמח", qty: "2.5", unit: "ק״ג", diet: "" },
      { name: "סוכר", qty: "1", unit: "", diet: "" },
      { name: "לחם", qty: "2", unit: "יח׳", diet: "gf" },
      { name: "טופו", qty: "1", unit: "ק״ג", diet: "veg" },
    ]);
  });

  it("the review: «1,500» is a thousands' comma — never 1.5; it is refused for the row to be retyped («1,5» and «2,25» are decimals)", () => {
    for (const line of ["קמח — 1,500 גרם", "קמח 1,500 גרם", "קמח\t1,500\tגרם", "קמח, 1,500 גרם", "קמח\t1,500 גרם"]) {
      const [row] = parseMenuPaste(line);
      expect([row.name, row.unit], line).toEqual(["קמח", "גרם"]);
      expect(qtyOf(row.qty), line).not.toBe(1.5);
      expect(Number.isNaN(qtyOf(row.qty)), line).toBe(true);
    }
    for (const s of ["1,500", "12,345", "1,000,000"]) expect(Number.isNaN(qtyOf(s)), s).toBe(true);
    expect([qtyOf("1,5"), qtyOf("2,25"), qtyOf("1,5000"), qtyOf("1500")]).toEqual([1.5, 2.25, 1.5, 1500]);
    expect(parseMenuPaste("חלב 1,5 ליטר")).toEqual([{ name: "חלב", qty: "1,5", unit: "ליטר", diet: "" }]);
  });

  it("a line with no quantity is the item alone, its quantity left for the preview to fill; «חד-פעמי» is no dash", () => {
    expect(parseMenuPaste("מגבונים\nכוסות חד-פעמי")).toEqual([
      { name: "מגבונים", qty: "", unit: "", diet: "" },
      { name: "כוסות חד-פעמי", qty: "", unit: "", diet: "" },
    ]);
    expect([qtyOf("1,5"), qtyOf(" 6 "), qtyOf("2.25")]).toEqual([1.5, 6, 2.25]);
    expect([qtyOf(""), qtyOf("שש"), qtyOf("-1")].every(Number.isNaN)).toBe(true);
  });
});
