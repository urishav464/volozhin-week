// The lesson page (/lesson/:id, the reset, phase 2) in a real browser: a lesson's whole way on one wide page — שיבוץ →
// סגירה → תשלום והסעה → הודעת סיכום → מקורות ומצגת → מלווה — each step with where it stands and only its own action.
// Demo build `?as=trainee`, every width: a speaker proposed from their page, the call's «הסכימה», closing — and the page
// moves on to the payment and the transport (v25: two requests): the amount sent for approval, the transport asked with
// the pickup's address and time — no approval, «התבקשה» until logistics arrange it — then only where each stands; the
// sources and the escort (the step reads it: assigned on /escorts, read back); never «איך עבר». A lesson someone else
// handles reads only; a refused payment is asked again. Mock build: «שליחה לאישור» is set_payment with the amount alone,
// «בקשת הסעה» set_transport_request with the kind and the pickup's minute on the lesson's day, by the contract's parameter
// names, with the member's token; an arranged transport refuses the handler's change in the database's words, and the
// page then reads «סודרה» with the driver's name and the time — never the phone; logistics read the state and go to
// their board (nothing on this page arranges a transport). The reset, phase 5: a closed lesson's «לאתר האורחים» (#guest)
// under the stepper — never a seventh step —, and «מקורות ומצגת» with its «מצגות» apart (a second file input; a
// PowerPoint file on the sources' input is refused for what it is); an archive's lesson, at every width, reads last
// year's transport and has no «לאתר האורחים». v20: each presentation's place on the hall's computer («במחשב של האולם:
// …»), the very path of the week's zip, «לדף המצגות ‹» the week's page with no day in its address. Synthetic people and
// places only.
import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { strFromU8, unzipSync } from "fflate";
import { demoWeek } from "../../src/data/demoWeek";
import { ERRORS } from "../../src/errors";
import { EXPECTED_SCHEMA_VERSION } from "../../src/lib/schema";
import { noSidewaysScroll } from "./helpers";
import { FakeSupabase, signIn } from "./mock";

const demoUrl = () => process.env.E2E_DEMO_URL!;
const mockUrl = () => process.env.E2E_MOCK_URL!;

const toast = (page: Page, text: string | RegExp) => page.getByRole("status").filter({ hasText: text });
const step = (page: Page, key: string) => page.locator(`[data-page-step="${key}"]`);

/** A step of the page, opened. */
async function open(page: Page, key: string) {
  const toggle = step(page, key).locator("h3 button");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  return step(page, key);
}

/** The demo's lessons by place (src/data/demoWeek.ts): the ids the page's address takes. */
const lessonAt = (day: number, start: number) => demoWeek().lessons.find((l) => l.day === day && l.start_min === start && l.kind === "lesson")!.id;

