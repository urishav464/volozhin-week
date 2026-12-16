// Logistics' views on «השבוע» (13.12; src/screens/WeekShiftViews.tsx, src/grid/weekViews.ts) in a real browser. Demo build
// `?as=logistics` (the demo edition made real, the transport board's synthetic pickups — Sunday's 08:30 at 07:15, arranged
// («סודרה») with a driver; Monday's 08:30 round trip at 06:10, requested («התבקשה» — v25: no approval); Wednesday's 10:00
// at 08:45, requested — and two more staff shifts), every width: the switcher's four views in the header row, kept in the address
// (`?view=`); the staff per shift with their hours, the transports per shift with their states (Monday's 06:10 in
// Sunday's night, its way back on Monday morning), the duties with their codes once «הצעה הוגנת» placed them; a shift's
// details («חזרה» and × give the focus back to the cell), its ONE link landing on the page where it is edited; Thursday's
// night hatched; no transport address, no driver's or head's phone anywhere on the page. A trainee (`?as=trainee`) and the
// staff see /week without a switcher, whatever the address says. Mock build: the lessons read neither get_transports_for
// nor load_rota; «הסעות» reads get_transports_for, «משמרות צוות» load_rota. Synthetic data only («לדוגמה»).
import { expect, type Page, test } from "@playwright/test";
import type { LessonTransport } from "../../src/data/commands";
import { demoWeek } from "../../src/data/demoWeek";
import type { RotaData } from "../../src/data/rota";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { goSection, noSidewaysScroll } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;
const isWide = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;
const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });

const views = (page: Page) => page.getByRole("radiogroup", { name: "תצוגה" });
const shiftCell = (page: Page, day: number, shift: number) => page.locator(`[data-lens-shift="${day}:${shift}"]`);
/** On a phone the frame shows one day: its chip first. */
async function showDay(page: Page, name: string) {
  if (!isWide(page)) await page.getByRole("tab", { name }).click();
}
/** Nothing personal on the page — not its text, not an attribute: the demo's transport addresses, drivers' and heads' phones. */
async function noPersonalData(page: Page) {
  const html = await page.content();
  for (const s of ["כתובת לדוגמה", "טלפון לדוגמה"]) expect(html, s).not.toContain(s);
}

