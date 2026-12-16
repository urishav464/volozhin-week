// «אישורים» and the transport board («לוגיסטיקה ← מרצים ← הסעות» since the logistics areas) — the reset, phase 3 — in a
// real browser. v25: «אישורים» decides PAYMENTS only — one approval is enough, «צוות לוגיסטיקה»'s (`?as=logistics_staff`;
// the mock's logistics_staff) or the instructor's; a logistics trainee and an edition's admin see the requests with no
// buttons and one line who decides them, their badge counting nothing; the vetting of speakers stays the instructor's. A
// transport has no approval: the handler asks it on the lesson page, and logistics (either role) or the instructor of
// all editions arrange it on the board — «סידור ההסעה» (a driver and a time), «עריכת הסידור», «ביטול הסידור», «ביטול
// ההסעה»; an edition's admin reads the board. Demo build, every width: the instructor (the default demo, a global admin)
// asks for two payments on the lesson pages (one asked again after a «לא») and a transport beside one — the badge counts
// the payments alone —, decides one request in its row and the other two as a batch, then vets the speaker who agreed:
// the header's badge counts down to nothing; the vetting itself — who agreed first, the others folded and approved as a
// batch, a refusal with a word that her chip and «כל הצוות» show, the archive's «אישור באצווה» behind a Confirm whose
// «ביטול» gives the focus back. Logistics (`?as=logistics`: the demo edition made real, the board's synthetic pickup times
// and staff shifts): their header, «אישורים» in it counting the payment requests for «צוות לוגיסטיקה» only, the
// requests with no pickup and no vetting; the board — the counts from the Week, a day at a time on the axis (a tablet up;
// aria-hidden) with its text twin, the list by pickup time (the phone's whole board), the clamped early pickup and the
// round trip's return, who is on campus during the trip, a request arranged there (the driver's suggestions — a pick
// filling the fields only), un-arranged and cancelled behind one question each, the addresses and phones only behind
// «כולל כתובות וטלפונים»; a payment decided on the lesson page leaves its transport as it was. Mock build:
// decide_payments from «אישורים» and set_transport_driver from the board go out by the contract's parameter names with
// the member's own token, for a global admin and for logistics — only what changed, the time always when it is
// arranged; v20: a pick of the suggestions saves through set_transport_driver alone, the cohort contact's phone read
// through get_rota_contacts on that click only; a decision someone else made first (`stale`) says so in one line and
// reads again; an edition's admin decides no payment and arranges no transport; logistics never send
// set_transport_request (nor the dropped set_transport_details); a trainee never sees «אישורים». Synthetic people, places
// and numbers only («נהג/ת לדוגמה», «כתובת לדוגמה», «123 456 789»).
import { expect, type Locator, type Page, type TestInfo, test } from "@playwright/test";
import type { LessonTransport } from "../../src/data/commands";
import { demoDayOwners, demoWeek } from "../../src/data/demoWeek";
import type { RotaData } from "../../src/data/rota";
import { toXlsx } from "../../src/exports/xlsx";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { expectSections, goSection, INLINE_SECTIONS, LOGISTICS_SECTIONS, noSidewaysScroll } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;

const DECIDERS = "את התשלומים מאשרים צוות לוגיסטיקה והמדריך/ה של כל המחזורים.";
const ARRANGERS = "את ההסעות מסדרים צוות הלוגיסטיקה (והמדריך/ה של כל המחזורים).";

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const nav = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "אזורי המערכת" });
const badge = (page: Page) => nav(page).getByRole("link", { name: /^אישורים/ });
const region = (page: Page) => page.getByRole("region", { name: "בקשות תשלום" });
const requestsList = (page: Page) => region(page).getByRole("list", { name: "בקשות תשלום שממתינות לאישור" });
const request = (page: Page, speaker: string) => requestsList(page).locator("[data-request-row]").filter({ hasText: speaker });
const boardRow = (page: Page, lessonId: number) => page.locator(`li[data-transport-row="${lessonId}"]`);
const counts = (page: Page) => page.locator("[data-board-counts]");
/** A fold, by its summary's words. */
const fold = (page: Page, title: string) => page.locator("details").filter({ has: page.locator("summary", { hasText: title }) });

/** The demo's lessons by place (src/data/demoWeek.ts): the ids the pages' addresses take. */
const lessonAt = (day: number, start: number) => demoWeek().lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson" && l.state === "closed")!.id;

/** Where the focus went after a row (and its buttons) left: never the page itself. */
async function focusKept(page: Page) {
  await expect.poll(() => page.evaluate(() => document.activeElement != null && document.activeElement !== document.body)).toBe(true);
}

/** A step of the lesson page, opened. */
async function payStep(page: Page): Promise<Locator> {
  const s = page.locator('[data-page-step="pay"]');
  const toggle = s.locator("h3 button");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return s;
}

/** «ימים» → a day's tab → a slot's «לשיעור»: the staff's way to a lesson page. */
async function lessonFromDay(page: Page, day: string, speaker: string) {
  await goSection(page, "ימים"); // behind «עוד» below 1024px since «תמונת מצב» came
  await page.getByRole("tablist", { name: "ימי השבוע" }).getByRole("tab", { name: new RegExp(`^${day}`) }).click();
  await page.locator("[data-slot-card]").filter({ hasText: speaker }).getByRole("link", { name: "לשיעור" }).click();
  await expect(page).toHaveURL(/\/lesson\/\d+/);
}