test.describe("demo build — a trainee", () => {
  test("from a proposal to a closed lesson; then the payment and the transport, sent for approval; the sources and the escort", async ({ page }) => {
    // a speaker of nobody's, taken and proposed on my day (Sunday 17:30) from their page
    await page.goto(`${demoUrl()}/speakers/10?as=trainee`);
    await page.locator("#call").getByRole("button", { name: "אני מטפל/ת" }).click();
    await expect(toast(page, "המרצה בטיפולך")).toBeVisible();
    await page.locator('#placement [data-place-option="0:1050"]').getByRole("button", { name: "להציע כאן" }).click();
    await expect(toast(page, /הוצעה למשבצת/)).toBeVisible();
    await page.locator("#lessons").getByRole("link", { name: "לשיעור" }).click();
    await expect(page).toHaveURL(/\/lesson\/\d+\?step=place$/);

    // the header and the six steps: a draft's last four wait for the closing
    const header = page.locator("[data-lesson-header]");
    await expect(header).toContainText("יום ראשון");
    await expect(header).toContainText("17:30–19:00");
    await expect(header).toContainText("משבצת בתהליך");
    // «הבית לפי מרצים»: the header names no pair (the trainee demo's week still gives Sunday its two owners)
    await expect(header).not.toContainText("היום של");
    await expect(header).not.toContainText("זוג");
    await expect(page.locator("[data-page-step]")).toHaveCount(6);
    await expect(page.locator("#guest")).toHaveCount(0); // a draft is not on the guests' site
    for (const k of ["pay", "msg", "sources", "escort"]) {
      await expect(step(page, k)).toHaveAttribute("data-state", "na");
      await expect(step(page, k)).toContainText("אחרי הסגירה");
    }
    await noSidewaysScroll(page);

    // the call: she agreed — closing is her card's
    const card = page.locator("[data-pitch-id]").filter({ hasText: "מרצה 10" });
    await card.getByRole("button", { name: "הסכימה", exact: true }).click();
    await expect(toast(page, /הסכימה/)).toBeVisible();
    await expect(step(page, "close")).toHaveAttribute("data-state", "open");
    await card.getByRole("button", { name: "המרצה אישרה את השעה — סגירה" }).click();
    await expect(toast(page, "השיעור נסגר")).toBeVisible();
    await expect(header).toContainText("שיעור סגור");
    await expect(step(page, "close")).toHaveAttribute("data-state", "done");
    // closed: what guests will see, below the steps — the six steps unchanged
    await expect(page.locator("[data-lesson-guest] #guest")).toBeVisible();
    await expect(page.locator("[data-page-step]")).toHaveCount(6);

    // closed here: the page moves on to the payment and the transport — the focus with it (the pressed button is gone)
    const pay = step(page, "pay");
    await expect(pay.locator("h3 button")).toHaveAttribute("aria-expanded", "true");
    await expect(pay.locator("h3 button")).toBeFocused();
    // v25: two requests — the payment first, sent for approval
    const payment = pay.getByRole("form", { name: "בקשת תשלום" });
    // v30: no payment and no transport is saved as it is — the step is done, and may still be changed
    await payment.getByRole("button", { name: "שמירה: בלי תשלום" }).click();
    await expect(toast(page, "נשמר: בלי תשלום ובלי הסעה")).toBeVisible();
    await expect(pay).toHaveAttribute("data-state", "done");
    await expect(pay.locator("[data-approval]")).toBeFocused();
    await expect(payment).toHaveCount(0);
    await pay.getByRole("button", { name: "שינוי הבקשה" }).click();
    await payment.getByRole("radio", { name: "תשלום", exact: true }).check();
    await payment.getByLabel("סכום בשקלים").fill("500");
    await payment.getByRole("button", { name: "שליחה לאישור" }).click();
    await expect(toast(page, "בקשת התשלום נשלחה לאישור")).toBeVisible();
    // then only where it stands: «ממתין לאישור», and a quiet way to change it — the focus to where it stands
    await expect(pay.locator("[data-approval]")).toHaveAttribute("data-approval", "pending");
    await expect(pay.locator("[data-approval]")).toContainText("ממתין לאישור");
    await expect(pay.getByRole("form", { name: "בקשת תשלום" })).toHaveCount(0);
    await expect(pay.locator("[data-approval]")).toBeFocused();
    // «שינוי הבקשה» opens it at its first choice, «ביטול» gives «שינוי הבקשה» the focus back
    await pay.getByRole("button", { name: "שינוי הבקשה" }).click();
    const again = pay.getByRole("form", { name: "בקשת תשלום" });
    await expect(again.getByRole("radio").first()).toBeFocused();
    await again.getByRole("button", { name: "ביטול" }).click();
    await expect(pay.getByRole("button", { name: "שינוי הבקשה" })).toBeFocused();

    // the transport: asked with its pickup — no approval; logistics arrange it
    const transport = pay.getByRole("form", { name: "בקשת הסעה" });
    await transport.getByRole("radio", { name: "הלוך ושוב" }).check();
    await transport.getByRole("button", { name: "בקשת הסעה" }).click();
    await expect(transport.getByText("צריך כתובת ושעת איסוף.")).toBeVisible();
    await transport.getByLabel("כתובת איסוף").fill("כתובת לדוגמה 1");
    await transport.getByLabel("שעת איסוף").fill("16:15");
    await expect(transport.getByText("את הנהג/ת ואת השעה הסופית קובע צוות הלוגיסטיקה, ואז ההסעה מסומנת «סודרה» כאן.")).toBeVisible();
    await noSidewaysScroll(page);
    await transport.getByRole("button", { name: "בקשת הסעה" }).click();
    await expect(toast(page, "ההסעה התבקשה — הלוגיסטיקה תסדר אותה")).toBeVisible();
    const state = pay.locator("[data-transport-state]");
    await expect(state).toHaveAttribute("data-transport-state", "requested");
    await expect(state).toContainText("התבקשה");
    await expect(pay).toContainText("כתובת לדוגמה 1");
    await expect(pay.locator("[data-pickup-time]")).toHaveText("16:15");
    await expect(pay.getByRole("form", { name: "בקשת הסעה" })).toHaveCount(0);
    await expect(state).toBeFocused();
    await expect(pay).toHaveAttribute("data-state", "waiting");
    // «שינוי ההסעה» while it is not arranged: the form again, as saved; «ביטול» gives the focus back
    await pay.getByRole("button", { name: "שינוי ההסעה" }).click();
    const change = pay.getByRole("form", { name: "בקשת הסעה" });
    await expect(change.getByLabel("כתובת איסוף")).toHaveValue("כתובת לדוגמה 1");
    await expect(change.getByLabel("שעת איסוף")).toHaveValue("16:15");
    await change.getByRole("button", { name: "ביטול" }).click();
    await expect(pay.getByRole("button", { name: "שינוי ההסעה" })).toBeFocused();
    // nothing on this page arranges it: no driver form, no «סודרה» button — the request's own button alone
    await expect(pay.getByRole("group", { name: "הסעה" }).getByRole("button")).toHaveText(["שינוי ההסעה"]);

    // the summary message waits: no template yet, and the request is not approved
    const msg = await open(page, "msg");
    await expect(msg).toContainText("עוד אי אפשר לשלוח");

    // the sources: what arrived from the speaker
    const sources = await open(page, "sources");
    await sources.getByRole("radio", { name: "דף מקורות", exact: true }).check();
    await sources.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, "המקורות נשמרו")).toBeVisible();

    // the escort: the step reads it; it is assigned on the escorts' page, from the trainees' list — and back here
    const escort = await open(page, "escort");
    await expect(escort.locator("[data-no-escort]")).toHaveText("עוד לא שובץ/ה מלווה.");
    await expect(escort.getByRole("combobox")).toHaveCount(0);
    const lessonId = /\/lesson\/(\d+)/.exec(page.url())![1];
    await escort.getByRole("link", { name: "לשיבוץ המלווים ‹" }).click();
    await expect(page).toHaveURL(/\/escorts$/);
    const mine = page.locator(`[data-escort-lesson="${lessonId}"]`);
    await mine.getByLabel("מלווה", { exact: true }).selectOption({ index: 1 });
    await mine.getByRole("button", { name: "שמירה", exact: true }).click();
    await expect(toast(page, "המלווה נשמר/ה")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`/lesson/${lessonId}`));
    await expect(step(page, "escort")).toHaveAttribute("data-state", "done");
    await expect((await open(page, "escort")).locator("[data-escort-name]")).not.toHaveText("עוד לא שובץ/ה");

    // «איך עבר» is after the week, never on this page
    await expect(page.getByText("איך עבר")).toHaveCount(0);
    await noSidewaysScroll(page);
  });

  test("an address with a step opens it; a lesson someone else handles reads only; a refused request is asked again", async ({ page }) => {
    // Sunday 10:00, «פרופ׳ מרצה 03» — «חניך/ה ג׳»'s, on my day
    await page.goto(`${demoUrl()}/lesson/${lessonAt(0, 600)}?step=pay&as=trainee`);
    const pay = step(page, "pay");
    await expect(pay.locator("h3 button")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator("[data-lesson-header]")).toContainText("בטיפול: חניך/ה ג׳");
    await expect(pay).toContainText("לא התבקש תשלום.");
    await expect(pay).toContainText("לא התבקשה הסעה.");
    await expect(pay.getByRole("form")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /פתיחה מחדש/, includeHidden: true })).toHaveCount(0);
    await noSidewaysScroll(page);

    // Monday 10:00, «ד״ר מרצה 25» — mine, the payment refused with a note: the form again
    await page.goto(`${demoUrl()}/lesson/${lessonAt(1, 600)}?as=trainee`);
    const refused = step(page, "pay");
    await expect(refused).toHaveAttribute("data-state", "problem");
    await expect(refused.locator("h3 button")).toHaveAttribute("aria-expanded", "true"); // the first step left to do
    await expect(refused.locator("[data-approval]")).toHaveAttribute("data-approval", "rejected");
    await expect(refused).toContainText("לבדוק שוב את הסכום");
    await expect(refused.getByLabel("סכום בשקלים")).toHaveValue("300");
    await expect(refused.getByRole("button", { name: "בקשה מחדש" })).toBeVisible(); // as it was: asked again
    await refused.getByLabel("סכום בשקלים").fill("250");
    await refused.getByRole("button", { name: "שליחה לאישור" }).click();
    await expect(toast(page, "בקשת התשלום נשלחה לאישור")).toBeVisible();
    await expect(refused.locator("[data-approval]")).toHaveAttribute("data-approval", "pending");

    // a lesson that is not there
    await page.goto(`${demoUrl()}/lesson/99999?as=trainee`);
    await expect(page.locator("[data-lesson-missing]")).toBeVisible();
    await expect(page.getByRole("link", { name: "למרצים שלי" })).toBeVisible();
  });
});

