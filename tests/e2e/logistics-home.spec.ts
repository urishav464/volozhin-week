// «לוגיסטיקה ← בית» — the reset, phase 4; the logistics areas; שלב ו (the home as a dashboard) — in a real browser.
// Demo build `?as=logistics` (the demo edition made real, its week three weeks ahead — demoLogisticsStart —, a cohort
// that can drive and (v20) «ד», which helps in no duty, v24 a shopping run «מוצ״ש»), every width: `/` lands on the home
// before the week: «איפה אנחנו» — eight stages, each its state and %, one «כאן היום» —, «הדבר הבא», the five areas' cards,
// every task behind the fold; EVERY link on the home lands on its page; no payments card for a logistics trainee, and for
// «צוות לוגיסטיקה» (`?as=logistics_staff`) one that leads to the requests; the switch and `?mode=week&day=` show a day of
// the week — its caterer (the message copied), its transports from the Week (no address, no driver, no phone), each link
// landing; the strips, the old addresses and the redirects as before; a page's change shows on the home opened again.
// Mock build: opening the home reads load_rota and load_kk ONCE each — never get_transports_for, a transport's details,
// a contact or a phone — and writes nothing; a failed read turns its own tasks «לא נטען», «לנסות שוב» asks for it
// alone; a practice week says «לא זמין במחזור הזה»; and by the clock (Playwright's, fixed at now; the week's date set
// around it): on the day before the week the home is «לפני השבוע»; on a day of the week it opens on that day — the
// caterer, the day's transports, the run that goes out and its list, who is on campus now, what is still open —, and on
// Thursday on Thursday. Every link on the home a 44px target. Synthetic data only («לדוגמה»).
import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import type { LessonTransport } from "../../src/data/commands";
import { demoLogisticsStart, demoWeek } from "../../src/data/demoWeek";
import type { KkData } from "../../src/data/kk";
import type { RotaData } from "../../src/data/rota";
import { addDays, daysToWeek, israelLocal } from "../../src/domain/israelTime";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { weekLine } from "../../src/screens/logistics/tasks";
import { expectSections, INLINE_SECTIONS, LOGISTICS_SECTIONS, noSidewaysScroll } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;

const nav = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "אזורי המערכת" });
const strip = (page: Page) => page.getByRole("navigation", { name: "לוגיסטיקה" });
const home = (page: Page) => page.locator("[data-logistics-home]");
/** A task's row in the fold «כל המשימות, לפי שלב»: its link, state and line. */
const task = (page: Page, key: string) => page.locator(`[data-task="${key}"]`);
/** A line of an area's card: a task's link. */
const cardLine = (page: Page, key: string) => page.locator(`[data-card-line="${key}"]`);
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
/** What holds the focus: a control's accessible words, a marked region's hook, or «BODY» when it fell to the page. */
const focused = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body || !a.isConnected) return "BODY";
    if (a.hasAttribute("data-logistics-home")) return "[data-logistics-home]";
    return (a.getAttribute("aria-label") ?? a.textContent ?? a.tagName).trim();
  });

/**
 * Each page the home links to, and what that page shows once it is there (null: the address and its pill say it landed).
 * The home's own week mode is a link too (the stage «השבוע עצמו»).
 */
const LANDS: Record<string, ((page: Page) => Locator) | null> = {
  "/logistics/speakers/requests": (page) => page.getByRole("region", { name: "בקשות תשלום" }),
  "/logistics/speakers/transports": (page) => page.locator("[data-board-counts]"),
  "/logistics/speakers/payments": (page) => page.locator("[data-payment-row]").first(),
  "/logistics/rota/cohorts": (page) => page.getByRole("region", { name: "המכינות" }),
  "/logistics/rota/board": (page) => page.getByRole("button", { name: "הצעה הוגנת" }),
  "/logistics/rota/prep": (page) => page.locator('[data-prep-list="task"]'),
  "/logistics/rota/food": (page) => page.locator("[data-food-runs]"),
  "/logistics/staff": (page) => page.locator("[data-staff-schedule]"),
  "/logistics/trainees/escorts": null,
  "/logistics/trainees/kk": null,
  "/logistics/prints/day": (page) => page.getByRole("region", { name: "להדפיס מראש" }),
  "/logistics/prints/reader": (page) => page.locator("[data-reader-sent]"),
  "/logistics?mode=week": (page) => page.locator("[data-home-week]"),
  "/approvals": (page) => page.getByRole("region", { name: "בקשות תשלום" }), // logistics land on «מרצים ← בקשות»
};

/** Every task's state and line, by key (the fold «כל המשימות, לפי שלב»). */
async function states(page: Page): Promise<Record<string, [string, string]>> {
  const rows = await page.locator("[data-task]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-task")!, e.getAttribute("data-state")!, e.querySelector("p")?.textContent ?? ""] as const));
  return Object.fromEntries(rows.map(([k, s, l]) => [k, [s, l]]));
}

