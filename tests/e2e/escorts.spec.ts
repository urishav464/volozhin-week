// The escorts' page (/escorts, the logistics areas PR A) in a real browser — demo build, every width: the trainees'
// list with each name's load and its pasted column (the preview says what is new), the suggestion «הצעה» as a table
// «שיעור → מלווה» and «אישור» (set_escort lesson by lesson; nothing left to suggest after), one lesson's escort changed
// by hand — a clashing choice said before it is saved —, and the lesson page's «מלווה» step reading it, with its link
// back here; a lesson with none says so. Who writes (schema v21): the instructor everything; a trainee (content) the
// escorts and the list's names but never a delete; logistics the escorts and the list, its deletes too («הצעה») — but
// never a memorial time's liaison or a מכריכה לכריכה leader (the permissions review: said in place of «מחיקה»).
// Synthetic names only («חניך/ה לדוגמה», «מלווה לדוגמה»).
import { expect, type Page, test } from "@playwright/test";
import { demoWeek } from "../../src/data/demoWeek";
import { noSidewaysScroll } from "./helpers";

const demoUrl = () => process.env.E2E_DEMO_URL!;

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
/** The demo's lessons by place (src/data/demoWeek.ts). */
const lessonAt = (day: number, start: number) => demoWeek().lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson")!.id;
/** «שיבוץ לפי שיעור»: a lesson's row. */
const row = (page: Page, id: number) => page.locator(`[data-escort-lesson="${id}"]`);
const step = (page: Page, key: string) => page.locator(`[data-page-step="${key}"]`);