test.describe("demo build — the instructor", () => {
  test("payments asked on their lesson pages — a transport beside one counts nothing —, one decided in its row, two as a batch; the vetting below; the badge counts down to nothing", async ({ page }) => {
    await page.goto(`${demoUrl()}/day/0`);
    // the demo's payment that waits, and a speaker who agreed and waits for the vetting (v14)
    await expect(badge(page)).toHaveAccessibleName("אישורים, 2 ממתינים");

    // Sunday 14:30 «מרצה 07»: a payment — sent for approval from the lesson page, and decided right there too
    await page.locator("[data-slot-card]").filter({ hasText: "מרצה 07" }).getByRole("link", { name: "לשיעור" }).click();
    let pay = await payStep(page);
    let form = pay.getByRole("form", { name: "בקשת תשלום" });
    await form.getByRole("radio", { name: "תשלום", exact: true }).check();
    await form.getByLabel("סכום בשקלים").fill("150");
    await form.getByRole("button", { name: "שליחה לאישור" }).click();
    await expect(toast(page, "בקשת התשלום נשלחה לאישור")).toBeVisible();
    await expect(pay.getByRole("group", { name: "החלטה על הבקשה" })).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 3 ממתינים");
    // v25: a transport asked beside it is no request to approve — logistics arrange it
    const transport = pay.getByRole("form", { name: "בקשת הסעה" });
    await transport.getByRole("radio", { name: "הלוך", exact: true }).check();
    await transport.getByLabel("כתובת איסוף").fill("כתובת לדוגמה 7");
    await transport.getByLabel("שעת איסוף").fill("13:30");
    await transport.getByRole("button", { name: "בקשת הסעה" }).click();
    await expect(toast(page, "ההסעה התבקשה — הלוגיסטיקה תסדר אותה")).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 3 ממתינים");

    // Monday 10:00 «ד״ר מרצה 25»: refused before — asked again as it was
    await lessonFromDay(page, "שני", "מרצה 25");
    pay = await payStep(page);
    form = pay.getByRole("form", { name: "בקשת תשלום" });
    await expect(form.getByLabel("סכום בשקלים")).toHaveValue("300");
    await form.getByRole("button", { name: "בקשה מחדש" }).click();
    await expect(toast(page, "בקשת התשלום נשלחה לאישור")).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 4 ממתינים");

    await badge(page).click();
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(badge(page)).toHaveAttribute("aria-current", "page");
    // one row per payment request, by time; each the lesson's day, time and speaker as a link to its pay step, then the amount
    const rows = requestsList(page).locator("[data-request-row]");
    await expect(rows).toHaveCount(3);
    expect(await rows.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-lesson-id"))))).toEqual([lessonAt(0, 870), lessonAt(1, 510), lessonAt(1, 600)]);
    await expect(request(page, "מרצה 07")).toContainText("בטיפול: חניך/ה ג׳ · 150 ₪");
    await expect(request(page, "מרצה 07")).not.toContainText("הלוך"); // payments only: no transport, no pickup
    await expect(region(page).locator("[data-pickup]")).toHaveCount(0);
    await expect(request(page, "מרצה 04")).toContainText("200 ₪");
    await expect(request(page, "מרצה 04").getByRole("link")).toHaveAttribute("href", `/lesson/${lessonAt(1, 510)}?step=pay`);
    await expect(region(page)).toContainText("אישור אחד מספיק");
    await expect(region(page)).toContainText("הסעות לא מחכות לאישור");
    await noSidewaysScroll(page);

    // one, in its row
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של פרופ׳ מרצה 04" }).click();
    await expect(toast(page, "הבקשה אושרה")).toBeVisible();
    await expect(rows).toHaveCount(2);
    await expect(badge(page)).toHaveAccessibleName("אישורים, 3 ממתינים");
    await focusKept(page);

    // the other two as a batch, with a note to the team
    await page.getByLabel("הערה לאישור (לא חובה, גלויה לצוות)").first().fill("נתון לדוגמה: אושר באצווה");
    const all = page.getByRole("checkbox", { name: "סימון כל הבקשות" });
    await requestsList(page).getByRole("checkbox", { name: "סימון הבקשה של מרצה 07" }).check();
    await expect(page.getByRole("button", { name: "אישור בקשה מסומנת" })).toBeVisible();
    await all.check();
    await page.getByRole("button", { name: "אישור 2 בקשות מסומנות" }).click();
    await expect(toast(page, "2 בקשות אושרו")).toBeVisible();
    await expect(region(page)).toContainText("אין בקשות תשלום שממתינות לאישור.");
    await expect(badge(page)).toHaveAccessibleName("אישורים, 1 ממתין");
    await focusKept(page);

    // the vetting, the instructor's alone: who agreed, her name the way to her page
    const vetting = page.getByRole("group", { name: "מרצים שהסכימו — ממתינים לאישור" });
    await expect(vetting.getByRole("listitem")).toHaveCount(1);
    await expect(vetting.getByRole("link", { name: /מרצה 56/ })).toHaveAttribute("href", "/speakers/56");
    await vetting.getByRole("button", { name: "אישור מרצה 56" }).click();
    await expect(toast(page, "מרצה 56 אושרה")).toBeVisible();
    await expect(page.getByText("אין מרצים שהסכימו ומחכים לאישור.")).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים"); // nothing waits: no count
    await focusKept(page);
    await noSidewaysScroll(page);

    // back on Monday's lesson: approved — with the batch's note
    await lessonFromDay(page, "שני", "מרצה 25");
    pay = await payStep(page);
    await expect(pay.locator("[data-approval]")).toHaveAttribute("data-approval", "approved");
    await expect(pay).toContainText("נתון לדוגמה: אושר באצווה");
  });
});

test.describe("demo build — the instructor's vetting", () => {
  test("who agreed first; the others folded, approved as a batch; a refusal with a word — her chip and «כל הצוות» say so; the badge counts who agreed and the requests", async ({ page }) => {
    await page.goto(`${demoUrl()}/approvals`);
    await expect(badge(page)).toHaveAccessibleName("אישורים, 2 ממתינים");
    const agreed = page.getByRole("group", { name: "מרצים שהסכימו — ממתינים לאישור" });
    await expect(agreed.getByRole("listitem")).toHaveCount(1);
    await expect(agreed.getByRole("listitem")).toContainText("מרצה 56");
    const more = fold(page, "עוד ממתינים לאישור");
    await expect(more.locator("summary")).toHaveText(/עוד ממתינים לאישור\s*4/);
    await noSidewaysScroll(page);

    // four more wait, none of them agreed this edition: a batch, and the badge does not move
    await more.locator("summary").click();
    const rest = page.getByRole("group", { name: "עוד ממתינים לאישור" });
    await expect(rest.getByRole("listitem")).toHaveCount(4);
    await rest.getByLabel("סימון הכול").check();
    await rest.getByRole("button", { name: "אישור 4 מסומנים" }).click();
    await expect(toast(page, "4 מרצים אושרו")).toBeVisible();
    await expect(more.getByText("אין עוד מרצים שממתינים לאישור.")).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 2 ממתינים");
    await focusKept(page);

    // who agreed, not approved, with a word to the team: the badge counts down
    await agreed.getByRole("button", { name: "דחייה מרצה 56" }).click();
    await page.getByRole("group", { name: "דחיית מרצה 56" }).getByLabel("למה? (לא חובה, גלוי לצוות)").fill("נתון לדוגמה: לא השנה");
    await page.getByRole("button", { name: "לא לאשר אותה" }).click();
    await expect(toast(page, "מרצה 56 לא אושרה")).toBeVisible();
    await expect(page.getByText("אין מרצים שהסכימו ומחכים לאישור.")).toBeVisible();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 1 ממתין");
    await focusKept(page);
    await noSidewaysScroll(page);

    // «כל הצוות» and her page say so — and the word to the team, on her chip
    await nav(page).getByRole("link", { name: "מרצים", exact: true }).click();
    await page.getByRole("link", { name: "כל הצוות" }).click();
    const row = page.locator("[data-team-view]").getByRole("region", { name: "מדריך/ה (הדגמה)", exact: true }).locator("li").filter({ hasText: "מרצה 56" });
    await expect(row).toContainText("לא אושרה");
    await row.getByRole("link").click();
    await expect(page).toHaveURL(/\/speakers\/56$/);
    const chip = page.locator("header [data-vetting]");
    await expect(chip).toHaveAttribute("data-vetting", "rejected");
    await expect(chip).toHaveAttribute("title", /«נתון לדוגמה: לא השנה»/);
    await chip.click();
    await expect(page.getByRole("group", { name: "אישור המדריך/ה" })).toContainText("«נתון לדוגמה: לא השנה»");
  });

  test("«אישור באצווה» of who taught in an archive, inside «עוד ממתינים לאישור»: «ביטול» gives the focus back; the badge does not count them", async ({ page }, info) => {
    // an archive edition, through the import (tests/e2e/import.spec.ts walks the rest of it): two who taught in it
    const bytes = toXlsx([
      {
        name: "מעקב",
        headers: ["מרצה", "שיעור ב", "כותרת"],
        rows: [
          ["הרבנית ארכיון אלף", "ראשון 8:30", "שיעור ארכיון א"],
          ["ארכיון בית", "שני 10:00", "שיעור ארכיון ב"],
        ],
      },
    ]);
    await page.goto(`${demoUrl()}/settings/import`);
    await page.locator("summary", { hasText: "קבצים של אשתקד" }).click(); // last year's two files are folded under the candidates
    await page.getByRole("radio", { name: "גיליון המעקב" }).check();
    await page.locator('input[type="file"]').setInputFiles({ name: "מעקב לדוגמה.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from(bytes) });
    await page.getByLabel("שם המחזור בארכיון").fill("ארכיון לדוגמה");
    // checked against the pool by itself: «ייבוא» once it has
    await page.getByRole("button", { name: "ייבוא", exact: true }).click();
    await page.getByRole("group", { name: "אישור", exact: true }).getByRole("button", { name: "ייבוא" }).click();
    await expect(toast(page, "הייבוא נשמר")).toBeVisible();

    await badge(page).click();
    await expect(badge(page)).toHaveAccessibleName("אישורים, 2 ממתינים"); // the imported have no approach this edition
    const more = fold(page, "עוד ממתינים לאישור");
    await more.locator("summary").click();
    const batch = more.getByRole("group", { name: "אישור באצווה: מי שלימד/ה ב-ארכיון לדוגמה" });
    const ask = batch.getByRole("button", { name: "אישור 2 מרצים שלימדו ב-ארכיון לדוגמה" });
    await ask.click();
    const confirm = batch.getByRole("group", { name: "אישור", exact: true });
    await expect(confirm).toContainText("לאשר 2 מרצים שלימדו ב-ארכיון לדוגמה?");
    await confirm.getByRole("button", { name: "ביטול" }).press("Enter");
    await expect(confirm).toHaveCount(0);
    await expect(ask).toBeFocused(); // not the page: the keyboard is where it was
    const rest = more.getByRole("group", { name: "עוד ממתינים לאישור" });
    await expect(rest.getByRole("listitem")).toHaveCount(6); // nothing approved
    await noSidewaysScroll(page);
    // a waiting speaker's name is the way to their page — where the archive's lesson is
    if (info.project.name === "desktop") {
      await rest.getByRole("link", { name: /^ארכיון בית/ }).click();
      await expect(page).toHaveURL(/\/speakers\/\d+$/);
      await expect(page.getByRole("region", { name: "שיעורים במחזורים" })).toContainText("ארכיון לדוגמה");
    }
  });
});


test.describe("demo build — logistics", () => {
  test("«אישורים» in the header counts nothing (v22: a logistics trainee decides none); the payment requests, no buttons, and no vetting", async ({ page }) => {
    await page.goto(`${demoUrl()}/?as=logistics`);
    // phase 4: logistics' own header — «בית» (their home, `/` sends them there), «אישורים», the week to read — and no settings
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics$`));
    await expectSections(page, LOGISTICS_SECTIONS, INLINE_SECTIONS); // the logistics areas: six; below 1024px the row's four and «עוד»
    await expect(badge(page)).toHaveAccessibleName("אישורים"); // v22: what this viewer may act on — nothing
    await badge(page).click();
    // the logistics areas: «אישורים» is «לוגיסטיקה ← מרצים ← בקשות», lit in the header
    await expect(page).toHaveURL(/\/logistics\/speakers\/requests$/);
    await expect(badge(page)).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("navigation", { name: "מרצים" }).getByRole("link", { name: "בקשות" })).toHaveAttribute("aria-current", "page");
    await expect(requestsList(page).locator("[data-request-row]")).toHaveCount(1);
    await expect(request(page, "מרצה 04")).toContainText("200 ₪");
    await expect(region(page).locator("[data-pickup]")).toHaveCount(0); // v25: a payment's page — no pickup
    // v22: the request to read — no approve, no refuse, no batch — and who decides it
    await expect(request(page, "מרצה 04").getByRole("button")).toHaveCount(0);
    await expect(region(page).getByRole("button")).toHaveCount(0);
    await expect(page.locator("[data-read-only]")).toHaveText(DECIDERS);
    // vetting is the instructor's: not a section, not a count
    await expect(page.locator("#vetting")).toHaveCount(0);
    await expect(page.locator("[data-vetting-count]")).toHaveCount(0);
    await expect(page.getByText("עוד ממתינים לאישור")).toHaveCount(0);
    await noSidewaysScroll(page);
    // /approvals itself sends logistics to the same page
    await page.goto(`${demoUrl()}/approvals`);
    await expect(page).toHaveURL(/\/logistics\/speakers\/requests$/);
    await expect(requestsList(page).locator("[data-request-row]")).toHaveCount(1);
    // «אחרי השבוע» and «ימים» are not logistics' pages: their home
    await page.goto(`${demoUrl()}/after`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics$`));
    await expect(page.locator("[data-logistics-home]")).toBeVisible();
  });

  test("v22 «צוות לוגיסטיקה»: the logistics header, «אישורים» counting the payment request — approved there, the badge empties; v25: a logistics trainee's board arranges, and decides no payment", async ({ page }) => {
    // a logistics trainee's board first: the request, «סידור ההסעה» theirs — and no decision of a payment on it
    await page.goto(`${demoUrl()}/logistics/speakers/transports?day=1&as=logistics`);
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday.getByRole("button", { name: "סידור ההסעה: פרופ׳ מרצה 04" })).toBeVisible();
    await expect(monday.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0);
    await expect(monday.getByRole("button", { name: /^(אישור|דחייה)/ })).toHaveCount(0);
    await expect(page.locator("[data-decide-note], [data-arrangers-note]")).toHaveCount(0);

    await page.goto(`${demoUrl()}/?as=logistics_staff`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/logistics$`)); // the logistics persona: their home
    await expectSections(page, LOGISTICS_SECTIONS, INLINE_SECTIONS);
    await expect(badge(page)).toHaveAccessibleName("אישורים, 1 ממתין"); // the payment — not the speaker who waits for the instructor
    await badge(page).click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/requests$/);
    await expect(page.locator("[data-read-only]")).toHaveCount(0);
    await expect(page.locator("#vetting")).toHaveCount(0);
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של פרופ׳ מרצה 04" }).click();
    await expect(toast(page, "הבקשה אושרה")).toBeVisible();
    await expect(region(page)).toContainText("אין בקשות תשלום שממתינות לאישור.");
    await expect(badge(page)).toHaveAccessibleName("אישורים");
    await focusKept(page);
    await noSidewaysScroll(page);
  });

  test("the board: the counts, a day's lanes and their text twin, an early pickup and a return, who is on campus; arranged there (the suggestions), un-arranged and cancelled — each asked once", async ({ page }, info) => {
    const phone = info.project.name === "phone";
    await page.goto(`${demoUrl()}/logistics/speakers/transports?as=logistics_staff`);
    // v25: from the Week — Monday's and Wednesday's asked, Sunday's arranged
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 2 · סודרו 1");
    // the days, each with its count; the first day with a transport opens
    const tabs = page.getByRole("group", { name: "ימים" }).getByRole("button");
    await expect(tabs).toHaveCount(5);
    await expect(page.getByRole("button", { name: "יום ראשון: הסעה אחת" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "יום שלישי: 0 הסעות" })).toBeVisible();
    for (const h of await tabs.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    const sunday = boardRow(page, lessonAt(0, 510));
    await expect(sunday).toHaveAttribute("data-state", "arranged");
    await expect(sunday).toContainText("סודרה");
    await expect(sunday.locator("[data-pickup]")).toHaveText("07:15");
    await expect(sunday.locator("[data-driver]")).toHaveText("נהג/ת לדוגמה");
    // the shifts beside it, never a phone — v20 (plan §ה): no «אחראי/ת משמרת», no lead's badge
    const shifts = page.getByRole("list", { name: "משמרות צוות" });
    await expect(shifts).toContainText("איש/אשת צוות לדוגמה");
    await expect(shifts.locator("[data-shift]").first()).toBeVisible();
    await expect(shifts.locator("[data-lead]")).toHaveCount(0);
    await expect(page.getByText("אחראי/ת")).toHaveCount(0);
    // the addresses and the phones: only when asked
    await expect(page.getByText("טלפון לדוגמה")).toHaveCount(0);
    await expect(page.getByText("כתובת לדוגמה")).toHaveCount(0);
    await noSidewaysScroll(page);

    // Monday: the round trip asked — picked up at 06:10, before the axis begins; the return from the lesson's end
    await page.getByRole("button", { name: "יום שני: הסעה אחת" }).click();
    await expect(page).toHaveURL(/[?&]day=1/);
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday).toContainText("התבקשה — עוד לא סודרה");
    await expect(monday).toContainText("פרופ׳ מרצה 04");
    await expect(monday.locator("[data-pickup]")).toHaveText("06:10 (לפני 06:30)");
    await expect(monday.locator("[data-pickup]")).toHaveAttribute("data-clamped", "true");
    // back from the teaching's end (08:30 + 75 minutes), as the card's time, the speaker's message and the escort's page say
    await expect(monday).toContainText("08:30–09:45");
    await expect(monday.locator("[data-return]")).toHaveText("· חזרה מ-09:45");
    await expect(monday).toContainText("בטיפול");
    await expect(monday).toContainText("מדריך/ה (הדגמה)");
    // v25: who is on campus during the trip — the night staff, then Monday morning's; «ב»'s staff can drive and is there
    await expect(monday.locator("[data-on-campus]")).toContainText("איש/אשת צוות לדוגמה ב׳");
    await expect(monday.locator("[data-on-campus]")).toContainText("מכינות שיכולות להסיע: מכינה לדוגמה ב");
    await expect(monday.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0); // the payment is «אישורים»'s
    await expect(page.getByRole("list", { name: "משמרות צוות" })).toContainText("איש/אשת צוות לדוגמה ב׳");

    const axis = page.locator("[data-board-axis]");
    if (phone) {
      // a phone: one day, the list alone
      await expect(axis).toBeHidden();
    } else {
      // the axis is for the eye: its text twin is the list — one lane per row, a shift lane per shift
      await expect(axis).toBeVisible();
      await expect(axis).toHaveAttribute("aria-hidden", "true");
      const lanes = await axis.locator("[data-lane]").evaluateAll((els) => els.map((e) => e.getAttribute("data-lane")));
      const listed = await page.locator("li[data-transport-row]").evaluateAll((els) => els.map((e) => e.getAttribute("data-transport-row")));
      expect(lanes).toEqual(listed);
      await expect(axis.locator("[data-shift-lane]")).toHaveCount(await page.getByRole("list", { name: "משמרות צוות" }).locator("[data-shift]").count());
      const lane = axis.locator(`[data-lane="${lessonAt(1, 510)}"]`);
      await expect(lane.locator('[data-outbound="bar"]')).toHaveAttribute("data-clamped", "true");
      await expect(lane.locator('[data-outbound="bar"]')).toHaveAttribute("style", /inset-inline-start: 0%/); // from the axis' edge
      await expect(lane.locator("[data-return]").first()).toHaveAttribute("data-return", "585");
      await expect(lane).toContainText("חזרה מ-09:45");
      await expect(lane.locator("[data-teach]")).toHaveAttribute("data-teach", "510-585"); // the lesson's block: its teaching, not the row's 10:00
      // a lane's click: its row in the list takes the focus
      await lane.click();
      await expect(monday).toBeFocused();
    }
    await noSidewaysScroll(page);

    // «סידור ההסעה»: «ביטול» gives the button the focus back; then the driver — a suggestion fills the name — and the time
    const arrangeButton = monday.getByRole("button", { name: "סידור ההסעה: פרופ׳ מרצה 04" });
    await arrangeButton.click();
    const form = monday.getByRole("form", { name: "סידור ההסעה: פרופ׳ מרצה 04" });
    await expect(form.getByLabel("שם הנהג/ת")).toBeFocused();
    await expect(form.getByLabel("שעת איסוף")).toHaveValue("06:10"); // the request's time
    await expect(form).toContainText("כשההסעה מסודרת, דף המלווה מציג את השם והטלפון של הנהג/ת");
    await form.getByRole("button", { name: "ביטול" }).click();
    await expect(form).toHaveCount(0);
    await expect(arrangeButton).toBeFocused();
    await arrangeButton.click();
    // v20: a pickup at 06:10 is checked against Sunday's night shift, then Monday's morning: «איש/אשת צוות לדוגמה ב׳»
    // (06:30–12:00); «ב»'s staff can drive and is on campus that night
    const suggestions = form.locator("[data-driver-suggestions]");
    await expect(suggestions).toContainText("ליל ראשון–שני");
    await expect(suggestions.locator("[data-suggest-staff]")).toHaveText([/^איש\/אשת צוות לדוגמה ב׳\s*06:30–12:00$/]);
    await expect(suggestions.locator("[data-suggest-cohort]")).toHaveText(["צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב"]);
    await suggestions.locator("[data-suggest-staff]").click();
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("איש/אשת צוות לדוגמה ב׳");
    await form.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה ב׳");
    await form.getByLabel("טלפון הנהג/ת").fill("12-34");
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect(form.getByText("מספר הטלפון לא תקין", { exact: false })).toBeVisible(); // said beside the form, nothing sent
    await form.getByLabel("טלפון הנהג/ת").fill("123 456 789");
    await noSidewaysScroll(page);
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect(toast(page, "ההסעה סודרה")).toBeVisible();
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 1 · סודרו 2");
    await expect(monday).toHaveAttribute("data-state", "arranged");
    await expect(monday.locator("[data-driver]")).toHaveText("נהג/ת לדוגמה ב׳");
    await expect(monday).not.toContainText("123 456 789");
    await focusKept(page);

    // «כולל כתובות וטלפונים»: the pickup's address and the driver's phone
    await page.getByRole("checkbox", { name: "כולל כתובות וטלפונים" }).check();
    await expect(monday).toContainText("כתובת לדוגמה");
    await expect(monday).toContainText("123 456 789");

    // «ביטול הסידור» asks once — «חזרה» gives it the focus back; then back to «התבקשה», the driver gone
    const unarrange = monday.getByRole("button", { name: "ביטול הסידור: פרופ׳ מרצה 04" });
    await unarrange.click();
    const ask = monday.getByRole("group", { name: "אישור" });
    await expect(ask).toContainText("לבטל את הסידור? הנהג/ת והטלפון יימחקו, וההסעה תחזור ל«התבקשה».");
    await ask.getByRole("button", { name: "חזרה" }).click();
    await expect(unarrange).toBeFocused();
    await expect(monday).toHaveAttribute("data-state", "arranged"); // nothing was sent
    await unarrange.click();
    await ask.getByRole("button", { name: "ביטול הסידור" }).click();
    await expect(toast(page, "הסידור בוטל — ההסעה חזרה ל«התבקשה»")).toBeVisible();
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 2 · סודרו 1");
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday.locator("[data-driver]")).toHaveCount(0);
    await expect(monday).not.toContainText("123 456 789");
    await focusKept(page);

    // Wednesday: asked, a pickup of its own, no driver yet; the logistics member on the day's shift
    await page.getByRole("button", { name: "יום רביעי: הסעה אחת" }).click();
    const wednesday = boardRow(page, lessonAt(3, 600));
    await expect(wednesday).toHaveAttribute("data-state", "requested");
    await expect(wednesday.locator("[data-pickup]")).toHaveText("08:45");
    await expect(wednesday.locator("[data-driver]")).toHaveCount(0);
    await expect(page.getByRole("list", { name: "משמרות צוות" }).locator("[data-shift]")).toContainText(["לוגיסטיקה (הדגמה)"]);
    // the pickup's address is the handler's: read-only here, «לדף השיעור» for it
    await expect(wednesday.getByRole("link", { name: /^לדף השיעור/ })).toHaveAttribute("href", `/lesson/${lessonAt(3, 600)}?step=pay`);
    await expect(wednesday.getByLabel("כתובת איסוף")).toHaveCount(0);
    await noSidewaysScroll(page);

    // v20 (plan §ו): who could drive — the staff on shift at 08:45 (the logistics member, 08:30–14:30) and the cohorts
    // whose staff can drive and are on campus that morning («ב»); a pick only fills the fields, «ביטול» saves nothing
    const wedArrange = wednesday.getByRole("button", { name: /^סידור ההסעה/ });
    await wedArrange.click();
    const wedForm = wednesday.getByRole("form", { name: /^סידור ההסעה/ });
    const wedSuggestions = wedForm.locator("[data-driver-suggestions]");
    await expect(wedSuggestions).toContainText("במשמרת בשעת האיסוף");
    await expect(wedSuggestions.locator("[data-suggest-staff]")).toHaveText([/^לוגיסטיקה \(הדגמה\)\s*08:30–14:30$/]);
    await expect(wedSuggestions.locator("[data-suggest-cohort]")).toHaveText(["צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב"]);
    for (const b of await wedSuggestions.locator("[data-suggest-staff], [data-suggest-cohort]").all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await wedSuggestions.locator("[data-suggest-staff]").click();
    await expect(wedForm.getByLabel("שם הנהג/ת")).toHaveValue("לוגיסטיקה (הדגמה)");
    await expect(wedSuggestions.getByRole("status")).toHaveText("מולא שם הנהג/ת: לוגיסטיקה (הדגמה). את הטלפון מקלידים.");
    await expect(wedSuggestions.locator("[data-suggest-staff]")).toBeFocused(); // the focus stays on the pick
    await wedSuggestions.locator("[data-suggest-cohort]").click();
    await expect(wedForm.getByLabel("שם הנהג/ת")).toHaveValue("צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב");
    // the demo's contact phone is a placeholder word, not a number: the phone field stays empty, and the line says why
    await expect(wedSuggestions.getByRole("status")).toContainText("לא נראה כמו מספר טלפון — אפשר להקליד");
    await expect(wedForm.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await noSidewaysScroll(page);
    await wedForm.getByRole("button", { name: "ביטול" }).click();
    await expect(wedForm).toHaveCount(0);
    await expect(wedArrange).toBeFocused();
    await expect(wednesday).toHaveAttribute("data-state", "requested"); // nothing was sent

    // «ביטול ההסעה» asks once: the transport goes with its pickup — the day has none left
    await wednesday.getByRole("button", { name: /^ביטול ההסעה/ }).click();
    const cancel = wednesday.getByRole("group", { name: "אישור" });
    await expect(cancel).toContainText("לבטל את ההסעה? היא תימחק עם כתובת ושעת האיסוף");
    await cancel.getByRole("button", { name: "ביטול ההסעה" }).click();
    await expect(toast(page, "ההסעה בוטלה")).toBeVisible();
    await expect(wednesday).toHaveCount(0);
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 1 · סודרו 1");
    await expect(page.getByRole("button", { name: "יום רביעי: 0 הסעות" })).toBeVisible();
    await focusKept(page);

    // «אישורים»: the payment still waits — a transport arranged or cancelled decides none
    await expect(badge(page)).toHaveAccessibleName("אישורים, 1 ממתין");
    await badge(page).click();
    await expect(request(page, "מרצה 04")).toContainText("200 ₪");
  });
});

test.describe("demo build — logistics: a refusal asks once; the lesson page", () => {
  test("«דחייה» asks once and «ביטול» gives the focus back; a payment decided on the lesson page leaves its transport «התבקשה» — the board arranges it, never the lesson page", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics/speakers/transports?day=1&as=logistics_staff`); // v22: «צוות לוגיסטיקה» decide
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 2 · סודרו 1");
    await monday.getByRole("link", { name: /^לדף השיעור/ }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonAt(1, 510)}\\?step=pay$`));
    const pay = await payStep(page);
    const decide = pay.getByRole("group", { name: "החלטה על הבקשה" });
    const reject = decide.getByRole("button", { name: "דחייה" });
    await reject.click();
    await expect(decide).toContainText("לא לאשר את הבקשה? אחר כך אפשר רק לבקש שוב.");
    await expect(decide.getByRole("button", { name: "ביטול" })).toBeFocused();
    await decide.getByRole("button", { name: "ביטול" }).click();
    await expect(reject).toBeFocused();
    await expect(pay.locator("[data-approval]")).toHaveAttribute("data-approval", "pending"); // nothing was decided

    // the transport here: its state and pickup to read — no driver form, no «סודרה» button, only the way to the board
    const transport = pay.getByRole("group", { name: "הסעה" });
    await expect(transport.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "requested");
    await expect(transport.locator("[data-pickup-time]")).toHaveText("06:10");
    await expect(transport.getByRole("button")).toHaveCount(0);
    await expect(pay.getByLabel("שם הנהג/ת")).toHaveCount(0);
    await noSidewaysScroll(page);

    // the payment approved right there: the transport stays «התבקשה» — v25: two things
    await decide.getByRole("button", { name: "אישור הבקשה" }).click();
    await expect(toast(page, "הבקשה אושרה")).toBeVisible();
    await expect(pay.locator("[data-approval]")).toHaveAttribute("data-approval", "approved");
    await expect(transport.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "requested");
    await expect(pay).toHaveAttribute("data-state", "waiting"); // the dot waits for the transport

    // the board says the same, and arranges it there
    await pay.locator("[data-to-board]").click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/transports\?day=1$/);
    await expect(boardRow(page, lessonAt(1, 510))).toHaveAttribute("data-state", "requested");
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 2 · סודרו 1");
    await boardRow(page, lessonAt(1, 510)).getByRole("button", { name: /^סידור ההסעה/ }).click();
    const form = boardRow(page, lessonAt(1, 510)).getByRole("form", { name: /^סידור ההסעה/ });
    await form.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה ב׳");
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect(toast(page, "ההסעה סודרה")).toBeVisible();
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 1 · סודרו 2");
    // and the lesson page: «סודרה», the driver's name and the time — its dot done
    await boardRow(page, lessonAt(1, 510)).getByRole("link", { name: /^לדף השיעור/ }).click();
    const done = await payStep(page);
    await expect(done.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "arranged");
    await expect(done.locator("[data-driver]")).toHaveText("נהג/ת לדוגמה ב׳");
    await expect(done).toHaveAttribute("data-state", "done");
  });
});

test.describe("demo build — a trainee", () => {
  test("never «אישורים»: not in the header, and its address lands on «המרצים שלי»", async ({ page }) => {
    await page.goto(`${demoUrl()}/approvals?as=trainee`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/$`));
    await expect(page.getByRole("heading", { name: "המרצים שלי", level: 2 })).toBeVisible();
    await expect(badge(page)).toHaveCount(0);
  });
});

