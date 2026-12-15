// The rota views as markup (no browser): the cohorts' flags on their list (v20: «עוזרת» = helps in some duty), v20's
// cohorts, groups and duties pages (the numbers, the meals, groups only for a helping cohort, the split, the duties'
// order), «מוצ״ש» — v24: the tasks alone, pointing to «אוכל וקניות» for the shopping —, and v24's «אוכל וקניות»: the caterer's
// day, the runs with their computed lists, the meals with their menus, every form's fields in view (no key to press).
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import type { DataPort } from "../../../data/port";
import { cleanMealItem, EMPTY_ROTA, type RotaData } from "../../../data/rota";
import { emptyWeek } from "../../../testing/week";
import { parseMenuPaste } from "../../../domain/shopping";
import { refusalOf, type RotaCtx } from "./parts";
import { CohortsPage } from "./CohortsPage";
import { DutiesPage } from "./DutiesPage";
import { Groups } from "./GroupsPage";
import { asItem, FoodPage, pastedProblem, pastedWarning } from "./FoodPage";
import { PrepTasks } from "./PrepTasks";

function rota(): RotaData {
  return {
    ...EMPTY_ROTA,
    cohorts: [
      { id: 1, edition_id: 1, letter: "א", name: "מכינה לדוגמה א", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 1 },
      { id: 2, edition_id: 1, letter: "ב", name: "מכינה לדוגמה ב", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 2, can_drive: true },
      { id: 3, edition_id: 1, letter: "נ", name: "מכינה לדוגמה נ", trainees: 30, diet_veg: 4, diet_gf: 2, diet_both: 1, contact_name: "איש/אשת קשר לדוגמה", sort: 3, can_drive: false },
    ],
    // v20: «א» and «ב» help in the one duty; «נ» in none
    duties: [{ id: 7, edition_id: 1, name: "מטבח", description: null, need_morning: 1, need_afternoon: 1, need_night: 1, min_people: null, sort: 1 }],
    cohortDuties: [
      { cohort_id: 1, duty_id: 7 },
      { cohort_id: 2, duty_id: 7 },
    ],
    prep: [
      { id: 1, edition_id: 1, text: "משימה לדוגמה א", cohort_id: null, done: true, sort: 1 },
      { id: 2, edition_id: 1, text: "פריט לדוגמה 1", cohort_id: null, done: false, sort: 2, kind: "item", qty: "2 (לדוגמה)" },
      { id: 3, edition_id: 1, text: "משימה לדוגמה ב", cohort_id: null, done: false, sort: 3, kind: "task", qty: null },
      { id: 4, edition_id: 1, text: "פריט לדוגמה 2", cohort_id: null, done: true, sort: 4, kind: "item", qty: null },
    ],
  };
}

function ctx(data: RotaData, mayWrite = true): RotaCtx {
  return {
    port: {} as DataPort,
    week: emptyWeek(),
    data,
    mayWrite,
    isAdmin: false,
    phonesAllowed: false,
    busy: null,
    act: async () => true,
    notify: () => {},
    reloadWeek: async () => {},
  };
}

const html = <P extends object>(el: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(MemoryRouter, null, createElement(el, props)));

describe("the cohorts' flags", () => {
  it("each row says both, as attributes and (when not the default) as a chip", () => {
    const out = html(CohortsPage, { ctx: ctx(rota()) });
    expect(out).toMatch(/data-rota-cohort="א" data-helps-rota="y" data-can-drive="-"/);
    expect(out).toMatch(/data-rota-cohort="ב" data-helps-rota="y" data-can-drive="y"/);
    expect(out).toMatch(/data-rota-cohort="נ" data-helps-rota="-" data-can-drive="-"/);
    expect(out.match(/לא עוזרת בתורנויות/g)).toHaveLength(1);
    expect(out.match(/הצוות יכול להסיע/g)).toHaveLength(1);
    // v20: a cohort's trainees, diets and contact on its line (TBD where not typed)
    expect(out).toContain("30 חניכים");
    expect(out).toContain("איש/אשת קשר: איש/אשת קשר לדוגמה");
    expect(out).toContain("חניכים: TBD");
  });
});