test.describe("demo build — a trainee, «מקורות ומצגת» and the guests' part", () => {
  test("the sources' files are the sources; the presentations a part of their own, with their own input; a PowerPoint file is no source; #guest below the steps", async ({ page }) => {
    // Sunday 08:30, «ד״ר מרצה 01» — mine (member 2), with a source and a presentation in the demo
    await page.goto(`${demoUrl()}/lesson/${lessonAt(0, 510)}?step=sources&as=trainee`);
    const sources = step(page, "sources");
    await expect(sources.locator("h3 button")).toHaveAttribute("aria-expanded", "true");
    const files = sources.getByRole("group", { name: "קבצי המקורות" });
    const decks = sources.locator("[data-lesson-presentations]");
    await expect(decks).toHaveAttribute("id", "presentations");
    await expect(decks.getByRole("list", { name: "המצגות של השיעור" })).toContainText("מצגת לדוגמה.pdf");
    await expect(files.getByRole("list", { name: "קבצים שהועלו" })).toContainText("דף מקורות לדוגמה.pdf");
    await expect(files).not.toContainText("מצגת לדוגמה.pdf"); // «הקבצים» lists the sources only
    // two inputs: the sources' and the presentations'
    await expect(sources.locator("input[type=file]")).toHaveCount(2);
    await expect(files.locator("input[type=file]")).toHaveCount(1);
    await expect(decks.locator("input[type=file]")).toHaveCount(1);
    // a PowerPoint file on the sources' input: refused before anything is sent, saying where it goes
    await files.locator("input[type=file]").setInputFiles({
      name: "מצגת.pptx",
      mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      buffer: Buffer.from("PK synthetic, never opened"),
    });
    await expect(files.getByRole("list", { name: "העלאות" }).getByRole("alert")).toHaveText("קובץ PowerPoint הוא מצגת: מעלים אותו ב«העלאת מצגת», לא כמקור.");
    await expect(files.getByRole("list", { name: "קבצים שהועלו" })).not.toContainText("מצגת.pptx");
    await noSidewaysScroll(page);

    // «לאתר האורחים» (#guest): under the steps, never one of them
    await expect(page.locator("[data-page-step]")).toHaveCount(6);
    const guest = page.locator("[data-lesson-guest] #guest");
    await expect(guest).toBeVisible();
    const stepper = (await page.getByRole("list", { name: "שלבי השיעור" }).boundingBox())!;
    expect((await guest.boundingBox())!.y).toBeGreaterThanOrEqual(stepper.y + stepper.height);
    await expect(page.getByRole("list", { name: "שלבי השיעור" }).locator("#guest")).toHaveCount(0);

    // an address's #presentations opens «מקורות ומצגת» at that part, its focus there
    await page.goto(`${demoUrl()}/lesson/${lessonAt(0, 510)}#presentations`);
    await expect(sources.locator("h3 button")).toHaveAttribute("aria-expanded", "true");
    await expect(decks).toBeFocused();
    await expect(decks).toBeInViewport();
  });

  test("v20: each presentation says its place on the hall's computer — «במחשב של האולם: <folder> / <name>», the very entry of the week's zip; «לדף המצגות ‹» is the week's page, no day in its address", async ({ page }) => {
    await page.goto(`${demoUrl()}/lesson/${lessonAt(0, 510)}?step=sources&as=trainee#presentations`);
    const decks = page.locator("[data-lesson-presentations]");
    await expect(decks).toBeFocused();
    const deck = decks.getByRole("list", { name: "המצגות של השיעור" }).locator("[data-file-row]");
    await expect(deck).toHaveCount(1);
    // Sunday (folder «1-ראשון»), 08:30, the בית מדרש — then the file's own name
    await expect(deck.locator("[data-hall-line]")).toHaveText("במחשב של האולם: 1-ראשון / 0830_בית מדרש_מצגת לדוגמה.pdf");
    const hall = (await deck.locator("[data-hall-path]").getAttribute("data-hall-path"))!;
    expect(hall).toBe("1-ראשון/0830_בית מדרש_מצגת לדוגמה.pdf");
    // the folder and the name each isolated (a room or a name may be in Latin letters)
    expect(await deck.locator("[data-hall-path] bdi").allTextContents()).toEqual(["1-ראשון", "0830_בית מדרש_מצגת לדוגמה.pdf"]);
    const toPage = decks.getByRole("link", { name: "לדף המצגות ‹" });
    await expect(toPage).toHaveAttribute("href", "/presentations");
    expect((await toPage.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await noSidewaysScroll(page);
    await toPage.click();
    await expect(page).toHaveURL(/\/presentations$/);
    // the week's zip holds that file at exactly that path, its bytes the file's
    const [d] = await Promise.all([page.waitForEvent("download"), page.locator("[data-week-zip]").getByRole("button", { name: "הורדת כל המצגות של השבוע" }).click()]);
    const files = unzipSync(new Uint8Array(await readFile((await d.path())!)));
    expect(Object.keys(files)).toContain(hall);
    expect(strFromU8(files[hall].subarray(0, 5))).toBe("%PDF-");
    // and its file only there: nowhere else under another name
    expect(Object.keys(files).filter((n) => n.endsWith("_מצגת לדוגמה.pdf"))).toEqual([hall]);
  });
});

test.describe("demo build — a trainee, on a day that was another pair's (v18)", () => {
  test("«הבית לפי מרצים»: nothing asks about the day's pair — the placement and the chooser propose at once; the list for the slot is this draft's", async ({ page }) => {
    // a speaker proposed on Monday (two other trainees own it in the week's data) from their page: at once
    await page.goto(`${demoUrl()}/speakers/6?as=trainee`);
    const monday = page.locator('#placement [data-place-day="1"]');
    await monday.locator("summary").click();
    await monday.locator("[data-place-option]").first().getByRole("button").click();
    await expect(toast(page, /הוצע(ה)? /)).toBeVisible();
    await expect(page.getByRole("group", { name: "אישור" })).toHaveCount(0);
    await page.locator("#lessons").getByRole("link", { name: "לשיעור" }).first().click();
    await expect(page).toHaveURL(/\/lesson\/(\d+)\?step=place$/);
    const id = Number(/\/lesson\/(\d+)/.exec(page.url())![1]);
    // the lesson's header names its handler, never a day's pair
    await expect(page.locator("[data-lesson-header]")).not.toContainText("היום של");
    await expect(page.locator("[data-lesson-header]")).not.toContainText("זוג");

    // she declined: the card leaves for «סירבו כאן», the chooser is back — and the focus in its search
    const place = step(page, "place");
    const decline = place.locator("[data-pitch-id]").filter({ hasText: "מרצה 06" }).getByRole("button", { name: "סירבה", exact: true });
    await decline.focus();
    await decline.press("Enter");
    await expect(place.getByRole("link", { name: /לכל המרצים שמתאימים למשבצת/ })).toBeVisible();
    await expect(place.getByRole("searchbox", { name: "חיפוש מרצה למשבצת" })).toBeFocused();
    // «לכל המרצים שמתאימים למשבצת» names this draft, not only its time (a parallel twin shares it)
    await expect(place.getByRole("link", { name: /לכל המרצים שמתאימים למשבצת/ })).toHaveAttribute("href", new RegExp(`[?&]lesson=${id}(&|$)`));

    // one more speaker for the slot, from the chooser: proposed at once — no «אישור» to answer first
    const pick = place.getByRole("button", { name: "הצע", exact: true }).first();
    const picked = await pick.locator("xpath=ancestor::li[1]").getAttribute("data-chooser-speaker");
    await pick.click();
    await expect(place.locator("[data-pitch-id]").filter({ hasText: `מרצה ${String(picked).padStart(2, "0")}` })).toBeVisible();
    await expect(place.getByRole("group", { name: "אישור" })).toHaveCount(0);
  });
});

/** The demo's week as edition 7, real — what the mock's trainee (member 2) loads. */
function trainees() {
  const week = demoWeek();
  week.edition.id = 7;
  week.edition.kind = "real";
  return week;
}

/** «חניך/ה א׳» (member 2, content) signed in on the mock, the week answered. */
async function asTrainee(page: Page, week: ReturnType<typeof trainees>) {
  const sb = new FakeSupabase({
    status: 200,
    body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email: "trainee@example.org", display_name: "חניך/ה א׳", global_admin: false, memberships: [{ edition_id: 7, role: "content", member_id: 2 }] },
  });
  sb.answers.set("editions", [week.edition]);
  sb.answers.set("load_week", week);
  await sb.attach(page);
  const session = await signIn(page, "trainee@example.org");
  sb.token = session.access_token;
  return { sb, session };
}

test.describe("mock build", () => {
  test("v25: «שליחה לאישור» is set_payment with the amount alone; «בקשת הסעה» set_transport_request with the kind and the pickup's minute — the contract's names, the member's token", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one width is enough for the wire format");
    const week = trainees();
    // Sunday 11:30, «הרב מרצה 05»: member 2's, closed, nothing asked yet
    const lesson = week.lessons.find((l) => l.day === 0 && l.start_min === 690 && l.state === "closed")!;
    const { sb, session } = await asTrainee(page, week);
    sb.answers.set("get_transport_details", { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null, arranged: false });
    sb.answers.set("set_payment", null);
    sb.answers.set("set_transport_request", null);
    await page.goto(`${mockUrl()}/lesson/${lesson.id}?step=pay`);
    const pay = step(page, "pay");
    const payment = pay.getByRole("form", { name: "בקשת תשלום" });
    await payment.getByRole("radio", { name: "תשלום", exact: true }).check();
    await payment.getByLabel("סכום בשקלים").fill("400");
    await payment.getByRole("button", { name: "שליחה לאישור" }).click();
    await expect.poll(() => sb.rpc.get("set_payment")).toEqual([{ p_lesson: lesson.id, p_version: lesson.version, p_pay_amount: 400 }]);
    expect(sb.rpc.get("set_transport_request")).toBeUndefined(); // the payment alone
    const transport = pay.getByRole("form", { name: "בקשת הסעה" });
    await transport.getByRole("radio", { name: "הלוך", exact: true }).check();
    await transport.getByLabel("כתובת איסוף").fill("כתובת לדוגמה 2");
    await transport.getByLabel("שעת איסוף").fill("10:15");
    await transport.getByRole("button", { name: "בקשת הסעה" }).click();
    await expect.poll(() => sb.rpc.get("set_transport_request")).toEqual([
      // the kind and the pickup, one call; 10:15 on the lesson's day: minute 615, before the 11:30 start
      { p_lesson: lesson.id, p_fields: { transport: "one_way", pickup_address: "כתובת לדוגמה 2", pickup_time: "10:15", pickup_min: 615 } },
    ]);
    expect(sb.rpc.get("set_payment")).toHaveLength(1); // the transport touches no payment
    expect(sb.rpc.get("get_transport_details")).toContainEqual({ p_lesson: lesson.id });
    for (const fn of ["set_payment", "set_transport_request", "get_transport_details"]) {
      for (const c of sb.calls.filter((x) => x.path === `/rest/v1/rpc/${fn}`)) expect(c.auth, fn).toBe(`Bearer ${session.access_token}`);
    }
    // never the dropped whole-details write, never the driver's side
    expect(sb.rpc.get("set_transport_details")).toBeUndefined();
    expect(sb.rpc.get("set_transport_driver")).toBeUndefined();
  });

  test("v25: arranged meanwhile — the handler's change is refused in the database's words, the form as typed; read again, «סודרה» with the driver's name and the time, never the phone", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one width is enough for the wire format");
    const week = trainees();
    // Wednesday 10:00, «מרצה 19»: a transport asked (one way), not arranged — made member 2's
    const lesson = week.lessons.find((l) => l.day === 3 && l.start_min === 600 && l.state === "closed")!;
    expect(lesson).toMatchObject({ transport: "one_way", transport_arranged: false });
    const approach = week.approaches.find((a) => a.speaker_id === week.lessonSpeakers.find((x) => x.lesson_id === lesson.id && x.role === "lead")!.speaker_id)!;
    approach.owner_member_id = 2;
    const { sb } = await asTrainee(page, week);
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name: null, driver_phone: null, arranged: false });
    await page.route("**/rest/v1/rpc/set_transport_request", (route) =>
      route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ code: "P0001", message: "transport_arranged", details: null, hint: null }) }),
    );
    await page.goto(`${mockUrl()}/lesson/${lesson.id}?step=pay`);
    const pay = step(page, "pay");
    await expect(pay.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "requested");
    await pay.getByRole("button", { name: "שינוי ההסעה" }).click();
    const form = pay.getByRole("form", { name: "בקשת הסעה" });
    await form.getByLabel("שעת איסוף").fill("09:00");
    await form.getByRole("button", { name: "שמירת השינוי" }).click();
    await expect(form.getByRole("alert")).toHaveText(ERRORS.transport_arranged);
    await expect(form.getByLabel("שעת איסוף")).toHaveValue("09:00"); // as typed
    await expect(page.getByText("transport_arranged")).toHaveCount(0);

    // the database holds it arranged: read again, the page says so — and who to ask now
    const arranged = trainees();
    Object.assign(arranged.lessons.find((l) => l.id === lesson.id)!, { transport_arranged: true, version: lesson.version + 1 });
    arranged.approaches.find((a) => a.id === approach.id)!.owner_member_id = 2;
    sb.answers.set("load_week", arranged);
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "08:40", driver_name: "נהג/ת לדוגמה", driver_phone: "טלפון נהג/ת לדוגמה", arranged: true });
    await page.reload();
    const read = await open(page, "pay");
    await expect(read.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "arranged");
    await expect(read.locator("[data-transport-state]")).toContainText("סודרה");
    await expect(read.locator("[data-driver]")).toHaveText("נהג/ת לדוגמה");
    await expect(read.locator("[data-pickup-time]")).toHaveText("08:40");
    await expect(read).not.toContainText("טלפון נהג/ת לדוגמה"); // the phone is the escort's page's
    await expect(read.locator("[data-ask-logistics]")).toHaveText("ההסעה סודרה. כדי לשנות או לבטל אותה — פונים לצוות הלוגיסטיקה.");
    await expect(read.getByRole("button", { name: "שינוי ההסעה" })).toHaveCount(0);
    await expect(read.getByRole("form", { name: "בקשת הסעה" })).toHaveCount(0);
    expect(sb.rpc.get("set_transport_driver")).toBeUndefined();
  });
});