// ------------------------------------------------------------------ mock build

type Who = { email: string; role: "admin" | "logistics" | "logistics_staff" | "content"; global: boolean; member: number };

/** The demo's week as edition 7, real; two payments waiting (Sunday 14:30 «מרצה 07»; Monday 08:30 «מרצה 04»). */
function realWeek() {
  const week = demoWeek();
  week.edition.id = 7;
  week.edition.kind = "real";
  week.dayOwners = demoDayOwners();
  Object.assign(week.lessons.find((l) => l.id === lessonAt(0, 870))!, { pay_amount: 150, approval: "pending" });
  return week;
}

/** What get_transports_for answers (v25): every transport asked, each with its state and its pickup_min. */
function transportsOf(): LessonTransport[] {
  return [
    { lesson_id: lessonAt(0, 510), pickup_address: "כתובת לדוגמה", pickup_time: "07:15", driver_name: "נהג/ת מהשרת", driver_phone: null, arranged: true, state: "arranged", pickup_min: 435 },
    { lesson_id: lessonAt(1, 510), pickup_address: "כתובת לדוגמה", pickup_time: "08:00", driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: 480 },
    { lesson_id: lessonAt(3, 600), pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: null },
  ];
}

async function signedIn(page: Page, who: Who, week = realWeek()) {
  const sb = new FakeSupabase({
    status: 200,
    body: {
      status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email: who.email, display_name: "חבר/ת צוות לדוגמה", global_admin: who.global,
      memberships: [{ edition_id: who.global ? null : 7, role: who.role, member_id: who.member }],
    },
  });
  sb.answers.set("editions", [week.edition]);
  sb.answers.set("load_week", week);
  sb.answers.set("get_transports_for", transportsOf());
  sb.answers.set("load_rota", { cohorts: [], cohortDuties: [], presence: [], groups: [], duties: [], assignments: [], staff: [], prep: [], meals: [], mealItems: [], shopRuns: [], shopExtras: [] } satisfies RotaData);
  for (const fn of ["decide_payments", "set_transport_driver"]) sb.answers.set(fn, null);
  await sb.attach(page);
  const session = await signIn(page, who.email);
  sb.token = session.access_token;
  return { sb, week, session };
}

