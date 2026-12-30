// «מכינות ותורנויות ← אוכל וקניות» (schema v24) in a real browser, at every width, on the demo build (the instructor; the
// demo's synthetic cohorts and its synthetic menu for Monday's dinner — «פריט לדוגמה …», made-up quantities): the page
// is the area's sixth pill; the caterer's lunch says its message (the meal counts' total and diets) and «העתקה להודעה»
// puts exactly that on the clipboard, «סימון נשלח» marks it with its time; a meal's base N saved, «+ פריט» with its three
// fields in view, a pasted list read into a table to fix (a row without a quantity says so and holds the button back) and
// added at once; two runs — מוצ״ש 21:00 and Wednesday 10:00 — each covering the cooked meals until the next: the first's
// computed list multiplies the base quantity by the diners the meal card shows (rounded up to a tenth of a ק״ג), the
// second's does not hold Tuesday's dinner; «נקנה» counted; a line typed into a run; the run's text copied; its print page.
// Nothing scrolls sideways at 390. Synthetic data only.
import { expect, type Page, test } from "@playwright/test";
import { noSidewaysScroll } from "./helpers";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const pills = (page: Page) => page.getByRole("navigation", { name: "מכינות ותורנויות" });
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

test.describe("demo build", () => {
  test("the caterer's message copied and marked sent; a meal's base and menu — typed and pasted, fixed in a table; two runs, the computed list multiplied and rounded up, «נקנה», a line of its own, copied and printed", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`${demoUrl()}/logistics/rota/cohorts`);
    await expect(pills(page).getByRole("link")).toHaveText(["מכינות", "קבוצות", "תורנויות", "לוח השיבוץ", "מוצ״ש", "אוכל וקניות", "לינה"]);
    await pills(page).getByRole("link", { name: "אוכל וקניות" }).click();
    await expect(page).toHaveURL(/\/logistics\/rota\/food$/);
    await expect(pills(page).getByRole("link", { name: "אוכל וקניות" })).toHaveAttribute("aria-current", "page");
    await noSidewaysScroll(page);

    // ---- the caterer: every day's lunch («הצעה»), Monday's message — and «העתקה להודעה» copies exactly it
    const catering = page.locator("[data-food-catering]");
    await expect(catering.locator("[data-catering]")).toHaveCount(5);
    const monday = catering.locator('[data-catering="1:795"]');
    const message = (await monday.locator("[data-catering-text]").textContent())!.trim();
    expect(message).toMatch(/^ארוחת צהריים, יום שני( \d{1,2}\.\d{1,2})?: \d+ סועדים — צמחוני\/טבעוני \d+ · ללא גלוטן \d+ · גם וגם \d+ · רגיל \d+$/);
    await monday.getByRole("button", { name: /^העתקה להודעה: ארוחת צהריים, יום שני/ }).click();
    await expect(toast(page, "ההודעה הועתקה")).toBeVisible();
    expect(await clipboard(page)).toBe(message);
    // «סימון נשלח»: its time beside it, and the way back
    await expect(monday).toContainText("עוד לא נשלח");
    await monday.getByRole("button", { name: /^סימון נשלח/ }).click();
    await expect(toast(page, "סומן שנשלח")).toBeVisible();
    await expect(monday).toContainText(/נשלח · \S*\d{1,2}\.\d{1,2}\.\d{4} \d{2}:\d{2}/);
    await expect(monday.getByRole("button", { name: /^ביטול הסימון «נשלח»/ })).toBeVisible();

    // ---- a meal cooked here: Tuesday's dinner — its base N, then «+ פריט» (three fields, always in view)
    const tuesday = page.locator('[data-food-meal="2:1140"]');
    await expect(tuesday).toHaveAttribute("data-kind", "cook");
    await tuesday.locator("summary").first().click(); // the meal's own fold (its paste is a fold inside it)
    const base = tuesday.getByRole("form", { name: "לכמה אנשים הכמויות: ארוחת ערב, שלישי" });
    await base.getByLabel("לכמה אנשים הכמויות").fill("40");
    await base.getByRole("button", { name: "שמירה" }).click();
    await expect(toast(page, "המספר נשמר")).toBeVisible();
    const add = tuesday.getByRole("form", { name: "פריט חדש: ארוחת ערב, שלישי" });
    for (const label of ["פריט", "כמות", "יחידה"]) await expect(add.getByLabel(label, { exact: true })).toBeVisible();
    await add.getByLabel("פריט", { exact: true }).fill("עגבניות לדוגמה");
    await add.getByLabel("יחידה", { exact: true }).fill("ק״ג");
    // the review: «1,500» is never 1.5 — said in its own words, nothing added
    await add.getByLabel("כמות", { exact: true }).fill("1,500");
    await add.getByRole("button", { name: "+ פריט" }).click();
    await expect(add).toContainText("הכמות: בלי פסיק של אלפים — 1500, או 1.5 לאחד וחצי.");
    await expect(tuesday.locator("[data-menu-item]")).toHaveCount(0);
    await add.getByLabel("כמות", { exact: true }).fill("4");
    await add.getByRole("button", { name: "+ פריט" }).click();
    await expect(toast(page, "הפריט נוסף")).toBeVisible();
    await expect(tuesday.locator('[data-menu-item="עגבניות לדוגמה"]')).toContainText("4 ק״ג");

    // a pasted list — in the ways people write one, no tab to press — read into a table; a row with no quantity says so
    await tuesday.getByText("הדבקת רשימה", { exact: true }).click();
    await tuesday.getByLabel(/^שורה לכל פריט/).fill("מלפפונים לדוגמה — 3 ק״ג\nפיתות לדוגמה, 20\nללא גלוטן: לחם לדוגמה 2 יח׳\nגבינה לדוגמה\n");
    await tuesday.getByRole("button", { name: "קריאת הרשימה" }).click();
    const preview = tuesday.locator("[data-paste-preview]");
    await expect(preview.locator("[data-paste-row]")).toHaveCount(4);
    await expect(preview.locator('[data-paste-row="1"]').getByLabel("פריט", { exact: true })).toHaveValue("מלפפונים לדוגמה");
    await expect(preview.locator('[data-paste-row="1"]').getByLabel("כמות", { exact: true })).toHaveValue("3");
    await expect(preview.locator('[data-paste-row="2"]').getByLabel("יחידה", { exact: true })).toHaveValue("");
    await expect(preview.locator('[data-paste-row="3"]').getByLabel("למי")).toHaveValue("gf");
    await expect(preview.locator('[data-paste-row="4"] [data-paste-problem]')).toHaveText("שורה 4: חסרה כמות");
    const save = preview.getByRole("button", { name: "הוספת 4 פריטים" });
    await expect(save).toHaveAttribute("aria-disabled", "true");
    await preview.locator('[data-paste-row="4"]').getByLabel("כמות", { exact: true }).fill("1");
    await expect(preview.locator("[data-paste-problem]")).toHaveCount(0);
    await save.click();
    await expect(toast(page, "נוספו 4 פריטים")).toBeVisible();
    await expect(tuesday.locator("[data-menu-item]")).toHaveCount(5);
    await expect(tuesday.locator('[data-menu-item="לחם לדוגמה"]')).toContainText("2 יח׳ (ללא גלוטן)");
    const diners = Number(await tuesday.locator("[data-diners]").getAttribute("data-diners"));
    expect(diners).toBeGreaterThan(0);
    await noSidewaysScroll(page);

    // ---- two runs: מוצ״ש 21:00, Wednesday 10:00
    const runs = page.locator("[data-food-runs]");
    const addRun = async (name: string, day: string, time: string) => {
      const form = runs.getByRole("form", { name: "יציאת קניות חדשה" });
      // the fold stays open after an add: opened once
      if (!(await form.isVisible())) await runs.getByText("+ יציאת קניות", { exact: true }).click();
      await form.getByLabel("שם היציאה").fill(name);
      await form.getByLabel("יום").selectOption({ label: day });
      await form.getByLabel("שעה").fill(time);
      await form.getByRole("button", { name: "הוספה" }).click();
      await expect(toast(page, "יציאת הקניות נוספה")).toBeVisible();
    };
    await addRun("מוצ״ש", "מוצ״ש", "21:00");
    await addRun("רביעי", "רביעי", "10:00");
    await expect(runs.locator("[data-food-run]")).toHaveCount(2);
    const first = runs.locator("[data-food-run]").first();
    const second = runs.locator("[data-food-run]").nth(1);
    await expect(first).toContainText("מוצ״ש · מוצ״ש");
    await expect(first).toContainText("עד היציאה הבאה: רביעי");
    await expect(second).toContainText("עד סוף השבוע");
    // the first covers Tuesday's dinner: 4 ק״ג for 40 × the diners, rounded up to a tenth
    const tomatoes = first.locator("[data-shop-line='עגבניות לדוגמה|ק\"ג']");
    const expected = Math.ceil((4 * diners) / 40 / 0.1 - 1e-9) / 10;
    await expect(tomatoes).toHaveAttribute("data-qty", String(expected));
    await expect(tomatoes.locator("[data-amount]")).toHaveText(`${expected} ק״ג`);
    // the demo's own menu (Monday's dinner) is the first's too; the second holds neither dinner
    await expect(first.locator("[data-shop-line^='פריט לדוגמה א|']")).toHaveCount(1);
    await expect(second.locator("[data-shop-line^='עגבניות לדוגמה|']")).toHaveCount(0);
    const lines = await first.locator("[data-shop-line]").count();

    // «נקנה» counted; a line of its own
    await first.getByRole("checkbox", { name: "נקנה: עגבניות לדוגמה" }).check();
    await expect(first.locator("[data-run-count]")).toHaveText(`נקנו 1 מתוך ${lines}`);
    const own = first.getByRole("form", { name: "פריט נוסף: מוצ״ש" });
    await own.getByLabel("פריט", { exact: true }).fill("שקיות לדוגמה");
    await own.getByLabel("כמות", { exact: true }).fill("2 חבילות");
    await own.getByRole("button", { name: "+ פריט נוסף" }).click();
    await expect(toast(page, "הפריט נוסף")).toBeVisible();
    await expect(first.locator("[data-shop-own]")).toContainText("שקיות לדוגמה · 2 חבילות");
    await expect(first.locator("[data-run-count]")).toHaveText(`נקנו 1 מתוך ${lines + 1}`);

    // «העתקה»: the run's list as text — its heading, the bought one marked, its own line after «נוסף:»
    await first.getByRole("button", { name: "העתקה: מוצ״ש" }).click();
    await expect(toast(page, "הרשימה הועתקה")).toBeVisible();
    const text = await clipboard(page);
    expect(text.split("\n")[0]).toMatch(/^קניות: מוצ״ש \(מוצ״ש ‎21:00\), שבוע וולוז'ין /);
    expect(text).toContain(`- עגבניות לדוגמה: ${expected} ק״ג (נקנה)`);
    expect(text).toContain("נוסף:\n- שקיות לדוגמה: 2 חבילות");
    await noSidewaysScroll(page);

    // «הדפסה»: the run's own page on /print/rota — its lines, then its own («נוסף ביד»)
    await first.getByRole("link", { name: "הדפסה: מוצ״ש" }).click();
    await expect(page).toHaveURL(/\/print\/rota\?view=shop&run=\d+$/);
    const sheet = page.locator('[data-rota-table="קניות מוצ״ש"]');
    await expect(sheet).toContainText("עגבניות לדוגמה");
    await expect(sheet).toContainText("נוסף ביד");
    await expect(page.locator('[data-rota-table="קניות רביעי"]')).toHaveCount(0); // that run alone
    await noSidewaysScroll(page);
  });
});