test.describe("mock build — an archive's lesson", () => {
  test("every width: the pay step reads last year's transport — no form, no driver —; no «לאתר האורחים» (an archive is last year's)", async ({ page }) => {
    const week = demoWeek();
    week.edition = { ...week.edition, id: 9, kind: "archive", label: "ארכיון לדוגמה" };
    const lesson = week.lessons.find((l) => l.day === 0 && l.start_min === 510 && l.state === "closed")!; // an approved transport
    const sb = new FakeSupabase({
      status: 200,
      body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email: "admin@example.org", display_name: "מדריך/ה לדוגמה", global_admin: true, memberships: [{ edition_id: null, role: "admin", member_id: 1 }] },
    });
    sb.answers.set("editions", [week.edition]);
    sb.answers.set("load_week", week);
    sb.answers.set("get_import_note", null);
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "07:30", pickup_min: 450, driver_name: "נהג/ת לדוגמה", driver_phone: null, arranged: true });
    await sb.attach(page);
    sb.token = (await signIn(page, "admin@example.org")).access_token;
    await page.goto(`${mockUrl()}/lesson/${lesson.id}?step=pay`);
    const pay = await open(page, "pay");
    const read = pay.locator("[data-transport-read]");
    await expect(read).toHaveAccessibleName("פרטי ההסעה");
    await expect(read).toContainText("כתובת לדוגמה");
    await expect(read).toContainText("נהג/ת לדוגמה");
    await expect(pay.getByRole("form")).toHaveCount(0);
    await expect(pay.locator("[data-staff-transport]")).toHaveCount(0);
    await expect(pay.getByRole("button", { name: /^עריכת (פרטי ההסעה|הנהג)/ })).toHaveCount(0);
    await expect(page.locator("#guest")).toHaveCount(0);
    await expect(page.locator("[data-page-step]")).toHaveCount(6);
    await noSidewaysScroll(page);
    for (const fn of ["set_transport_details", "set_transport_driver", "set_transport_request", "set_payment", "update_lesson"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
  });
});

