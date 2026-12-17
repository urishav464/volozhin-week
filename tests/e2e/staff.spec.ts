// The staff's screens (the reset, phase 3) in a real browser, demo build (the instructor, a global admin), every width.
// «ימים» (/day/:d): any day as a wide page — a tab each, the slots in time order each with its next step and handler.
// «הבית לפי מרצים»: a day has no owners — no pair named, no «שלי» on a tab, no «חריגים», no «ראיתי»; /day with no day
// is today's (Sunday while the date is TBD); a bad day goes to /day; /myday only redirects home. The grid's «אחריות»:
// the handler's colour on each card and «רק של X» — no pair in a day's header, no «חריג». «התקדמות» is a lesson × step
// table in the grid's place (cards on a phone and a
// tablet): its rows, the six steps as links to the lesson page, its filters. The writing grid stays the staff's `/` (and
// since the reset's phase 5 `/grid` is it too): no pool, a closed lesson's panel a summary — its five stages to read,
// «לדף השיעור», no stage worked there —, a speaker's name to their page, «+ מרצה חדש/ה» to /speakers/new. An admin's
// «ימים» leads to «אתר האורחים» for the day.
import { expect, type Page, type TestInfo, test } from "@playwright/test";
import { demoWeek } from "../../src/data/demoWeek";
import { goSection, noSidewaysScroll, sectionLink } from "./helpers";

const demoUrl = () => process.env.E2E_DEMO_URL!;

const slot = (page: Page, speaker: string) => page.locator("[data-slot-card]").filter({ hasText: speaker });
const dayTab = (page: Page, name: string) => page.getByRole("tablist", { name: "ימי השבוע" }).getByRole("tab", { name: new RegExp(`^${name}`) });

/** The demo's lessons by place (src/data/demoWeek.ts). */
const lessonAt = (day: number, start: number) => demoWeek().lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson" && l.state === "closed")!.id;

test.describe("demo build — «ימים»", () => {
  test("any day as a wide page: the slots with their next steps and handlers — a day with no owners: no pair, no «חריגים», no «ראיתי»", async ({ page }) => {
    await page.goto(demoUrl());
    await goSection(page, "ימים"); // behind «עוד» below 1024px since «תמונת מצב» came
    // no day in the address: today's column — Sunday while the week's date is TBD
    await expect(page).toHaveURL(/\/day$/);
    await expect(sectionLink(page, "ימים")).toHaveAttribute("aria-current", "page");
    await expect(page.locator("[data-day-page]")).toHaveAttribute("data-day-page", "0");
    // a tab per day, its name alone: no day is anyone's
    await expect(page.getByRole("tablist", { name: "ימי השבוע" }).getByRole("tab")).toHaveText(["ראשון", "שני", "שלישי", "רביעי", "חמישי"]);
    await dayTab(page, "שני").click();
    await expect(page).toHaveURL(/\/day\/1$/);
    await expect(dayTab(page, "שני")).toHaveAttribute("aria-selected", "true");
    await expect(dayTab(page, "שני")).toHaveAccessibleName("שני");
    await expect(page.locator("[data-day-balance]")).toBeVisible();

    // the slots in time order, each with its next step; a lesson someone else handles names them
    const starts = await page.locator("[data-slot-card]").evaluateAll((els) => els.map((e) => e.querySelector("bdi")?.textContent ?? ""));
    const minutes = starts.map((t) => {
      const [h, m] = t.split("–")[0].split(":").map(Number);
      return (h < 6 || (h === 6 && m < 30) ? 1440 : 0) + h * 60 + m;
    });
    expect(minutes.length).toBeGreaterThan(5);
    expect(minutes).toEqual([...minutes].sort((a, b) => a - b));
    await expect(slot(page, "מרצה 04")).toContainText("תשלום/הסעה");
    await expect(slot(page, "מרצה 08")).toContainText("לעדכן את המרצה");
    await expect(slot(page, "מרצה 12")).toContainText("לשלוח סיכום");
    await expect(slot(page, "מרצה 12").locator("[data-slot-handler]")).toHaveCount(0); // mine
    await expect(slot(page, "מרצה 25").locator("[data-slot-handler]")).toHaveText("בטיפול חניך/ה א׳");
    await noSidewaysScroll(page);

    // nothing of a pair: on this day or any other
    for (const day of ["שני", "ראשון", "רביעי"]) {
      await dayTab(page, day).click();
      await expect(page.locator("[data-slot-card]").first()).toBeVisible();
      await expect(page.locator("[data-day-pair], [data-others], [data-other-lesson], [data-fresh], [data-exception]")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "ראיתי" })).toHaveCount(0);
      await expect(page.locator("[data-day-page]")).not.toContainText("זוג");
      await expect(page.locator("[data-day-page]")).not.toContainText("חריג");
    }

    // a slot's step opens its lesson page there
    await dayTab(page, "שני").click();
    await slot(page, "מרצה 12").getByRole("link", { name: "לשיעור" }).click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonAt(1, 1200)}\\?step=msg$`));
    await expect(page.locator('[data-page-step="msg"] h3 button')).toHaveAttribute("aria-expanded", "true");
    await page.goBack();

    // ← is the next day (right to left)
    await dayTab(page, "שני").press("ArrowLeft");
    await expect(page).toHaveURL(/\/day\/2$/);
    await expect(dayTab(page, "שלישי")).toBeFocused();
    await noSidewaysScroll(page);
  });

  test("/day opens Sunday while the date is TBD; a day that is not one goes to /day; /myday only redirects home — the staff's grid", async ({ page }) => {
    await page.goto(`${demoUrl()}/day`);
    await expect(page.locator("[data-day-page]")).toHaveAttribute("data-day-page", "0");
    // an admin's way to what guests will see of the day (the reset, phase 5)
    const guests = page.locator("[data-day-guests]");
    await expect(guests).toHaveText("אתר האורחים ליום הזה ‹");
    await expect(guests).toHaveAttribute("href", "/export/guests?day=0");
    await guests.click();
    await expect(page).toHaveURL(/\/export\/guests\?day=0$/);
    await expect(page.locator("[data-guests-page]")).toBeVisible();
    await page.goto(`${demoUrl()}/day/9`);
    await expect(page).toHaveURL(/\/day$/);
    await page.goto(`${demoUrl()}/myday`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/$`));
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toBeVisible();
  });
});

