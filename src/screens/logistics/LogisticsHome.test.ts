// The logistics home as markup (no browser; שלב ו — the dashboard): «איפה אנחנו» — eight stages, each its page's link,
// one «כאן היום»; «הדבר הבא»; the payments card; the five areas' cards, the big number and every line a link; every task
// by stage behind the fold (its state and line); the week mode's day — its transports from the Week alone (no address,
// no phone), the caterer's message, the board on that day. The transport board's cohorts that can drive (names only,
// those on campus first). The tree's addresses: areas.test.ts; the model: dashboard.test.ts.
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { EMPTY_ROTA } from "../../data/rota";
import { addLesson, addSpeaker, closeWith, emptyWeek } from "../../testing/week";
import { areaCards, dayView, homeStages, nextItems, nextNote, waitingItems } from "./dashboard";
import { driveCohorts } from "./lanes";
import { AllTasks, AreaCards, NextItems, PaymentsCard, TheWeek, Timeline } from "./LogisticsHome";
import { homeTasks, type TasksInput } from "./tasks";
import { DriveCohorts } from "./TransportBoard";

function html<P extends object>(el: FunctionComponent<P>, props: P): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(el, props)));
}

const NOW = "2027-01-24T10:00:00Z";
const MONDAY = "2027-02-15T09:00:00Z";
const input = (patch: Partial<TasksInput> = {}): TasksInput => ({ week: emptyWeek(), rota: null, kk: { groups: [], leaders: [], signups: [], orders: [] }, seesTransports: false, ...patch });
const hrefs = (out: string, hook: string) => [...out.matchAll(new RegExp(`<a[^>]*${hook}[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*${hook}`, "g"))].map((m) => (m[1] ?? m[2]).replace(/&amp;/g, "&"));