test.describe("mock build — logistics on the lesson page (v25)", () => {
  test("the transport's state and its pickup, and the way to the board — nothing here arranges it: no driver form, the rota not read, nothing written", async ({ page }, info) => {
    test.skip(info.project.name !== "desktop", "one width is enough for the wire format");
    const week = demoWeek();
    week.edition.id = 7;
    week.edition.kind = "real";
    // Wednesday 10:00: a transport asked, not arranged
    const lesson = week.lessons.find((l) => l.day === 3 && l.start_min === 600 && l.kind === "lesson" && l.state === "closed")!;
    expect(lesson.transport_arranged).toBe(false);
    const sb = new FakeSupabase({
      status: 200,
      body: { status: "ok", schema_version: EXPECTED_SCHEMA_VERSION, email: "logistics@example.org", display_name: "לוגיסטיקה (הדגמה)", global_admin: false, memberships: [{ edition_id: 7, role: "logistics", member_id: 5 }] },
    });
    sb.answers.set("editions", [week.edition]);
    sb.answers.set("load_week", week);
    sb.answers.set("get_transport_details", { pickup_address: "כתובת לדוגמה", pickup_time: "08:45", driver_name: null, driver_phone: null, arranged: false });
    await sb.attach(page);
    const session = await signIn(page, "logistics@example.org");
    sb.token = session.access_token;
    await page.goto(`${mockUrl()}/lesson/${lesson.id}?step=pay`);
    const pay = await open(page, "pay");
    const transport = pay.getByRole("group", { name: "הסעה" });
    await expect(transport.locator("[data-transport-state]")).toHaveAttribute("data-transport-state", "requested");
    await expect(transport).toContainText("כתובת לדוגמה");
    await expect(transport.locator("[data-pickup-time]")).toHaveText("08:45");
    await expect(transport.getByRole("form")).toHaveCount(0);
    await expect(transport.getByRole("button")).toHaveCount(0); // not the handler's: no «שינוי ההסעה»; not here: no arranging
    await expect(pay.locator("[data-to-board]")).toHaveText("ללוח ההסעות");
    await expect(pay.locator("[data-to-board]")).toHaveAttribute("href", "/logistics/speakers/transports?day=3");
    await page.waitForLoadState("networkidle");
    for (const fn of ["load_rota", "get_rota_contacts", "set_transport_driver", "set_transport_request", "set_transport_details", "set_payment"]) expect(sb.rpc.get(fn), fn).toBeUndefined();
    expect(sb.writes).toEqual([]);
    expect(sb.rpc.get("get_transport_details")).toContainEqual({ p_lesson: lesson.id });
    for (const c of sb.calls.filter((x) => x.path === "/rest/v1/rpc/get_transport_details")) expect(c.auth).toBe(`Bearer ${session.access_token}`);
    // the board's link lands on the board, on the lesson's day
    await pay.locator("[data-to-board]").click();
    await expect(page).toHaveURL(/\/logistics\/speakers\/transports\?day=3$/);
  });
});