test.describe("demo build — the grid's lenses", () => {
  test("«אחריות»: the handler's colour on each card and «רק של X» — no pair in a day's header, no «חריג»", async ({ page }, info) => {
    const wide = info.project.name === "desktop";
    await page.goto(demoUrl());
    await page.getByRole("radio", { name: "אחריות" }).click();
    const day = async (name: string) => {
      if (!wide) await page.getByRole("tablist", { name: "ימים" }).getByRole("tab", { name: new RegExp(name) }).click();
    };
    for (const name of ["ראשון", "שני", "שלישי"]) {
      await day(name);
      await expect(page.locator("[data-lesson-id][data-owner]").first()).toBeVisible();
      await expect(page.locator("[data-day-pair], [data-owner-note], [data-exception], [data-mine-day]")).toHaveCount(0);
      await expect(page.getByText("חריג", { exact: true })).toHaveCount(0); // (a memorial time's «בלי חריגה» is another word)
      await expect(page.locator("[data-day-header]").first()).not.toContainText("זוג");
    }
    // each card says who handles it
    await day("ראשון");
    await expect(page.locator(`[data-lesson-id="${lessonAt(0, 510)}"]`)).toHaveAttribute("data-owner", "2");
    await expect(page.locator(`[data-lesson-id="${lessonAt(0, 600)}"]`)).toHaveAttribute("data-owner", "4");
    await expect(page.locator(`[data-lesson-id="${lessonAt(0, 600)}"]`)).not.toHaveAttribute("aria-label", /חריג/);
    // «רק של X» stays: the others fade
    await page.getByRole("group", { name: "מקרא האחריות" }).getByRole("button", { name: "חניך/ה ג׳" }).click();
    await expect(page.getByRole("group", { name: "מקרא האחריות" }).getByRole("button", { name: "רק של חניך/ה ג׳" })).toHaveAttribute("aria-pressed", "true");
    await day("ראשון");
    await expect(page.locator(`[data-lesson-id="${lessonAt(0, 510)}"]`)).toHaveClass(/opacity-30/);
    await expect(page.locator(`[data-lesson-id="${lessonAt(0, 600)}"]`)).not.toHaveClass(/opacity-30/);
    await noSidewaysScroll(page);
  });

  test("«התקדמות» is a lesson × step table in the grid's place: the rows, the six steps as links, the filters", async ({ page }, info) => {
    const table = info.project.name === "desktop"; // from 1024px; a card per lesson below
    await page.goto(demoUrl());
    await page.getByRole("radio", { name: "התקדמות" }).click();
    await expect(page.locator("[data-progress-table]")).toBeVisible();
    await expect(page.getByRole("heading", { name: "התקדמות לפי שיעור" })).toBeVisible();
    await expect(page.getByRole("grid", { name: "רשת השבוע" })).toHaveCount(0);
    await expect(page.getByRole("tablist", { name: "ימים" })).toHaveCount(0);
    // the closed lessons and the drafts someone is pitched in, six steps each
    const closed = demoWeek().lessons.filter((l) => l.kind === "lesson" && l.state === "closed").length;
    const rows = page.locator("[data-progress-row]");
    await expect(rows).toHaveCount(closed + 3);
    await expect(page.locator("[data-progress-row][data-draft]")).toHaveCount(3);
    await expect(page.locator("[data-step-cell]")).toHaveCount((closed + 3) * 6);
    await expect(page.getByRole("list", { name: "מקרא הנקודות" })).toBeVisible();
    if (table) {
      const t = page.getByRole("table", { name: "התקדמות לפי שיעור" });
      await expect(t.getByRole("columnheader")).toHaveText(["שעה", "שיעור", "בטיפול", "שיבוץ", "סגירה", "תשלום והסעה", "הודעת סיכום", "מקורות ומצגת", "מלווה"]);
      await expect(t.locator('th[scope="colgroup"]')).toHaveCount(5); // a heading row per day
    } else {
      await expect(page.getByRole("table", { name: "התקדמות לפי שיעור" })).toHaveCount(0);
      // a card's six dots: a finger's 44px each
      for (const h of await rows.first().locator("[data-step-cell] a").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
    }
    // a step's cell says its state in words to a screen reader, and opens the lesson page at that step
    const msg = page.locator(`[data-progress-row="${lessonAt(1, 1200)}"] [data-step-cell="msg"]`);
    await expect(msg).toHaveAttribute("data-state", "open");
    await expect(msg.getByRole("link")).toHaveAttribute("href", `/lesson/${lessonAt(1, 1200)}?step=msg`);
    await expect(msg.getByRole("link")).toHaveAccessibleName(/^הודעת סיכום: /);
    await expect(page.locator(`[data-progress-row="${lessonAt(1, 510)}"] [data-step-cell="pay"]`)).toHaveAttribute("data-state", "waiting");
    await noSidewaysScroll(page);

    // the filters: a day; «רק מה שחסר»; who handles it
    await page.getByLabel("יום", { exact: true }).selectOption({ label: "יום שני" });
    const monday = demoWeek().lessons.filter((l) => l.kind === "lesson" && l.state === "closed" && l.day === 1).length;
    await expect(rows).toHaveCount(monday);
    await expect(page.locator("[data-progress-filters]")).toContainText(`${monday} מתוך ${closed + 3} שיעורים`);
    await page.getByLabel("יום", { exact: true }).selectOption({ label: "כל הימים" });
    await page.getByRole("checkbox", { name: "רק מה שחסר" }).check();
    await expect.poll(() => rows.count()).toBeLessThan(closed + 3);
    for (const r of await rows.all()) await expect(r.locator('[data-step-cell][data-state="open"], [data-step-cell][data-state="waiting"], [data-step-cell][data-state="problem"]').first()).toBeAttached();
    await page.getByRole("checkbox", { name: "רק מה שחסר" }).uncheck();
    await page.getByLabel("בטיפול", { exact: true }).selectOption({ label: "חניך/ה א׳" });
    await expect.poll(() => rows.count()).toBeGreaterThan(0);
    for (const r of await rows.all()) await expect(r).toContainText("חניך/ה א׳");
    await page.getByLabel("בטיפול", { exact: true }).selectOption({ label: "בלי אחראי/ת" });
    await expect(page.getByText("אין שיעורים שמתאימים לסינון.")).toBeVisible();
    await page.getByLabel("בטיפול", { exact: true }).selectOption({ label: "כולם" });
    await noSidewaysScroll(page);

    await msg.getByRole("link").click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonAt(1, 1200)}\\?step=msg$`));
    await expect(page.locator('[data-page-step="msg"] h3 button')).toHaveAttribute("aria-expanded", "true");
  });
});

test.describe("demo build — the writing grid stays the staff's overview", () => {
  async function openClosed(page: Page, info: TestInfo, day: string, speaker: string) {
    if (info.project.name !== "desktop") await page.getByRole("tablist", { name: "ימים" }).getByRole("tab", { name: day }).click();
    await page.locator("[data-lesson-id]").filter({ hasText: speaker }).first().click();
    const panel = page.getByRole("dialog", { name: "שיעור סגור" });
    await expect(panel).toBeVisible();
    return panel;
  }

  test("the panel closed by Escape or «סגירה» gives the focus back to the card that opened it — never to the page (the review)", async ({ page }, info) => {
    await page.goto(demoUrl());
    if (info.project.name !== "desktop") await page.getByRole("tablist", { name: "ימים" }).getByRole("tab", { name: "ראשון" }).click();
    const opening = page.locator(`[data-lesson-id="${lessonAt(0, 510)}"]`);
    const panel = page.getByRole("dialog", { name: "שיעור סגור" });
    await opening.focus();
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(opening).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await panel.getByRole("button", { name: "סגירה", exact: true }).click();
    await expect(panel).toHaveCount(0);
    await expect(opening).toBeFocused();
    // by the keyboard on «סגירה» too
    await page.keyboard.press("Enter");
    await expect(panel).toBeFocused();
    await panel.getByRole("button", { name: "סגירה", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(panel).toHaveCount(0);
    await expect(opening).toBeFocused();
    await noSidewaysScroll(page);

    // the panel switched to another card without closing (the week beside it, from 1280px): closed, the focus goes back to
    // the card it shows now — never the first (the final review)
    if (info.project.name !== "desktop") return;
    const other = page.locator(`[data-lesson-id="${lessonAt(0, 600)}"]`);
    const sheet = page.getByRole("dialog");
    await opening.click();
    await expect(sheet).toBeVisible();
    await other.click();
    await expect(other).toBeFocused();
    await expect(sheet).toHaveCount(1);
    await sheet.getByRole("button", { name: "סגירה", exact: true }).click();
    await expect(sheet).toHaveCount(0);
    await expect(other).toBeFocused();
    // by the keyboard: Enter on the first, Enter on the other, back into the panel, Escape
    await opening.focus();
    await page.keyboard.press("Enter");
    await expect(sheet).toBeFocused();
    await other.focus();
    await page.keyboard.press("Enter");
    await sheet.focus();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(other).toBeFocused();
  });

  test("no pool; a closed lesson's panel is a summary that leads to its page; a speaker's name to theirs; «+ מרצה חדש/ה» to /speakers/new", async ({ page }, info) => {
    // the writing grid has one address (the reset, phase 5): `/grid` is the staff's `/`
    await page.goto(`${demoUrl()}/grid`);
    await expect(page).toHaveURL(new RegExp(`${demoUrl()}/$`));
    await expect(page.getByRole("radiogroup", { name: "עדשה" })).toBeVisible();
    await expect(page.getByRole("region", { name: "מאגר המרצים" })).toHaveCount(0);
    await expect(page.getByRole("complementary", { name: "מאגר" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "מאגר" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "שבץ" })).toHaveCount(0);
    await noSidewaysScroll(page);

    let panel = await openClosed(page, info, "שני", "מרצה 12");
    // the summary: the five stages to read, as the card's dots — none of them worked here
    const stages = panel.locator("[data-panel-stages] li[data-stage]");
    await expect(stages).toHaveCount(5);
    expect(await stages.evaluateAll((els) => els.map((e) => e.getAttribute("data-stage")))).toEqual(["pay", "msg", "escort", "sources", "reader"]);
    const dots = page.locator("[data-lesson-id]").filter({ hasText: "מרצה 12" }).first().locator("[data-stage]");
    expect(await stages.evaluateAll((els) => els.map((e) => e.getAttribute("data-state")))).toEqual(await dots.evaluateAll((els) => els.map((e) => e.getAttribute("data-state"))));
    await expect(panel.getByRole("form")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "סומן כנשלח" })).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "סימון ששולם" })).toHaveCount(0);
    await expect(panel.locator("input[type=file]")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: /^עריכת (פרטי ההסעה|הנהג)/ })).toHaveCount(0);
    await panel.locator("[data-lesson-page]").click();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonAt(1, 1200)}$`));
    await expect(page.locator("[data-lesson-header]")).toContainText("פרופ׳ מרצה 12");
    await page.goBack();

    panel = await openClosed(page, info, "שני", "מרצה 04");
    await panel.getByRole("button", { name: "פרופ׳ מרצה 04" }).click();
    await expect(page).toHaveURL(/\/speakers\/4$/);
    await expect(page.getByRole("heading", { level: 2, name: "פרופ׳ מרצה 04", exact: true })).toBeVisible();
    await expect(page.locator("#call")).toBeVisible();
    await page.goBack();

    await page.getByRole("link", { name: "+ מרצה חדש/ה" }).click();
    await expect(page).toHaveURL(/\/speakers\/new$/);
  });
});