describe("v20: «מכינות», «קבוצות», «תורנויות»", () => {
  /** The fixture with groups for «א», a second duty only «א» helps in, and «א» on campus all week. */
  function more(): RotaData {
    const d = rota();
    d.cohorts[0] = { ...d.cohorts[0], trainees: 23, diet_veg: 3, diet_gf: 2, diet_both: 1 };
    d.duties.push({ id: 8, edition_id: 1, name: "נקיון", description: null, need_morning: 1, need_afternoon: 1, need_night: null, min_people: null, sort: 2 });
    d.cohortDuties.push({ cohort_id: 1, duty_id: 8 });
    d.groups = [
      { id: 11, edition_id: 1, cohort_id: 1, number: 1, size: 8, head_name: null },
      { id: 12, edition_id: 1, cohort_id: 1, number: 2, size: 8, head_name: null },
    ];
    d.presence = [0, 1, 2, 3, 4].flatMap((day) => [0, 1, 2].map((shift) => ({ cohort_id: d.cohorts[0].id, day, shift }) as RotaData["presence"][number]));
    return d;
  }

  it("a cohort's line: its numbers, the duties it helps in (none: the one chip), its contact", () => {
    const out = html(CohortsPage, { ctx: ctx(more()) });
    expect(out).toContain("23 חניכים · צמחוני/טבעוני 3 · ללא גלוטן 2 · מהם גם וגם 1 · 2 קבוצות");
    expect(out).toContain("עוזרת ב: מטבח, נקיון");
    expect(out).toContain("עוזרת ב: מטבח");
    expect(out).toContain("חניכים: TBD · תזונה: TBD · בלי קבוצות");
    expect(out).toContain("איש/אשת קשר מהצוות: עוד לא נקבע/ה");
  });

  it("the meals under the cohorts — TBD while a cohort is not marked on campus, and which one", () => {
    const out = html(CohortsPage, { ctx: ctx(more()) });
    expect(out).toContain("data-rota-food");
    expect(out).toContain("לא סומן מתי בקמפוס: מכינה לדוגמה ב, מכינה לדוגמה נ");
    expect(out).toContain('href="/print/rota?view=food"');
    const marked = more();
    marked.presence.push({ cohort_id: 2, day: 1, shift: 0 }, { cohort_id: 3, day: 1, shift: 0 });
    const ok = html(CohortsPage, { ctx: ctx(marked) });
    expect(ok).not.toContain("לא סומן מתי בקמפוס");
    expect(ok).toContain("ארוחת צהריים / חבורות"); // the grid's meals, by their labels
  });

  it("groups only for a cohort that helps: the split per helping cohort, the new group's cohorts the helping ones", () => {
    const out = html(Groups, { ctx: ctx(more()) });
    expect(out).toContain("מכינה לדוגמה נ לא עוזרת באף תורנות, ולכן אין לה קבוצות.");
    // «א» has groups: «חלוקה מחדש», folded; «ב» has none and no trainees yet: asked for them first
    expect(out).toContain("חלוקה מחדש");
    expect(out).toContain('data-split="א"');
    expect(out).toContain("כדי לחלק, קודם כותבים כמה חניכים יש במכינה לדוגמה ב");
    expect(out).toContain("בקבוצות 16 מתוך 23 החניכים");
    const select = out.slice(out.indexOf('aria-label="קבוצה חדשה"'));
    expect(select).toContain("א · מכינה לדוגמה א");
    expect(select).toContain("ב · מכינה לדוגמה ב");
    expect(select).not.toContain("נ · מכינה לדוגמה נ");
    // a reader: no split, no new group
    const reader = html(Groups, { ctx: ctx(more(), false) });
    expect(reader).not.toContain("data-split");
    expect(reader).not.toContain('aria-label="קבוצה חדשה"');
  });

  it("the duties: in their order with «למעלה» / «למטה» and the hint, which cohorts help in each — no «סדר» field", () => {
    const out = html(DutiesPage, { ctx: ctx(more()) });
    expect(out).toContain("הסדר כאן הוא הסדר בלוח ובדפים. כשאין מספיק קבוצות, התורנות שלמעלה מתמלאת קודם.");
    expect(out).toContain('aria-label="הזזה למעלה: נקיון"');
    expect(out).toContain('aria-label="הזזה למטה: מטבח"');
    expect(out).toContain("מכינות שעוזרות בה: א, ב");
    expect(out).toContain("מכינות שעוזרות בה: א");
    expect(out).not.toMatch(/>סדר</);
    // one duty: nothing to order
    const one = html(DutiesPage, { ctx: ctx(rota()) });
    expect(one).not.toContain("הזזה למעלה");
    expect(one).not.toContain("data-duty-order");
    // a duty nobody helps in says what it means
    const lonely = rota();
    lonely.cohortDuties = [];
    expect(html(DutiesPage, { ctx: ctx(lonely) })).toContain("אף מכינה לא עוזרת בה: ההצעה לא תמלא אותה.");
  });
});