test.describe("demo build — `?as=logistics`", () => {
  test("the switcher's four views; the staff and the transports per shift, a shift's details and its link; nothing personal", async ({ page }) => {
    await page.goto(`${demoUrl()}/week?as=logistics`);
    await expect(views(page).getByRole("radio")).toHaveText(["שיעורים", "תורנויות חניכים", "משמרות צוות", "הסעות"]);
    await expect(views(page).getByRole("radio", { name: "שיעורים" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator("[data-lesson-id]").first()).toBeVisible();
    await expect(page.locator("[data-rota-week]")).toHaveCount(0);
    await noSidewaysScroll(page);

    // ---- «משמרות צוות»: who is on, each with their own hours
    await views(page).getByRole("radio", { name: "משמרות צוות" }).click();
    await expect(page).toHaveURL(/[?&]view=staff(&|$)/);
    await expect(views(page).getByRole("radio", { name: "משמרות צוות" })).toHaveAttribute("aria-checked", "true");
    await expect(page.locator('[data-rota-week="staff"]')).toBeVisible();
    await expect(page.locator("[data-lesson-id]")).toHaveCount(0);
    const sundayMorning = shiftCell(page, 0, 0);
    await expect(sundayMorning.locator('[data-lens-staff="לוגיסטיקה (הדגמה)"]')).toContainText("08:30–14:30");
    await expect(sundayMorning).toHaveAttribute("aria-label", /^ראשון, בוקר: לוגיסטיקה \(הדגמה\) ‎08:30–14:30$/);
    await expect(shiftCell(page, 0, 1)).toContainText("איש/אשת צוות לדוגמה");
    await expect(shiftCell(page, 0, 1)).not.toContainText("הקפצת מרצה"); // a shift's note stays on its page
    await noSidewaysScroll(page);
    // its details: the shift, the list, one link; × gives the focus back to the cell
    await sundayMorning.click();
    const sheet = page.getByRole("dialog", { name: "משמרות צוות: ראשון, בוקר" });
    await expect(sheet).toBeVisible();
    await expect(sheet.locator("[data-shift-panel]")).toContainText("לוגיסטיקה (הדגמה)");
    await expect(sheet.locator("[data-shift-edit]")).toHaveCount(1);
    await sheet.getByRole("button", { name: "סגירה" }).click();
    await expect(sheet).toHaveCount(0);
    await expect(sundayMorning).toBeFocused();
    // the view stays in the address: a reload keeps it
    await page.reload();
    await expect(page.locator('[data-rota-week="staff"]')).toBeVisible();
    await shiftCell(page, 0, 0).click();
    await page.getByRole("dialog").getByRole("link", { name: "לעריכה במשמרות הצוות" }).click();
    await expect(page).toHaveURL(/\/logistics\/staff$/);

    // ---- «הסעות»: each transport in its shift, its state; the way there of Monday's 06:10 in Sunday's night
    await page.goto(`${demoUrl()}/week?view=transports`);
    await expect(views(page).getByRole("radio", { name: "הסעות" })).toHaveAttribute("aria-checked", "true");
    const frame = page.locator('[data-rota-week="transports"]');
    await expect(frame).toBeVisible();
    await expect(shiftCell(page, 0, 0).locator("[data-lens-transport]")).toHaveCount(1);
    await expect(shiftCell(page, 0, 0)).toContainText("07:15");
    await expect(shiftCell(page, 0, 0).locator("[data-lens-transport]")).toHaveAttribute("data-state", "arranged");
    await expect(shiftCell(page, 0, 0)).toContainText("סודרה");
    const night = shiftCell(page, 0, 2);
    await expect(night.locator("[data-lens-transport]")).toHaveCount(1);
    await expect(night).toContainText("הסעה");
    await expect(night).toContainText("06:10");
    await expect(night).toContainText("התבקשה");
    await noSidewaysScroll(page);
    await noPersonalData(page);
    // Sunday morning's details: the driver's name may show, never their phone or the address
    await shiftCell(page, 0, 0).click();
    const morning = page.getByRole("dialog", { name: "הסעות: ראשון, בוקר" });
    await expect(morning).toContainText("נהג/ת: נהג/ת לדוגמה");
    await expect(morning).toContainText("לשיעור של 08:30");
    await noPersonalData(page);
    await page.keyboard.press("Escape");
    await expect(morning).toHaveCount(0);
    await expect(shiftCell(page, 0, 0)).toBeFocused();
    // Monday morning: the round trip's way back at the teaching's end
    await showDay(page, "שני");
    await expect(shiftCell(page, 1, 0)).toContainText("חזרה");
    await expect(shiftCell(page, 1, 0).locator("[data-lens-transport]")).toHaveAttribute("data-state", "requested");
    // Wednesday 10:00's at 08:45, requested and not arranged
    await showDay(page, "רביעי");
    await expect(shiftCell(page, 3, 0)).toContainText("08:45");
    await expect(shiftCell(page, 3, 0)).toContainText("התבקשה");
    // Thursday's night is not the week's: hatched, nothing to open
    await showDay(page, "חמישי");
    await expect(shiftCell(page, 4, 2)).toHaveAttribute("title", "מחוץ לשעות השבוע");
    await expect(page.locator('button[data-lens-shift="4:2"]')).toHaveCount(0);
    // Sunday's night: Monday's pickup, said as Monday's lesson; its link opens the board on Monday
    await showDay(page, "ראשון");
    await night.click();
    const nightSheet = page.getByRole("dialog", { name: "הסעות: ראשון, לילה" });
    await expect(nightSheet).toContainText("לשיעור של 08:30 (שני)");
    await noPersonalData(page);
    await nightSheet.getByRole("link", { name: "לעריכה בלוח ההסעות" }).click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/transports\?day=1$/);
  });

  test("«תורנויות חניכים»: the duties and their codes once placed, no staff line; a shift's details lead to the board", async ({ page }) => {
    // the duties are placed in the app (the demo keeps its data in memory): «הצעה הוגנת», then «השבוע» from the header
    await page.goto(`${demoUrl()}/logistics/rota/board?as=logistics`);
    await page.getByRole("button", { name: "הצעה הוגנת" }).click();
    await page.getByRole("button", { name: "החלת ההצעה" }).click();
    await expect(toast(page, /שיבוצים מוצעים נוספו/)).toBeVisible();
    await goSection(page, "השבוע");
    await expect(page).toHaveURL(/\/week$/);
    await views(page).getByRole("radio", { name: "תורנויות חניכים" }).click();
    await expect(page).toHaveURL(/\/week\?view=duties$/);
    await expect(page.locator('[data-rota-week="duties"]')).toBeVisible();
    const sunday = shiftCell(page, 0, 0);
    await expect(sunday.locator('[data-lens-duty="בית מדרש"] [data-lens-chip]').first()).toBeVisible();
    await expect(sunday).not.toContainText("צוות:"); // the staff are their own view
    await expect(page.getByText("שובצה מ«הצעה הוגנת» ועוד לא נגעו בה")).toBeVisible();
    await noSidewaysScroll(page);
    await noPersonalData(page);
    await sunday.click();
    const sheet = page.getByRole("dialog", { name: "תורנויות חניכים: ראשון, בוקר" });
    await expect(sheet.locator('[data-panel-duty="בית מדרש"] [data-lens-chip]').first()).toBeVisible();
    await noPersonalData(page);
    await sheet.getByRole("link", { name: "לעריכה בלוח השיבוץ" }).click();
    await expect(page).toHaveURL(/\/logistics\/rota\/board$/);
  });
});

test.describe("demo build — no switcher for anyone else", () => {
  test("a trainee and the staff see /week as before, whatever `?view=` says", async ({ page }) => {
    await page.goto(`${demoUrl()}/week?as=trainee&view=transports`);
    await expect(page.locator("[data-readonly-week]")).toBeVisible();
    await expect(page.locator("[data-lesson-id]").first()).toBeVisible();
    await expect(views(page)).toHaveCount(0);
    await expect(page.locator("[data-rota-week]")).toHaveCount(0);
    // the staff (the default demo, «as» cleared): their «/» writes; /week is the same read-only page
    await page.goto(`${demoUrl()}/week?as=&view=duties`);
    await expect(page.locator("[data-readonly-week]")).toBeVisible();
    await expect(page.getByRole("link", { name: "לרשת השבוע" })).toBeVisible();
    await expect(views(page)).toHaveCount(0);
    await expect(page.locator("[data-rota-week]")).toHaveCount(0);
  });
});

// ------------------------------------------------------------------ mock build: on the wire

async function signedIn(page: Page) {
  const week = demoWeek();
  week.edition.id = 7;
  week.edition.kind = "real";
  const at = (day: number, start: number) => week.lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson" && l.state === "closed")!;
  const email = "logistics@example.org";
  const sb = new FakeSupabase({
    status: 200,
    body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email, display_name: "חבר/ת צוות לדוגמה", global_admin: false, memberships: [{ edition_id: 7, role: "logistics", member_id: 5 }] },
  });
  const transports: LessonTransport[] = [
    { lesson_id: at(0, 510).id, pickup_address: "כתובת לדוגמה", pickup_time: "07:15", driver_name: "נהג/ת לדוגמה", driver_phone: "טלפון לדוגמה", arranged: true, state: "arranged", pickup_min: 435 },
  ];
  const rota: RotaData = {
    cohorts: [], cohortDuties: [], presence: [], groups: [], duties: [], assignments: [], prep: [], meals: [], mealItems: [], shopRuns: [], shopExtras: [],
    staff: [{ id: 1, edition_id: 7, day: 0, start_min: 510, end_min: 870, member_id: null, name: "איש/אשת צוות לדוגמה", cohort_id: null, note: null }],
  };
  sb.answers.set("editions", [week.edition]);
  sb.answers.set("load_week", week);
  sb.answers.set("load_rota", rota);
  sb.answers.set("get_transports_for", transports);
  await sb.attach(page);
  const session = await signIn(page, email);
  sb.token = session.access_token;
  return sb;
}

test.describe("mock build", () => {
  test("the lessons read neither the transports nor the rota; «הסעות» reads get_transports_for, «משמרות צוות» load_rota", async ({ page }) => {
    const sb = await signedIn(page);
    await page.goto(`${mockUrl()}/week`);
    await expect(page.locator("[data-lesson-id]").first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(sb.rpc.get("get_transports_for")).toBeUndefined();
    expect(sb.rpc.get("load_rota")).toBeUndefined();

    await views(page).getByRole("radio", { name: "הסעות" }).click();
    await expect(shiftCell(page, 0, 0)).toContainText("07:15");
    await page.waitForLoadState("networkidle");
    expect(sb.rpc.get("get_transports_for")).toEqual([{ p_edition: 7 }]);
    expect(sb.rpc.get("load_rota")).toBeUndefined();
    await noPersonalData(page);

    await views(page).getByRole("radio", { name: "משמרות צוות" }).click();
    await expect(shiftCell(page, 0, 0)).toContainText("איש/אשת צוות לדוגמה");
    expect(sb.rpc.get("load_rota")).toEqual([{ p_edition: 7 }]);
    expect(sb.writes).toEqual([]);
  });
});
