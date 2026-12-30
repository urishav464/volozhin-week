// The two homes that follow the speakers («הבית לפי מרצים — שלב א»), in a real browser. Demo build `?as=trainee`
// (src/data/demoPort.ts, seedDemoTrainee): «חניך/ה א׳» (member 2, content) has a speaker in every part of «המרצים שלי» —
// «התור שלי» in working order, «מחכה לאחרים» by whom, «נסגר» and «סירבו» folded — each row with ONE button that lands on
// the speaker's page or the lesson's at the right step; the status line's two links; no tabs, no partner, no «ראיתי».
// The default demo (the instructor, a global admin): «תמונת מצב» (`/overview`) — every funnel number opens «כל הצוות»
// at that stage with its chip, a day opens «ימים», «מחכה לי» by role, a handler's row opens their block. `/myday` only
// redirects home; `/grid` and «השבוע» to read as before (no day marked as anyone's); «עזרה» per role. Mock build: a
// trainee with no speakers yet (the empty state), an edition's admin (no vetting, no payments under «מחכה לי»), and
// that neither home calls anything but the Week.
import { expect, type Page, test } from "@playwright/test";
import { demoWeek, seedDemoTrainee } from "../../src/data/demoWeek";
import { MINE_GROUPS } from "../../src/domain/mine";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { expectSections, INLINE_SECTIONS, noSidewaysScroll, STAFF_SECTIONS } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;

const nav = (page: Page) => page.getByRole("banner").getByRole("navigation", { name: "אזורי המערכת" });
const row = (page: Page, speakerId: number) => page.locator(`[data-pipe-row="${speakerId}"]`);
const group = (page: Page, hook: string) => page.locator(`[data-home-group="${hook}"]`);

/** The trainee demo's week, as the browser has it: the closed lesson a speaker teaches. */
const traineeDemo = (() => {
  const week = demoWeek();
  seedDemoTrainee(week);
  return week;
})();
const lessonOf = (speakerId: number) => traineeDemo.lessons.find((l) => l.state === "closed" && traineeDemo.lessonSpeakers.some((x) => x.lesson_id === l.id && x.speaker_id === speakerId))!.id;