describe("«מוצ״ש»: the tasks (v24: the shopping list is a run's)", () => {
  it("the tasks numbered and counted; an old item is no task of it; the page says where the shopping went — no shopping list, no tab", () => {
    const out = html(PrepTasks, { ctx: ctx(rota()) });
    expect(out).toContain('data-prep-list="task"');
    expect(out).not.toContain('data-prep-list="item"');
    expect(out).toContain("בוצעו 1 מתוך 2");
    expect(out.match(/data-prep="\d"/g)).toEqual(['data-prep="1"', 'data-prep="2"']);
    expect(out).not.toContain("פריט לדוגמה");
    expect(out).toContain("data-prep-shopping");
    expect(out).toContain('href="/logistics/rota/food"');
    expect(out).not.toMatch(/(?<![א-ת])טאב(?![א-ת])/);
    expect(out).toContain("הדבקת רשימה");
  });

  it("an empty list says so; a reader sees no form and no paste", () => {
    const out = html(PrepTasks, { ctx: ctx({ ...EMPTY_ROTA }, false) });
    expect(out).toContain("עוד אין משימות.");
    expect(out).not.toContain("הדבקת רשימה");
    expect(out).not.toContain("<form");
  });
});

/** v24: one cohort of 20 all week (no staff), Monday's dinner cooked for 10 with an item, and a run «מוצ״ש». */
function food(): RotaData {
  return {
    ...EMPTY_ROTA,
    cohorts: [{ id: 1, edition_id: 1, letter: "א", name: "מכינה לדוגמה א", trainees: 20, diet_veg: 2, diet_gf: 1, diet_both: 0, contact_name: null, sort: 1, staff: 0 }],
    presence: [0, 1, 2, 3, 4].flatMap((day) => [0, 1, 2].map((shift) => ({ cohort_id: 1, day, shift }))) as RotaData["presence"],
    meals: [{ id: 1, edition_id: 1, day: 1, start_min: 1140, kind: null, base_n: 10, catering_sent_at: null }],
    mealItems: [{ id: 1, edition_id: 1, day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 3, unit: "ק״ג", diet: null, sort: 1 }],
    shopRuns: [{ id: 5, edition_id: 1, name: "מוצ״ש", day: -1, time_min: 1260 }],
    shopExtras: [{ id: 9, edition_id: 1, run_id: 5, kind: "line", name: "שורה לדוגמה", qty: "2", unit: null, line_key: null, bought: true, sort: 1 }],
  };
}