/** The links of the home, each address once, in the page's order. */
const homeHrefs = (page: Page) => home(page).locator("a[data-home-link]").evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("href")!))]);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/** Every link on the home is a target of 44px or more each way. */
async function targets(page: Page) {
  for (const l of await home(page).locator("a[data-home-link]").filter({ visible: true }).all()) {
    const box = (await l.boundingBox())!;
    const name = (await l.textContent()) ?? "";
    expect(box.height, name).toBeGreaterThanOrEqual(44);
    expect(box.width, name).toBeGreaterThanOrEqual(44);
  }
}

/**
 * Each address the home links to, followed from the home — the first link to it in view (the fold opened when it is
 * only there): the address it lands on, what that page shows, then «בית» back.
 */
async function everyLinkLands(page: Page, base: string) {
  const hrefs = await homeHrefs(page);
  for (const href of hrefs) {
    let link = home(page).locator(`a[data-home-link][href="${href}"]`).filter({ visible: true }).first();
    if ((await link.count()) === 0) {
      await home(page).locator("summary").filter({ hasText: "כל המשימות" }).click();
      link = home(page).locator(`a[data-home-link][href="${href}"]`).filter({ visible: true }).first();
    }
    await link.click();
    const to = href === "/approvals" ? "/logistics/speakers/requests" : href;
    await expect(page, href).toHaveURL(new RegExp(`${escape(base + to)}$`));
    expect(Object.hasOwn(LANDS, href), href).toBe(true);
    const landed = LANDS[href];
    if (landed) await expect(landed(page), href).toBeVisible();
    await nav(page).getByRole("link", { name: "בית", exact: true }).click();
    await expect(home(page)).toBeVisible();
  }
  return hrefs;
}

/** The home's stages, each [key, state, «כאן היום»]. */
const stagesOf = (page: Page) =>
  page.locator("[data-stage]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-stage"), e.getAttribute("data-state"), e.getAttribute("aria-current") === "step"]));

const STAGE_KEYS = ["cohorts", "duties", "staff", "trainees", "speakers", "food", "prints", "week"];

