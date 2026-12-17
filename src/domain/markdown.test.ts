import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInline, parseMarkdown, plainText, timeRuns } from "./markdown";

describe("markdown-lite", () => {
  it("reads paragraphs, line breaks, bullet and numbered lists, headings and bold", () => {
    const blocks = parseMarkdown("# כותרת\n\nפסקה **מודגשת** אחת\nשורה שנייה\n\n- פריט א\n* פריט **ב**\n\n1. ראשון\n2) שני\n\n## משנה");
    expect(blocks).toEqual([
      { kind: "heading", level: 1, line: [{ text: "כותרת", bold: false }] },
      {
        kind: "paragraph",
        lines: [
          [{ text: "פסקה ", bold: false }, { text: "מודגשת", bold: true }, { text: " אחת", bold: false }],
          [{ text: "שורה שנייה", bold: false }],
        ],
      },
      { kind: "bullets", items: [[{ text: "פריט א", bold: false }], [{ text: "פריט ", bold: false }, { text: "ב", bold: true }]] },
      { kind: "numbers", items: [[{ text: "ראשון", bold: false }], [{ text: "שני", bold: false }]] },
      { kind: "heading", level: 2, line: [{ text: "משנה", bold: false }] },
    ]);
  });

  it("keeps HTML, links and scripts as plain text — nothing becomes markup", () => {
    const evil = '<script>alert(1)</script> <img src=x onerror="alert(2)"> [קישור](javascript:alert(3)) <b>x</b>';
    const blocks = parseMarkdown(evil);
    expect(blocks).toEqual([{ kind: "paragraph", lines: [[{ text: evil, bold: false }]] }]);
    expect(parseInline("**<i>x</i>**")).toEqual([{ text: "<i>x</i>", bold: true }]);
  });

  it("leaves an unclosed ** as typed, and a list item's next line inside the item", () => {
    expect(parseInline("a **b")).toEqual([{ text: "a **b", bold: false }]);
    expect(parseMarkdown("- פריט\n  המשך\nעוד")).toEqual([
      { kind: "bullets", items: [[{ text: "פריט", bold: false }, { text: " ", bold: false }, { text: "המשך", bold: false }, { text: " ", bold: false }, { text: "עוד", bold: false }]] },
    ]);
    expect(parseMarkdown("")).toEqual([]);
    expect(parseMarkdown(null)).toEqual([]);
    expect(plainText(parseMarkdown("# א\n\nב **ג**"))).toBe("א\n\nב ג");
  });

  it("cuts a time range out of Hebrew text, to be drawn left to right (17:00 before 19:00)", () => {
    expect(timeRuns("למשל «רק בשעות…» 17:00–19:00), ועוד")).toEqual([
      { text: "למשל «רק בשעות…» ", range: false },
      { text: "17:00–19:00", range: true },
      { text: "), ועוד", range: false },
    ]);
    expect(timeRuns("בוקר 06:30–14:30, אחר צהריים 14:30 – 22:30")).toEqual([
      { text: "בוקר ", range: false },
      { text: "06:30–14:30", range: true },
      { text: ", אחר צהריים ", range: false },
      { text: "14:30 – 22:30", range: true },
    ]);
    // a lone time, a verse, a date: text
    expect(timeRuns("בשעה 17:00, בראשית 1:1-3, 20.10")).toEqual([{ text: "בשעה 17:00, בראשית 1:1-3, 20.10", range: false }]);
    expect(timeRuns("")).toEqual([{ text: "", range: false }]);
    // every range the guide writes is one
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    expect(guide.match(/\d{1,2}:\d{2}\s?[–-]\s?\d{1,2}:\d{2}/g)?.length).toBeGreaterThanOrEqual(4);
  });

  it("reads the user guide (docs/GUIDE.he.md): a title, sections, and nothing it cannot draw", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const blocks = parseMarkdown(guide);
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 1 });
    expect(blocks.filter((b) => b.kind === "heading" && b.level === 2).length).toBeGreaterThanOrEqual(6);
    // no markup the renderer would show raw
    expect(guide).not.toMatch(/\]\(|<[a-z]/i);
  });

  it("«עזרה» says who sees a transport's details as the database decides it (v18, app.may_see_transport)", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const line = guide.split("\n").find((l) => l.includes("פרטי ההסעה (כתובת איסוף"));
    expect(line).toBeDefined();
    // the edition's admins on every lesson, logistics from the request on — not «only after the approval»
    expect(line).toContain("למי שמנהל/ת את המחזור");
    expect(line).toContain("ולצוות הלוגיסטי מרגע שהתבקשה הסעה");
    expect(line).not.toContain("ולצוות הלוגיסטי אחרי האישור");
  });

  it("«עזרה» after the reset's phase 3 (v22: «צוות לוגיסטיקה» approve; v25: payments only): one approval, the transport arranged on the board; «הבית לפי מרצים»: no «היום שלי», no pair", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const pay = guide.split("\n").find((l) => l.startsWith("- **תשלום:**"));
    expect(pay).toContain("צוות לוגיסטיקה מאשרים");
    expect(pay).toContain("אישור אחד מספיק");
    expect(pay).not.toContain("צוות המחזור או הצוות הלוגיסטי"); // v18–v21
    expect(pay).not.toContain("המדריך/ה מאשר/ת");
    // v25: a transport has no approval — asked by the handler, arranged by logistics
    const ride = guide.split("\n").find((l) => l.startsWith("- **הסעה:**"));
    expect(ride).toContain("בלי אישור");
    expect(ride).toContain("צוות הלוגיסטיקה (או המדריך/ה של כל המחזורים) מסדרים אותה");
    expect(ride).toContain("«סודרה»");
    // v22: the role, where everyone reads who signs in as what; who approves, where the requests are
    expect(intro(guide, "כניסה").join("\n")).toContain("**צוות לוגיסטיקה** (אנשי הצוות שמנהלים את הלוגיסטיקה");
    expect(intro(guide, "אישורים").join("\n")).toContain("«את התשלומים מאשרים צוות לוגיסטיקה והמדריך/ה של כל המחזורים»");
    expect(guide).not.toContain("של צוות המחזור או של הצוות הלוגיסטי");
    // the header as each persona sees it (since phase 5 in each persona's own intro), and the pages that replaced the
    // old sheet. «הבית לפי מרצים»: the staff's header opens with «תמונת מצב»; the trainee's home is «המרצים שלי» — the
    // day's home, its pair, «חריג» and «ראיתי» are nowhere in the guide
    const header = intro(guide, "לצוות המחזור").find((l) => l.startsWith("- **בראש המסך:**"));
    expect(header).toContain("תמונת מצב · השבוע · מרצים · אישורים · ימים · לוגיסטיקה");
    for (const gone of ["היום שלי", "בן/בת הזוג", "הזוג של היום", "זוג אחר", "«חריג»", "«ראיתי»", "הגדרות ← צוות ← ימים"]) expect(guide, gone).not.toContain(gone);
    for (const h of ["## המרצים שלי", "## תמונת מצב", "## ימים", "## מרצים", "## אישורים", "## עמוד המרצה", "## אחרי השבוע"]) expect(guide).toContain(`\n${h}\n`);
    // the order of the work, said to the trainees first
    expect(intro(guide, "לחניכים").join("\n")).toContain("**סדר העבודה הוא לפי מרצים, לא לפי ימים:**");
    const home = intro(guide, "המרצים שלי").join("\n");
    for (const w of ["**«התור שלי»:**", "**«לעדכן זמינות»**", "**«מחכה לאחרים»:**", "**«הוצעו לך»**"]) expect(home, w).toContain(w);
    // the driver is the board's, and «סודרה» is what the escort's page shows
    expect(guide).toContain("כשההסעה סודרה, דף המלווה מציג את השם והטלפון של הנהג/ת.");
  });

  it("«עזרה» says what «מרצים ← שלי» and the transport board show, as the screens do", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    // «שלי» is poolSection's: a speaker with a closed lesson is under «נסגרו»; a row says where the call stands (statusLabel)
    const mine = guide.split("\n").find((l) => l.startsWith("- **«מרצים»**") && l.includes("«שלי»"));
    expect(mine).toContain("שעוד לא נסגר להם שיעור");
    expect(mine).toContain("«נסגרו»");
    expect(mine).toContain("איפה השיחה עומדת");
    expect(mine).not.toContain("הצעד הבא");
    // the board's axis is drawn from 768px (a tablet), and its return is the teaching's end (app.teach_end)
    // (phase 4 renamed the tab «הסעות וצוות»)
    const board = guide.split("\n").find((l) => l.startsWith("- **הסעות וצוות — לוח ההסעות:**"));
    expect(board).toContain("בטאבלט ובמחשב — ציר זמן");
    expect(board).toContain("בסוף זמן הלימוד");
  });

  it("«עזרה» after the reset's phase 4: the logistics home, the cohorts' flags, Saturday night's two lists, the reader, the books' «הצעה»", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const lines = guide.split("\n");
    const line = (start: string) => lines.find((l) => l.startsWith(start)) ?? "";
    // the header as logistics sees it (nav.ts navFor): «בית» first, the week to read — in their intro since phase 5
    const header = intro(guide, "לצוות הלוגיסטי").find((l) => l.startsWith("- **בראש המסך:**"));
    expect(header).toContain("בית · אישורים · השבוע · תוצרים · ידע · עזרה.");
    // the five areas and their pages (areas.ts LOGISTICS_AREAS), and the home's five cards, always all there
    const strip = line("- **«לוגיסטיקה»**");
    for (const a of ["**מרצים** (בקשות · הסעות · תשלומים)", "**מכינות ותורנויות** (מכינות · קבוצות · תורנויות · לוח השיבוץ · מוצ״ש", "**צוות** (משמרות הצוות)", "**חניכים** (מלווים · מכריכה לכריכה)", "**הדפסות** (הדפסות · מקראה)"]) expect(strip).toContain(a);
    // שלב ו — the home as a dashboard: before the week, the eight stages (dashboard.ts STAGES) in order, «כאן היום», the
    // next items, the payments card, the five cards, the fold with the four chips (TASK_STATE_LABEL)
    const home = line("- **«בית» — לפני השבוע:**");
    expect(home).toContain("מכינות ונוכחות · קבוצות ותורנויות · צוות ומשמרות · מלווים והרשמה · הסעות ותשלומים · אוכל וקניות · הדפסות ומקראה · השבוע עצמו");
    for (const g of ["**«איפה אנחנו»:**", "«כאן היום»", "**«הדבר הבא»:**", "**«ממתין לאישור שלך»:**", "**הנושאים:**", "**«כל המשימות, לפי שלב»**", "«הושלם»", "«לטיפול»", "«עוד לא התחיל»", "«לא ידוע»"]) expect(home).toContain(g);
    // during the week: the caterer's copy, the transports with no address, driver or phone
    const week = line("- **«בית» — השבוע עצמו:**");
    for (const g of ["«העתקה להודעה»", "בלי כתובת, נהג/ת או טלפון", "**בקמפוס עכשיו:**", "«לפני השבוע» / «השבוע עצמו»"]) expect(week).toContain(g);
    // the home edits nothing; the two «לא ידוע» lines (NOT_LOADED, NOT_HERE)
    const states = line("- **בבית רק קוראים:**");
    for (const w of ["«לא נטען»", "«לא זמין במחזור הזה»", "קישור"]) expect(states).toContain(w);
    // the cohorts' flags (Setup.tsx) — v20: «עוזרת» is the duties it helps in (rota_cohort_duties), «יכול להסיע» stays —
    // and the board's cohorts that can drive (TransportBoard.tsx)
    const helps = line("- **באילו תורנויות מכינה עוזרת:**");
    expect(helps).toContain("«לא עוזרת בתורנויות»");
    expect(helps).toContain("נספרת רק בכמויות האוכל");
    expect(line("- **«הצוות שלה יכול להסיע»:**")).toContain("בלוח ההסעות");
    expect(line("- **הסעות וצוות — לוח ההסעות:**")).toContain("«מכינות שהצוות שלהן יכול להסיע»");
    // Saturday night: the tasks (PrepTasks.tsx) — v24: its shopping list is a run's, and no line asks anyone to press Tab
    const prep = line('- **מוצ"ש–ראשון: המשימות.**');
    for (const w of ["**«מכינה»**", "**«העתקה»**", "«הדבקת רשימה»", "יציאת קניות ב«אוכל וקניות»"]) expect(prep).toContain(w);
    expect(guide).not.toMatch(/(?<![א-ת])טאב(?![א-ת])/); // the word alone — «טאבלט» is a tablet
    // v24 «אוכל וקניות» (FoodPage.tsx): the three parts, the three visible fields, the paste's forms, the multiplication and its rounding, TBD, the caterer's message
    expect(line("- **אוכל וקניות**")).toContain("קייטרינג, יציאות קניות, ארוחות ותפריטים");
    const meals = line("- **ארוחות ותפריטים:**");
    for (const w of ["**«לכמה אנשים הכמויות»**", "שלושה שדות גלויים — פריט, כמות, יחידה", "«עגבניות — 6 ק״ג»", "«עגבניות, 6 ק״ג»", "«עגבניות 6 ק״ג»", "«קריאת הרשימה»", "(«הצעה»)"]) expect(meals).toContain(w);
    const runs = line("- **יציאות קניות:**");
    for (const w of ["הכמות × מספר הסועדים בארוחה ÷ N", "ק״ג וליטר לעשירית", "TBD", "«נקנה»", "«מוצ״ש» (21:00 — הצעה"]) expect(runs).toContain(w);
    expect(line("- **קייטרינג:**")).toContain("«ארוחת צהריים, יום שני 15.2: 63 סועדים — צמחוני/טבעוני 5 · ללא גלוטן 2 · גם וגם 1 · רגיל 55»");
    expect(line("- **לשנה הבאה**")).toContain("בלי «נשלח» ו«נקנה»");
    // the reader is every member's; logistics builds it and marks «נשלח לדפוס» (ReaderScreen.tsx, sent.ts)
    expect(line("- **«מקראה»** נמצאת ב«תוצרים»")).toContain("לכל הצוות");
    expect(line("- **הצוות הלוגיסטי** בונה ומוריד את המקראה")).toContain("בלי השער, הכותרות הרצות, ההעלאה וההסרה");
    const sent = line("- **«נשלח לדפוס»:**");
    for (const w of ["«סימון שנשלחה לדפוס»", "«שליחה מחדש»", "«ביטול הסימון»", "«נוספו N קבצים אחרי השליחה — אולי צריך לשלוח שוב»"]) expect(sent).toContain(w);
    // the books' suggestion fills the field only (BookOrder.tsx): no line says any more that nothing is suggested
    expect(guide).not.toContain("והמערכת לא ממלאת מספר");
    for (const l of [line("- **ספרים:** כמה עותקים להזמין"), line("- **חניכים ← מכריכה לכריכה:**")]) {
      expect(l).toContain("«הצעה: N»");
      expect(l).toContain("«שמירה»");
    }
  });

  it("«עזרה» after the reset's phase 5: each persona's header in its intro (nav.ts navFor and splitNav), «עוד», the panel's summary, the two new sections", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const head = (who: string) => intro(guide, who).find((l) => l.startsWith("- **בראש המסך:**")) ?? "";
    // the whole header from 1024px, and the row below it — «עוד» for the staff and logistics, none for a trainee
    expect(head("לצוות המחזור")).toContain("תמונת מצב · השבוע · מרצים · אישורים · ימים · לוגיסטיקה · תוצרים · זמני זיכרון · מכריכה לכריכה · ידע · הגדרות · עזרה.");
    expect(head("לצוות המחזור")).toContain("בשורה רק «תמונת מצב · השבוע · מרצים · אישורים», וכל השאר — «ימים» בראשם — מאחורי «עוד»");
    expect(head("לצוות הלוגיסטי")).toContain("בשורה רק «בית · אישורים · השבוע · תוצרים», וכל השאר מאחורי «עוד»");
    expect(head("לחניכים")).toContain("«המרצים שלי» · «מרצים» · «השבוע» · «עזרה»");
    expect(head("לחניכים")).not.toContain("«עוד»");
    // the old one-line list of every persona's header is gone from «כניסה»
    expect(guide).not.toContain("- בראש המסך יש את האזורים, וכל אחד/ת");
    // ≤ 8 bullets in each new intro
    for (const who of ["לחניכים", "לצוות המחזור", "לצוות הלוגיסטי"]) expect(intro(guide, who).filter((l) => l.startsWith("- ")).length).toBeLessThanOrEqual(8);
    // the grid's panel is a summary: its stages are the lesson page's — nowhere a stage or «איך עבר» «בלוח»
    const grid = intro(guide, "הרשת").join("\n");
    expect(grid).toContain("**בשיעור סגור הלוח הוא סיכום:**");
    expect(grid).not.toContain("הסגירה ושלבי השיעור");
    expect(guide).not.toContain("וגם בלוח השיעור ברשת");
    expect(guide).not.toContain("אותו טופס גם בלוח של כל שיעור סגור ברשת");
    expect(guide).not.toContain("כששומרים את פרטי ההסעה בלוח השיעור");
    // «מצגות»: the zip for the hall (v20: the week's), its two text files, what came since; «אתר האורחים»: who fills what
    const decks = intro(guide, "מצגות").join("\n");
    for (const w of ["«הורדת כל המצגות של השבוע»", "בדיסק-און-קי", "«סדר-היום.txt»", "«links.txt»", "«עלו מאז ההורדה»", "«מצגת צפויה — עוד לא הועלתה»", "כל שתי דקות"]) expect(decks).toContain(w);
    const guests = intro(guide, "אתר האורחים").join("\n");
    for (const w of ["«עוד פרטים»", "«מאושר/ת להופיע»", "«תיאור לאורחים»", "«תיאור קצר לשיעור (רשות)»", "«תוצרים ← אתר האורחים»", "בלי תיאורים ובלי תמונות", "ביטול מוריד אותם מהאתר מיד"]) expect(guests).toContain(w);
  });
});