test.describe("demo build — a trainee's home", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${demoUrl()}/?as=trainee`);
    await expect(page.getByRole("heading", { name: "המרצים שלי", level: 2 })).toBeVisible();
  });

  test("«המרצים שלי»: four links, «התור שלי» in working order, «מחכה לאחרים» by whom, «נסגר» and «סירבו» folded — no day, no partner, and it fits", async ({ page }) => {
    await expect(nav(page).getByRole("link")).toHaveText(["המרצים שלי", "מרצים", "השבוע", "עזרה"]);
    await expect(nav(page).getByRole("link", { name: "המרצים שלי" })).toHaveAttribute("aria-current", "page");
    // the queue, in the order of the work — each step its own words and its speakers; v26: «לחזור ב-» today and past it
    // first («מרצה 45», to try again today; «מרצה 37», to call, a day late), each row saying its own step
    const queue = page.getByRole("region", { name: /^התור שלי/ });
    expect(await queue.locator("[data-home-group]").evaluateAll((els) => els.map((e) => e.getAttribute("data-home-group")))).toEqual([
      "today", "late", "call", "availability", "schedule", "pay_refused", "pay_ask", "send", "escort",
    ]);
    await expect(queue.locator("[data-home-group] h4")).toHaveText([
      /^להיום/, /^באיחור/, /^להתקשר/, /^לעדכן זמינות/, /^לשבץ ולסגור שעה/, /^התשלום לא אושר: לעדכן את הבקשה/, /^לקבוע תשלום והסעה/, /^לשלוח סיכום/, /^חסר מלווה/,
    ]);
    await expect(group(page, "late").locator("[data-pipe-row]")).toHaveText([/מרצה 37/]);
    await expect(row(page, 37).locator("[data-row-note]")).toHaveText(/^להתקשר · לחזור ב-\d{1,2}\.\d{1,2} \(באיחור\)$/);
    await expect(group(page, "today").locator("[data-pipe-row]")).toHaveText([/מרצה 45/]);
    await expect(row(page, 45).locator("[data-row-note]")).toHaveText("לנסות שוב · לחזור היום");
    // v26 «תקוע»: «מרצה 49» — nothing done for ten days (the «הצעה» of 7)
    await expect(row(page, 49).locator("[data-row-stale]")).toHaveText("תקוע — 10 ימים בלי תזוזה");
    await expect(page.locator("[data-row-stale]")).toHaveCount(2); // and «מרצה 30»
    // v29: a groupmate's speaker is mine too, and the row says who took them; my own says nothing of the group
    await expect(group(page, "call").locator("[data-pipe-row]")).toHaveText([/מרצה 30/]);
    await expect(row(page, 30).locator("[data-row-note]")).toHaveText("מטפל/ת ראשי/ת: חניך/ה ב׳");
    await expect(row(page, 49)).not.toContainText("יחד עם");
    await expect(group(page, "availability").locator("[data-pipe-row]")).toHaveText([/מרצה 13/]);
    // waiting: grouped by whom, and saying so — and what each waits for
    const waiting = page.getByRole("region", { name: /^מחכה לאחרים/ });
    await expect(waiting.locator("[data-home-group] h4")).toHaveText([/^מחכים למרצה/, /^מחכים לצוות/, /^מחכים ללוגיסטיקה/]);
    await expect(row(page, 9).locator("[data-row-note]")).toHaveText("מחכים לתשובה");
    await expect(row(page, 57).locator("[data-row-note]")).toContainText("לאישור");
    await expect(row(page, 17).locator("[data-row-note]")).toHaveText("התשלום ממתין להחלטה");
    // v25: a transport asked and not arranged holds no step of mine — said beside the lesson's own step
    await expect(group(page, "send").locator("[data-pipe-row]")).toHaveText([/מרצה 21/]);
    await expect(row(page, 21).locator("[data-row-note]")).toHaveText("ההסעה מחכה לסידור של הלוגיסטיקה");
    // closed and declined: folded
    for (const [part, name] of [["closed", "נסגר"], ["declined", "סירבו"]] as const) {
      const fold = page.locator(`[data-home-part="${part}"] details`);
      await expect(fold.locator("summary")).toContainText(name);
      await expect(fold).not.toHaveAttribute("open", "");
    }
    // nothing of the day and its pair
    await expect(page.getByRole("tablist")).toHaveCount(0);
    await expect(page.locator("[data-partner], [data-myday], [data-others]")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "ראיתי" })).toHaveCount(0);
    await expect(page.getByText("בזוג עם")).toHaveCount(0);
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test("each row: the name a link to the speaker's page, a strip of five stages each said in words, a closed lesson's day and time, and ONE button", async ({ page }) => {
    const rows = page.locator("[data-pipe-row]");
    const n = await rows.count();
    expect(n).toBeGreaterThan(8);
    for (let i = 0; i < n; i++) {
      const r = rows.nth(i);
      const id = await r.getAttribute("data-pipe-row");
      await expect(r.locator("[data-row-name]")).toHaveAttribute("href", `/speakers/${id}`);
      // the name, and the one button: two links, no button that writes (a folded part's rows too)
      await expect(r.getByRole("link", { includeHidden: true })).toHaveCount(2);
      await expect(r.getByRole("button", { includeHidden: true })).toHaveCount(0);
      await expect(r.locator("[data-stage-strip] li")).toHaveText([/^.שיחה: /, /^.זמינות: /, /^.שיבוץ: /, /^.תשלום והסעה: /, /^.סיכום: /]);
    }
    // the state is a word and a mark, never the colour alone
    await expect(row(page, 37).locator('[data-strip="call"]')).toHaveText("●שיחה: עכשיו");
    await expect(row(page, 13).locator('[data-strip="availability"]')).toHaveAttribute("data-state", "now");
    await expect(row(page, 57).locator('[data-strip="placement"]')).toHaveText("…שיבוץ: מחכה");
    await expect(row(page, 25).locator('[data-strip="placement"]')).toHaveText("✓שיבוץ: נעשה");
    // a closed lesson's day and time, the range left to right
    await expect(row(page, 25).locator("[data-row-when]")).toHaveText(/^יום שני\s*10:00–11:30$/);
    await expect(row(page, 25).locator('[data-row-when] bdi[dir="ltr"]')).toHaveText("10:00–11:30");
    await expect(row(page, 37).locator("[data-row-when]")).toHaveCount(0);
  });

  test("a button of each kind lands on its page, at the right step", async ({ page }) => {
    const go = async (speakerId: number, label: string, url: RegExp) => {
      await row(page, speakerId).getByRole("link", { name: label, exact: true }).click();
      await expect(page).toHaveURL(url);
    };
    const back = async () => {
      await page.goBack();
      await expect(page.getByRole("heading", { name: "המרצים שלי", level: 2 })).toBeVisible();
    };
    // the call: the speaker's page, at the call
    await go(37, "לשיחה", /\/speakers\/37#call$/);
    await expect(page.locator("#call")).toBeFocused();
    await back();
    // «לעדכן זמינות»: the speaker's page, at its availability editor
    await go(13, "לזמינות", /\/speakers\/13#availability$/);
    await expect(page.locator("#availability")).toBeFocused();
    await expect(page.locator("#availability")).toContainText("זמינות");
    await back();
    // to place and close: where they may be placed
    await go(49, "לשיבוץ", /\/speakers\/49#placement$/);
    await expect(page.locator("#placement")).toBeFocused();
    await expect(page.locator('#placement [data-place-day="4"] details')).toHaveAttribute("open", ""); // the day they said «יכולה»
    await back();
    // a refused payment: the lesson, at «תשלום והסעה»
    await go(25, "לשיעור", new RegExp(`/lesson/${lessonOf(25)}\\?step=pay$`));
    await expect(page.locator('[data-page-step="pay"] h3 button')).toHaveAttribute("aria-expanded", "true");
    await back();
    // the summary message, a missing escort: the lesson, each at its step
    await expect(row(page, 21).getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOf(21)}?step=msg`);
    await expect(row(page, 29).getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOf(29)}?step=escort`);
    await expect(row(page, 5).getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOf(5)}?step=pay`);
    await go(29, "לשיעור", new RegExp(`/lesson/${lessonOf(29)}\\?step=escort$`));
    await expect(page.locator('[data-page-step="escort"] h3 button')).toHaveAttribute("aria-expanded", "true");
    await back();
    // waiting rows lead where the wait is read: the vetting on the speaker's page, the payment on the lesson's
    await go(57, "לדף המרצה", /\/speakers\/57$/);
    await back();
    await expect(row(page, 9).getByRole("link", { name: "לשיחה", exact: true })).toHaveAttribute("href", "/speakers/9#call");
    await expect(row(page, 17).getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOf(17)}?step=pay`);
    // folded: a closed lesson to its page, who declined to theirs
    await page.locator('[data-home-part="closed"] summary').click();
    await expect(row(page, 1).getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOf(1)}`);
    await page.locator('[data-home-part="declined"] summary').click();
    await go(53, "לדף המרצה", /\/speakers\/53$/);
  });

  test("the status line: my speakers per stage and the week's slots closed — both links; «לקחת מרצה» the pool; «הוצעו לך» above", async ({ page }) => {
    const status = page.getByRole("region", { name: "איפה אני" });
    await expect(status.locator("[data-status-stage]")).toHaveText([/^שיחה\s*5$/, /^זמינות ושיבוץ\s*2$/, /^אחרי סגירה\s*6$/, /^נסגר\s*1$/]);
    await expect(status.locator("[data-status-week]")).toHaveText(/^בשבוע כולו נסגרו \d+ מתוך \d+ משבצות שיעור$/);
    await noSidewaysScroll(page);
    // a stage: «מרצים ← כל הצוות» at that stage, opened at my block
    await status.locator('[data-status-stage="call"]').click();
    await expect(page).toHaveURL(/\/speakers\?view=team&stage=call#team-2$/);
    await expect(page.locator("[data-stage-chip]")).toHaveText(/שלב: שיחה/);
    await expect(page.locator('[data-team-block="2"] [data-speaker-id]')).toHaveCount(5);
    await expect(page.locator("#team-2")).toBeFocused();
    await noSidewaysScroll(page);
    await page.goBack();
    await status.locator("[data-status-week]").click();
    await expect(page).toHaveURL(/\/week$/);
    await expect(page.getByRole("heading", { name: "השבוע — לצפייה בלבד" })).toBeVisible();
    await page.goBack();
    await page.getByRole("link", { name: "לקחת מרצה" }).click();
    await expect(page).toHaveURL(/\/speakers$/);
    await expect(page.getByRole("heading", { name: "מרצים", level: 2 })).toBeVisible();
  });

  test("«לעדכן זמינות» goes with the first word of availability: the row falls back to «מחכים למרצה»", async ({ page }) => {
    await expect(group(page, "availability").locator("[data-pipe-row]")).toHaveCount(1);
    await row(page, 13).getByRole("link", { name: "לזמינות", exact: true }).click();
    const section = page.locator("#availability");
    await section.locator('[data-ranges-day="0"]').getByText("כל היום").click();
    await section.getByRole("button", { name: "שמירת הזמינות" }).click();
    await expect(page.getByRole("status").filter({ hasText: "הזמינות נשמרה" })).toBeVisible();
    await nav(page).getByRole("link", { name: "המרצים שלי" }).click();
    await expect(group(page, "availability")).toHaveCount(0);
    await expect(group(page, "speaker").locator('[data-pipe-row="13"] [data-row-note]')).toHaveText("מחכים לתשובה");
  });

  test("`/myday` is gone with «היום שלי»: it lands home; «תמונת מצב» is the staff's — a trainee lands home", async ({ page }) => {
    for (const path of ["/myday", "/overview", "/day/0"]) {
      await page.goto(`${demoUrl()}${path}`);
      await expect(page).toHaveURL(new RegExp(`${demoUrl()}/$`));
      await expect(page.getByRole("heading", { name: "המרצים שלי", level: 2 })).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: "תמונת מצב" })).toHaveCount(0);
  });

  test("`/grid` is the staff's: a trainee lands on «השבוע» to read", async ({ page }) => {
    // the reset, phase 5: the writing grid has one address, `/` — staff's home; «טוען…» until the edition is known
    await page.goto(`${demoUrl()}/grid`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/week$`));
    await expect(page.getByRole("heading", { name: "השבוע — לצפייה בלבד" })).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toHaveCount(0);
    await expect(nav(page).getByRole("link", { name: "השבוע" })).toHaveAttribute("aria-current", "page");
  });

  test("the content group's slots: listed on the home, and marked «שלנו» in the week", async ({ page }) => {
    const group = page.locator('[data-home-part="group"]');
    await expect(group.getByRole("heading", { name: /המשבצות שלנו: קבוצה 1/ })).toBeVisible();
    await expect(group.locator("[data-group-slot]")).toHaveCount(7);
    await expect(group.locator('[data-group-slot="1:1350"]')).toContainText("נושא TBD");
    await noSidewaysScroll(page);
    await group.getByRole("link", { name: "לראות אותן בלו״ז" }).click();
    await expect(page).toHaveURL(/\/week$/);
    await expect(page.locator('[data-cell-group="קבוצה 1"][data-mine]').first()).toContainText("(שלנו)");
    await expect(page.locator('[data-cell-group="קבוצה 2"][data-mine]')).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test("v28: a closed lesson in the group's slot, another member's speaker: opened from the home, the trainee works on it", async ({ page }) => {
    const group = page.locator('[data-home-part="group"]');
    await group.locator('[data-group-slot="2:600"]').getByRole("link", { name: "נסגר" }).click();
    const header = page.locator("[data-lesson-header]");
    await expect(header).toContainText("קבוצה 1: חניך/ה א׳, חניך/ה ב׳");
    await expect(header).toContainText("בטיפול: חניך/ה ג׳");
    const pay = page.locator('[data-page-step="pay"]');
    if ((await pay.locator("h3 button").getAttribute("aria-expanded")) !== "true") await pay.locator("h3 button").click();
    const form = pay.getByRole("form", { name: "בקשת תשלום" });
    await form.getByRole("radio", { name: "תשלום", exact: true }).check();
    await form.getByLabel("סכום בשקלים").fill("250");
    await form.getByRole("button", { name: "שליחה לאישור" }).click();
    await expect(page.getByRole("status").filter({ hasText: "בקשת התשלום נשלחה לאישור" })).toBeVisible();
    await noSidewaysScroll(page);
  });

  test("«השבוע» is the week to read: no day marked as anyone's, nothing to place, a lesson opens its page", async ({ page }, info) => {
    await nav(page).getByRole("link", { name: "השבוע" }).click();
    await expect(page.getByRole("heading", { name: "השבוע — לצפייה בלבד" })).toBeVisible();
    await expect(page.getByRole("link", { name: "למרצים שלי" })).toHaveAttribute("href", "/");
    await expect(page.getByRole("complementary", { name: "מאגר" })).toHaveCount(0);
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "שבץ" })).toHaveCount(0);
    // «הבית לפי מרצים»: a day is nobody's — no ring, no «היום שלי» (the trainee demo's week still carries its day owners)
    await expect(page.locator("[data-day-header]").first()).toBeVisible();
    await expect(page.locator("[data-mine-day]")).toHaveCount(0);
    await expect(page.getByText("היום שלי")).toHaveCount(0);
    // the gender (everyone, phase 2): no free cell is tinted or says «דרושה מרצה» — the day's header says it once
    await expect(page.locator("[data-free-cell][data-need], [data-drop][data-need]")).toHaveCount(0);
    await expect(page.getByText(/^דרוש(ה)? מרצה$/)).toHaveCount(0);
    await expect(page.locator('[data-day-header="0"] [data-need]')).toHaveAttribute("data-need", "f");
    // no warnings' counts to read and nowhere to read them: not on a card, not in a day's header
    await expect(page.locator("[data-lesson-id]").first()).toBeVisible();
    await expect(page.locator("[data-warning-count]")).toHaveCount(0);
    if (info.project.name !== "desktop") {
      // the days' strip fits the screen: every day whole, Thursday too, without a swipe inside it
      const strip = page.getByRole("tablist", { name: "ימים" });
      const width = page.viewportSize()!.width;
      for (const box of await strip.getByRole("tab").evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]))) {
        expect(box[0]).toBeGreaterThanOrEqual(0);
        expect(box[1]).toBeLessThanOrEqual(width);
      }
    }
    await noSidewaysScroll(page);

    await page.locator('[data-day="0"] [data-lesson-id], [data-lesson-id]').filter({ hasText: "מרצה 05" }).first().click();
    await expect(page).toHaveURL(/\/lesson\/\d+$/);
    await expect(page.locator("[data-lesson-header]")).toContainText("הרב מרצה 05");
  });
});

test.describe("demo build — «עזרה»", () => {
  test("a time range inside the guide's Hebrew reads left to right (17:00 before 19:00)", async ({ page }) => {
    await page.goto(`${demoUrl()}/help?as=trainee`);
    const line = page.getByRole("listitem").filter({ hasText: "עמוד מרצה" });
    const range = line.locator('bdi[dir="ltr"]', { hasText: "17:00–19:00" });
    await expect(range).toBeVisible();
    // drawn in order: the start on the left
    const [start, end] = await range.evaluate((el) => {
      const text = el.firstChild!;
      const at = (from: number, to: number) => {
        const r = document.createRange();
        r.setStart(text, from);
        r.setEnd(text, to);
        return r.getBoundingClientRect().left;
      };
      return [at(0, 5), at(6, 11)];
    });
    expect(start).toBeLessThan(end);
    // the rota's shifts too — a section of the staff's and logistics' (the reset, phase 5): in the whole guide
    await expect(page.locator('[data-help-section="תורנויות"]')).toHaveCount(0);
    await page.locator('[data-help-all="all"]').click();
    await expect(page).toHaveURL(/\/help\?all=1$/);
    await expect(page.locator('bdi[dir="ltr"]', { hasText: "06:15–14:30" })).toBeVisible();
    await noSidewaysScroll(page);
  });

  test("each member reads their own part first: a trainee's, the staff's, logistics' — «כל המדריך» is the whole file", async ({ page }) => {
    const article = page.locator("article[data-help-persona]");
    const sections = page.locator("[data-help-section]");
    // a trainee: «לחניכים» first, no import and no duties; «כל המדריך» and back
    await page.goto(`${demoUrl()}/help?as=trainee`);
    await expect(article).toHaveAttribute("data-help-persona", "trainee");
    await expect(article).toHaveAttribute("data-help-view", "mine");
    await expect(sections.first()).toHaveAttribute("data-help-section", "לחניכים");
    for (const h of ["ייבוא", "תורנויות", "לצוות המחזור", "לצוות הלוגיסטי"]) await expect(page.locator(`[data-help-section="${h}"]`), h).toHaveCount(0);
    await expect(page.locator('[data-help-section="אתר האורחים"]')).toHaveCount(1);
    await expect(page.locator('[data-help-section="מצגות"]')).toHaveCount(1);
    await page.locator('[data-help-all="all"]').click();
    await expect(page).toHaveURL(/\/help\?all=1$/);
    await expect(article).toHaveAttribute("data-help-view", "all");
    await expect(sections.first()).toHaveAttribute("data-help-section", "לחניכים"); // the file's own order
    await expect(page.locator('[data-help-section="ייבוא"]')).toHaveCount(1);
    await expect(page.locator('[data-help-all="mine"]')).toHaveText("רק מה שרלוונטי לי");
    await page.locator('[data-help-all="mine"]').click();
    await expect(page).toHaveURL(/\/help$/);
    await expect(page.locator('[data-help-section="ייבוא"]')).toHaveCount(0);
    await noSidewaysScroll(page);

    // logistics: «לצוות הלוגיסטי» first, nothing of the grid's or the speakers'
    await page.goto(`${demoUrl()}/help?as=logistics`);
    await expect(article).toHaveAttribute("data-help-persona", "logistics");
    await expect(sections.first()).toHaveAttribute("data-help-section", "לצוות הלוגיסטי");
    for (const h of ["לחניכים", "הרשת", "עמוד המרצה", "אתר האורחים", "ייבוא"]) await expect(page.locator(`[data-help-section="${h}"]`), h).toHaveCount(0);
    await expect(page.locator('[data-help-section="תורנויות"]')).toHaveCount(1);
    await expect(page.locator('[data-help-section="מצגות"]')).toHaveCount(1);
    await expect(page.locator('[data-help-all="all"]')).toHaveText("כל המדריך");
    await noSidewaysScroll(page);
  });
});

test.describe("demo build — logistics", () => {
  test("`/grid` is the staff's: logistics land on «השבוע» to read, with the way back «לבית»", async ({ page }) => {
    // the reset, phase 5: one address writes the grid (`/`, the staff's); «טוען…» until the edition is known, then /week
    await page.goto(`${demoUrl()}/grid?as=logistics`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/week$`));
    await expect(page.getByRole("heading", { name: "השבוע — לצפייה בלבד" })).toBeVisible();
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "לבית" })).toHaveAttribute("href", "/logistics");
    await expect(nav(page).getByRole("link", { name: "השבוע" })).toHaveAttribute("aria-current", "page");
    await noSidewaysScroll(page);
  });
});

