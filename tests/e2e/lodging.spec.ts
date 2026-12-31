// «מכינות ותורנויות ← לינה» (schema v31) in a real browser, at every width, on the demo build (the instructor; five made-up
// buildings, «א»'s 6 men in the first on Sunday night): the page is the area's seventh pill; a night's taken and free beds
// and who still has none; the drawn map (v33) shows the free beds, a phone comes closer with a tap, and a building picked opens beside it; a cohort placed
// for two nights at once, a refusal said beside the form with nothing written, a number fixed, a line removed; a pasted
// list of buildings, and one that only moves them on the map; a building placed by a click on its form's map, edited and deleted behind a Confirm. Nothing scrolls sideways. Synthetic data only.
import { expect, type Page, test } from "@playwright/test";
import { noSidewaysScroll } from "./helpers";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

test.describe("demo build", () => {
  test("a night's beds; a cohort placed for two nights; the rules' refusals; the buildings pasted, edited and deleted", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics/rota/cohorts`);
    await page.getByRole("navigation", { name: "מכינות ותורנויות" }).getByRole("link", { name: "לינה" }).click();
    await expect(page).toHaveURL(/\/logistics\/rota\/lodging$/);
    const night = page.locator("[data-lodging-night]");
    await expect(night).toHaveAttribute("data-lodging-night", "0");
    await night.locator("summary", { hasText: "כל המבנים ברשימה" }).click();
    const first = night.locator('[data-lodging="קרוואן לדוגמה 1"]');
    await expect(first).toContainText("תפוס 6 · פנוי 2");
    await expect(night.locator('[data-lodging="קרוואן לדוגמה 2"]')).toContainText("פנוי TBD");
    await expect(night.locator("[data-lodging-sum]")).toContainText("תפוסות 6 מיטות");
    await noSidewaysScroll(page);

    // the map: a building on it opens its own part, which takes the focus; a phone's shows the numbers first, a tap comes closer
    const map = night.locator("[data-campus-map]");
    const open = night.locator('[data-lodging-open="קרוואן לדוגמה 1"]');
    const onMap = map.getByRole("button", { name: /^קרוואן לדוגמה 1, בנים, 2 פנויות/ });
    if (page.viewportSize()!.width < 768) {
      await expect(map).not.toContainText("קרוואן לדוגמה 1");
      await onMap.click();
      await expect(open).toHaveCount(0);
    }
    await expect(map).toContainText("קרוואן לדוגמה 1");
    await onMap.click();
    await expect(open.getByRole("heading", { name: "קרוואן לדוגמה 1" })).toBeFocused();
    await expect(onMap).toHaveAttribute("aria-pressed", "true");
    const head = open;
    const add = open.getByRole("form", { name: "שיבוץ מכינה: קרוואן לדוגמה 1" });
    await noSidewaysScroll(page);

    // staff beside trainees: refused in words, nothing written
    await add.getByLabel("מכינה", { exact: true }).selectOption({ index: 2 });
    await add.getByLabel("כמה אנשים").fill("2");
    await add.getByRole("radio", { name: "צוות" }).check();
    await add.getByRole("button", { name: "שיבוץ" }).click();
    await expect(add.getByRole("alert")).toHaveText("צוות וחניכים לא ישנים באותו מבנה באותו לילה.");
    // trainees, past the beds; then two nights at once
    await add.getByRole("radio", { name: "חניכים" }).check();
    await add.getByLabel("כמה אנשים").fill("3");
    await add.getByRole("button", { name: "שיבוץ" }).click();
    await expect(add.getByRole("alert")).toHaveText("אין מספיק מיטות במבנה הזה לכל מי שישנים בו באותו לילה.");
    await add.getByLabel("כמה אנשים").fill("2");
    await add.getByRole("checkbox", { name: "ליל שני–שלישי" }).check();
    await add.getByRole("button", { name: "שיבוץ" }).click();
    await expect(toast(page, "המכינה שובצה ל-2 לילות")).toBeVisible();
    await expect(head).toContainText("מלא");

    // a number fixed, a line removed
    const line = open.getByRole("form", { name: /^שינוי:/ }).first();
    await line.getByRole("textbox").fill("5");
    await line.getByRole("button", { name: "שמירה" }).click();
    await expect(head).toContainText("תפוס 7 · פנוי 1");
    await line.getByRole("button", { name: /^הסרה/ }).click();
    await expect(head).toContainText("תפוס 2 · פנוי 6");
    // the next night has the same cohort's two
    await night.getByRole("radio", { name: "ליל שני–שלישי" }).check();
    await expect(first).toContainText("תפוס 2 · פנוי 6");

    // the buildings: a pasted list (a bad line refuses it all), an edit, a delete
    const buildings = page.locator("[data-lodging-buildings]");
    await buildings.locator("summary", { hasText: "הדבקת רשימה" }).click();
    const paste = buildings.getByRole("form", { name: "הדבקת רשימת מבנים" });
    await paste.getByRole("textbox").fill("קרוואן לדוגמה 8, בנים, שמונה");
    await paste.getByRole("button", { name: "הוספה" }).click();
    await expect(paste.getByRole("alert")).toContainText("יש שורה שלא הובנה");
    await paste.getByRole("textbox").fill("קרוואן לדוגמה 8, בנים, 8\nיורט לדוגמה 9, , 25");
    await paste.getByRole("button", { name: "הוספה" }).click();
    await expect(toast(page, "נוספו 2 מבנים")).toBeVisible();
    await expect(night.locator("[data-lodging]")).toHaveCount(7);
    // a hall's name is no place to sleep: apart from the buildings, and never among the night's
    await expect(night.locator("[data-campus-map]")).toContainText("אולמות ומשרדים. לא ישנים בהם.");
    await expect(night.locator('[data-lodging="אולם לדוגמה"]')).toHaveCount(0);
    await buildings.locator("summary", { hasText: "רשימת המבנים" }).click();
    const listed = (title: string) => buildings.locator("details").filter({ has: page.locator("summary", { hasText: title }) });
    await expect(listed("רשימת המבנים")).not.toContainText("אולם לדוגמה");
    await buildings.locator("summary", { hasText: "שמות על המפה" }).click();
    await expect(listed("שמות על המפה")).toContainText("אולם לדוגמה");
    await buildings.getByRole("button", { name: "עריכה: קרוואן לדוגמה 8" }).click();
    const edit = buildings.getByRole("form", { name: "עריכה: קרוואן לדוגמה 8" });
    await edit.getByLabel(/^מיטות/).fill("6");
    await edit.getByRole("button", { name: "שמירה" }).click();
    const eighth = night.locator('[data-lodging="קרוואן לדוגמה 8"]');
    await expect(eighth).toContainText("פנוי 6");
    // a name already there: the paste only moves it; then a click on the form's own map
    await expect(eighth).toContainText("לא על המפה");
    await paste.getByRole("textbox").fill("קרוואן לדוגמה 8, , , 600, 300, 20\nאולם לדוגמה 2, שם במפה, , 500, 500");
    await paste.getByRole("button", { name: "הוספה" }).click();
    await expect(toast(page, "נוסף שם אחד במפה · מבנה אחד זז במפה")).toBeVisible();
    await expect(eighth).not.toContainText("לא על המפה");
    await expect(eighth).toContainText("פנוי 6");
    await expect(night.locator("[data-lodging]")).toHaveCount(7);
    await buildings.getByRole("button", { name: "עריכה: קרוואן לדוגמה 8" }).click();
    await edit.locator("summary", { hasText: "מקום על המפה" }).click();
    const drawing = edit.locator("[data-campus-map] svg");
    if (page.viewportSize()!.width < 768) await edit.getByRole("button", { name: "הגדלת המפה" }).click({ clickCount: 3 });
    await drawing.click({ position: { x: 200, y: 150 } });
    await expect(edit.getByLabel(/^משמאל/)).not.toHaveValue("600");
    await edit.getByRole("button", { name: "סיבוב ימינה" }).click();
    await expect(edit.getByLabel(/^זווית/)).toHaveValue("30");
    await noSidewaysScroll(page);
    await edit.getByRole("button", { name: "שמירה" }).click();
    await expect(edit).toHaveCount(0);
    await buildings.getByRole("button", { name: "מחיקה: קרוואן לדוגמה 1" }).click();
    const confirm = buildings.getByRole("group", { name: "אישור" });
    await expect(confirm).toContainText("יימחק גם מי שמשובצים בו, בכל הלילות.");
    await confirm.getByRole("button", { name: "מחיקה" }).click();
    await expect(night.locator("[data-lodging]")).toHaveCount(6);
    await noSidewaysScroll(page);
  });

  test("a proposal of who sleeps where: shown, nothing saved until approved; who has no bed said; then all of it cleared", async ({ page }) => {
    await page.goto(`${demoUrl()}/logistics/rota/lodging`);
    const plan = page.locator("[data-lodging-plan]");
    const sum = page.locator("[data-lodging-sum]");
    await expect(sum).toContainText("תפוסות 6 מיטות");
    await plan.getByRole("button", { name: "הצעת שיבוץ" }).click();
    const a = plan.locator('[data-plan-cohort="א"]');
    await expect(a.getByLabel("בנים", { exact: true })).toHaveValue("6"); // placed already
    await plan.getByRole("button", { name: "ניקוי השיבוץ הקיים" }).click();
    await plan.getByRole("group", { name: "אישור" }).getByRole("button", { name: "מחיקה" }).click();
    await expect(sum).toContainText("תפוסות 0 מיטות");
    for (const box of await plan.getByRole("textbox", { name: /^(צוות )?(בנים|בנות)$/ }).all()) await box.fill("");
    await plan.getByRole("button", { name: "הצגת ההצעה" }).click();
    await expect(plan.getByRole("alert")).toContainText("קודם כותבים כמה");
    await a.getByLabel("בנים", { exact: true }).fill("30");
    await a.getByLabel("בנות", { exact: true }).fill("13");
    const at = (name: string) => plan.locator(`[data-plan-building="${name}"]`);
    // here every night: no yurt until picked
    await expect(plan.locator("[data-plan-missing]")).toContainText("בנים · 22");
    await expect(at("יורט לדוגמה")).toHaveCount(0);
    await a.getByRole("checkbox", { name: "אפשר לשים גם ביורט" }).check();
    await expect(at("יורט לדוגמה")).toContainText("בנים · 25");
    await expect(at("קרוואן לדוגמה 1")).toContainText("בנים · 5");
    await expect(at("קרוואן לדוגמה 3")).toContainText("בנות · 8");
    await expect(at("קרוואן לדוגמה 4")).toContainText("בנות · 5");
    await expect(plan).toContainText("לא הוצעו, כי המיטות שלהם TBD: קרוואן לדוגמה 2.");
    await a.getByLabel("בנות", { exact: true }).fill("20");
    await expect(plan.locator("[data-plan-missing]")).toContainText("בנות · 6");
    await a.getByLabel("בנות", { exact: true }).fill("13");
    await expect(plan.locator("[data-plan-missing]")).toHaveCount(0);
    await expect(sum).toContainText("תפוסות 0 מיטות"); // nothing saved yet
    // a building kept for it: said when its beds are TBD; what was typed and picked is there on the next visit
    await a.locator("summary", { hasText: "המבנים של" }).click();
    await a.getByRole("checkbox", { name: "קרוואן לדוגמה 2" }).check();
    await expect(a.locator("[data-plan-tbd]")).toContainText("חסר מספר מיטות, ולכן לא יוצע: קרוואן לדוגמה 2.");
    await page.reload();
    await plan.getByRole("button", { name: "הצעת שיבוץ" }).click();
    await expect(a.getByLabel("בנים", { exact: true })).toHaveValue("30");
    await expect(a.locator("[data-plan-tbd]")).toBeVisible();
    await a.locator("summary", { hasText: "המבנים של" }).click();
    await a.getByRole("checkbox", { name: "קרוואן לדוגמה 2" }).uncheck();
    await a.locator("summary", { hasText: "המבנים של" }).click();
    await plan.getByRole("button", { name: "ניקוי השיבוץ הקיים" }).click(); // the demo starts over on a reload
    await plan.getByRole("group", { name: "אישור" }).getByRole("button", { name: "מחיקה" }).click();
    await plan.getByRole("button", { name: "הצגת ההצעה" }).click();
    await noSidewaysScroll(page);
    await plan.getByRole("button", { name: "אישור ושמירת השיבוץ" }).click();
    await expect(toast(page, "השיבוץ נשמר")).toBeVisible();
    await expect(sum).toContainText("תפוסות 43 מיטות");
  });
});