test.describe("demo build — the instructor", () => {
  test("paste names, see the suggestion, approve it, change one lesson by hand; the lesson page reads the escort, with the link", async ({ page }, info) => {
    const wide = info.project.name === "desktop";
    await page.goto(`${demoUrl()}/escorts`);
    await expect(page.getByRole("heading", { name: "מלווים", level: 2 })).toBeVisible();

    // «החניכים»: each name with how many lessons they escort (a memorial time's liaison counted)
    const list = page.getByRole(wide ? "table" : "list", { name: "רשימת החניכים" });
    const load = (name: string) => list.locator("tr, li").filter({ hasText: name }).locator("[data-escort-load]");
    await expect(load("מלווה לדוגמה ב׳")).toHaveText("2 שיעורים");
    await expect(load("מלווה לדוגמה ד׳")).toHaveText("2 שיעורים");
    await expect(load("מלווה לדוגמה ה׳")).toHaveText("עוד לא מלווה");

    // a pasted column: the preview says what is new before anything is saved
    await page.getByText("+ הדבקת שמות").click();
    await page.getByLabel("הדבקת שמות").fill("חניך/ה לדוגמה 01\nחניך/ה לדוגמה 02\nמלווה לדוגמה א׳");
    const preview = page.getByRole("list", { name: "תצוגה מקדימה" });
    await expect(preview.getByRole("listitem")).toHaveCount(3);
    await expect(preview.getByRole("listitem").filter({ hasText: "מלווה לדוגמה א׳" })).toContainText("כבר ברשימה");
    await page.getByRole("button", { name: "הוספת 2 שמות" }).click();
    await expect(toast(page, "נוספו 2 שמות לרשימה")).toBeVisible();
    await expect(page.getByText("8 חניכים")).toBeVisible();
    await expect(load("חניך/ה לדוגמה 01")).toHaveText("עוד לא מלווה");
    await noSidewaysScroll(page);

    // «הצעה»: every closed lesson still waiting, the fewest escorts first — the new names before anyone
    const suggestion = page.getByRole("region", { name: "הצעת שיבוץ" });
    await expect(suggestion).toContainText("לא נלקחים בחשבון: מגדר, מעבירי מכריכה לכריכה, ומי שמטפל/ת בשיעור");
    await expect(suggestion.getByRole("status")).toHaveText("12 שיעורים מחכים למלווה");
    const table = suggestion.getByRole("table", { name: "ההצעה" });
    await expect(table.locator("[data-suggested-lesson]")).toHaveCount(12);
    const sunday = table.locator(`[data-suggested-lesson="${lessonAt(0, 870)}"]`);
    await expect(sunday).toContainText("מרצה 07");
    await expect(sunday.getByRole("cell")).toHaveText("חניך/ה לדוגמה 01");
    // 14:30 and 15:30 the next day, back to back: never one trainee's
    await expect(table.locator(`[data-suggested-lesson="${lessonAt(1, 870)}"]`).getByRole("cell")).toHaveText("מלווה לדוגמה ו׳");
    await expect(table.locator(`[data-suggested-lesson="${lessonAt(1, 930)}"]`).getByRole("cell")).toHaveText("חניך/ה לדוגמה 01");
    await noSidewaysScroll(page);

    await suggestion.getByRole("button", { name: "אישור ההצעה" }).click();
    await expect(toast(page, "נשמרו 12 שיבוצים")).toBeVisible();
    await expect(suggestion.locator("[data-suggestion-empty]")).toHaveText("אין שיעור סגור שמחכה למלווה.");
    await expect(load("חניך/ה לדוגמה 01")).toHaveText("3 שיעורים");
    await expect(row(page, lessonAt(0, 870)).getByLabel("מלווה", { exact: true })).toHaveValue("7"); // the first pasted name's id in the demo

    // by hand: a clashing choice is said before it is saved (Sunday 10:00 right after א׳'s 08:30)…
    const ten = row(page, lessonAt(0, 600));
    await ten.getByLabel("מלווה", { exact: true }).selectOption({ label: "מלווה לדוגמה א׳ · 2 שיעורים" });
    await expect(ten.getByRole("list", { name: "שיעורים קרובים של המלווה" })).toContainText("צמוד, בלי הפסקה (הצעה: לפחות 30 דקות)");
    // …and Thursday's lesson changes hands, with a note
    const thursday = row(page, lessonAt(4, 1050));
    await expect(thursday.getByLabel("מלווה", { exact: true })).toHaveValue("8");
    await thursday.getByLabel("מלווה", { exact: true }).selectOption({ label: "מלווה לדוגמה ב׳ · 2 שיעורים" });
    await thursday.getByLabel("הערה למלווה (לא חובה)").fill("נתון לדוגמה: להגיע רבע שעה לפני");
    await thursday.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, "המלווה נשמר/ה")).toBeVisible();
    await expect(thursday.getByRole("button", { name: "שמירה", exact: true })).toHaveAttribute("aria-disabled", "true"); // nothing left to save
    await expect(load("מלווה לדוגמה ב׳")).toHaveText("3 שיעורים");
    await noSidewaysScroll(page);

    // the lesson page reads it — no form — and links back here
    await thursday.getByRole("link", { name: /^לדף השיעור/ }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonAt(4, 1050)}\\?step=escort$`));
    const escort = step(page, "escort");
    await expect(escort).toHaveAttribute("data-state", "done");
    await expect(escort.locator("[data-escort-name]")).toHaveText("מלווה לדוגמה ב׳");
    await expect(escort).toContainText("נתון לדוגמה: להגיע רבע שעה לפני");
    await expect(escort.getByRole("form")).toHaveCount(0);
    await expect(escort.getByRole("combobox")).toHaveCount(0);
    await noSidewaysScroll(page);
    await escort.getByRole("link", { name: "לשיבוץ המלווים ‹" }).click();
    await expect(page).toHaveURL(/\/escorts$/);

    // a lesson the speaker introduces, with no escort: the step says none was assigned
    await row(page, lessonAt(0, 1470)).getByRole("link", { name: /^לדף השיעור/ }).click();
    await expect(step(page, "escort").locator("[data-no-escort]")).toHaveText("עוד לא שובץ/ה מלווה.");
    await expect(step(page, "escort").getByRole("link", { name: "לשיבוץ המלווים ‹" })).toBeVisible();
  });
});

test.describe("demo build — who writes (v21)", () => {
  /** «החניכים»: the list itself — a table on a wide screen, rows stacked on a phone; a row's form opens in place. */
  const names = (page: Page, wide: boolean) => page.getByRole(wide ? "table" : "list", { name: "רשימת החניכים" });

  test("a trainee assigns escorts, approves the suggestion, adds and renames a name — but never deletes one", async ({ page }, info) => {
    const wide = info.project.name === "desktop";
    await page.goto(`${demoUrl()}/escorts?as=trainee`);
    await expect(page.getByRole("region", { name: "הצעת שיבוץ" }).getByRole("button", { name: "אישור ההצעה" })).toBeVisible();
    await expect(row(page, lessonAt(0, 510)).getByLabel("מלווה", { exact: true })).toHaveValue("1");
    await expect(page.getByText("+ הדבקת שמות")).toBeVisible();
    await expect(page.getByRole("button", { name: /^מחיקת / })).toHaveCount(0);
    // «עריכה» opens the name and the gender — and no «מחיקה», not even inside it (on a phone it lives there)
    await names(page, wide).getByRole("button", { name: "עריכת מלווה לדוגמה ה׳" }).click();
    await page.getByLabel("שם", { exact: true }).fill("מלווה לדוגמה ה׳ (שם שתוקן)");
    await expect(page.getByRole("button", { name: /^מחיקת / })).toHaveCount(0);
    await names(page, wide).getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, /^נשמר(?!ו)/)).toBeVisible(); // not the demo's banner («…שום דבר לא נשמר»)
    await expect(names(page, wide)).toContainText("מלווה לדוגמה ה׳ (שם שתוקן)");
    await noSidewaysScroll(page);
  });

  test("logistics write: an escort by hand, the suggestion approved, names pasted, one renamed and one deleted", async ({ page }, info) => {
    const wide = info.project.name === "desktop";
    await page.goto(`${demoUrl()}/escorts?as=logistics`);
    await expect(page.getByText("המחזור בארכיון")).toHaveCount(0);

    // by hand: Thursday's lesson changes hands, with a note
    const thursday = row(page, lessonAt(4, 1050));
    await thursday.getByLabel("מלווה", { exact: true }).selectOption({ label: "מלווה לדוגמה ב׳ · 2 שיעורים" });
    await thursday.getByLabel("הערה למלווה (לא חובה)").fill("נתון לדוגמה: להגיע רבע שעה לפני");
    await thursday.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, "המלווה נשמר/ה")).toBeVisible();
    await expect(thursday.getByRole("button", { name: "שמירה", exact: true })).toHaveAttribute("aria-disabled", "true");

    // «הצעה»: approved by logistics too
    const suggestion = page.getByRole("region", { name: "הצעת שיבוץ" });
    await suggestion.getByRole("button", { name: "אישור ההצעה" }).click();
    await expect(toast(page, /^(נשמרו \d+ שיבוצים|נשמר שיבוץ אחד)/)).toBeVisible();

    // a memorial time's liaison (ד׳, Sunday's) and a מכריכה לכריכה leader (ה׳): the instructor's alone to delete — said,
    // never offered (the permissions review: the database refuses logistics both)
    for (const [who, why] of [["מלווה לדוגמה ד׳", "מלווה של זמן זיכרון"], ["מלווה לדוגמה ה׳", "מעביר/ה במכריכה לכריכה"]] as const) {
      if (!wide) await names(page, wide).getByRole("button", { name: `עריכת ${who}` }).click();
      await names(page, wide).getByRole("button", { name: `מחיקת ${who}` }).click();
      const blocked = names(page, wide).locator("[data-roster-delete-blocked]");
      await expect(blocked).toContainText(`את ${who} מוחק/ת רק המדריך/ה: ${why}.`);
      await expect(names(page, wide).getByRole("button", { name: "מחיקה", exact: true })).toHaveCount(0);
      await blocked.getByRole("button", { name: "חזרה" }).click();
      await expect(blocked).toHaveCount(0);
    }

    // the list: pasted, renamed, deleted
    await page.getByText("+ הדבקת שמות").click();
    await page.getByLabel("הדבקת שמות").fill("חניך/ה לדוגמה 01\nחניך/ה לדוגמה 02");
    await page.getByRole("button", { name: "הוספת 2 שמות" }).click();
    await expect(toast(page, "נוספו 2 שמות לרשימה")).toBeVisible();
    await names(page, wide).getByRole("button", { name: "עריכת חניך/ה לדוגמה 01" }).click();
    await page.getByLabel("שם", { exact: true }).fill("חניך/ה לדוגמה 03");
    await names(page, wide).getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, /^נשמר(?!ו)/)).toBeVisible();
    // on a phone «מחיקה» is inside «עריכה»
    if (!wide) await names(page, wide).getByRole("button", { name: "עריכת חניך/ה לדוגמה 02" }).click();
    await names(page, wide).getByRole("button", { name: "מחיקת חניך/ה לדוגמה 02" }).click();
    await names(page, wide).getByRole("group", { name: "אישור" }).getByRole("button", { name: "מחיקה", exact: true }).click();
    await expect(toast(page, "חניך/ה לדוגמה 02 הוסר/ה מהרשימה")).toBeVisible();
    await expect(names(page, wide)).toContainText("חניך/ה לדוגמה 03");
    await expect(names(page, wide)).not.toContainText("חניך/ה לדוגמה 02");
    await noSidewaysScroll(page);
  });
});