describe("«אוכל וקניות» (v24)", () => {
  it("the caterer's lunches with the message and «סימון נשלח»; a run's computed list multiplied out, its own line; every meal a fold by day", () => {
    const out = html(FoodPage, { ctx: ctx(food()) });
    // the caterer's: every day's lunch («הצעה»), its message
    expect(out.match(/data-catering="\d:795"/g)).toEqual(["0:795", "1:795", "2:795", "3:795", "4:795"].map((k) => `data-catering="${k}"`));
    expect(out).toContain("ארוחת צהריים, יום שני 15.2: 20 סועדים — צמחוני/טבעוני 2 · ללא גלוטן 1 · גם וגם 0 · רגיל 17");
    expect(out).toContain("סימון נשלח");
    // the run: 3 × 20 / 10 = 6 ק״ג; its own line bought
    expect(out).toContain('data-food-run="5"');
    expect(out).toMatch(/data-shop-line="פריט לדוגמה\|ק&quot;ג" data-qty="6"/);
    expect(out).toContain("נקנו 1 מתוך 2");
    expect(out).toContain('data-shop-own="9"');
    expect(out).toContain('href="/print/rota?view=shop&amp;run=5"');
    // the meals: a fold each, by day; a lunch is the caterer's («הצעה»), the rest cooked
    expect(out).toContain('data-food-meal="1:1140" data-kind="cook"');
    expect(out).toContain('data-food-meal="1:795" data-kind="catering"');
    expect(out).toContain("קייטרינג (הצעה)");
    // «+ פריט»: its three fields, side by side, and no instruction to press a key
    for (const label of ["פריט", "כמות", "יחידה", "למי"]) expect(out).toContain(`>${label}</label>`);
    expect(out).not.toMatch(/(?<![א-ת])טאב(?![א-ת])/);
  });

  it("a reader sees the numbers and the lists — no form, no paste, no «סימון נשלח»", () => {
    const out = html(FoodPage, { ctx: ctx(food(), false) });
    expect(out).not.toContain("<form");
    expect(out).not.toContain("הדבקת רשימה");
    expect(out).not.toContain("סימון נשלח");
    expect(out).toContain("העתקה להודעה");
  });

  it("the review: a diet's item is its own line on the run, its diet beside the name (and in «נקנה»'s name)", () => {
    const d = food();
    d.mealItems = [...d.mealItems, { id: 2, edition_id: 1, day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 5, unit: "ק״ג", diet: "gf", sort: 2 }];
    const out = html(FoodPage, { ctx: ctx(d) });
    // everyone's 3 × 20 / 10 = 6, as before; the gluten-free 5 × 1 / 10 = 0.5 — never 6.5 on one line
    expect(out).toMatch(/data-shop-line="פריט לדוגמה\|ק&quot;ג" data-qty="6"/);
    expect(out).toMatch(/data-shop-line="פריט לדוגמה\|ק&quot;ג\|gf" data-qty="0.5"/);
    expect(out).toContain("<strong class=\"font-bold\">פריט לדוגמה (ללא גלוטן)</strong>");
    expect(out).toContain('aria-label="נקנה: פריט לדוגמה (ללא גלוטן)"');
    expect(out).toContain('aria-label="נקנה: פריט לדוגמה"');
    expect(out).toContain("נקנו 1 מתוך 3");
  });

  it("no meal rows in the grid: says so", () => {
    const c = ctx(food());
    c.week = { ...c.week, rows: c.week.rows.filter((r) => !/ארוח/.test(r.label)) };
    expect(html(FoodPage, { ctx: c })).toContain("בלו״ז אין שורות ארוחה");
  });

  it("the review: the form and the paste never read «1,500» as 1.5 — the quantity is refused, said in the row's words", () => {
    expect(pastedProblem({ name: "קמח", qty: "1,500", unit: "גרם", diet: "" })).toBe("הכמות: בלי פסיק של אלפים — 1500, או 1.5 לאחד וחצי");
    expect(pastedProblem({ name: "קמח", qty: "1,5", unit: "ק״ג", diet: "" })).toBeNull();
    // «+ פריט»: what the form sends — the cleaner refuses it (bad_value), nothing written
    const sent = asItem({ name: "קמח", qty: "1,500", unit: "גרם" }, "");
    expect(Number.isNaN(sent.qty)).toBe(true);
    expect(refusalOf(() => cleanMealItem(sent))).toBe("bad_value");
    expect(asItem({ name: "קמח", qty: "1,5", unit: "ק״ג" }, "gf")).toEqual({ name: "קמח", qty: 1.5, unit: "ק״ג", diet: "gf" });
  });

  it("the review: a number left in a pasted item's name is a soft warning — the row can still be added", () => {
    // «קולה 6 בקבוקים של 1.5 ליטר»: the reading takes the last number — the name keeps the first, and says so
    const [row] = parseMenuPaste("קולה לדוגמה 6 בקבוקים של 1.5 ליטר");
    expect(row).toEqual({ name: "קולה לדוגמה 6 בקבוקים של", qty: "1.5", unit: "ליטר", diet: "" });
    expect(pastedWarning(row)).toBe("בשם יש מספר — לבדוק את הכמות");
    expect(pastedProblem(row)).toBeNull();
    expect(pastedWarning({ name: "עגבניות לדוגמה" })).toBeNull();
  });

  it("a pasted row's problem, in its own words — the item, then the quantity, then the unit", () => {
    expect(pastedProblem({ name: "עגבניות", qty: "6", unit: "ק״ג", diet: "" })).toBeNull();
    expect(pastedProblem({ name: " ", qty: "6", unit: "", diet: "" })).toBe("חסר שם הפריט");
    expect(pastedProblem({ name: "פריט 000-000-0055", qty: "6", unit: "", diet: "" })).toBe("בלי טלפונים ומיילים");
    expect(pastedProblem({ name: "פריט", qty: "", unit: "", diet: "" })).toBe("חסרה כמות");
    expect(pastedProblem({ name: "פריט", qty: "1.234", unit: "", diet: "" })).toBe("הכמות: מספר גדול מ-0, עד שתי ספרות אחרי הנקודה");
    expect(pastedProblem({ name: "פריט", qty: "1,5", unit: "א".repeat(21), diet: "" })).toBe("היחידה ארוכה מדי (עד 20 תווים)");
  });
});