test.describe("demo build — staff", () => {
  test("the instructor keeps the week at «/»; the header opens with «תמונת מצב»; «/myday» lands home", async ({ page }) => {
    await page.goto(demoUrl());
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toBeVisible(); // the week that writes, with its lenses
    await expect(nav(page).getByRole("link", { name: "היום שלי" })).toHaveCount(0);
    // «הבית לפי מרצים»: «תמונת מצב» first; below 1024px the row's four and «עוד», «ימים» behind it
    await expectSections(page, STAFF_SECTIONS, INLINE_SECTIONS);
    await expect(nav(page).getByRole("link", { name: "השבוע" })).toHaveAttribute("aria-current", "page");
    await page.goto(`${demoUrl()}/myday`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/$`));
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "היום שלי", level: 2 })).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test("the staff's help: «לצוות המחזור» first, then every section of theirs — import too", async ({ page }) => {
    await page.goto(`${demoUrl()}/help`);
    await expect(page.locator("article[data-help-persona]")).toHaveAttribute("data-help-persona", "staff");
    await expect(page.locator("[data-help-section]").first()).toHaveAttribute("data-help-section", "לצוות המחזור");
    for (const h of ["ייבוא", "הרשת", "תורנויות", "אתר האורחים", "מצגות"]) await expect(page.locator(`[data-help-section="${h}"]`), h).toHaveCount(1);
    for (const h of ["לחניכים", "לצוות הלוגיסטי"]) await expect(page.locator(`[data-help-section="${h}"]`), h).toHaveCount(0);
  });
});

test.describe("demo build — «תמונת מצב»", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${demoUrl()}/overview`);
    await expect(page.getByRole("heading", { name: "תמונת מצב", level: 2 })).toBeVisible();
  });

  test("the staff's first section; the funnel, the week by days, the handlers — it edits nothing, and it fits", async ({ page }) => {
    await expect(nav(page).getByRole("link").first()).toHaveText("תמונת מצב");
    await expect(nav(page).getByRole("link", { name: "תמונת מצב" })).toHaveAttribute("aria-current", "page");
    await expect(nav(page).getByRole("link", { name: "השבוע", exact: true })).not.toHaveAttribute("aria-current", "page");
    for (const name of ["מחכה לי", "המרצים לפי שלב", "השבוע לפי ימים", "לפי חניך/ה"]) await expect(page.getByRole("region", { name })).toBeVisible();
    const overview = page.locator("[data-overview]");
    await expect(overview.getByRole("button")).toHaveCount(0);
    await expect(overview.locator("input, textarea")).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test("each funnel number lands on «כל הצוות» at that stage, with its chip — and the list holds that many; «ניקוי» drops the stage", async ({ page }) => {
    const groups = MINE_GROUPS.filter((g) => g.group !== "offered");
    await expect(page.locator("[data-funnel]")).toHaveCount(groups.length);
    expect(await page.locator("[data-funnel]").evaluateAll((els) => els.map((e) => e.getAttribute("data-funnel")))).toEqual(groups.map((g) => g.group));
    let total = 0;
    for (const g of groups) {
      const tile = page.locator(`[data-funnel="${g.group}"]`);
      await expect(tile).toContainText(g.label);
      const count = Number(await tile.getAttribute("data-count"));
      total += count;
      await tile.getByRole("link").click();
      await expect(page).toHaveURL(new RegExp(`/speakers\\?view=team&stage=${g.group}$`));
      await expect(page.locator(`[data-stage-chip="${g.group}"]`)).toHaveText(new RegExp(`שלב: ${g.label}`));
      await expect(page.locator("[data-team-view] [data-speaker-id]")).toHaveCount(count);
      await page.goBack();
      await expect(page.getByRole("heading", { name: "תמונת מצב", level: 2 })).toBeVisible();
    }
    expect(total).toBeGreaterThan(20);
    // the chip is removable: the whole board is back, the stage gone from the address
    await page.locator('[data-funnel="send"]').getByRole("link").click();
    await page.locator("[data-stage-chip]").getByRole("button", { name: /ניקוי/ }).click();
    await expect(page).toHaveURL(/\/speakers\?view=team$/);
    await expect(page.locator("[data-stage-chip]")).toHaveCount(0);
    await expect(page.locator("[data-team-view] [data-speaker-id]")).toHaveCount(total);
    await noSidewaysScroll(page);
  });

  test("«השבוע לפי ימים»: each day its slots closed, with a candidate and open, and the balance; a day opens «ימים»", async ({ page }) => {
    const days = page.locator("[data-overview-day]");
    await expect(days).toHaveCount(5);
    // Sunday of the demo: five closed, one draft with candidates; mostly men so far — not balanced (said in words)
    const sunday = page.locator('[data-overview-day="0"]');
    await expect(sunday).toHaveAttribute("data-closed", "5");
    await expect(sunday).toHaveAttribute("data-candidate", "1");
    await expect(sunday).toHaveAttribute("data-balance", "off");
    await expect(sunday).toContainText("לא מאוזן");
    await expect(sunday).toContainText(/נסגרו 5 מתוך \d+/);
    await expect(page.locator('[data-overview-day="1"]')).toContainText("מאוזן");
    await expect(page.locator('[data-overview-day="1"]')).toHaveAttribute("data-balance", "even");
    // the week's line adds the days up
    const closed = (await days.evaluateAll((els) => els.map((e) => Number(e.getAttribute("data-closed"))))).reduce((a, b) => a + b, 0);
    await expect(page.getByRole("region", { name: "השבוע לפי ימים" })).toContainText(new RegExp(`בשבוע כולו נסגרו ${closed} מתוך`));
    await page.locator('[data-overview-day="2"]').getByRole("link").click();
    await expect(page).toHaveURL(/\/day\/2$/);
    await expect(page.getByRole("tab", { name: "שלישי" })).toHaveAttribute("aria-selected", "true");
  });

  test("«מחכה לי» for the instructor of all editions: the vetting and the payments, each a link to «אישורים» — nothing at 0", async ({ page }) => {
    const waiting = page.getByRole("region", { name: "מחכה לי" });
    await expect(waiting.locator("[data-waiting]")).toHaveCount(2); // nobody's speakers: none in the demo — hidden
    await expect(waiting.locator('[data-waiting="vetting"]')).toHaveText(/מרצה אחד\/ת הסכים\/ה ומחכה לאישור שלך/);
    await expect(waiting.locator('[data-waiting="payments"]')).toHaveText(/בקשת תשלום אחת מחכה להחלטה שלך/);
    await expect(waiting.locator('[data-waiting="unowned"]')).toHaveCount(0);
    await waiting.locator('[data-waiting="vetting"]').getByRole("link").click();
    await expect(page).toHaveURL(/\/approvals$/);
    await expect(page.getByRole("heading", { name: "אישורים", level: 2 })).toBeVisible();
  });

  test("«לפי חניך/ה»: a table from a tablet up, cards on a phone — four coarse stages each; a name opens their block in «כל הצוות»", async ({ page }, info) => {
    const part = page.getByRole("region", { name: "לפי חניך/ה" });
    await expect(part.locator("[data-handler]")).toHaveCount(4); // the instructor and the three trainees — never logistics
    if (info.project.name === "phone") {
      await expect(part.getByRole("table")).toHaveCount(0);
      await expect(part.locator('[data-handler="2"] dt')).toHaveText(["שיחה", "זמינות ושיבוץ", "אחרי סגירה", "נסגר", "הוצעו ולא נלקחו", "«לחזור ב-» באיחור", "תקועים"]);
    } else {
      await expect(part.getByRole("table").getByRole("columnheader")).toHaveText([
        "חניך/ה", "שיחה", "זמינות ושיבוץ", "אחרי סגירה", "נסגר", "סה״כ", "הוצעו ולא נלקחו", "«לחזור ב-» באיחור", "תקועים",
      ]);
    }
    const counts = await part.locator('[data-handler="2"] [data-coarse]:not([data-coarse="total"])').evaluateAll((els) => els.map((e) => Number(e.textContent)));
    expect(counts).toHaveLength(4);
    await part.locator('[data-handler="2"] [data-handler-link]').click();
    await expect(page).toHaveURL(/\/speakers\?view=team#team-2$/);
    await expect(page.locator("#team-2")).toBeFocused();
    await expect(page.locator("#team-2")).toBeInViewport();
    // their block holds what the row counted — and who declined, whom the four stages leave out
    const rows = await page.locator('[data-team-block="2"] [data-speaker-id]').count();
    expect(rows).toBeGreaterThanOrEqual(counts.reduce((a, b) => a + b, 0));
    await noSidewaysScroll(page);
  });

  test("logistics are sent home from `/overview`", async ({ page }) => {
    await page.goto(`${demoUrl()}/overview?as=logistics`);
    await expect(page).toHaveURL(/\/logistics$/);
    await expect(page.getByRole("heading", { name: "תמונת מצב" })).toHaveCount(0);
  });
});

test.describe("mock build", () => {
  /** The demo's week as edition 7 — real; the roles below are the signed-in member's. */
  function realWeek() {
    const week = demoWeek();
    week.edition.id = 7;
    week.edition.kind = "real";
    return week;
  }
  async function open(page: Page, week: ReturnType<typeof realWeek>, me: { email: string; global_admin: boolean; role: "content" | "admin"; member_id: number; edition_id: number | null }, path: string) {
    const sb = new FakeSupabase({
      status: 200,
      body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email: me.email, display_name: "חבר/ת צוות לדוגמה", global_admin: me.global_admin, memberships: [{ edition_id: me.edition_id, role: me.role, member_id: me.member_id }] },
    });
    sb.answers.set("editions", [week.edition]);
    sb.answers.set("load_week", week);
    sb.answers.set("team", week.team);
    await sb.attach(page);
    const session = await signIn(page, me.email);
    sb.token = session.access_token;
    await page.goto(`${mockUrl()}${path}`);
    return sb;
  }
  /** Everything the page asked the database for, but who is signed in. */
  const asked = (sb: FakeSupabase) => [...new Set(sb.calls.filter((c) => c.path.startsWith("/rest/v1/") && c.path !== "/rest/v1/rpc/whoami").map((c) => c.path))].sort();

  test("a trainee with no speakers yet: one sentence and «לקחת מרצה» — and the home reads the Week alone", async ({ page }) => {
    const week = realWeek();
    week.team.push({ id: 9, display_name: "חניך/ה חדש/ה", gender: null, role: "content" });
    week.recommendations = []; // nothing recommended either (v26: «הצוות ממליץ» has its own test)
    const sb = await open(page, week, { email: "new@example.org", global_admin: false, role: "content", member_id: 9, edition_id: 7 }, "/");
    await expect(page.getByRole("heading", { name: "המרצים שלי", level: 2 })).toBeVisible();
    const empty = page.locator("[data-home-empty]");
    await expect(empty).toHaveText(/^עוד אין מרצים בטיפולך — בוחרים מרצה מהמאגר, ומתחילים בשיחה\.\s*לקחת מרצה$/);
    await expect(page.locator("[data-home-part], [data-home-status], [data-pipe-row]")).toHaveCount(0);
    await noSidewaysScroll(page);
    // no contact, no transport's details, no call of its own: the Week (and the editions' list) is all it reads
    expect(asked(sb)).toEqual(["/rest/v1/editions", "/rest/v1/rpc/load_week"]);
    await empty.getByRole("link", { name: "לקחת מרצה" }).click();
    await expect(page).toHaveURL(/\/speakers$/);
  });

  test("a trainee with speakers: the home reads the Week alone; the files that are the handler's to bring are in the queue, in the lesson page's words (the review)", async ({ page }) => {
    const week = realWeek();
    seedDemoTrainee(week);
    const lessonOfSpeaker = (speakerId: number) => week.lessons.find((l) => l.state === "closed" && week.lessonSpeakers.some((x) => x.lesson_id === l.id && x.speaker_id === speakerId))!;
    // «מרצה 01»: every stage in place, printed ahead — and no file of hers (this week carries no files): the handler's
    Object.assign(lessonOfSpeaker(1), { in_reader: false });
    // «מרצה 29»: the sources came and are marked for the reader, with nothing it can print
    Object.assign(lessonOfSpeaker(29), { self_intro: true, sources_kind: "sheet", in_reader: true });
    const sb = await open(page, week, { email: "trainee@example.org", global_admin: false, role: "content", member_id: 2, edition_id: 7 }, "/");
    await expect(page.locator('[data-home-group="late"] [data-pipe-row="37"]')).toBeVisible(); // v26: a day late
    await expect(page.locator('[data-home-group="logistics"] [data-pipe-row="17"]')).toBeVisible();
    // M4: never under «נסגר» — «חסר קובץ להדפסה», saying when it is printed, to «מקורות ומצגת»
    const print = page.locator('[data-home-group="print_file"]');
    await expect(print.locator("h4")).toHaveText(/^חסר קובץ להדפסה/);
    await expect(print.locator('[data-pipe-row="1"] [data-row-note]')).toHaveText("להדפיס מראש");
    await expect(print.locator('[data-pipe-row="1"]').getByRole("link", { name: "לשיעור", exact: true })).toHaveAttribute("href", `/lesson/${lessonOfSpeaker(1).id}?step=sources`);
    await expect(page.locator('[data-home-part="closed"]')).toHaveCount(0);
    // M3: «מקראה», the row saying the lesson page's own word — mine, not «מחכים למרצה»
    const reader = page.locator('[data-home-group="reader"]');
    await expect(reader.locator("h4")).toHaveText(/^מקראה/);
    await expect(reader.locator('[data-pipe-row="29"] [data-row-note]')).toHaveText("חסר קובץ");
    await expect(page.locator('[data-home-group="speaker"] [data-pipe-row="29"]')).toHaveCount(0);
    // no contact, no transport's details, no file read: the Week is all the home asked for
    expect(asked(sb)).toEqual(["/rest/v1/editions", "/rest/v1/rpc/load_week"]);
    await reader.locator('[data-pipe-row="29"]').getByRole("link", { name: "לשיעור", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonOfSpeaker(29).id}\\?step=sources$`));
    await expect(page.locator('[data-page-step="sources"]')).toContainText("חסר קובץ");
  });

  const editionAdmin = { email: "admin@example.org", global_admin: false, role: "admin" as const, member_id: 1, edition_id: 7 };

  test("«מחכה לי» by role: an edition's admin vets nobody and decides no payment — with nobody's speakers to take, no «מחכה לי» at all; the overview reads the Week alone", async ({ page }) => {
    // the demo's week: one speaker waits for the vetting, one payment for its decision — neither is this viewer's
    const sb = await open(page, realWeek(), editionAdmin, "/overview");
    await expect(page.getByRole("heading", { name: "תמונת מצב", level: 2 })).toBeVisible();
    await expect(page.locator("[data-overview-funnel]")).toBeVisible();
    await expect(page.locator("[data-overview-waiting]")).toHaveCount(0);
    expect(asked(sb)).toEqual(["/rest/v1/editions", "/rest/v1/rpc/load_week"]);
  });

  test("«מחכה לי» by role: a speaker in process whom nobody handles waits for every member of the staff — the link opens «בלי אחראי/ת»", async ({ page }) => {
    const week = realWeek();
    week.approaches.find((a) => a.speaker_id === 30)!.owner_member_id = null; // sent back to the pool mid-way
    await open(page, week, editionAdmin, "/overview");
    const waiting = page.locator("[data-overview-waiting]");
    await expect(waiting.locator("[data-waiting]")).toHaveCount(1);
    await expect(waiting.locator('[data-waiting="unowned"]')).toHaveText(/מרצה אחד\/ת בתהליך בלי אחראי\/ת/);
    await waiting.getByRole("link").click();
    await expect(page).toHaveURL(/\/speakers\?view=team#team-none$/);
    await expect(page.locator('[data-team-block="none"] details')).toHaveAttribute("open", "");
    await expect(page.locator('[data-team-block="none"] [data-speaker-id="30"]')).toBeVisible();
    await noSidewaysScroll(page);
  });
});

test.describe("v26 — the staff's recommendations, «לחזור ב-» and «תקוע» on the homes", () => {
  test("a trainee's «הצוות ממליץ», above «התור שלי»: suggested to me first, then to nobody — «בעדיפות» first; each to the speaker's page, where «לקחת» is", async ({ page }) => {
    await page.goto(`${demoUrl()}/?as=trainee`);
    const recs = page.locator('[data-home-part="recommended"]');
    await expect(recs.getByRole("heading", { name: /^הצוות ממליץ/ })).toBeVisible();
    // above the queue
    const parts = await page.locator("[data-home-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-home-part")));
    expect(parts.indexOf("recommended")).toBeLessThan(parts.indexOf("queue"));
    expect(await recs.locator("[data-rec-row]").evaluateAll((els) => els.map((e) => [e.getAttribute("data-rec-row"), e.getAttribute("data-suggested")]))).toEqual([
      ["33", "me"], ["41", "me"], ["14", "none"], ["22", "none"],
    ]);
    await expect(recs.locator('[data-rec-row="33"]')).toContainText("בעדיפות");
    await expect(recs.locator('[data-rec-row="33"]')).toContainText("מוצע לך");
    await expect(recs.locator('[data-rec-row="33"]')).toContainText("נושא לדוגמה: אמונה ומדע");
    // the home edits nothing: one button, to the speaker's page — «לקחת» is there
    await expect(recs.getByRole("button")).toHaveCount(0);
    await recs.locator('[data-rec-row="33"]').getByRole("link", { name: "לדף המרצה" }).click();
    await expect(page).toHaveURL(/\/speakers\/33$/);
    await expect(page.locator("[data-recommend-chip]")).toHaveText(/^בעדיפות · מוצע ל-חניך\/ה א׳$/);
    await expect(page.getByRole("button", { name: "אני מטפל/ת" })).toBeVisible();
    await noSidewaysScroll(page);
  });

  test("«תמונת מצב»: «המלצות שעוד לא נלקחו» and, per trainee, the suggested, the late and the stale — each number its list", async ({ page }, info) => {
    await page.goto(`${demoUrl()}/overview`);
    const recs = page.locator("[data-overview-recommended]");
    await expect(recs).toHaveAttribute("data-count", "5"); // 30 (by «חניך/ה ב׳») and 24 (the instructor's lesson) are taken
    await recs.locator("[data-rec-open-link]").click();
    await expect(page).toHaveURL(/\/speakers\?view=recommended&open=1$/);
    await expect(page.locator("[data-rec-row]")).toHaveCount(5);
    await page.goBack();
    const part = page.getByRole("region", { name: "לפי חניך/ה" });
    const flag = (member: number, k: string) => part.locator(`[data-handler="${member}"] [data-flag="${k}"]`);
    await expect(flag(2, "suggested")).toHaveAttribute("data-count", "2"); // 33 and 41
    await expect(flag(3, "suggested")).toHaveAttribute("data-count", "1"); // 38
    await expect(flag(1, "late")).toHaveAttribute("data-count", "1"); // the instructor's «מרצה 36», to call back yesterday
    await expect(flag(3, "stale")).toHaveAttribute("data-count", "1"); // «מרצה 30», twelve days still
    await expect(flag(2, "stale")).toHaveAttribute("data-count", "0");
    if (info.project.name !== "desktop") return;
    await flag(3, "stale").getByRole("link").click();
    await expect(page).toHaveURL(/\/speakers\?view=team&flag=stale#team-3$/);
    await expect(page.locator('[data-flag-chip="stale"]')).toContainText("תקועים");
    await expect(page.locator('[data-team-block="3"] [data-speaker-id]')).toHaveCount(1);
    await page.goBack();
    await flag(2, "suggested").getByRole("link").click();
    await expect(page).toHaveURL(/\/speakers\?view=recommended&to=2&open=1$/);
    await expect(page.locator("[data-rec-row]")).toHaveCount(2);
  });
});
