// «לוגיסטיקה ← בית» — the reset, phase 4; the logistics areas — in a real browser. Demo build `?as=logistics` (the demo
// edition made real, its week three weeks ahead — demoLogisticsStart —, a cohort that can drive and (v20) «ד», which helps
// in no duty and so has no groups, v24 a shopping run «מוצ״ש» with two lines of its own), every width: `/` lands on the home; how far the week is, then the
// five areas' cards, always all there, every page of each its link — each lands on its page —, its tasks under it, one
// line and a state each; the strip «בית» first and the five areas, each area's pages below it (none for «צוות»),
// «הסעות» at /logistics/speakers/transports; the old flat strip's addresses land on their pages, an unknown one, `/`,
// /myday, /after and /day/2 go home, /approvals to «מרצים ← בקשות» with «אישורים» lit; «השבוע» reads the week with
// «לבית»; the board lists the cohorts whose staff can drive, those on campus that day first; a page's change shows on the
// home when it is opened again (v24: a run's line bought on «אוכל וקניות»). Mock build: opening the home reads load_rota, load_kk and get_transports_for ONCE each
// and writes nothing; a failed load_kk turns «ההרשמה» and «ספרים» alone «לא נטען» (the other tasks as they were) and
// «לנסות שוב» asks for it alone; a member the transports read answers nothing (a practice week) asks for no transports and
// reads «לא זמין במחזור הזה». v22: a logistics trainee, who decides no request now, and «צוות לוגיסטיקה», who do, open the
// same home — the same three reads, the same tasks (reading the transports is not deciding them). Every page's link and «לבית» are 44px targets both ways; the focus never falls to the page — «לנסות
// שוב» (the home stays while it asks) and «ביטול הסימון» on the reader. Synthetic data only («לדוגמה»).
import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import type { LessonTransport } from "../../src/data/commands";
import { demoLogisticsStart, demoWeek } from "../../src/data/demoWeek";
import type { KkData } from "../../src/data/kk";
import type { RotaData } from "../../src/data/rota";
import { daysToWeek } from "../../src/domain/israelTime";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { weekLine } from "../../src/screens/logistics/tasks";
import { expectSections, INLINE_SECTIONS, LOGISTICS_SECTIONS, noSidewaysScroll } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;

const nav = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "אזורי המערכת" });
const strip = (page: Page) => page.getByRole("navigation", { name: "לוגיסטיקה" });
const home = (page: Page) => page.locator("[data-logistics-home]");
const task = (page: Page, key: string) => page.locator(`[data-task="${key}"]`);
/** A page's row on the home: its link, its tasks. */
const homePage = (page: Page, key: string) => page.locator(`[data-home-page="${key}"]`);
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
/** What holds the focus: a control's accessible words, a marked region's hook, or «BODY» when it fell to the page. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || !a.isConnected) return "BODY";
    if (a.hasAttribute("data-logistics-home")) return "[data-logistics-home]";
    return (a.getAttribute("aria-label") ?? a.textContent ?? a.tagName).trim();
  });

/** The five areas, their pages in order, each page's tasks: what the home always shows. */
const AREAS: [string, string, [string, string[]][]][] = [
  ["speakers", "מרצים", [["speakers/requests", ["requests"]], ["speakers/transports", ["drivers"]], ["speakers/payments", ["payments"]]]],
  ["rota", "מכינות ותורנויות", [["rota/cohorts", ["presence"]], ["rota/groups", []], ["rota/duties", []], ["rota/board", ["assign"]], ["rota/prep", ["prep"]], ["rota/food", ["shopping", "catering"]]]],
  ["staff", "צוות", [["staff/shifts", []]]],
  ["trainees", "חניכים", [["trainees/escorts", ["escorts"]], ["trainees/kk", ["signups", "books"]]]],
  ["prints", "הדפסות", [["prints/day", ["prints"]], ["prints/reader", ["reader"]]]],
];

/**
 * Each page's name (the link), its address, and what that page shows once it is there (null: the page is another
 * builder's — the address and its pill say it landed).
 */
