// «מכינות ותורנויות ← לינה» (schema v31) in a real browser, at every width, on the demo build (the instructor; five made-up
// buildings, «א»'s 6 men in the first on Sunday night): the page is the area's seventh pill; a night's taken and free beds
// and who still has none; the map on a computer leads to the building's card, a phone has the list alone; a cohort placed
// for two nights at once, a refusal said beside the form with nothing written, a number fixed, a line removed; a pasted
// list of buildings; a building edited and deleted behind a Confirm. Nothing scrolls sideways. Synthetic data only.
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
    const first = night.locator('[data-lodging="קרוואן לדוגמה 1"]');
    await expect(first).toContainText("תפוס 6 · פנוי 2");
    await expect(night.locator('[data-lodging="קרוואן לדוגמה 2"]')).toContainText("פנוי TBD");
    await expect(night.locator("[data-lodging-sum]")).toContainText("תפוסות 6 מיטות");
    await noSidewaysScroll(page);

    // the map: a computer's; its cell opens the building's card and takes the focus there
    const map = night.locator("[data-lodging-map]");
    const head = first.locator("button").first();
    if (page.viewportSize()!.width >= 768) {
      await map.getByRole("button", { name: /^קרוואן לדוגמה 1/ }).click();
      await expect(head).toBeFocused();
    } else {
      await expect(map).toBeHidden();
      await head.click();
    }
    await expect(head).toHaveAttribute("aria-expanded", "true");
    const add = first.getByRole("form", { name: "שיבוץ מכינה: קרוואן לדוגמה 1" });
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
    const line = first.getByRole("form", { name: /^שינוי:/ }).first();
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
    await paste.getByRole("textbox").fill("קרוואן לדוגמה 8, בנים, 8, 6, 2\nיורטה לדוגמה 9, , 25");
    await paste.getByRole("button", { name: "הוספה" }).click();
    await expect(toast(page, "נוספו 2 מבנים")).toBeVisible();
    await expect(night.locator("[data-lodging]")).toHaveCount(7);
    await buildings.locator("summary", { hasText: "רשימת המבנים" }).click();
    await buildings.getByRole("button", { name: "עריכה: קרוואן לדוגמה 8" }).click();
    const edit = buildings.getByRole("form", { name: "עריכה: קרוואן לדוגמה 8" });
    await edit.getByLabel(/^מיטות/).fill("6");
    await edit.getByRole("button", { name: "שמירה" }).click();
    await expect(night.locator('[data-lodging="קרוואן לדוגמה 8"]')).toContainText("פנוי 6");
    await buildings.getByRole("button", { name: "מחיקה: קרוואן לדוגמה 1" }).click();
    const confirm = buildings.getByRole("group", { name: "אישור" });
    await expect(confirm).toContainText("יימחק גם מי שמשובצים בו, בכל הלילות.");
    await confirm.getByRole("button", { name: "מחיקה" }).click();
    await expect(night.locator("[data-lodging]")).toHaveCount(6);
    await noSidewaysScroll(page);
  });
});