/** The week with Wednesday 10:00's transport arranged (the lesson's own state — what the board's row reads). */
function wednesdayArranged() {
  const week = realWeek();
  week.lessons.find((l) => l.id === lessonAt(3, 600))!.transport_arranged = true;
  return week;
}

/**
 * v20: a rota for the driver's suggestions (load_rota's answer — names only, never a phone): on Wednesday the logistics
 * member 08:30–14:30 and a named member 14:30–22:30; «א» on campus that morning but its staff cannot drive, «ב» can and
 * is there, «ג» can and is there only on Tuesday.
 */
function suggestRota(): RotaData {
  const cohort = (id: number, letter: string, can_drive: boolean, contact_name: string | null) => ({
    id, edition_id: 7, letter, name: `מכינה לדוגמה ${letter}`, trainees: 10, diet_veg: null, diet_gf: null, diet_both: null, contact_name, sort: id, can_drive,
  });
  return {
    cohorts: [cohort(1, "א", false, "איש/אשת קשר לדוגמה א"), cohort(2, "ב", true, "איש/אשת קשר לדוגמה ב"), cohort(3, "ג", true, null)],
    cohortDuties: [],
    presence: [
      { cohort_id: 1, day: 3, shift: 0 },
      { cohort_id: 2, day: 3, shift: 0 },
      { cohort_id: 3, day: 2, shift: 0 },
    ],
    groups: [],
    duties: [],
    assignments: [],
    staff: [
      { id: 41, edition_id: 7, day: 3, start_min: 510, end_min: 870, member_id: 5, name: "לוגיסטיקה (הדגמה)", cohort_id: null, note: null },
      { id: 42, edition_id: 7, day: 3, start_min: 870, end_min: 1350, member_id: null, name: "איש/אשת צוות לדוגמה", cohort_id: null, note: null },
    ],
    prep: [], meals: [], mealItems: [], shopRuns: [], shopExtras: [],
  };
}