test.describe("demo build — `?as=logistics`", () => {
  test("`/` is the home before the week: where we are — eight stages, one «כאן היום» —, what is next, the five areas, every task in the fold; no payments card; EVERY link lands on its page", async ({ page }) => {
    await page.goto(`${demoUrl()}/?as=logistics`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics$`));
    await expect(home(page)).toBeVisible();
    await expect(home(page)).toHaveAttribute("data-mode", "before");
    await expectSections(page, LOGISTICS_SECTIONS, INLINE_SECTIONS); // the logistics areas: six; below 1024px the row's four and «עוד»
    await expect(nav(page).getByRole("link", { name: "בית", exact: true })).toHaveAttribute("aria-current", "page");
    // the demo's week opens on the first Sunday three weeks or more ahead (that mode only): «בעוד N ימים»
    const now = new Date().toISOString();
    const days = daysToWeek(demoLogisticsStart(now), now)!;
    expect(days).toBeGreaterThanOrEqual(21);
    await expect(page.locator("[data-week-line]")).toHaveText(weekLine(days));
    await expect(page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "לפני השבוע" })).toHaveAttribute("aria-pressed", "true");

    // «איפה אנחנו»: the eight stages in working order — the cohorts done, «כאן היום» on the first not done (the duties)
    expect(await stagesOf(page)).toEqual(STAGE_KEYS.map((k) => [k, k === "cohorts" ? "done" : "open", k === "duties"]));
    await expect(page.locator('[data-stage="cohorts"]')).toHaveAttribute("data-pct", "100");
    await expect(page.locator('[data-stage="cohorts"] [data-stage-line]')).toHaveText("הושלם");
    await expect(page.locator('[data-stage="duties"]')).toContainText("כאן היום");
    for (const k of STAGE_KEYS.slice(1)) {
      const pct = Number(await page.locator(`[data-stage="${k}"]`).getAttribute("data-pct"));
      expect(pct, k).toBeLessThanOrEqual(99); // open: never 100
      await expect(page.locator(`[data-stage="${k}"] [data-stage-line]`)).toHaveText(new RegExp(`^הושלם ${pct}%`));
    }

    // «הדבר הבא»: the open tasks in the stages' order, five at most (the payment request is not a trainee's to decide) —
    // v26 «שלי»: the demo user answers for «מרצים» and «הדפסות», so their open tasks come first
    expect(await page.locator("[data-next]").evaluateAll((els) => els.map((e) => e.getAttribute("data-next")))).toEqual(["drivers", "payments", "reader", "assign", "staff"]);
    await expect(page.locator('[data-next="assign"]')).toContainText("חסרות קבוצות ב-14 משמרות");
    // «הבית לפי מרצים»: «הדבר הבא» is «התור שלנו» — what waits for someone else is under «מחכה לאחרים», saying for whom,
    // and never among ours: a lesson to print with no file waits for its handler and its speaker
    await expect(page.locator("[data-home-next]")).toContainText("התור שלנו");
    const waiting = page.locator("[data-home-waiting]");
    await expect(waiting.getByRole("heading", { name: "מחכה לאחרים" })).toBeVisible();
    expect(await waiting.locator("[data-waiting]").evaluateAll((els) => els.map((e) => e.getAttribute("data-waiting")))).toEqual(["prints"]);
    await expect(waiting.locator('[data-waiting="prints"] [data-waiting-on]')).toHaveText("מחכה למי שמטפל/ת בשיעור ולמרצה");
    await expect(waiting.locator('[data-waiting="prints"]').getByRole("link")).toHaveAttribute("href", "/logistics/prints/day");
    await expect(page.locator('[data-next="prints"]')).toHaveCount(0);
    // a logistics trainee decides no payment: no navy card
    await expect(page.locator("[data-payments-card]")).toHaveCount(0);

    // the five areas: the big number what is left of each one's headline task — v26: mine first («שלי»), each its owner
    expect(await page.locator("[data-home-area]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-home-area"), e.querySelector("[data-big-value]")?.textContent]))).toEqual([
      ["speakers", "2"], // v25: Monday's and Wednesday's transports, not arranged
      ["prints", "1"],
      ["rota", "14"], // shifts short of groups
      ["staff", "9"], // שלב ו: shifts nobody of the staff is on in
      ["trainees", "12"], // lessons with no escort
    ]);
    await expect(page.locator("[data-home-area][data-mine]")).toHaveCount(2);
    await expect(page.locator('[data-home-area="speakers"] [data-area-owner]')).toHaveText("אחראי/ת: לוגיסטיקה (הדגמה)");
    await expect(page.locator('[data-home-area="rota"] [data-area-owner]')).toHaveText("עוד אין אחראי/ת");
    // v26: what the handlers asked since the last visit (three days ago in the demo): counts only, each a link
    await expect(page.locator("[data-home-new]")).toHaveText("חדש מאז הביקור הקודם: 2 בקשות הסעה, תשלום אחד");
    await expect(page.locator('[data-home-area="speakers"] [data-big-label]')).toHaveText("הסעות ממתינות לסידור");
    await expect(cardLine(page, "signups")).toHaveText("ההרשמה: נרשמו 3 מתוך 4");
    await expect(cardLine(page, "presence")).toHaveText("נוכחות המכינות: 4 מכינות · 165 חניכים");

    // the fold: every task, its state and line — the pages' own rules (nothing here is decided by the home)
    await expect(home(page).locator("details").filter({ hasText: "כל המשימות" })).not.toHaveAttribute("open");
    expect(await states(page)).toEqual({
      // v20 (plan §א, §ג): the trainees typed are counted (48 + 47 + 40 + «ד»'s 30); «ד» helps in no duty
      presence: ["done", "4 מכינות · 165 חניכים · עוזרות בתורנויות: 3 · יכולות להסיע: 1"],
      assign: ["open", "חסרות קבוצות ב-14 משמרות"], // no assignment yet; v20 (plan §ה): no «אחראי/ת משמרת», so no shift is short of one
      staff: ["open", "9 משמרות בלי איש/אשת צוות (הצעה: לפחות אחד/ת בכל משמרת)"], // שלב ו — the threshold ours (the review)
      escorts: ["open", "12 שיעורים בלי מלווה"], // the demo's self-introduced lesson needs none
      signups: ["open", "נרשמו 3 מתוך 4"],
      books: ["open", "3 ספרים עוד לא הוזמנו · ההרשמה עדיין פתוחה"],
      requests: ["open", "בקשת תשלום אחת ממתינה"], // v25: payments only
      drivers: ["open", "2 הסעות עוד לא סודרו"], // v25: Monday's and Wednesday's, asked — no approval before them
      payments: ["open", "תשלום אחד עוד לא שולם"],
      // v24: the run «מוצ״ש» — Monday's dinner's three demo items, computed, and its two lines; the caterer's lunches, three weeks ahead
      shopping: ["open", "יציאות קניות: 1 · נקנו 0 מתוך 5"],
      prints: ["open", "שיעור אחד עוד בלי קבצים"],
      reader: ["open", "עוד לא נשלחה לדפוס"],
      prep: ["open", "0/4 משימות בוצעו"],
      catering: ["empty", "5 ארוחות בקייטרינג · שולחים את המספרים בכל יום"],
    });
    await expect(task(page, "presence")).toContainText("הושלם");
    await expect(task(page, "reader")).toContainText("לטיפול");
    await targets(page);
    await noSidewaysScroll(page);

    // every link on the home lands on its page — its own pill lit there; «בית» in the header brings the home back
    const hrefs = await everyLinkLands(page, demoUrl());
    expect(new Set(hrefs)).toEqual(new Set(Object.keys(LANDS).filter((h) => h !== "/approvals")));
  });

  test("v26 «מי אחראי/ת על מה»: an area given to me moves to the front, «שלי», its owner named — set from the fold at the foot; «חדש» counts are links", async ({ page }, info) => {
    await page.goto(`${demoUrl()}/?as=logistics`);
    await expect(home(page)).toBeVisible();
    const fresh = page.locator("[data-home-new]");
    await expect(fresh.locator('[data-new="transports"]')).toHaveAttribute("href", "/logistics/speakers/transports");
    await expect(fresh.locator('[data-new="payments"]')).toHaveAttribute("href", "/logistics/speakers/payments");
    if (info.project.name !== "desktop") return;
    await home(page).locator("summary").filter({ hasText: "מי אחראי/ת על מה" }).click();
    const owners = page.locator("[data-area-owners]");
    // only the edition's logistics team is offered
    expect(await owners.locator('[data-area-owner-select="rota"] option').allTextContents()).toEqual(["אין", "לוגיסטיקה (הדגמה)"]);
    await owners.locator('[data-area-owner-select="rota"]').selectOption({ label: "לוגיסטיקה (הדגמה)" });
    await expect(toast(page, "האחראי/ת נשמר/ה")).toBeVisible();
    await expect(page.locator('[data-home-area="rota"]')).toHaveAttribute("data-mine", "true");
    await expect(page.locator('[data-home-area="rota"] [data-area-owner]')).toHaveText("אחראי/ת: לוגיסטיקה (הדגמה)");
    expect(await page.locator("[data-home-area]").evaluateAll((els) => els.map((e) => e.getAttribute("data-home-area")))).toEqual(["speakers", "rota", "prints", "staff", "trainees"]);
  });

  test("`?as=logistics_staff`: «צוות לוגיסטיקה» decide the payments — the navy card «ממתין לאישור שלך», its link to the requests", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics?as=logistics_staff`);
    const card = page.locator("[data-payments-card]");
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading")).toHaveText("ממתין לאישור שלך");
    await expect(card.locator("[data-payments-count]")).toHaveText("1"); // Monday's payment waits — the header's badge counts the same
    await expect(card).toContainText("תשלום לאישור");
    await targets(page);
    await noSidewaysScroll(page);
    await card.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics/speakers/requests$`));
    await expect(page.getByRole("region", { name: "בקשות תשלום" })).toBeVisible();
  });

  test("the week itself, by the switch and by `?mode=week&day=`: a day's caterer (copied), its transports from the Week alone — no address, driver or phone —, what is still open; each link lands; back before the week", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`${demoUrl()}/logistics?as=logistics`);
    const modes = page.getByRole("group", { name: "מצב הבית" });
    await modes.getByRole("button", { name: "השבוע עצמו" }).click();
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics\\?(as=logistics&)?mode=week$`));
    await expect(home(page)).toHaveAttribute("data-mode", "week");
    await expect(modes.getByRole("button", { name: "השבוע עצמו" })).toHaveAttribute("aria-pressed", "true");
    // three weeks ahead: not a day of the week — its first day shown, said so; nobody «now»
    const chips = page.getByRole("group", { name: "ימי השבוע" });
    await expect(chips.getByRole("button")).toHaveText(["ראשון", "שני", "שלישי", "רביעי", "חמישי"]);
    await expect(chips.getByRole("button", { name: "ראשון" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("[data-week-preview]")).toBeVisible();
    await expect(page.locator("[data-home-campus]")).toContainText("ביום של היום, בזמן השבוע");
    // Sunday: its 08:30 transport, arranged — the speaker and the state; the driver's name and the pickup stay on the board
    const sunday = page.locator("[data-day-transport]");
    await expect(sunday).toHaveCount(1);
    await expect(sunday).toHaveAttribute("data-state", "arranged");
    await expect(sunday).toContainText("08:30");
    await expect(sunday).toContainText("סודרה");
    for (const word of ["כתובת לדוגמה", "נהג/ת לדוגמה", "טלפון לדוגמה", "07:15"]) await expect(home(page), word).not.toContainText(word);

    // Monday, by its chip: its round trip, requested (its pickup at 06:10 is the board's); the caterer's lunch and its message
    await chips.getByRole("button", { name: "שני" }).click();
    await expect(page).toHaveURL(/[?&]day=1(&|$)/);
    await expect(page.locator("[data-home-week]")).toHaveAttribute("data-day", "1");
    await expect(page.locator("[data-day-title]")).toHaveText(/^יום שני \d{1,2}\.\d{1,2}$/);
    const monday = page.locator("[data-day-transport]");
    await expect(monday).toHaveCount(1);
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday).toContainText("הלוך ושוב");
    await expect(page.locator("[data-transport-counts]")).toHaveText("התבקשו ועוד לא סודרו 1 · סודרו 0");
    for (const word of ["כתובת לדוגמה", "נהג/ת לדוגמה", "טלפון לדוגמה", "06:10"]) await expect(home(page), word).not.toContainText(word);
    const lunch = page.locator("[data-catering-meal]").first();
    await expect(lunch).toContainText(/ארוחת צהריים, יום שני/);
    await expect(lunch.locator("[data-diets]")).toHaveText(/^צמחוני\/טבעוני \d+ · ללא גלוטן \d+ · גם וגם \d+ · רגיל \d+$/);
    await lunch.getByRole("button", { name: /^העתקה להודעה: ארוחת צהריים, יום שני/ }).click();
    await expect(toast(page, "ההודעה הועתקה")).toBeVisible();
    // the food page's message, exactly (v24 cateringText)
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toMatch(/^ארוחת צהריים, יום שני \d{1,2}\.\d{1,2}: \d+ סועדים — צמחוני\/טבעוני \d+ · ללא גלוטן \d+ · גם וגם \d+ · רגיל \d+$/);
    expect(copied).toContain(`: ${await lunch.locator("[data-diners]").textContent()} סועדים`);
    await expect(page.locator("[data-home-shopping]")).toContainText("אין יציאת קניות ביום הזה");
    expect(await page.locator("[data-open]").evaluateAll((els) => els.map((e) => e.getAttribute("data-open")))).toContain("transports");
    await targets(page);
    await noSidewaysScroll(page);

    // the board on that day, from a transport's row
    await monday.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics/speakers/transports\\?day=1$`));
    await expect(page.getByRole("button", { name: "יום שני: הסעה אחת" })).toHaveAttribute("aria-pressed", "true");
    // the deep link: the week mode on Monday again
    await page.goto(`${demoUrl()}/logistics?mode=week&day=1`);
    await expect(page.locator("[data-home-week]")).toHaveAttribute("data-day", "1");
    // every link of the day lands on its page
    for (const href of await homeHrefs(page)) {
      await home(page).locator(`a[data-home-link][href="${href}"]`).first().click();
      await expect(page, href).toHaveURL(new RegExp(`${escape(demoUrl() + href)}$`));
      const path = href.split("?")[0];
      if (LANDS[path]) await expect(LANDS[path]!(page), href).toBeVisible();
      await page.goBack();
      await expect(page.locator("[data-home-week]")).toHaveAttribute("data-day", "1");
    }
    // back before the week: the address loses `mode` (before is the date's own)
    await page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "לפני השבוע" }).click();
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics\\?day=1$`));
    await expect(page.locator("[data-home-before]")).toBeVisible();
  });

  test("the review (L1): a copy that fails shows the caterer's message to copy by hand — its label readable on the navy card", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator.clipboard, "writeText", { value: () => Promise.reject(new Error("denied")), configurable: true }));
    await page.goto(`${demoUrl()}/logistics?as=logistics&mode=week&day=1`);
    const lunch = page.locator("[data-catering-meal]").first();
    await lunch.getByRole("button", { name: /^העתקה להודעה/ }).click();
    await expect(page.getByRole("alert").filter({ hasText: "לא הצלחנו להעתיק" })).toBeVisible(); // an error's toast is an alert
    const fallback = lunch.locator("[data-copy-fallback]");
    await expect(fallback.getByRole("textbox", { name: /^ההודעה: ארוחת צהריים, יום שני/ })).toHaveValue(/^ארוחת צהריים, יום שני/);
    // the label in ink on the card's white — not ink on navy
    const [fg, bg] = await fallback.locator("label").evaluate((l) => [getComputedStyle(l).color, getComputedStyle(l.closest("[data-copy-fallback]")!).backgroundColor]);
    expect([fg, bg]).toEqual(["rgb(28, 34, 51)", "rgb(255, 255, 255)"]);
    await noSidewaysScroll(page);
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
    await expect(pages.getByRole("link")).toHaveText(["מכינות", "קבוצות", "תורנויות", "לוח השיבוץ", "מוצ״ש", "אוכל וקניות", "לינה"]);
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
    for (const path of ["/logistics/nothing", "/", "/myday", "/overview", "/after", "/day/2", "/day", "/no-such-page"]) {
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
    await cardLine(page, "shopping").click();
    await expect(page).toHaveURL(/\/logistics\/rota\/food$/);
    const run = page.locator("[data-food-run]");
    await expect(run).toHaveCount(1);
    // v19's shopping list, now the run's own lines
    await expect(run.locator("[data-shop-own]")).toHaveCount(2);
    await expect(run.locator("[data-shop-own]").first()).toContainText("פריט לדוגמה 1 · 2 (לדוגמה)");
    await run.getByRole("checkbox", { name: "נקנה: פריט לדוגמה 1" }).check();
    await expect(run.locator("[data-run-count]")).toHaveText("נקנו 1 מתוך 5");
    await nav(page).getByRole("link", { name: "בית", exact: true }).click();
    await expect(task(page, "shopping")).toContainText("יציאות קניות: 1 · נקנו 1 מתוך 5");
    await expect(cardLine(page, "shopping")).toHaveText("יציאות קניות: 1 · נקנו 1 מתוך 5");

    await cardLine(page, "reader").click();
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
    await expect(page.locator('[data-stage="prints"] [data-stage-line]')).not.toHaveText("עוד לא התחיל");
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

/** Israel's day column at an instant as a date (todayColumn's rule: before 06:15 it is still the day before). */
function columnDate(iso: string): string {
  const [date, hm] = israelLocal(iso).split("T");
  const [h, m] = hm.split(":").map(Number);
  return h * 60 + m < 375 ? addDays(date, -1) : date;
}

/** Now, to the minute — the page's clock is fixed at it (Playwright's clock); the session stays valid. */
const nowMinute = () => new Date(Math.floor(Date.now() / 60_000) * 60_000);

/**
 * rotaOf on a day of the week: «א» on campus all that day; a staff shift the whole of that day (on campus whatever the
 * hour) and one the next day; a shopping run that goes out that day at 10:00 with one line of its own.
 */
function rotaOn(day: number): RotaData {
  const r = rotaOf();
  r.presence = [...r.presence, ...[0, 1, 2].map((shift) => ({ cohort_id: 1, day, shift }))].filter((p, i, all) => all.findIndex((q) => q.day === p.day && q.shift === p.shift) === i) as RotaData["presence"];
  const shift = (id: number, d: number, name: string) => ({ id, edition_id: 7, day: d, start_min: 390, end_min: 1830, member_id: null, name, cohort_id: null, note: null });
  r.staff = [shift(61, day, "איש/אשת צוות לדוגמה"), shift(62, (day + 1) % 5, "איש/אשת צוות אחר/ת לדוגמה")] as RotaData["staff"];
  r.shopRuns = [{ id: 31, edition_id: 7, name: "יציאה לדוגמה", day, time_min: 600 }] as RotaData["shopRuns"];
  r.shopExtras = [{ id: 41, edition_id: 7, run_id: 31, kind: "line", name: "פריט לדוגמה", qty: "2", unit: null, line_key: null, bought: false, sort: 1 }];
  return r;
}

async function signedIn(page: Page, opts: { kind?: "real" | "practice"; role?: "logistics" | "logistics_staff" | "content"; start?: string; rota?: RotaData } = {}) {
  const { week, at } = weekOf(opts.kind);
  if (opts.start) week.edition.start_date = opts.start;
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
  sb.answers.set("load_rota", opts.rota ?? rotaOf());
  sb.answers.set("load_kk", kkOf());
  sb.answers.set("get_transports_for", transports);
  await sb.attach(page);
  const session = await signIn(page, email);
  sb.token = session.access_token;
  return { sb, session, week, at };
}

/** The calls the home makes, by function, once the network is quiet. */
async function settled(page: Page) {
  await expect(home(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

const desktopOnly = (info: TestInfo) => test.skip(info.project.name !== "desktop", "one width is enough for the wire");

test.describe("mock build", () => {
  test("opening the home reads load_rota and load_kk ONCE each, with the member's token — no transport's details, contact or phone — and writes nothing but my visit (v26)", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page);
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));
    await settled(page);
    expect(sb.rpc.get("load_rota")).toEqual([{ p_edition: 7 }]);
    expect(sb.rpc.get("load_kk")).toEqual([{ p_edition: 7 }]);
    for (const fn of ["load_rota", "load_kk", "load_week"]) {
      const calls = sb.calls.filter((c) => c.path === `/rest/v1/rpc/${fn}`);
      expect(calls.length, fn).toBeGreaterThan(0);
      for (const c of calls) expect(c.auth, fn).toBe(`Bearer ${session.access_token}`);
    }
    // nothing else asked for — שלב ו: no personal-data function (the transports' states are the Week's) — and nothing
    // written but (v26) my visit: my own row read once (none: the first visit, so no «חדש» line), then this one recorded
    expect([...sb.rpc.keys()].sort()).toEqual(["load_kk", "load_rota", "load_week"]);
    expect(sb.calls.some((c) => /transport|contact|phone/.test(c.path))).toBe(false);
    await expect.poll(() => sb.writes.length).toBe(1);
    expect(sb.writes.map((w) => [w.method, w.table, Object.keys(w.body as object)])).toEqual([["PATCH", "logistics_visits", ["visited_at"]]]);
    expect(sb.calls.filter((c) => c.path === "/rest/v1/logistics_visits" && c.method === "GET")).toHaveLength(1);
    expect(sb.calls.filter((c) => c.method !== "GET" && c.method !== "POST" && c.path !== "/rest/v1/logistics_visits")).toEqual([]);
    await expect(page.locator("[data-home-new]")).toHaveCount(0);

    // what the reads say, task by task
    expect(await states(page)).toMatchObject({
      presence: ["done", "מכינה אחת · 8 חניכים · עוזרות בתורנויות: 0 · יכולות להסיע: 1"],
      assign: ["empty", "עוד אין קבוצות"],
      requests: ["open", "2 בקשות תשלום ממתינות"],
      books: ["open", "ספר אחד עוד לא הוזמן"],
      // v25: Monday's and Wednesday's not arranged — from the Week (how many have no pickup time is the board's)
      drivers: ["open", "2 הסעות עוד לא סודרו"],
      prep: ["done", "1/1 משימות בוצעו"],
    });
    await expect(page.getByRole("alert")).toHaveCount(0);
    await expect(page.locator("[data-payments-card]")).toHaveCount(0); // a logistics trainee decides no payment
    await expect(home(page)).not.toContainText("כתובת לדוגמה");
    await expect(home(page)).not.toContainText("נהג/ת לדוגמה");
    await expect(page.locator("[data-week-line]")).toHaveText("תאריך השבוע עוד לא נקבע");
    // «בית» again (the same address): nothing read again
    await strip(page).getByRole("link", { name: "בית" }).click();
    await expect(home(page)).toBeVisible();
    await page.waitForLoadState("networkidle");
    for (const fn of ["load_rota", "load_kk"]) expect(sb.rpc.get(fn), fn).toHaveLength(1);
    // the week mode and back: the same reads, nothing asked again
    await page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "השבוע עצמו" }).click();
    await expect(page.locator("[data-home-week]")).toBeVisible();
    await page.getByRole("group", { name: "ימי השבוע" }).getByRole("button", { name: "רביעי" }).click();
    await page.waitForLoadState("networkidle");
    expect([...sb.rpc.keys()].sort()).toEqual(["load_kk", "load_rota", "load_week"]);
    for (const fn of ["load_rota", "load_kk"]) expect(sb.rpc.get(fn), fn).toHaveLength(1);
    expect(sb.writes).toHaveLength(1); // the visit, once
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
    const before = { kk: asked("load_kk"), rota: asked("load_rota") };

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
    expect(asked("load_rota")).toBe(before.rota + 1); // the read that answered is not asked again
    expect(asked("get_transports_for")).toBe(0); // שלב ו: never
    expect(sb.writes.filter((w) => w.table !== "logistics_visits")).toEqual([]); // v26: but my visit
  });

  test("a failed load_rota: its six tasks «לא נטען» — the books and the transports keep theirs; its stages say so", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page);
    sb.answers.delete("load_rota");
    await page.goto(mockUrl());
    await settled(page);
    const now = await states(page);
    for (const k of ["presence", "assign", "staff", "prep", "shopping", "catering"]) expect(now[k], k).toEqual(["unknown", "לא נטען"]);
    expect(now.books).toEqual(["open", "ספר אחד עוד לא הוזמן"]);
    expect(now.drivers).toEqual(["open", "2 הסעות עוד לא סודרו"]);
    await expect(page.getByRole("alert")).toBeVisible();
    // the stages it feeds: «לא ידוע (לא נטען)» — never a false «הושלם» or 0%
    await expect(page.locator('[data-stage="cohorts"]')).toHaveAttribute("data-state", "unknown");
    await expect(page.locator('[data-stage="cohorts"] [data-stage-line]')).toHaveText("לא ידוע (לא נטען)");
    await expect(page.locator('[data-stage="cohorts"]')).toHaveAttribute("aria-current", "step");
    await expect(page.locator('[data-home-area="rota"] [data-big-value]')).toHaveText("—");
  });

  test("v22: «צוות לוגיסטיקה» open the same home as a logistics trainee — the same two reads, the same tasks — and the payments card theirs alone", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { role: "logistics_staff" });
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));
    await settled(page);
    expect([...sb.rpc.keys()].sort()).toEqual(["load_kk", "load_rota", "load_week"]);
    expect(await states(page)).toMatchObject({
      requests: ["open", "2 בקשות תשלום ממתינות"],
      drivers: ["open", "2 הסעות עוד לא סודרו"],
      books: ["open", "ספר אחד עוד לא הוזמן"],
    });
    // the two payments waiting for their decision — the header badge's count
    await expect(page.locator("[data-payments-card] [data-payments-count]")).toHaveText("2");
    await page.locator("[data-payments-card]").getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics/speakers/requests$`));
    expect(sb.writes.filter((w) => w.table !== "logistics_visits")).toEqual([]); // v26: but my visit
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
    expect(sb.writes.filter((w) => w.table !== "logistics_visits")).toEqual([]); // v26: but my visit
  });

  test("by the clock, a day of the week: the home opens on it by itself — the caterer, the day's transports from the Week, the run that goes out and its list, who is on campus now, what is still open; «לפני השבוע» marks the week itself «כאן היום»", async ({ page }) => {
    const now = nowMinute();
    await page.clock.setFixedTime(now);
    // the week began yesterday: today is its Monday
    const { sb, at } = await signedIn(page, { start: addDays(columnDate(now.toISOString()), -1), rota: rotaOn(1) });
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`)); // no `?mode=`: the date's own
    await settled(page);
    await expect(home(page)).toHaveAttribute("data-mode", "week");
    await expect(page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "השבוע עצמו" })).toHaveAttribute("aria-pressed", "true");
    const chips = page.getByRole("group", { name: "ימי השבוע" });
    await expect(chips.locator('[aria-pressed="true"]')).toHaveText("שני(היום)");
    await expect(page.locator("[data-day-title]")).toHaveText(/^היום · יום שני \d{1,2}\.\d{1,2}$/);
    await expect(page.locator("[data-week-preview]")).toHaveCount(0);

    // the caterer: today's lunch — «א» (8 and its staff of 2) and the staff on shift (1, «הצעה»)
    const lunch = page.locator("[data-catering-meal]").first();
    await expect(lunch).toContainText(/ארוחת צהריים, יום שני/);
    await expect(lunch.locator("[data-diners]")).toHaveText("11");
    await expect(lunch.locator("[data-diets]")).toHaveText("צמחוני/טבעוני 1 · ללא גלוטן 0 · גם וגם 0 · רגיל 10");
    await expect(lunch.locator("[data-sent]")).toHaveText("עוד לא סומן «נשלח»");
    await expect(lunch.getByRole("button", { name: /^העתקה להודעה/ })).toBeVisible();

    // the day's transports — Monday's round trip, requested: the Week's state; nothing of its details (never read)
    const rides = page.locator("[data-day-transport]");
    await expect(rides).toHaveCount(1);
    await expect(rides).toHaveAttribute("data-day-transport", String(at(1, 510).id));
    await expect(rides).toHaveAttribute("data-state", "requested");
    await expect(rides).toContainText("הלוך ושוב");
    await expect(page.locator("[data-transport-counts]")).toHaveText("התבקשו ועוד לא סודרו 1 · סודרו 0");
    for (const word of ["כתובת לדוגמה", "נהג/ת לדוגמה", "07:15"]) await expect(home(page), word).not.toContainText(word);

    // the run that goes out today
    const run = page.locator('[data-day-run="31"]');
    await expect(run).toContainText("יוצאת: «יציאה לדוגמה»");
    await expect(run).toContainText("10:00");
    await expect(run.locator("[data-run-counts]")).toHaveText("פריט אחד · נקנו 0");

    // on campus now: whose shift holds this minute — not tomorrow's; the cohort marked in the shift
    const campus = page.locator("[data-home-campus]");
    await expect(campus.getByRole("heading")).toHaveText(/^בקמפוס עכשיו · משמרת (בוקר|אחר צהריים|לילה)$/);
    await expect(campus.locator("[data-campus-staff]")).toContainText("איש/אשת צוות לדוגמה");
    await expect(campus.locator("[data-campus-staff]")).not.toContainText("אחר/ת");
    await expect(campus.locator("[data-campus-cohorts]")).toHaveText("המכינות בקמפוס: 1 מתוך 1 (מכינה לדוגמה א)");

    // what is still open today
    const open = await page.locator("[data-open]").evaluateAll((els) => els.map((e) => e.getAttribute("data-open")));
    expect(open).toEqual(expect.arrayContaining(["catering", "transports", "shopping"]));
    await targets(page);
    await noSidewaysScroll(page);
    // no personal-data function, nothing written
    expect([...sb.rpc.keys()].sort()).toEqual(["load_kk", "load_rota", "load_week"]);
    expect(sb.writes.filter((w) => w.table !== "logistics_visits")).toEqual([]); // v26: but my visit

    // «לפני השבוע»: during the week «כאן היום» is the week itself
    await page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "לפני השבוע" }).click();
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics\\?mode=before$`));
    await expect(page.locator('[data-stage="week"]')).toHaveAttribute("aria-current", "step");
    await expect(page.locator("[aria-current=step]")).toHaveCount(1);
    await page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "השבוע עצמו" }).click();
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));

    // the run's list: its print, that run alone
    await page.locator('[data-day-run="31"]').click();
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/print/rota\\?view=shop&run=31$`));
    await expect(page.locator("#rota-run")).toHaveValue("31");
  });

  test("by the clock, Thursday is still the week — on Thursday", async ({ page }) => {
    const now = nowMinute();
    await page.clock.setFixedTime(now);
    await signedIn(page, { start: addDays(columnDate(now.toISOString()), -4), rota: rotaOn(4) });
    await page.goto(mockUrl());
    await settled(page);
    await expect(home(page)).toHaveAttribute("data-mode", "week");
    await expect(page.getByRole("group", { name: "ימי השבוע" }).locator('[aria-pressed="true"]')).toHaveText("חמישי(היום)");
    await expect(page.locator("[data-day-title]")).toHaveText(/^היום · יום חמישי \d{1,2}\.\d{1,2}$/);
    // the review (M1): the top line agrees — Thursday (and its night after midnight) is the week, not «השבוע הסתיים»
    await expect(page.locator("[data-week-line]")).toHaveText("השבוע כבר התחיל");
    await expect(page.locator("[data-home-campus] [data-campus-staff]")).toContainText("איש/אשת צוות לדוגמה");
    await noSidewaysScroll(page);
  });

  test("by the clock, the day before the week: «לפני השבוע» — «מחר», «כאן היום» on the first stage not done; its week mode a preview, nobody «now»", async ({ page }) => {
    const now = nowMinute();
    await page.clock.setFixedTime(now);
    await signedIn(page, { start: addDays(columnDate(now.toISOString()), 1), rota: rotaOn(0) });
    await page.goto(mockUrl());
    await settled(page);
    await expect(home(page)).toHaveAttribute("data-mode", "before");
    await expect(page.locator("[data-home-week]")).toHaveCount(0);
    // the calendar's day: «מחר» — or, before 06:15 (still the night of the day before the week), «היום»
    await expect(page.locator("[data-week-line]")).toHaveText(/^(מחר|היום)$/);
    await expect(page.locator("[aria-current=step]")).toHaveCount(1);
    await expect(page.locator('[data-stage="week"]')).not.toHaveAttribute("aria-current", "step");
    await page.getByRole("group", { name: "מצב הבית" }).getByRole("button", { name: "השבוע עצמו" }).click();
    await expect(page.locator("[data-week-preview]")).toBeVisible();
    await expect(page.getByRole("group", { name: "ימי השבוע" }).locator('[aria-pressed="true"]')).toHaveText("ראשון");
    await expect(page.locator("[data-campus-staff]")).toHaveCount(0);
    await noSidewaysScroll(page);
  });
});