describe("the home's markup", () => {
  it("«איפה אנחנו»: the eight stages in order, each a link to its page with its state, exactly one «כאן היום»", () => {
    const out = html(Timeline, { stages: homeStages(homeTasks(input(), NOW), "before") });
    expect([...out.matchAll(/data-stage="(\w+)" data-state="(\w+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["cohorts", "unknown"], ["duties", "unknown"], ["staff", "unknown"], ["trainees", "empty"], ["speakers", "unknown"], ["food", "unknown"], ["prints", "empty"], ["week", "unknown"],
    ]);
    expect(hrefs(out, "data-home-link")).toEqual([
      "/logistics/rota/cohorts", "/logistics/rota/board", "/logistics/staff", "/logistics/trainees/escorts", "/logistics/speakers/transports", "/logistics/rota/food", "/logistics/prints/day",
      "/logistics?mode=week",
    ]);
    expect(out.match(/aria-current="step"/g)).toHaveLength(1);
    expect(out).toContain("כאן היום");
    expect(out).toContain("לא ידוע (לא נטען)");
    expect(out).toContain("עוד לא התחיל");
    expect(out).not.toMatch(/\d+%/); // nothing counted: no percentage
  });

  it("«הדבר הבא»: each item its page's link; none — said so", () => {
    expect(html(NextItems, { items: [], note: nextNote([]) })).toContain("אין כרגע משימות פתוחות.");
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    closeWith(w, addLesson(w, 0, 510, 600), s);
    const stages = homeStages(homeTasks(input({ week: w }), NOW), "before");
    const out = html(NextItems, { items: nextItems(stages), note: nextNote(stages) });
    expect(hrefs(out, "data-home-link")).toEqual(["/logistics/trainees/escorts"]);
    expect(out).toContain('data-next="escorts"');
    expect(out).toContain("שיעור אחד בלי מלווה");
  });

  it("«מחכה לאחרים» under «הדבר הבא»: a task that waits for someone else, its page's link, saying for whom — none: no heading", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 0, 510, 600, { sources_kind: "sheet", print_when: "before" }), addSpeaker(w, "f"));
    const stages = homeStages(homeTasks(input({ week: w }), NOW), "before");
    const out = html(NextItems, { items: nextItems(stages), note: nextNote(stages), waiting: waitingItems(stages) });
    expect(out).toContain("התור שלנו");
    expect(out).toContain('data-next="escorts"');
    expect(out).not.toContain('data-next="prints"');
    expect(out).toContain("מחכה לאחרים");
    expect(out).toContain('data-waiting="prints"');
    expect(out).toContain("מחכה למי שמטפל/ת בשיעור ולמרצה");
    expect(hrefs(out, "data-home-link")).toEqual(["/logistics/trainees/escorts", "/logistics/prints/day"]);
    const none = html(NextItems, { items: nextItems(stages), note: nextNote(stages), waiting: [] });
    expect(none).not.toContain("מחכה לאחרים");
  });

  it("the review (L2): «הדבר הבא» with only a payment request open says so — never «אין כרגע משימות פתוחות» — and links it", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 100, self_intro: true }), addSpeaker(w, "f")); // needs no escort
    const stages = homeStages(homeTasks(input({ week: w, seesTransports: true }), NOW), "before");
    expect(nextItems(stages)).toEqual([]);
    const out = html(NextItems, { items: [], note: nextNote(stages) });
    expect(out).not.toContain("אין כרגע משימות פתוחות");
    expect(out).toContain("אין כרגע משימה הבאה");
    expect(hrefs(out, "data-home-link")).toEqual(["/logistics/speakers/requests"]);
    expect(out).toContain("בקשת תשלום אחת ממתינה");
  });

  it("the payments card: the count, a link to «אישורים»", () => {
    const out = html(PaymentsCard, { n: 2, to: "/approvals" });
    expect(out).toContain("ממתין לאישור שלך");
    expect(out).toMatch(/data-payments-count[^>]*>2</);
    expect(out).toContain("תשלומים לאישור");
    expect(hrefs(out, "data-home-link")).toEqual(["/approvals"]);
    expect(html(PaymentsCard, { n: 1, to: "/approvals" })).toContain("תשלום לאישור");
  });

  it("the five areas' cards: the big number and every line a link to its page", () => {
    const out = html(AreaCards, { cards: areaCards(homeTasks(input(), NOW)) });
    expect([...out.matchAll(/data-home-area="(\w+)"/g)].map((m) => m[1])).toEqual(["speakers", "rota", "staff", "trainees", "prints"]);
    expect(hrefs(out, "data-big=")).toEqual(["/logistics/speakers/transports", "/logistics/rota/board", "/logistics/staff", "/logistics/trainees/escorts", "/logistics/prints/day"]);
    expect(hrefs(out, "data-card-line=")).toEqual([
      "/logistics/speakers/requests", "/logistics/speakers/payments", "/logistics/rota/cohorts", "/logistics/rota/food", "/logistics/rota/prep", "/logistics/trainees/kk", "/logistics/trainees/kk",
      "/logistics/prints/reader",
    ]);
    // the review (L4): each area's progress — its bar and words — a link too, to the area's first page
    expect(hrefs(out, "data-area-progress=")).toEqual(["/logistics/speakers/requests", "/logistics/rota/cohorts", "/logistics/staff", "/logistics/trainees/escorts", "/logistics/prints/day"]);
    expect(out).toMatch(/<a[^>]*data-area-progress="speakers"[^>]*>.*?<span data-area-line="true"[^>]*>לא ידוע \(לא זמין במחזור הזה\)<\/span><\/a>/);
    expect(out).toContain("<strong>ההרשמה: </strong>עוד אין רשימת חניכים");
    expect(out).toContain("לא ידוע (לא זמין במחזור הזה)"); // «מרצים» outside a real live edition
  });

  it("every task by stage behind the fold: its name the link, its state and its line", () => {
    const out = html(AllTasks, { stages: homeStages(homeTasks(input(), NOW), "before") });
    expect([...out.matchAll(/data-task="(\w+)" data-state="(\w+)"/g)].map((m) => m[1])).toEqual([
      "presence", "assign", "staff", "escorts", "signups", "books", "requests", "drivers", "payments", "shopping", "prints", "reader", "prep", "catering",
    ]);
    const link = /<a[^>]*aria-describedby="([^"]+)"[^>]*>מלווים<\/a>/.exec(out);
    for (const id of link![1].split(" ")) expect(out).toContain(`id="${id}"`);
    expect(out).toContain("לא זמין במחזור הזה");
  });

  it("the week mode's day: its transports from the Week — the speaker, the way, the state — and no address, driver or phone", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    const s = addSpeaker(w, "f", "מרצה לדוגמה");
    closeWith(w, addLesson(w, 1, 510, 600, { transport: "round_trip" }), s);
    const view = dayView({ week: w, rota: EMPTY_ROTA, seesTransports: true }, 1, MONDAY);
    const out = html(TheWeek, { view, today: 1, rotaFailed: false, notify: () => {}, onDay: () => {} });
    expect(out).toContain("היום · יום שני 15.2");
    expect(out).toMatch(/data-day-chip="1"[^>]*aria-pressed="true"|aria-pressed="true"[^>]*data-day-chip="1"/);
    expect(out).toContain("מרצה לדוגמה");
    expect(out).toContain("הלוך ושוב");
    expect(out).toContain("התבקשה");
    expect(out).toContain('href="/logistics/speakers/transports?day=1"');
    expect(out).not.toMatch(/כתובת|טלפון|נהג/);
    expect(out).toContain("בקמפוס עכשיו · משמרת בוקר");
    // the review (L4): no number beside the transports' title — its counts are a link
    expect(out).toMatch(/<h3[^>]*>הסעות היום<\/h3><\/div>/);
    expect(out).toMatch(/<a[^>]*data-transport-counts[^>]*>התבקשו ועוד לא סודרו 1 · סודרו 0<\/a>|<a[^>]*href="[^"]*"[^>]*data-transport-counts/);
  });
});

describe("the board's cohorts that can drive", () => {
  const rota = {
    ...EMPTY_ROTA,
    cohorts: [
      { id: 1, edition_id: 1, letter: "א", name: "מכינה לדוגמה א", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 1, can_drive: true },
      { id: 2, edition_id: 1, letter: "ב", name: "מכינה לדוגמה ב", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 2, can_drive: true },
      { id: 3, edition_id: 1, letter: "ג", name: "מכינה לדוגמה ג", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 3 },
    ],
    presence: [{ cohort_id: 2, day: 0 as const, shift: 1 as const }],
  };

  it("names only, on campus that day first, each with its chip", () => {
    const out = html(DriveCohorts, { drivers: driveCohorts(rota, 0), loading: false, failed: false });
    expect(out).toContain("data-drive-cohorts");
    expect([...out.matchAll(/data-drive-cohort="(\d+)" data-present="([y-])"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["2", "y"],
      ["1", "-"],
    ]);
    expect(out).toContain("בקמפוס ביום הזה");
    expect(out).toContain("לא בקמפוס ביום הזה");
    expect(out).not.toContain("מכינה לדוגמה ג");
  });

  it("none marked: says so; loading: «טוען…»; a failed rota read: nothing (the shifts beside it say it)", () => {
    expect(html(DriveCohorts, { drivers: [], loading: false, failed: false })).toContain("אין מכינות שהצוות שלהן מסומן כיכול להסיע.");
    expect(html(DriveCohorts, { drivers: [], loading: true, failed: false })).toContain("טוען…");
    expect(html(DriveCohorts, { drivers: [], loading: false, failed: true })).toBe("");
  });
});