const LANDS: Record<string, [string, string, ((page: Page) => Locator) | null]> = {
  "speakers/requests": ["בקשות", "/logistics/speakers/requests", (page) => page.getByRole("region", { name: "בקשות תשלום" })],
  "speakers/transports": ["הסעות", "/logistics/speakers/transports", (page) => page.locator("[data-board-counts]")],
  "speakers/payments": ["תשלומים", "/logistics/speakers/payments", (page) => page.locator("[data-payment-row]").first()],
  "rota/cohorts": ["מכינות", "/logistics/rota/cohorts", (page) => page.getByRole("region", { name: "המכינות" })],
  "rota/groups": ["קבוצות", "/logistics/rota/groups", (page) => page.getByRole("region", { name: "הקבוצות" })],
  "rota/duties": ["תורנויות", "/logistics/rota/duties", (page) => page.getByRole("region", { name: "התורנויות" })],
  "rota/board": ["לוח השיבוץ", "/logistics/rota/board", (page) => page.getByRole("button", { name: "הצעה הוגנת" })],
  "rota/prep": ["מוצ״ש", "/logistics/rota/prep", (page) => page.locator('[data-prep-list="task"]')],
  "rota/food": ["אוכל וקניות", "/logistics/rota/food", (page) => page.locator("[data-food-runs]")], // v24
  "staff/shifts": ["משמרות הצוות", "/logistics/staff", (page) => page.locator("[data-staff-schedule]")],
  "trainees/escorts": ["מלווים", "/logistics/trainees/escorts", null],
  "trainees/kk": ["מכריכה לכריכה", "/logistics/trainees/kk", null],
  "prints/day": ["הדפסות", "/logistics/prints/day", (page) => page.getByRole("region", { name: "להדפיס מראש" })],
  "prints/reader": ["מקראה", "/logistics/prints/reader", (page) => page.locator("[data-reader-sent]")],
};

/** Every task's state and line, by key. */
async function states(page: Page): Promise<Record<string, [string, string]>> {
  const rows = await page.locator("[data-task]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-task")!, e.getAttribute("data-state")!, e.querySelector("p")?.textContent ?? ""] as const));
  return Object.fromEntries(rows.map(([k, s, l]) => [k, [s, l]]));
}

async function homeShape(page: Page) {
  await expect(page.locator("[data-home-area]")).toHaveCount(5);
  expect(await page.locator("[data-home-area]").evaluateAll((els) => els.map((e) => e.getAttribute("data-home-area")))).toEqual(AREAS.map(([k]) => k));
  for (const [key, title, pages] of AREAS) {
    const a = page.locator(`[data-home-area="${key}"]`);
    await expect(a.getByRole("heading", { level: 3 })).toHaveText(title);
    expect(await a.locator("[data-home-page]").evaluateAll((els) => els.map((e) => e.getAttribute("data-home-page")))).toEqual(pages.map(([p]) => p));
    for (const [p, tasks] of pages) {
      await expect(homePage(page, p).getByRole("link")).toHaveText(LANDS[p][0]);
      expect(await homePage(page, p).locator("[data-task]").evaluateAll((els) => els.map((e) => e.getAttribute("data-task")))).toEqual(tasks);
    }
  }
  // the week's line once, above the cards
  await expect(page.locator("[data-week-line]")).toHaveCount(1);
}