/** Every call of these functions carried the member's own token. */
function tokens(sb: FakeSupabase, token: string, fns: string[]) {
  for (const fn of fns) {
    const calls = sb.calls.filter((c) => c.path === `/rest/v1/rpc/${fn}`);
    expect(calls.length, fn).toBeGreaterThan(0);
    for (const c of calls) expect(c.auth, fn).toBe(`Bearer ${token}`);
  }
}

function desktopOnly(info: TestInfo) {
  test.skip(info.project.name !== "desktop", "one width is enough for the wire format and the permissions");
}

test.describe("mock build", () => {
  test("a global admin: decide_payments from the approvals page (one, a batch, a refusal) — no transport read there; on the board set_transport_driver arranges (the time always), edits only what changed, un-arranges and cancels", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page, { email: "admin@example.org", role: "admin", global: true, member: 1 });
    await page.goto(`${mockUrl()}/approvals`);
    await expect(request(page, "מרצה 04")).toContainText("200 ₪");
    // v25: a payment's page — no transport read, one lesson or the edition's
    await expect(region(page).locator("[data-pickup]")).toHaveCount(0);
    expect(sb.rpc.get("get_transports_for")).toBeUndefined();
    expect(sb.rpc.get("get_transport_details")).toBeUndefined();

    // one, with a note
    await page.getByLabel("הערה לאישור (לא חובה, גלויה לצוות)").first().fill("נתון לדוגמה");
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של פרופ׳ מרצה 04" }).click();
    await expect.poll(() => sb.rpc.get("decide_payments")?.length ?? 0).toBe(1);
    expect(sb.rpc.get("decide_payments")![0]).toEqual({ p_lessons: [lessonAt(1, 510)], p_versions: [1], p_decision: "approved", p_note: "נתון לדוגמה" });
    // (this fake database answers the same week again: both still wait) — a batch of both, in the rows' order
    await page.getByRole("checkbox", { name: "סימון כל הבקשות" }).check();
    await page.getByRole("button", { name: "אישור 2 בקשות מסומנות" }).click();
    await expect.poll(() => sb.rpc.get("decide_payments")?.length ?? 0).toBe(2);
    expect(sb.rpc.get("decide_payments")![1]).toEqual({ p_lessons: [lessonAt(0, 870), lessonAt(1, 510)], p_versions: [1, 1], p_decision: "approved", p_note: null });
    // a refusal, with why
    await requestsList(page).getByRole("button", { name: "דחיית הבקשה של מרצה 07" }).click();
    await page.getByRole("group", { name: "דחיית הבקשה של מרצה 07" }).getByLabel("למה? (לא חובה, גלוי לצוות)").fill("נתון לדוגמה: לבדוק שוב");
    await page.getByRole("button", { name: "לא לאשר" }).click();
    await expect.poll(() => sb.rpc.get("decide_payments")?.length ?? 0).toBe(3);
    expect(sb.rpc.get("decide_payments")![2]).toEqual({ p_lessons: [lessonAt(0, 870)], p_versions: [1], p_decision: "rejected", p_note: "נתון לדוגמה: לבדוק שוב" });

    // the board: Monday's arranged — the driver, the phone, and the request's time with its minute
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=1`);
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(monday.locator("[data-pickup]")).toHaveText("08:00");
    await expect(monday.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0); // no payment decided on the board
    await monday.getByRole("button", { name: /^סידור ההסעה/ }).click();
    await monday.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה");
    await monday.getByLabel("טלפון הנהג/ת").fill("123 456 789");
    await monday.getByRole("form").getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(1);
    expect(sb.rpc.get("set_transport_driver")![0]).toEqual({
      p_lesson: lessonAt(1, 510), p_fields: { driver_name: "נהג/ת לדוגמה", driver_phone: "123 456 789", pickup_time: "08:00", pickup_min: 480, arranged: true },
    });

    // Wednesday's, asked with no time: the time is needed — said, nothing sent; then a time of logistics' own
    await page.getByRole("button", { name: "יום רביעי: הסעה אחת" }).click();
    const wednesday = boardRow(page, lessonAt(3, 600));
    await wednesday.getByRole("button", { name: /^סידור ההסעה/ }).click();
    const wedForm = wednesday.getByRole("form", { name: /^סידור ההסעה/ });
    await wedForm.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה");
    await wedForm.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect(wedForm.getByRole("alert")).toHaveText("כדי לסדר את ההסעה צריך שעת איסוף.");
    expect(sb.rpc.get("set_transport_driver")).toHaveLength(1);
    await wedForm.getByLabel("שעת איסוף").fill("08:45");
    await wedForm.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(2);
    expect(sb.rpc.get("set_transport_driver")![1]).toEqual({ p_lesson: lessonAt(3, 600), p_fields: { driver_name: "נהג/ת לדוגמה", pickup_time: "08:45", pickup_min: 525, arranged: true } });

    // Sunday's, arranged already: a new name alone is all that goes; then «ביטול הסידור», then «ביטול ההסעה»
    await page.getByRole("button", { name: "יום ראשון: הסעה אחת" }).click();
    const sunday = boardRow(page, lessonAt(0, 510));
    await sunday.getByRole("button", { name: /^עריכת הסידור/ }).click();
    await sunday.getByLabel("שם הנהג/ת").fill("נהג/ת אחר/ת לדוגמה");
    await sunday.getByRole("button", { name: "שמירה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(3);
    expect(sb.rpc.get("set_transport_driver")![2]).toEqual({ p_lesson: lessonAt(0, 510), p_fields: { driver_name: "נהג/ת אחר/ת לדוגמה" } });
    await sunday.getByRole("button", { name: /^ביטול הסידור/ }).click();
    await sunday.getByRole("group", { name: "אישור" }).getByRole("button", { name: "ביטול הסידור" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(4);
    expect(sb.rpc.get("set_transport_driver")![3]).toEqual({ p_lesson: lessonAt(0, 510), p_fields: { arranged: false } });
    await sunday.getByRole("button", { name: /^ביטול ההסעה/ }).click();
    await sunday.getByRole("group", { name: "אישור" }).getByRole("button", { name: "ביטול ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(5);
    expect(sb.rpc.get("set_transport_driver")![4]).toEqual({ p_lesson: lessonAt(0, 510), p_fields: { cancel: true } });

    tokens(sb, session.access_token, ["decide_payments", "set_transport_driver", "get_transports_for", "load_rota"]);
    // the pickup's request is the handler's: never written from these pages, nor through the dropped whole-details call
    for (const fn of ["set_transport_request", "set_transport_details", "set_payment"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });

  test("«צוות לוגיסטיקה» (v22; v25): decide_payments from «אישורים», set_transport_driver from the board — the lesson page arranges nothing; never set_transport_request, set_transport_details or the vetting", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page, { email: "logistics.staff@example.org", role: "logistics_staff", global: false, member: 6 });
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`)); // their home (phase 4)
    await expectSections(page, LOGISTICS_SECTIONS, INLINE_SECTIONS); // the logistics areas: six; below 1024px the row's four and «עוד»
    await expect(badge(page)).toHaveAccessibleName("אישורים, 2 ממתינים"); // the two payments: no vetting is counted
    await badge(page).click();
    await expect(page.locator("#vetting")).toHaveCount(0);
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של מרצה 07" }).click();
    await expect.poll(() => sb.rpc.get("decide_payments")).toEqual([{ p_lessons: [lessonAt(0, 870)], p_versions: [1], p_decision: "approved", p_note: null }]);

    await nav(page).getByRole("link", { name: "בית", exact: true }).click();
    await expect(page).toHaveURL(/\/logistics$/);
    await page.getByRole("navigation", { name: "לוגיסטיקה" }).getByRole("link", { name: "מרצים" }).click();
    await page.getByRole("navigation", { name: "מרצים" }).getByRole("link", { name: "הסעות" }).click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/transports$/);
    await page.getByRole("button", { name: "יום רביעי: הסעה אחת" }).click();
    const wednesday = boardRow(page, lessonAt(3, 600));
    await wednesday.getByRole("button", { name: /^סידור ההסעה/ }).click();
    await wednesday.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה");
    await wednesday.getByLabel("שעת איסוף").fill("08:45");
    await wednesday.getByRole("form").getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")).toEqual([{ p_lesson: lessonAt(3, 600), p_fields: { driver_name: "נהג/ת לדוגמה", pickup_time: "08:45", pickup_min: 525, arranged: true } }]);

    // the lesson page: the payment to decide; the transport to read — no request form, no driver form, the way to the board
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "08:00", driver_name: null, driver_phone: null, arranged: false });
    await page.goto(`${mockUrl()}/lesson/${lessonAt(1, 510)}?step=pay`);
    const pay = page.locator('[data-page-step="pay"]');
    await expect(pay.getByRole("group", { name: "החלטה על הבקשה" })).toBeVisible();
    await expect(pay.getByRole("form", { name: "בקשת תשלום" })).toHaveCount(0);
    await expect(pay.getByRole("form", { name: "בקשת הסעה" })).toHaveCount(0);
    await expect(pay.getByLabel("כתובת איסוף")).toHaveCount(0);
    const transport = pay.getByRole("group", { name: "הסעה" });
    await expect(transport.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "requested");
    await expect(transport.getByRole("button")).toHaveCount(0);
    await expect(pay.locator("[data-to-board]")).toHaveAttribute("href", "/logistics/speakers/transports?day=1");

    tokens(sb, session.access_token, ["decide_payments", "set_transport_driver", "get_transports_for", "get_transport_details"]);
    expect(sb.rpc.get("set_transport_driver")).toHaveLength(1); // the board's alone
    for (const fn of ["set_transport_request", "set_transport_details", "set_payment", "vet_speakers"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });

  test("v20 on the wire: the driver's suggestions — a staff pick fills the name, a cohort pick the cohort and its contact (the phone read through get_rota_contacts on that click alone); arranged through set_transport_driver, nothing else new", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 });
    const wed = lessonAt(3, 600);
    sb.answers.set("get_transports_for", [
      { lesson_id: wed, pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: 525 },
    ] satisfies LessonTransport[]);
    sb.answers.set("load_rota", suggestRota());
    sb.answers.set("get_rota_contacts", [
      { group_id: 11, head_phone: "000-000-0011" },
      { cohort_id: 2, phone: "000-000-0077" },
    ]);
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=3`);
    const row = boardRow(page, wed);
    await expect(row.locator("[data-pickup]")).toHaveText("08:45");
    // v25: who is on campus during the trip, on the row itself
    await expect(row.locator("[data-on-campus]")).toContainText("לוגיסטיקה (הדגמה)");
    await expect(row.locator("[data-on-campus]")).toContainText("מכינות שיכולות להסיע: מכינה לדוגמה ב");
    await row.getByRole("button", { name: /^סידור ההסעה/ }).click();
    const form = row.getByRole("form", { name: /^סידור ההסעה/ });
    const suggestions = form.locator("[data-driver-suggestions]");
    // on shift during the trip (08:45 to 10:00): the logistics member — not the afternoon's; the cohort that can drive and is
    // on campus that morning — not «ג» (another day), not «א» (cannot drive)
    await expect(suggestions.locator("[data-suggest-staff]")).toHaveText([/^לוגיסטיקה \(הדגמה\)\s*08:30–14:30$/]);
    await expect(suggestions.locator("[data-suggest-cohort]")).toHaveText(["צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב"]);
    expect(sb.rpc.get("get_rota_contacts")).toBeUndefined(); // nothing read before a pick
    await suggestions.locator("[data-suggest-staff]").click();
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("לוגיסטיקה (הדגמה)");
    expect(sb.rpc.get("get_rota_contacts")).toBeUndefined(); // a staff pick reads nothing
    await suggestions.locator("[data-suggest-cohort]").click();
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0077");
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב");
    await expect(suggestions.getByRole("status")).toHaveText("מולאו השם והטלפון של איש/אשת הקשר של מכינה לדוגמה ב.");
    expect(sb.rpc.get("get_rota_contacts")).toEqual([{ p_edition: 7 }]); // on that click, once
    // the review: a staff pick after it empties the phone — the contact's number never stays beside another name
    await suggestions.locator("[data-suggest-staff]").click();
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("לוגיסטיקה (הדגמה)");
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await expect(suggestions.getByRole("status")).toHaveText("מולא שם הנהג/ת: לוגיסטיקה (הדגמה). את הטלפון מקלידים.");
    // and back to the cohort: its contact's phone again, read on that click
    await suggestions.locator("[data-suggest-cohort]").click();
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0077");
    expect(sb.rpc.get("get_rota_contacts")).toHaveLength(2);
    expect(sb.rpc.get("set_transport_driver")).toBeUndefined(); // a pick only fills the fields
    const before = new Set(sb.rpc.keys());
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect(toast(page, "ההסעה סודרה")).toBeVisible();
    expect(sb.rpc.get("set_transport_driver")).toEqual([
      {
        p_lesson: wed,
        p_fields: { driver_name: "צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב", driver_phone: "000-000-0077", pickup_time: "08:45", pickup_min: 525, arranged: true },
      },
    ]);
    // nothing else new: no table written, no link to a shift or a cohort stored; the phone not read again
    await page.waitForLoadState("networkidle");
    expect([...sb.rpc.keys()].filter((k) => !before.has(k))).toEqual(["set_transport_driver"]);
    expect(sb.writes).toEqual([]);
    expect(sb.rpc.get("get_rota_contacts")).toHaveLength(2);
    tokens(sb, session.access_token, ["get_rota_contacts", "set_transport_driver", "load_rota", "get_transports_for"]);
  });

  test("the review: a staff pick on an arranged transport whose driver has a phone — the new name is saved with no phone, never the one before", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 }, wednesdayArranged());
    const wed = lessonAt(3, 600);
    sb.answers.set("get_transports_for", [
      { lesson_id: wed, pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name: "נהג/ת לדוגמה א", driver_phone: "000-000-0001", arranged: true, state: "arranged", pickup_min: 525 },
    ] satisfies LessonTransport[]);
    sb.answers.set("load_rota", suggestRota());
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=3`);
    const row = boardRow(page, wed);
    await row.getByRole("button", { name: /^עריכת הסידור/ }).click();
    const form = row.getByRole("form", { name: /^עריכת הסידור/ });
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0001");
    await form.locator("[data-driver-suggestions] [data-suggest-staff]").click();
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("לוגיסטיקה (הדגמה)");
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await form.getByRole("button", { name: "שמירה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(1);
    expect(sb.rpc.get("set_transport_driver")![0]).toEqual({ p_lesson: wed, p_fields: { driver_name: "לוגיסטיקה (הדגמה)", driver_phone: null } });
  });

  test("the last review: a pick of the driver a v24 row kept keeps the phone — a staff member's, and a cohort's whose contact has no phone; arranged with the time alone", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 });
    const wed = lessonAt(3, 600);
    const cohortFill = "צוות מכינה לדוגמה ב — איש/אשת קשר: איש/אשת קשר לדוגמה ב";
    // a row from before v25: a driver written, never «סודר» — moved over as «התבקשה», its driver kept
    const saved = (driver_name: string, driver_phone: string): LessonTransport[] => [
      { lesson_id: wed, pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name, driver_phone, arranged: false, state: "requested", pickup_min: 525 },
    ];
    const arranged = { p_lesson: wed, p_fields: { pickup_time: "08:45", pickup_min: 525, arranged: true } };
    sb.answers.set("load_rota", suggestRota());
    sb.answers.set("get_rota_contacts", [{ group_id: 11, head_phone: "000-000-0011" }]); // no phone kept for «ב»'s contact
    const row = boardRow(page, wed);
    const form = row.getByRole("form", { name: /^סידור ההסעה/ });
    const suggestions = form.locator("[data-driver-suggestions]");

    // a staff member saved with a phone typed by hand: that member picked again
    sb.answers.set("get_transports_for", saved("לוגיסטיקה (הדגמה)", "000-000-0001"));
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=3`);
    await row.getByRole("button", { name: /^סידור ההסעה/ }).click();
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0001");
    await suggestions.locator("[data-suggest-staff]").click();
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue("לוגיסטיקה (הדגמה)");
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0001");
    await expect(suggestions.getByRole("status")).toHaveText("מולא שם הנהג/ת: לוגיסטיקה (הדגמה). השם כבר בשדה, והטלפון שבשדה נשאר.");
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(1);
    expect(sb.rpc.get("set_transport_driver")![0]).toEqual(arranged);

    // a cohort saved with a phone typed by hand (its contact keeps none): the cohort picked again
    sb.answers.set("get_transports_for", saved(cohortFill, "000-000-0099"));
    await page.reload();
    await row.getByRole("button", { name: /^סידור ההסעה/ }).click();
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0099");
    await suggestions.locator("[data-suggest-cohort]").click();
    await expect(suggestions.getByRole("status")).toHaveText("מולא שם הנהג/ת. לאיש/אשת הקשר של מכינה לדוגמה ב לא שמור טלפון — השם כבר בשדה, והטלפון שבשדה נשאר.");
    await expect(form.getByLabel("שם הנהג/ת")).toHaveValue(cohortFill);
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("000-000-0099");
    // another name still empties it (the review): the staff member, then the cohort again — nothing of the typed phone left
    await suggestions.locator("[data-suggest-staff]").click();
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await suggestions.locator("[data-suggest-cohort]").click();
    await expect(suggestions.getByRole("status")).toHaveText("מולא שם הנהג/ת. לאיש/אשת הקשר של מכינה לדוגמה ב לא שמור טלפון — אפשר להקליד.");
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await form.getByLabel("טלפון הנהג/ת").fill("000-000-0099");
    await form.getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(2);
    expect(sb.rpc.get("set_transport_driver")![1]).toEqual(arranged);
  });

  test("the last review: the board read again while the arrangement's form is open — «שמירה» sends what this form changed, never undoes another device's phone", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 }, wednesdayArranged());
    const wed = lessonAt(3, 600);
    const row0 = { lesson_id: wed, pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name: "נהג/ת לדוגמה א", driver_phone: null, arranged: true, state: "arranged", pickup_min: 525 } satisfies LessonTransport;
    sb.answers.set("get_transports_for", [row0]);
    sb.answers.set("load_rota", suggestRota());
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=3`);
    const row = boardRow(page, wed);
    await row.getByRole("button", { name: /^עריכת הסידור/ }).click();
    const form = row.getByRole("form", { name: /^עריכת הסידור/ });
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await page.waitForLoadState("networkidle");
    await expect(form.locator("[data-driver-moved-on]")).toHaveCount(0);
    // meanwhile another device saves the phone; this tab comes back into view and reads the board again
    const reads = sb.rpc.get("get_transports_for")?.length ?? 0;
    sb.answers.set("get_transports_for", [{ ...row0, driver_phone: "000-000-0002" }]);
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect.poll(() => sb.rpc.get("get_transports_for")?.length ?? 0).toBe(reads + 1);
    await expect(form.locator("[data-driver-moved-on]")).toHaveText("פרטי ההסעה השתנו במכשיר אחר מאז שהטופס נפתח. השמירה שולחת רק את מה ששונה כאן. כדי לראות מה נשמר — «ביטול», ופותחים שוב.");
    // the form still shows what it opened on; only the time is changed here
    await expect(form.getByLabel("טלפון הנהג/ת")).toHaveValue("");
    await form.getByLabel("שעת איסוף").fill("08:50");
    await form.getByRole("button", { name: "שמירה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")?.length ?? 0).toBe(1);
    expect(sb.rpc.get("set_transport_driver")![0]).toEqual({ p_lesson: wed, p_fields: { pickup_time: "08:50", pickup_min: 530 } });
  });

  test("the board when its one transports read fails: it says so, and never what only that read can say — the states are the Week's — then reads again", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 });
    sb.answers.delete("get_transports_for"); // the fake answers 404: the read is refused
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=0`);
    await expect(page.getByRole("alert").filter({ hasText: "לא הצלחנו לטעון את פרטי ההסעות." })).toBeVisible();
    await expect(counts(page)).toHaveText("התבקשו ועוד לא סודרו 2 · סודרו 1"); // v25: the Week says it
    const sunday = boardRow(page, lessonAt(0, 510));
    await expect(sunday).toHaveAttribute("data-state", "arranged");
    await expect(sunday.locator("[data-pickup]")).toHaveText("לא נטען"); // never «טוען…» for ever
    await expect(sunday.locator("[data-driver]")).toHaveCount(0); // the driver is the read's
    await expect(sunday.getByRole("button", { name: /^(עריכת הסידור|ביטול)/ })).toHaveCount(0); // nothing to edit against
    sb.answers.set("get_transports_for", transportsOf());
    await page.getByRole("alert").getByRole("button", { name: "לנסות שוב" }).click();
    await expect(sunday.locator("[data-pickup]")).toHaveText("07:15");
    await expect(sunday.locator("[data-driver]")).toHaveText("נהג/ת מהשרת");
  });

  test("a decision someone else made first: refused as stale — one line says so, the week is read again, and the next try goes at the new version", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "logistics.staff@example.org", role: "logistics_staff", global: false, member: 6 });
    // meanwhile the handler changed Monday's request: the database holds version 2
    const changed = realWeek();
    Object.assign(changed.lessons.find((l) => l.id === lessonAt(1, 510))!, { version: 2, pay_amount: 250 });
    let refused = false;
    await page.route("**/rest/v1/rpc/decide_payments", async (route) => {
      if (refused) return route.fallback();
      refused = true;
      sb.answers.set("load_week", changed);
      await route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "P0001", message: "stale", details: null, hint: null }) });
    });
    await page.goto(`${mockUrl()}/approvals`);
    await expect(request(page, "מרצה 04")).toContainText("200 ₪");
    const reads = sb.count("/rest/v1/rpc/load_week");
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של פרופ׳ מרצה 04" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "מישהו אחר עדכן את זה הרגע. הנתונים נטענו מחדש — אפשר לנסות שוב." })).toBeVisible();
    await expect(page.getByText("stale")).toHaveCount(0);
    await expect(request(page, "מרצה 04")).toContainText("250 ₪"); // the request as it now stands
    expect(sb.count("/rest/v1/rpc/load_week")).toBeGreaterThan(reads);
    await focusKept(page);
    await requestsList(page).getByRole("button", { name: "אישור הבקשה של פרופ׳ מרצה 04" }).click();
    // (the refused call was answered above: the fake database records the second one alone)
    await expect.poll(() => sb.rpc.get("decide_payments")).toEqual([{ p_lessons: [lessonAt(1, 510)], p_versions: [2], p_decision: "approved", p_note: null }]);
  });

  test("an edition's admin reads the payments — no buttons, who decides them (v22) — and how many wait for the instructor's vetting; reads the board and arranges nothing (v25); the badge counts nothing", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "staff@example.org", role: "admin", global: false, member: 1 });
    await page.goto(`${mockUrl()}/approvals`);
    await expect(badge(page)).toHaveAccessibleName("אישורים"); // v18–v21: the two requests; v22: nothing this viewer decides
    await expect(requestsList(page).locator("[data-request-row]")).toHaveCount(2);
    await expect(requestsList(page).getByRole("button")).toHaveCount(0);
    await expect(page.locator("[data-read-only]")).toHaveText(DECIDERS);
    await expect(page.locator("#vetting")).toHaveCount(0);
    await expect(page.locator("[data-vetting-count]")).toHaveText("מרצה אחד/ת שהסכים/ה מחכה לאישור המדריך/ה.");
    await expect(page.getByRole("button", { name: /^אישור מרצה/ })).toHaveCount(0);
    // the lesson page: the payment to read, no decision, the line who decides; the transport theirs to ask — not to arrange
    await page.goto(`${mockUrl()}/lesson/${lessonAt(1, 510)}?step=pay`);
    const pay = page.locator('[data-page-step="pay"]');
    await expect(pay.locator("[data-decide-note]")).toHaveText(DECIDERS);
    await expect(pay.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0);
    await expect(pay.locator("[data-to-board]")).toHaveCount(0);
    // the board: to read — who arranges, no button
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=1`);
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday.getByRole("button")).toHaveCount(0);
    await expect(page.locator("[data-arrangers-note]")).toHaveText(ARRANGERS);
    for (const fn of ["vet_speakers", "decide_payments", "set_transport_driver"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });

  test("a logistics trainee (v22; v25): the payments with no button — the badge counts nothing; the board theirs to arrange, the lesson page decides nothing", async ({ page }, info) => {
    desktopOnly(info);
    const { sb, session } = await signedIn(page, { email: "logistics@example.org", role: "logistics", global: false, member: 5 });
    await page.goto(mockUrl());
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/logistics$`));
    await expect(badge(page)).toHaveAccessibleName("אישורים");
    await badge(page).click();
    await expect(requestsList(page).locator("[data-request-row]")).toHaveCount(2);
    await expect(region(page).getByRole("button")).toHaveCount(0);
    await expect(page.getByRole("checkbox", { name: "סימון כל הבקשות" })).toHaveCount(0);
    await expect(page.locator("[data-read-only]")).toHaveText(DECIDERS);
    // the board: Monday's to arrange, no payment decision
    await page.goto(`${mockUrl()}/logistics/speakers/transports?day=1`);
    const monday = boardRow(page, lessonAt(1, 510));
    await expect(monday).toHaveAttribute("data-state", "requested");
    await expect(monday.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0);
    await expect(page.locator("[data-arrangers-note]")).toHaveCount(0);
    await monday.getByRole("button", { name: /^סידור ההסעה/ }).click();
    await monday.getByLabel("שם הנהג/ת").fill("נהג/ת לדוגמה");
    await monday.getByRole("form").getByRole("button", { name: "סידור ההסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_driver")).toEqual([{ p_lesson: lessonAt(1, 510), p_fields: { driver_name: "נהג/ת לדוגמה", pickup_time: "08:00", pickup_min: 480, arranged: true } }]);
    // the lesson page: the payment and the pickup to read, no decision
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "08:00", driver_name: null, driver_phone: null, arranged: false });
    await page.goto(`${mockUrl()}/lesson/${lessonAt(1, 510)}?step=pay`);
    const pay = page.locator('[data-page-step="pay"]');
    await expect(pay.getByRole("group", { name: "הסעה" }).locator("[data-pickup-time]")).toHaveText("08:00");
    await expect(pay.getByRole("group", { name: "החלטה על הבקשה" })).toHaveCount(0);
    await expect(pay.locator("[data-decide-note]")).toHaveText(DECIDERS);
    tokens(sb, session.access_token, ["set_transport_driver", "get_transports_for"]);
    for (const fn of ["decide_payments", "set_transport_request", "set_transport_details", "set_payment", "vet_speakers"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });

  test("a trainee never sees «אישורים»: not in the header, its address lands home, nothing read for it", async ({ page }, info) => {
    desktopOnly(info);
    const { sb } = await signedIn(page, { email: "trainee@example.org", role: "content", global: false, member: 2 });
    await page.goto(`${mockUrl()}/approvals`);
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/$`));
    await expect(nav(page).getByRole("link")).toHaveText(["המרצים שלי", "מרצים", "השבוע", "עזרה"]);
    await page.goto(`${mockUrl()}/logistics/speakers/transports`);
    await expect(page).toHaveURL(new RegExp(`${mockUrl()}/$`));
    for (const fn of ["get_transports_for", "decide_payments", "set_transport_driver"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });
});