describe("«עזרה» in v20", () => {
  it("says what the cohorts, the staff's schedule, the driver's suggestions, the week's zip and the escort's line do, as the screens do", () => {
    const guide = readFileSync(new URL("../../docs/GUIDE.he.md", import.meta.url), "utf8");
    const rota = intro(guide, "תורנויות").join("\n");
    // the cohort's numbers and the guard's rule (rota_diets_exceed), the split («הצעה»), the duties' order (DUTY_ORDER_HINT)
    for (const w of ["**«חניכים»**", "**«צמחוני/טבעוני»**", "**«ללא גלוטן»**", "**«מהם גם וגם»**", "**«חלוקה לקבוצות»:**", "«חלוקה מחדש»", "מסומנת «הצעה»", "הסדר כאן הוא הסדר בלוח ובדפים. כשאין מספיק קבוצות, התורנות שלמעלה מתמלאת קודם.", "«כל המכינות העוזרות עוזרות בה»", "**איש/אשת קשר מהצוות (משבץ/ת):**"]) expect(rota).toContain(w);
    // the free-typed diets and the shift's lead are gone (rota_cohorts.diets, rota_staff_shifts.kind dropped)
    expect(guide).not.toContain("התוויות כפי שכותבים אותן");
    expect(guide).not.toContain("משמרת בלי אחראי/ת");
    expect(guide).not.toContain("ומי האחראי/ת");
    expect(rota).toContain("אין «אחראי/ת משמרת»");
    // the staff's schedule (StaffShifts.tsx): day × the grid's rows, «+», the transports on the logistics side only
    for (const w of ["**משמרות צוות — לו\"ז:**", "**«+»**", "«להאריך עד סוף שורה»", "«מחוץ לשורות הלו״ז»", "**ההסעות בלו\"ז הצוות:**"]) expect(rota).toContain(w);
    const logistics = intro(guide, "לוגיסטיקה").join("\n");
    for (const w of ["«במשמרת בשעת האיסוף»", "«אחריות של מכינה»", "«צוות מכינת X — איש/אשת קשר: Y»", "**הדפסה וקבצים — «לוח ההסעות»:**", "«לפי נהג/ת»", "«הסעות וצוות»"]) expect(logistics).toContain(w);
    // the week's zip (weekZipPlan) and the escort's line (escortPresentationLine)
    const decks = intro(guide, "מצגות").join("\n");
    for (const w of ["«0-השבוע»", "«1-ראשון» עד «5-חמישי»", "«שיעור זז מאז ההורדה — מורידים שוב»"]) expect(decks).toContain(w);
    expect(guide).not.toContain("«הורדת כל המצגות של היום»");
    const links = intro(guide, "קישורים בלי חשבון").join("\n");
    expect(links).toContain("המלווה גם פותח/ת את המצגת באולם");
    expect(links).toContain("שם הקובץ עצמו והקישור לא מופיעים בדף");
  });
});

/** A `##` section's lines, its heading excluded (empty when the guide has no such heading). */
function intro(guide: string, heading: string): string[] {
  const lines = guide.split("\n");
  const at = lines.indexOf(`## ${heading}`);
  if (at < 0) return [];
  const end = lines.findIndex((l, i) => i > at && /^##\s/.test(l));
  return lines.slice(at + 1, end < 0 ? undefined : end);
}