test.describe("demo build — `?as=logistics`", () => {
  test("`/` is the home: the week's distance, five areas always, every task's state — and each page's link lands on its page", async ({ page }) => {
    await page.goto(`${demoUrl()}/?as=logistics`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics$`));
    await expect(home(page)).toBeVisible();
    await expectSections(page, LOGISTICS_SECTIONS, INLINE_SECTIONS); // the logistics areas: six; below 1024px the row's four and «עוד»
    await expect(nav(page).getByRole("link", { name: "בית", exact: true })).toHaveAttribute("aria-current", "page");
    await homeShape(page);
    // the demo's week opens on the first Sunday three weeks or more ahead (that mode only): «בעוד N ימים»
    const now = new Date().toISOString();
    const days = daysToWeek(demoLogisticsStart(now), now)!;
    expect(days).toBeGreaterThanOrEqual(21);
    await expect(page.locator("[data-week-line]")).toHaveText(weekLine(days));
    await expect(page.locator("[data-week-line]")).toHaveText(`בעוד ${days} ימים`);
    // the demo's state, task by task — the pages' own rules (nothing here is decided by the home)
    expect(await states(page)).toEqual({
      // v20 (plan §א, §ג): the trainees typed are counted (48 + 47 + 40 + «ד»'s 30); «ד» helps in no duty
      presence: ["done", "4 מכינות · 165 חניכים · עוזרות בתורנויות: 3 · יכולות להסיע: 1"],
      assign: ["open", "חסרות קבוצות ב-14 משמרות"], // no assignment yet; v20 (plan §ה): no «אחראי/ת משמרת», so no shift is short of one
      requests: ["open", "בקשת תשלום אחת ממתינה"], // v25: payments only
      books: ["open", "3 ספרים עוד לא הוזמנו · ההרשמה עדיין פתוחה"],
      prints: ["open", "שיעור אחד עוד בלי קבצים"],
      drivers: ["open", "2 הסעות עוד לא סודרו"], // v25: Monday's and Wednesday's, asked — no approval before them
      payments: ["open", "תשלום אחד עוד לא שולם"],
      reader: ["open", "עוד לא נשלחה לדפוס"],
      prep: ["open", "0/4 משימות בוצעו"],
      // v24: the run «מוצ״ש» — Monday's dinner's three demo items, computed, and its two lines; the caterer's lunches, three weeks ahead
      shopping: ["open", "יציאות קניות: 1 · נקנו 0 מתוך 5"],
      catering: ["empty", "5 ארוחות בקייטרינג · שולחים את המספרים בכל יום"],
      // the logistics areas: the closed lessons with no escort yet (escortable), and the sign-ups of the roster without its leaders (kkStatus)
      escorts: ["open", "12 שיעורים בלי מלווה"], // the demo's self-introduced lesson needs none
      signups: ["open", "נרשמו 3 מתוך 4"],
    });
    // each chip says its state in words, after the link's name; a page of two tasks says whose each line is
    await expect(task(page, "presence")).toContainText("הושלם");
    await expect(task(page, "reader")).toContainText("לטיפול");
    await expect(task(page, "signups")).toContainText("ההרשמה:");
    await expect(task(page, "books")).toContainText("ספרים:");
    await expect(task(page, "presence")).not.toContainText("נוכחות המכינות");
    // every page's link is a target of 44px or more each way — the short ones («הסעות», «מכינות», «מוצ״ש») too
    for (const l of await page.locator("[data-home-page] > a").all()) {
      const box = (await l.boundingBox())!;
      expect(box.height, await l.textContent() ?? "").toBeGreaterThanOrEqual(44);
      expect(box.width, await l.textContent() ?? "").toBeGreaterThanOrEqual(44);
    }
    await noSidewaysScroll(page);

    // every page's name is the way to it — its own pill lit there; «בית» in the header brings the home back
    for (const [area, , pages] of AREAS) {
      for (const [key] of pages) {
        const [label, to, landed] = LANDS[key];
        const link = homePage(page, key).getByRole("link", { name: label, exact: true });
        await expect(link).toHaveAttribute("href", to);
        await link.click();
        await expect(page).toHaveURL(new RegExp(`${demoUrl()}${to.replace(/\//g, "\\/")}$`));
        await expect(strip(page).locator(`[data-logistics-area="${area}"]`)).toHaveAttribute("aria-current", pages.length === 1 ? "page" : "true");
        if (pages.length > 1) await expect(page.locator(`[data-logistics-page="${key}"]`)).toHaveAttribute("aria-current", "page");
        if (landed) await expect(landed(page)).toBeVisible();
        await nav(page).getByRole("link", { name: "בית", exact: true }).click();
        await expect(home(page)).toBeVisible();
      }
    }
  });

  test("the strips: «בית» and the five areas, an area's pages below it; «הסעות» the board with the cohorts whose staff can drive — on campus that day first; old addresses land on their pages, an unknown one, `/`, /myday, /after and /day/2 go home; «השבוע» has «לבית»", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics?as=logistics`);
    await expect(strip(page).getByRole("link")).toHaveText(["בית", "מרצים", "מכינות ותורנויות", "צוות", "חניכים", "הדפסות"]);
    await expect(strip(page).locator("[aria-current]")).toHaveCount(1);
    await expect(strip(page).getByRole("link", { name: "בית" })).toHaveAttribute("aria-current", "page");
    for (const h of await strip(page).getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    // the home has no pages' strip
    await expect(page.locator("[data-logistics-page]")).toHaveCount(0);

    // an area opens on its first page, its pages below it, the page lit; «צוות» is one page — no second strip
    await strip(page).getByRole("link", { name: "מכינות ותורנויות" }).click();
    await expect(page).toHaveURL(/\/logistics\/rota\/cohorts$/);
    const pages = page.getByRole("navigation", { name: "מכינות ותורנויות" });
    await expect(pages.getByRole("link")).toHaveText(["מכינות", "קבוצות", "תורנויות", "לוח השיבוץ", "מוצ״ש", "אוכל וקניות"]);
    await expect(pages.locator("[aria-current]")).toHaveCount(1);
    await expect(pages.getByRole("link", { name: "מכינות" })).toHaveAttribute("aria-current", "page");
    await expect(strip(page).getByRole("link", { name: "מכינות ותורנויות" })).toHaveAttribute("aria-current", "true");
    for (const h of await pages.getByRole("link").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole("link", { name: "דפים להדפסה" })).toHaveAttribute("href", "/print/rota");
    // each page holds its own parts only
    await expect(page.getByRole("region", { name: "הקבוצות" })).toHaveCount(0);
    await expect(page.getByRole("region", { name: "התורנויות" })).toHaveCount(0);
    await strip(page).getByRole("link", { name: "צוות" }).click();
    await expect(page).toHaveURL(/\/logistics\/staff$/);
    await expect(strip(page).getByRole("link", { name: "צוות" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("[data-logistics-page]")).toHaveCount(0);
    await expect(page.locator("[data-staff-schedule]")).toBeVisible();
    await strip(page).getByRole("link", { name: "מכינות ותורנויות" }).click();

    // a cohort's staff that can drive, and its day away from campus: «א» can drive too, and is not on campus on Sunday
    const cohorts = page.getByRole("region", { name: "המכינות" });
    await expect(cohorts.locator('[data-rota-cohort="ב"]')).toHaveAttribute("data-can-drive", "y");
    // v20 (plan §ג): a cohort helps when it has a duty ticked — «נ» in «בית מדרש» alone; «ד» in none
    await expect(cohorts.locator('[data-rota-cohort="נ"]')).toHaveAttribute("data-helps-rota", "y");
    await expect(cohorts.locator('[data-rota-cohort="נ"] [data-cohort-duties]')).toHaveText("עוזרת ב: בית מדרש");
    await expect(cohorts.locator('[data-rota-cohort="ד"]')).toHaveAttribute("data-helps-rota", "-");
    await expect(cohorts.locator('[data-rota-cohort="ד"]')).toContainText("לא עוזרת בתורנויות");
    await cohorts.getByRole("button", { name: "עריכה: מכינה לדוגמה א" }).click();
    const form = cohorts.getByRole("form", { name: "עריכת המכינה: מכינה לדוגמה א" });
    await form.getByRole("checkbox", { name: "הצוות שלה יכול להסיע" }).check();
    // saved by the keyboard: the form leaves, and «עריכה» of the line it stood for takes the focus back
    await form.getByRole("button", { name: "שמירה" }).focus();
    await page.keyboard.press("Enter");
    await expect(toast(page, "המכינה נשמרה")).toBeVisible();
    await expect(cohorts.locator('[data-rota-cohort="א"]')).toHaveAttribute("data-can-drive", "y");
    await expect(cohorts.getByRole("button", { name: "עריכה: מכינה לדוגמה א" })).toBeFocused();
    const sunday = page.getByRole("region", { name: "מתי בקמפוס" }).getByRole("button", { name: "כל היום: ראשון · מכינה לדוגמה א" });
    await expect(sunday).toHaveAttribute("aria-pressed", "true");
    await sunday.click();
    await expect(sunday).toHaveAttribute("aria-pressed", "false");

    // the board: Sunday — «ב» on campus first, then «א» (first by its order, but away that day); Monday both, by order
    await strip(page).getByRole("link", { name: "מרצים" }).click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/requests$/);
    await page.getByRole("navigation", { name: "מרצים" }).getByRole("link", { name: "הסעות" }).click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/transports$/);
    await expect(page.getByRole("navigation", { name: "מרצים" }).getByRole("link", { name: "הסעות" })).toHaveAttribute("aria-current", "page");
    await expect(strip(page).getByRole("link", { name: "מרצים" })).toHaveAttribute("aria-current", "true");
    await expect(strip(page).locator("[aria-current]")).toHaveCount(1);
    await expect(page.getByRole("button", { name: "יום ראשון: הסעה אחת" })).toHaveAttribute("aria-pressed", "true");
    const drive = page.locator("[data-drive-cohorts]");
    await expect(drive.getByRole("heading")).toHaveText("מכינות שהצוות שלהן יכול להסיע");
    const rows = drive.locator("[data-drive-cohort]");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("מכינה לדוגמה ב");
    await expect(rows.nth(0)).toHaveAttribute("data-present", "y");
    await expect(rows.nth(0)).toContainText("בקמפוס ביום הזה");
    await expect(rows.nth(1)).toContainText("מכינה לדוגמה א");
    await expect(rows.nth(1)).toHaveAttribute("data-present", "-");
    await expect(rows.nth(1)).toContainText("לא בקמפוס ביום הזה");
    await expect(drive).not.toContainText("מכינה לדוגמה נ"); // its staff does not drive
    await expect(drive).not.toContainText("מכינה לדוגמה ד");
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "יום שני: הסעה אחת" }).click();
    await expect(rows.nth(0)).toContainText("מכינה לדוגמה א");
    await expect(rows.nth(1)).toContainText("מכינה לדוגמה ב");
    expect(await rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-present")))).toEqual(["y", "y"]);

    // the home's first task says so: two cohorts can drive now
    await strip(page).getByRole("link", { name: "בית" }).click();
    await expect(task(page, "presence")).toContainText("4 מכינות · 165 חניכים · עוזרות בתורנויות: 3 · יכולות להסיע: 2");

    // «השבוע» reads the week, its way back «לבית»
    await nav(page).getByRole("link", { name: "השבוע" }).click();
    await expect(page).toHaveURL(/\/week$/);
    const back = page.getByRole("link", { name: "לבית" });
    const backBox = (await back.boundingBox())!;
    expect(backBox.width).toBeGreaterThanOrEqual(44); // a word that short is still a 44px target
    expect(backBox.height).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(/\/logistics$/);
    await expect(home(page)).toBeVisible();

    // addresses that are not logistics': home (each a fresh load — the persona stays with the tab)
    for (const path of ["/logistics/nothing", "/", "/myday", "/after", "/day/2", "/day", "/no-such-page"]) {
      await page.goto(`${demoUrl()}${path}`);
      await expect(page, path).toHaveURL(new RegExp(`${demoUrl()}/logistics$`));
      await expect(home(page)).toBeVisible();
    }
    // the old flat strip's addresses (and an area alone) land on their pages, a query kept
    for (const [from, to] of [
      ["/logistics/transports?day=1", "/logistics/speakers/transports?day=1"],
      ["/logistics/payments", "/logistics/speakers/payments"],
      ["/logistics/books", "/logistics/trainees/kk"],
      ["/logistics/prints", "/logistics/prints/day"],
      ["/logistics/rota", "/logistics/rota/board"],
      ["/logistics/rota/setup", "/logistics/rota/cohorts"],
      ["/logistics/rota/staff", "/logistics/staff"],
      ["/logistics/trainees", "/logistics/trainees/escorts"],
    ]) {
      await page.goto(`${demoUrl()}${from}`);
      await expect(page, from).toHaveURL(`${demoUrl()}${to}`);
    }
    await expect(page.getByRole("navigation", { name: "חניכים" }).getByRole("link", { name: "מלווים" })).toHaveAttribute("aria-current", "page");
    // «אישורים» is the requests' page: /approvals sends logistics there, and «אישורים» is lit — «בית» is not
    await page.goto(`${demoUrl()}/approvals`);
    await expect(page).toHaveURL(`${demoUrl()}/logistics/speakers/requests`);
    await expect(page.getByRole("region", { name: "בקשות תשלום" })).toBeVisible();
    await expect(nav(page).getByRole("link", { name: /^אישורים/, includeHidden: true })).toHaveAttribute("aria-current", "page");
    await expect(nav(page).getByRole("link", { name: "בית", exact: true })).not.toHaveAttribute("aria-current", "page");
    await noSidewaysScroll(page);
  });

  test("a page's change shows on the home opened again: a run's line bought (v24), the reader marked «נשלח לדפוס»", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics?as=logistics`);
    await expect(task(page, "shopping")).toHaveAttribute("data-state", "open");
    await homePage(page, "rota/food").getByRole("link", { name: "אוכל וקניות" }).click();
    const run = page.locator("[data-food-run]");
    await expect(run).toHaveCount(1);
    // v19's shopping list, now the run's own lines
    await expect(run.locator("[data-shop-own]")).toHaveCount(2);
    await expect(run.locator("[data-shop-own]").first()).toContainText("פריט לדוגמה 1 · 2 (לדוגמה)");
    await run.getByRole("checkbox", { name: "נקנה: פריט לדוגמה 1" }).check();
    await expect(run.locator("[data-run-count]")).toHaveText("נקנו 1 מתוך 5");
    await nav(page).getByRole("link", { name: "בית", exact: true }).click();
    await expect(task(page, "shopping")).toContainText("יציאות קניות: 1 · נקנו 1 מתוך 5");

    await homePage(page, "prints/reader").getByRole("link", { name: "מקראה" }).click();
    await expect(page).toHaveURL(/\/logistics\/prints\/reader$/);
    // inside «לוגיסטיקה»: no title of its own, no outputs' strip
    await expect(page.getByRole("heading", { level: 2 })).toHaveText("לוגיסטיקה");
    await expect(page.getByRole("navigation", { name: "תוצרים" })).toHaveCount(0);
    const sent = page.locator("[data-reader-sent]");
    await expect(sent).toHaveAttribute("data-sent", "-");
    await sent.getByRole("button", { name: "סימון שנשלחה לדפוס" }).click();
    await expect(toast(page, "סומן שהמקראה נשלחה לדפוס")).toBeVisible();
    await expect(sent).toHaveAttribute("data-sent", "y");
    await expect(sent).toContainText("סימן/ה: לוגיסטיקה (הדגמה).");
    // by the keyboard: «ביטול הסימון» leaves with the mark — the focus goes to the button that stays, never the page;
    // sending again keeps it there
    await sent.getByRole("button", { name: "ביטול הסימון" }).focus();
    await page.keyboard.press("Enter");
    await expect(toast(page, "הסימון בוטל")).toBeVisible();
    await expect(sent).toHaveAttribute("data-sent", "-");
    await expect(sent.getByRole("button", { name: "ביטול הסימון" })).toHaveCount(0);
    await expect(sent.getByRole("button", { name: "סימון שנשלחה לדפוס" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(sent).toHaveAttribute("data-sent", "y");
    await expect(sent.getByRole("button", { name: "שליחה מחדש" })).toBeFocused();
    await nav(page).getByRole("link", { name: "בית", exact: true }).click();
    await expect(task(page, "reader")).toHaveAttribute("data-state", "done");
    await expect(task(page, "reader").locator("p")).toHaveText(/^נשלחה לדפוס ב-\d{1,2}\.\d{1,2}\.\d{4}$/);
    await expect(task(page, "reader")).toContainText("הושלם");
    await noSidewaysScroll(page);
  });
});

// ------------------------------------------------------------------ mock build

/** The demo's week as edition 7 (real unless asked otherwise); two requests wait: Sunday 14:30's payment, Monday 08:30's. */
function weekOf(kind: "real" | "practice" = "real") {
  const week = demoWeek();
  week.edition.id = 7;
  week.edition.kind = kind;
  const at = (day: number, start: number) => week.lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson" && l.state === "closed")!;
  Object.assign(at(0, 870), { pay_amount: 150, approval: "pending" });
  return { week, at };
}

/**
 * A small rota: one cohort marked on campus, its trainees (v23: and its staff) typed, no duty yet — so (v20, plan §ב: a cohort that helps in
 * no duty has no groups) no group either.
 */
function rotaOf(): RotaData {
  return {
    cohorts: [
      {
        id: 1, edition_id: 7, letter: "א", name: "מכינה לדוגמה א", trainees: 8, diet_veg: 1, diet_gf: 0, diet_both: 0, contact_name: null, sort: 1, can_drive: true,
        staff: 2, staff_diet_veg: 0, staff_diet_gf: 0, staff_diet_both: 0, // v23: its staff known (the review: else «לא הוזן צוות המכינה»)
      },
    ],
    presence: [{ cohort_id: 1, day: 0, shift: 0 }],
    groups: [],
    duties: [],
    cohortDuties: [],
    assignments: [],
    staff: [],
    prep: [{ id: 51, edition_id: 7, text: "משימת הכנה לדוגמה", cohort_id: null, done: true, sort: 1, kind: "task", qty: null }],
    meals: [],
    mealItems: [],
    shopRuns: [],
    shopExtras: [],
  };
}

const kkOf = (): KkData => ({
  groups: [
    { id: 21, title: "ספר לדוגמה", author: null, place: null, capacity: 5, open: true },
    { id: 22, title: "ספר לדוגמה ב", author: null, place: null, capacity: 5, open: true },
  ],
  leaders: [],
  signups: [],
  orders: [{ group_id: 21, copies: 3, ordered_at: "2026-11-01T10:00:00.000Z" }],
});

async function signedIn(page: Page, opts: { kind?: "real" | "practice"; role?: "logistics" | "logistics_staff" | "content" } = {}) {
  const { week, at } = weekOf(opts.kind);
  const role = opts.role ?? "logistics";
  const email = `${role}@example.org`;
  const sb = new FakeSupabase({
    status: 200,
    body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email, display_name: "חבר/ת צוות לדוגמה", global_admin: false, memberships: [{ edition_id: 7, role, member_id: 5 }] },
  });
  const transports: LessonTransport[] = [
    { lesson_id: at(0, 510).id, pickup_address: "כתובת לדוגמה", pickup_time: "07:15", driver_name: "נהג/ת לדוגמה", driver_phone: null, arranged: true, state: "arranged", pickup_min: 435 },
    { lesson_id: at(3, 600).id, pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: null },
  ];
  sb.answers.set("editions", [week.edition]);
  sb.answers.set("load_week", week);
  sb.answers.set("load_rota", rotaOf());
  sb.answers.set("load_kk", kkOf());
  sb.answers.set("get_transports_for", transports);
  await sb.attach(page);
  const session = await signIn(page, email);
  sb.token = session.access_token;
  return { sb, session, week };
}

/** The calls the home makes, by function, once the network is quiet. */
async function settled(page: Page) {
  await expect(home(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "one width is enough for the wire");

test.describe("mock build", () => {
  test("opening the home reads load_rota, load_kk and get_transports_for ONCE each, with the member's token — and writes nothing", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page);
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));
    await settled(page);
    expect(sb.rpc.get("load_rota")).toEqual([{ p_edition: 7 }]);
    expect(sb.rpc.get("load_kk")).toEqual([{ p_edition: 7 }]);
    expect(sb.rpc.get("get_transports_for")).toEqual([{ p_edition: 7 }]);
    for (const fn of ["load_rota", "load_kk", "get_transports_for", "load_week"]) {
      const calls = sb.calls.filter((c) => c.path === `/rest/v1/rpc/${fn}`);
      expect(calls.length, fn).toBeGreaterThan(0);
      for (const c of calls) expect(c.auth, fn).toBe(`Bearer ${session.access_token}`);
    }
    // nothing else asked for, nothing written
    expect([...sb.rpc.keys()].sort()).toEqual(["get_transports_for", "load_kk", "load_rota", "load_week"]);
    expect(sb.writes).toEqual([]);
    expect(sb.calls.filter((c) => c.method !== "GET" && c.method !== "POST")).toEqual([]);

    // what the reads say, task by task
    expect(await states(page)).toMatchObject({
      presence: ["done", "מכינה אחת · 8 חניכים · עוזרות בתורנויות: 0 · יכולות להסיע: 1"],
      assign: ["empty", "עוד אין קבוצות"],
      requests: ["open", "2 בקשות תשלום ממתינות"],
      books: ["open", "ספר אחד עוד לא הוזמן"],
      // v25: Monday's and Wednesday's not arranged; Wednesday's read with no time, Monday's not in the read
      drivers: ["open", "2 הסעות עוד לא סודרו · 2 בלי שעת איסוף"],
      prep: ["done", "1/1 משימות בוצעו"],
    });
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator("[data-week-line]")).toHaveText("תאריך השבוע עוד לא נקבע");
    // «בית» again (the same address): nothing read again
    await strip(page).getByRole("link", { name: "בית" }).click();
    await expect(home(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const fn of ["load_rota", "load_kk", "get_transports_for"]) expect(sb.rpc.get(fn), fn).toHaveLength(1);
  });

  test("a failed load_kk: «ההרשמה» and «ספרים» alone «לא נטען», the other tasks as they were; «לנסות שוב» asks for it alone", async ({ page }, info) => {
    desktopOnly(info);
    // first with every read answered: what each task says
    const { sb } = await signedIn(page);
    await page.goto(mockUrl());
    await settled(page);
    const good = await states(page);
    expect(good.books).toEqual(["open", "ספר אחד עוד לא הוזמן"]);
    const asked = (fn: string) => sb.rpc.get(fn)?.length ?? 0;
    const before = { kk: asked("load_kk"), rota: asked("load_rota"), transports: asked("get_transports_for") };

    sb.answers.delete("load_kk"); // the fake answers 404: the read is refused
    await page.reload();
    await settled(page);
    const now = await states(page);
    expect(now.books).toEqual(["unknown", "לא נטען"]);
    expect(now.signups).toEqual(["unknown", "לא נטען"]);
    await expect(task(page, "books")).toContainText("לא ידוע");
    const { books: _b, signups: _s, ...others } = now;
    const { books: _g, signups: _t, ...expected } = good;
    expect(others).toEqual(expected);
    expect(Object.values(others).some(([, line]) => line === "לא נטען")).toBe(false);
    // said once, above the groups — not on every task
    const alert = page.getByRole("alert");
    await expect(alert).toHaveText(/^לא הצלחנו לטעון חלק מהנתונים\./);
    await expect(alert).not.toContainText("לא נטען");
    await noSidewaysScroll(page);

    // «לנסות שוב» by the keyboard, the read held: the home stays (never «טוען…» in its place) and the busy button keeps
    // the focus; failed again — the same button, still focused
    const held: (() => void)[] = [];
    await page.route("**/rest/v1/rpc/load_kk", (route) => new Promise<void>((done) => held.push(() => void route.fallback().then(done))));
    const retry = alert.getByRole("button", { name: "לנסות שוב" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => held.length).toBe(1);
    await expect(alert.getByRole("button", { name: "טוען…" })).toHaveAttribute("aria-busy", "true");
    expect(await focused(page)).toBe("טוען…");
    await expect(home(page)).toBeVisible();
    await expect(task(page, "books")).toHaveAttribute("data-state", "unknown");
    held.shift()!();
    await expect(alert.getByRole("button", { name: "לנסות שוב" })).toBeVisible();
    await expect(task(page, "books")).toHaveAttribute("data-state", "unknown");
    expect(await focused(page)).toBe("לנסות שוב");
    // answered this time: the alert and its button leave — the focus goes to the home, not the page
    sb.answers.set("load_kk", kkOf());
    await page.keyboard.press("Enter");
    await expect.poll(() => held.length).toBe(1);
    // the request leaves before React draws the busy label: wait for the drawing, as above, then ask where the focus is
    await expect(alert.getByRole("button", { name: "טוען…" })).toHaveAttribute("aria-busy", "true");
    expect(await focused(page)).toBe("טוען…");
    held.shift()!();
    await expect(task(page, "books")).toHaveAttribute("data-state", "open");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect.poll(() => focused(page)).toBe("[data-logistics-home]");
    expect(await states(page)).toEqual(good);
    expect(asked("load_kk")).toBe(before.kk + 3); // the failed read, and «לנסות שוב» twice
    expect(asked("load_rota")).toBe(before.rota + 1); // the reads that answered are not asked again
    expect(asked("get_transports_for")).toBe(before.transports + 1);
    expect(sb.writes).toEqual([]);
  });

  test("a failed load_rota: its five tasks «לא נטען» — the books and the transports keep theirs", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page);
    sb.answers.delete("load_rota");
    await page.goto(mockUrl());
    await settled(page);
    const now = await states(page);
    for (const k of ["presence", "assign", "prep", "shopping", "catering"]) expect(now[k], k).toEqual(["unknown", "לא נטען"]);
    expect(now.books).toEqual(["open", "ספר אחד עוד לא הוזמן"]);
    expect(now.drivers).toEqual(["open", "2 הסעות עוד לא סודרו · 2 בלי שעת איסוף"]);
    await expect(page.getByRole("alert")).toBeVisible();
  });

  test("v22: «צוות לוגיסטיקה» open the same home as a logistics trainee — the same three reads, the same tasks", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { role: "logistics_staff" });
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));
    await settled(page);
    expect([...sb.rpc.keys()].sort()).toEqual(["get_transports_for", "load_kk", "load_rota", "load_week"]);
    expect(await states(page)).toMatchObject({
      requests: ["open", "2 בקשות תשלום ממתינות"],
      drivers: ["open", "2 הסעות עוד לא סודרו · 2 בלי שעת איסוף"],
      books: ["open", "ספר אחד עוד לא הוזמן"],
    });
    expect(sb.writes).toEqual([]);
  });

  test("a member the transports read answers nothing here (a practice week): no get_transports_for, «לא זמין במחזור הזה» — never a false «הושלם»", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { kind: "practice" });
    await page.goto(mockUrl());
    await settled(page);
    expect(sb.rpc.get("get_transports_for")).toBeUndefined();
    expect(sb.calls.some((c) => c.path === "/rest/v1/rpc/get_transports_for" || c.path === "/rest/v1/transport_details")).toBe(false);
    expect(sb.rpc.get("load_rota")).toEqual([{ p_edition: 7 }]);
    expect(sb.rpc.get("load_kk")).toEqual([{ p_edition: 7 }]);
    const now = await states(page);
    expect(now.requests).toEqual(["unknown", "לא זמין במחזור הזה"]);
    expect(now.drivers).toEqual(["unknown", "לא זמין במחזור הזה"]);
    await expect(task(page, "drivers")).toContainText("לא ידוע");
    await expect(page.getByRole("alert")).toHaveCount(0); // nothing failed: the rule answers nothing here
    expect(sb.writes).toEqual([]);
  });
});
