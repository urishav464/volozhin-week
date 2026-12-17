// שלב ו — the logistics home as a dashboard (dashboard.ts): the eight stages and the tasks each counts, a stage's
// percentage (empty data honest: no 0% or 100% by default), «כאן היום», the next items in the stages' order, the payments
// card by role, the five areas' cards, the week mode by date (the day before, the first day before and after 06:30,
// Thursday and its night, Friday), and one day of the week — the caterer, the day's transports from the Week alone (no
// pickup, no driver, no phone), the run that goes out, who is on campus now, what is still open. Synthetic data only.
import { describe, expect, it } from "vitest";
import { EMPTY_ROTA, type RotaCohort, type RotaData, type RotaStaffShift, type ShiftIndex } from "../../data/rota";
import type { DecideActor } from "../../domain/approvals";
import { cateringText, runWhen } from "../../domain/shopping";
import type { Day } from "../../domain/time";
import type { Week } from "../../domain/types";
import { shoppingOf } from "../../exports/rota";
import { addLesson, addSpeaker, addTrainee, closeWith, emptyWeek } from "../../testing/week";
import { logisticsPath } from "./areas";
import {
  activeAreaOwner, AREA_CARDS, areaCards, areaOwnerOf, cardLine, dayView, homeModeParam, homeStages, homeWhen, mineFirst, myAreas, newSince, newSinceText, nextItems, nextNote, paymentsCard, progressOf,
  ownerLabel, progressText, shownDay, STAGES, staffClockNow, taskArea, todayStage, waitingItems, WEEK_MODE_PATH,
} from "./dashboard";
import { homeTasks, NOT_HERE, NOT_LOADED, type Task, type TaskKey, type TaskState, type TasksInput, WAITING_ON, waitingText } from "./tasks";

const NOW = "2027-01-24T10:00:00Z"; // three weeks before the week (Sunday 14.2.2027)
const MONDAY = "2027-02-15T09:00:00Z"; // 11:00 in Israel, the week's Monday

const ALL_TASKS: TaskKey[] = ["presence", "assign", "staff", "escorts", "signups", "books", "requests", "drivers", "payments", "shopping", "prints", "reader", "prep", "catering"];

function input(patch: Partial<TasksInput> = {}): TasksInput {
  return { week: emptyWeek(), rota: EMPTY_ROTA, kk: { groups: [], leaders: [], signups: [], orders: [] }, seesTransports: true, ...patch };
}

/** A task as the model needs it: its state, and its units when it counts something. */
function t(key: TaskKey, state: TaskState, progress: [number, number] | null = null, left: number | null = null): Task {
  return { key, title: key, page: "rota/board", to: "/x", line: `${key}-line`, state, progress: progress && { done: progress[0], of: progress[1] }, left, waitingOn: WAITING_ON[key] };
}

describe("the stages (DECISIONS «שלב ו» — the mapping)", () => {
  it("eight, in working order, each its page — every task of the home in exactly one", () => {
    expect(STAGES.map((s) => [s.key, s.name, s.tasks, s.to])).toEqual([
      ["cohorts", "מכינות ונוכחות", ["presence"], "/logistics/rota/cohorts"],
      ["duties", "קבוצות ותורנויות", ["assign"], "/logistics/rota/board"],
      ["staff", "צוות ומשמרות", ["staff"], "/logistics/staff"],
      ["trainees", "מלווים והרשמה", ["escorts", "signups", "books"], "/logistics/trainees/escorts"],
      ["speakers", "הסעות ותשלומים", ["requests", "drivers", "payments"], "/logistics/speakers/transports"],
      ["food", "אוכל וקניות", ["shopping"], "/logistics/rota/food"],
      ["prints", "הדפסות ומקראה", ["prints", "reader"], "/logistics/prints/day"],
      ["week", "השבוע עצמו", ["prep", "catering"], "/logistics?mode=week"],
    ]);
    expect(STAGES.flatMap((s) => s.tasks)).toEqual(ALL_TASKS);
    expect(homeTasks(input(), NOW).map((x) => x.key)).toEqual(ALL_TASKS); // the tasks come in the stages' order
    expect(WEEK_MODE_PATH).toBe("/logistics?mode=week");
  });
});

describe("a stage's progress (progressOf)", () => {
  it("nothing counted: «עוד לא התחיל» — or «לא ידוע» when a part was not read — never 0% or 100%", () => {
    expect(progressOf([t("escorts", "empty"), t("books", "empty")])).toEqual({ state: "empty", pct: null, partlyEmpty: false, partlyUnknown: false });
    expect(progressOf([t("escorts", "empty"), t("books", "unknown")])).toMatchObject({ state: "unknown", pct: null });
    expect(progressOf([])).toMatchObject({ state: "empty", pct: null });
  });

  it("open: the mean of the counted tasks' shares, whole, at most 99 while anything is open", () => {
    expect(progressOf([t("escorts", "open", [1, 4]), t("books", "done", [2, 2])])).toMatchObject({ state: "open", pct: 62 }); // (0.25 + 1) / 2
    expect(progressOf([t("escorts", "open", [999, 1000])])).toMatchObject({ state: "open", pct: 99 });
    expect(progressOf([t("escorts", "open", [0, 3]), t("books", "empty")])).toEqual({ state: "open", pct: 0, partlyEmpty: true, partlyUnknown: false });
    expect(progressOf([t("escorts", "open", [1, 2]), t("books", "unknown")])).toEqual({ state: "open", pct: 50, partlyEmpty: false, partlyUnknown: true });
  });

  it("done only when nothing is open or unknown — a done task of 0 units (nothing was needed) is whole", () => {
    expect(progressOf([t("catering", "done", [0, 0]), t("prep", "done", [3, 3])])).toMatchObject({ state: "done", pct: 100 });
    // a part not started beside the done ones: done, and said so
    expect(progressOf([t("escorts", "done", [1, 1]), t("books", "empty")])).toEqual({ state: "done", pct: 100, partlyEmpty: true, partlyUnknown: false });
    // a part not read beside the done ones: not «done»
    expect(progressOf([t("escorts", "done", [1, 1]), t("books", "unknown")])).toMatchObject({ state: "unknown", pct: null });
  });

  it("in words: «הושלם 60%», «הושלם», «עוד לא התחיל», «לא ידוע»; a part not started or not known after it", () => {
    expect(progressText(progressOf([t("escorts", "open", [3, 5])]))).toBe("הושלם 60%");
    expect(progressText(progressOf([t("escorts", "done", [5, 5])]))).toBe("הושלם");
    expect(progressText(progressOf([t("escorts", "empty")]))).toBe("עוד לא התחיל");
    expect(progressText(progressOf([t("escorts", "unknown")]))).toBe("לא ידוע");
    expect(progressText(progressOf([t("escorts", "unknown")]), "לא ידוע (לא נטען)")).toBe("לא ידוע (לא נטען)");
    expect(progressText(progressOf([t("escorts", "done", [1, 1]), t("books", "empty")]))).toBe("הושלם · חלק עוד לא התחיל");
    expect(progressText(progressOf([t("escorts", "open", [1, 2]), t("books", "unknown")]))).toBe("הושלם 50% · חלק לא ידוע");
  });
});

describe("«איפה אנחנו»: the stages from the home's tasks, «כאן היום»", () => {
  it("an edition with nothing yet: every stage «עוד לא התחיל», no percentage — «כאן היום» on the first", () => {
    const stages = homeStages(homeTasks(input(), NOW), "before");
    expect(stages.map((s) => [s.n, s.key, s.state, s.pct, s.line, s.today])).toEqual(
      STAGES.map((def, i) => [i + 1, def.key, "empty", null, "עוד לא התחיל", def.key === "cohorts"]),
    );
  });

  it("the rota not read: its stages say so (not «done», not 0%)", () => {
    const stages = homeStages(homeTasks(input({ rota: null }), NOW), "before");
    const by = new Map(stages.map((s) => [s.key, s]));
    expect([by.get("cohorts")!.state, by.get("cohorts")!.line]).toEqual(["unknown", `לא ידוע (${NOT_LOADED})`]);
    expect(by.get("cohorts")!.pct).toBeNull();
    expect(by.get("cohorts")!.today).toBe(true);
  });

  it("where «היום» is: during the week the week itself; after it nowhere; before it the first stage not done; all done — the week", () => {
    const s = (states: TaskState[]) => STAGES.map((d, i) => ({ key: d.key, state: states[i], tasks: [] }));
    const done: TaskState[] = Array(8).fill("done");
    expect(todayStage(s(["done", "open", "empty", ...done.slice(3)]), "before")).toBe("duties");
    expect(todayStage(s(["done", "done", "empty", ...done.slice(3)]), "before")).toBe("staff");
    expect(todayStage(s(["done", "done", "done", "unknown", ...done.slice(4)]), "before")).toBe("trainees");
    expect(todayStage(s(done), "before")).toBe("week");
    expect(todayStage(s(["open", ...done.slice(1)]), "during")).toBe("week");
    expect(todayStage(s(["open", ...done.slice(1)]), "after")).toBeNull();
  });

  it("the review (L3): a stage done but for its tasks not this edition's («לא זמין במחזור הזה») is passed — a read that failed still holds the marker", () => {
    // every stage before it done, the one after it («אוכל וקניות») open
    const stages = (speakers: Task[]) =>
      homeStages(
        ALL_TASKS.map((k) => (k === "shopping" ? t(k, "open", [0, 1]) : ["requests", "drivers", "payments"].includes(k) ? speakers.find((x) => x.key === k)! : t(k, "done", [1, 1]))),
        "before",
      );
    const here = (k: TaskKey) => ({ ...t(k, "unknown"), line: NOT_HERE });
    const failed = (k: TaskKey) => ({ ...t(k, "unknown"), line: NOT_LOADED });
    // a practice week: the requests and transports not this edition's, the payments done — passed
    let s = stages([here("requests"), here("drivers"), t("payments", "done", [1, 1])]);
    expect(s.find((x) => x.key === "speakers")!.state).toBe("unknown");
    expect(todayStage(s, "before")).toBe("food");
    // every task of it not this edition's but one not started: held (as a stage not started is)
    s = stages([here("requests"), here("drivers"), t("payments", "empty")]);
    expect(todayStage(s, "before")).toBe("speakers");
    // a read that failed: held — it may not be done
    s = stages([failed("requests"), here("drivers"), t("payments", "done", [1, 1])]);
    expect(todayStage(s, "before")).toBe("speakers");
    // an open task beside them: held
    s = stages([here("requests"), here("drivers"), t("payments", "open", [0, 1])]);
    expect(todayStage(s, "before")).toBe("speakers");
  });

  it("a stage's percentage over its counted tasks, its words, and exactly one «כאן היום»", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    const sp = addSpeaker(w, "f");
    const tr = addTrainee(w);
    closeWith(w, addLesson(w, 0, 510, 600, { escort_roster_id: tr.id }), sp);
    closeWith(w, addLesson(w, 1, 510, 600), sp);
    closeWith(w, addLesson(w, 2, 510, 600), sp);
    closeWith(w, addLesson(w, 3, 510, 600), sp);
    const stages = homeStages(homeTasks(input({ week: w }), NOW), "before");
    const trainees = stages.find((x) => x.key === "trainees")!;
    expect([trainees.state, trainees.pct, trainees.line]).toEqual(["open", 25, "הושלם 25% · חלק עוד לא התחיל"]); // 1 of 4 escorted; the sign-up and the books not started
    expect(stages.filter((x) => x.today).map((x) => x.key)).toEqual(["cohorts"]);
  });
});

describe("«הדבר הבא»", () => {
  it("«התור שלנו»: the open tasks that are logistics' own, in the stages' order, at most five; the payment requests left out (the navy card's)", () => {
    const tasks = ALL_TASKS.map((k) => t(k, k === "staff" || k === "catering" ? "done" : "open", [0, 1]));
    const stages = homeStages(tasks, "before");
    expect(nextItems(stages).map((x) => x.key)).toEqual(["presence", "assign", "escorts", "signups", "books"]);
    // «הדפסות» waits for the lessons' handlers and their speakers: not ours to do next
    expect(nextItems(stages, 10).map((x) => x.key)).toEqual(["presence", "assign", "escorts", "signups", "books", "drivers", "payments", "shopping", "reader", "prep"]);
    expect(nextItems(stages, 10)).not.toContainEqual(expect.objectContaining({ key: "requests" }));
    // nothing open: nothing next (an empty task is not «next» — it says it has nothing to do yet)
    expect(nextItems(homeStages(homeTasks(input(), NOW), "before"))).toEqual([]);
    expect(nextNote(homeStages(homeTasks(input(), NOW), "before"))).toEqual({ text: "אין כרגע משימות פתוחות. מה שעוד לא התחיל — בשלבים למעלה.", leftOut: [] });
  });

  it("the review (L2): nothing next but a payment request open — never «אין כרגע משימות פתוחות»: the request named, its page linked", () => {
    const tasks = ALL_TASKS.map((k) => (k === "requests" ? t(k, "open", [0, 1]) : t(k, "done", [1, 1])));
    const stages = homeStages(tasks, "before");
    expect(nextItems(stages)).toEqual([]);
    const note = nextNote(stages);
    expect(note.text).toBe("אין כרגע משימה הבאה — מלבד:");
    expect(note.leftOut.map((x) => x.key)).toEqual(["requests"]);
  });
});

describe("«מחכה לאחרים» («הבית לפי מרצים — שלב א»: each task says whose turn it is)", () => {
  it("the mapping: every task logistics' own — but «הדפסות», which waits for the lesson's handler and the speaker", () => {
    expect(Object.keys(WAITING_ON).sort()).toEqual([...ALL_TASKS].sort());
    for (const k of ALL_TASKS) expect(WAITING_ON[k], k).toEqual(k === "prints" ? ["handler", "speaker"] : ["logistics"]);
    expect(homeTasks(input(), NOW).map((x) => [x.key, x.waitingOn])).toEqual(ALL_TASKS.map((k) => [k, WAITING_ON[k]]));
    expect(waitingText(t("prints", "open"))).toBe("מחכה למי שמטפל/ת בשיעור ולמרצה");
  });

  it("the open tasks that wait for someone else — all of them, never one of ours, never one that is not open", () => {
    const open = homeStages(ALL_TASKS.map((k) => t(k, "open", [0, 1])), "before");
    expect(waitingItems(open).map((x) => x.key)).toEqual(["prints"]);
    for (const state of ["done", "empty", "unknown"] as const) {
      expect(waitingItems(homeStages(ALL_TASKS.map((k) => t(k, k === "prints" ? state : "open", [0, 1])), "before"))).toEqual([]);
    }
    // every open task is in exactly one of: ours next, waiting for others, left out (the requests)
    const next = nextItems(open, 99).map((x) => x.key);
    expect([...next, ...waitingItems(open).map((x) => x.key), "requests"].sort()).toEqual([...ALL_TASKS].sort());
  });

  it("nothing of ours next, but a task waits for someone else: said so — never «אין כרגע משימות פתוחות»", () => {
    const stages = homeStages(ALL_TASKS.map((k) => (k === "prints" ? t(k, "open", [0, 1]) : t(k, "done", [1, 1]))), "before");
    expect(nextItems(stages)).toEqual([]);
    expect(nextNote(stages)).toEqual({ text: "אין כרגע משימה בתור שלנו. מה שמחכה לאחרים — כאן למטה.", leftOut: [] });
  });

  it("from a Week: a lesson to print with no file waits for others; the same lesson's escort is ours", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 0, 510, 600, { sources_kind: "sheet", print_when: "before" }), addSpeaker(w, "f"));
    const stages = homeStages(homeTasks(input({ week: w }), NOW), "before");
    expect(nextItems(stages).map((x) => x.key)).toEqual(["escorts"]);
    expect(waitingItems(stages).map((x) => [x.key, x.line, waitingText(x)])).toEqual([["prints", "שיעור אחד עוד בלי קבצים", "מחכה למי שמטפל/ת בשיעור ולמרצה"]]);
  });
});

describe("«ממתין לאישור שלך» (paymentsCard): who decides the payments — the header badge's rule (mayDecide)", () => {
  const actor = (role: DecideActor["role"], extra: Partial<DecideActor> = {}): DecideActor => ({ global: false, isAdmin: role === "admin", role, editionRole: role, ...extra });
  function weekWith(pending: number, kind: Week["edition"]["kind"] = "real"): Week {
    const w = emptyWeek();
    w.edition.kind = kind;
    const sp = addSpeaker(w, "f");
    for (let i = 0; i < pending; i++) closeWith(w, addLesson(w, i as Day, 510, 600, { approval: "pending", pay_amount: 100 }), sp);
    closeWith(w, addLesson(w, 4, 510, 600, { approval: "approved", pay_amount: 100 }), sp);
    return w;
  }

  it("«צוות לוגיסטיקה» of the real live edition, and the global admin: the payments waiting, to «אישורים»", () => {
    expect(paymentsCard(weekWith(2), actor("logistics_staff"))).toEqual({ n: 2, to: "/approvals" });
    expect(paymentsCard(weekWith(1), actor("admin", { global: true }))).toEqual({ n: 1, to: "/approvals" });
  });

  it("hidden: a logistics trainee, the edition's admin, content; an all-editions «צוות לוגיסטיקה» row; a practice week; none waiting", () => {
    expect(paymentsCard(weekWith(2), actor("logistics"))).toBeNull();
    expect(paymentsCard(weekWith(2), actor("admin"))).toBeNull();
    expect(paymentsCard(weekWith(2), actor("content"))).toBeNull();
    expect(paymentsCard(weekWith(2), actor("logistics_staff", { editionRole: null }))).toBeNull();
    expect(paymentsCard(weekWith(2, "practice"), actor("logistics_staff"))).toBeNull();
    expect(paymentsCard(weekWith(0), actor("logistics_staff"))).toBeNull();
  });
});

describe("the five areas' cards", () => {
  it("in the tree's order; the big number what is left of the headline task — its line in place of a number while nothing is counted; a line per other task", () => {
    const cards = areaCards(homeTasks(input({ rota: null, seesTransports: false }), NOW));
    expect(cards.map((c) => c.key)).toEqual(["speakers", "rota", "staff", "trainees", "prints"]);
    expect(cards.map((c) => c.title)).toEqual(["מרצים", "מכינות ותורנויות", "צוות", "חניכים", "הדפסות"]);
    expect(cards.map((c) => [c.big.key, c.big.value, c.big.label])).toEqual([
      ["drivers", "—", NOT_HERE],
      ["assign", "—", NOT_LOADED],
      ["staff", "—", NOT_LOADED],
      ["escorts", "—", "עוד אין שיעורים סגורים"],
      ["prints", "—", "אין שיעורים להדפסה"],
    ]);
    expect(cards.map((c) => c.lines.map((l) => l.key))).toEqual([["requests", "payments"], ["presence", "shopping", "prep"], [], ["signups", "books"], ["reader"]]);
    expect(cards.find((c) => c.key === "trainees")!.lines[0]).toEqual({ key: "signups", label: "ההרשמה", text: "עוד אין רשימת חניכים", to: logisticsPath("trainees/kk") });
    for (const c of cards) expect(c.big.to).toBe(homeTasks(input(), NOW).find((x) => x.key === c.big.key)!.to);
    expect(AREA_CARDS.map((a) => a.head)).toEqual(["drivers", "assign", "staff", "escorts", "prints"]);
  });

  it("counted: the number left (singular and plural), the bar over all the area's tasks", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    const sp = addSpeaker(w, "f");
    closeWith(w, addLesson(w, 0, 510, 600, { transport: "one_way", transport_arranged: true }), sp);
    closeWith(w, addLesson(w, 1, 510, 600, { transport: "round_trip" }), sp);
    let speakers = areaCards(homeTasks(input({ week: w }), NOW))[0];
    expect([speakers.big.value, speakers.big.label, speakers.big.state]).toEqual(["1", "הסעה ממתינה לסידור", "open"]);
    expect([speakers.state, speakers.pct, speakers.line]).toEqual(["open", 50, "הושלם 50% · חלק עוד לא התחיל"]); // drivers 1/2; requests and payments empty
    closeWith(w, addLesson(w, 2, 510, 600, { transport: "one_way" }), sp);
    speakers = areaCards(homeTasks(input({ week: w }), NOW))[0];
    expect([speakers.big.value, speakers.big.label]).toEqual(["2", "הסעות ממתינות לסידור"]);
    expect(speakers.lines.map((l) => [l.label, l.text])).toEqual([
      ["בקשות שממתינות", "עוד לא התבקשו תשלומים"],
      ["תשלומים", "אין תשלומים שאושרו"],
    ]);
  });

  it("a card's line is short: the title (none when the line starts with it) and the line's first two parts", () => {
    const long = { ...t("presence", "done", [4, 4], 0), title: "נוכחות המכינות", line: "4 מכינות · 165 חניכים · עוזרות בתורנויות: 3 · יכולות להסיע: 1" };
    expect(cardLine(long)).toMatchObject({ label: "נוכחות המכינות", text: "4 מכינות · 165 חניכים" });
    const named = { ...t("shopping", "open", [0, 5], 5), title: "יציאות קניות", line: "יציאות קניות: 1 · נקנו 0 מתוך 5 · ברשימה אחת חסרים נתונים (TBD)" };
    expect(cardLine(named)).toMatchObject({ label: null, text: "יציאות קניות: 1 · נקנו 0 מתוך 5" });
  });
});

describe("the week mode by date (homeWhen — Israel's clock, a night's hours the day before's)", () => {
  const START = "2027-02-14"; // a Sunday
  it("before: the day before the week, and its first day before 06:30; during: from 06:30 of its first day to Friday's 06:30 (Thursday's night is Thursday's); after: then", () => {
    const at = (now: string) => homeWhen(START, now);
    expect(at("2027-02-13T21:00:00Z")).toEqual({ phase: "before", today: null, auto: "before" }); // Saturday 23:00
    expect(at("2027-02-14T03:00:00Z")).toEqual({ phase: "before", today: null, auto: "before" }); // Sunday 05:00 — still Saturday's night
    expect(at("2027-02-14T04:30:00Z")).toEqual({ phase: "during", today: 0, auto: "week" }); // Sunday 06:30
    expect(at(MONDAY)).toEqual({ phase: "during", today: 1, auto: "week" });
    expect(at("2027-02-18T18:00:00Z")).toEqual({ phase: "during", today: 4, auto: "week" }); // Thursday 20:00
    expect(at("2027-02-19T03:00:00Z")).toEqual({ phase: "during", today: 4, auto: "week" }); // Friday 05:00 — Thursday's night
    expect(at("2027-02-19T05:00:00Z")).toEqual({ phase: "after", today: null, auto: "before" }); // Friday 07:00
    expect(at(NOW)).toEqual({ phase: "before", today: null, auto: "before" });
    expect(homeWhen(null, MONDAY)).toEqual({ phase: "before", today: null, auto: "before" }); // the date TBD
  });

  it("`?mode=` and `?day=`: one of the two modes, else the date's; a day 0–4, else today's, else the first", () => {
    expect(["week", "before", "x", null, undefined].map(homeModeParam)).toEqual(["week", "before", null, null, null]);
    expect(shownDay("3", 1)).toBe(3);
    expect(shownDay("7", 1)).toBe(1);
    expect(shownDay(null, 2)).toBe(2);
    expect(shownDay(null, null)).toBe(0);
  });

  it("now on the staff's clock: the day column and its minute (before 06:30 the night of the day before, +24h); none outside the week", () => {
    expect(staffClockNow(START, MONDAY)).toEqual({ day: 1, min: 660 });
    expect(staffClockNow(START, "2027-02-16T00:30:00Z")).toEqual({ day: 1, min: 1590 }); // Tuesday 02:30 — Monday's night
    expect(staffClockNow(START, NOW)).toBeNull();
    expect(staffClockNow(null, MONDAY)).toBeNull();
  });
});

// ------------------------------------------------------------------ one day of the week

const cohort = (id: number, letter: string, extra: Partial<RotaCohort> = {}): RotaCohort => ({
  id, edition_id: 1, letter, name: `מכינה לדוגמה ${letter}`, trainees: 10, diet_veg: 2, diet_gf: 1, diet_both: 0, contact_name: null, sort: id, staff: 0, ...extra,
});
const staffShift = (id: number, day: Day, start: number, end: number, name: string, member_id: number | null = null): RotaStaffShift => ({
  id, edition_id: 1, day, start_min: start, end_min: end, member_id, name, cohort_id: null, note: null,
});

/** Monday: «א» on campus all day, a staff shift in the morning and one in the evening; a duty with «א1» Monday morning; two runs. */
function dayRota(): RotaData {
  const all: ShiftIndex[] = [0, 1, 2];
  return {
    ...EMPTY_ROTA,
    cohorts: [cohort(1, "א"), cohort(2, "ב")],
    presence: [...all.map((shift) => ({ cohort_id: 1, day: 1 as Day, shift })), { cohort_id: 2, day: 3 as Day, shift: 0 as ShiftIndex }],
    groups: [{ id: 11, edition_id: 1, cohort_id: 1, number: 1, size: 10, head_name: null }],
    duties: [{ id: 1, edition_id: 1, name: "תורנות לדוגמה", description: null, need_morning: 1, need_afternoon: 0, need_night: 0, min_people: null, sort: 1 }],
    cohortDuties: [{ cohort_id: 1, duty_id: 1 }],
    assignments: [{ id: 1, edition_id: 1, day: 1, shift: 0, duty_id: 1, group_id: 11, source: "hand" }],
    staff: [staffShift(1, 1, 390, 720, "איש/אשת צוות לדוגמה"), staffShift(2, 1, 900, 1200, "איש/אשת צוות לדוגמה ב׳"), staffShift(3, 1, 600, 800, "לא בשם", 5)],
    meals: [],
    mealItems: [{ id: 1, edition_id: 1, day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 1, unit: null, diet: null, sort: 1 }],
    shopRuns: [
      { id: 1, edition_id: 1, name: "שני", day: 1, time_min: 600 },
      { id: 2, edition_id: 1, name: "רביעי", day: 3, time_min: 600 },
    ],
    shopExtras: [{ id: 1, edition_id: 1, run_id: 1, kind: "line", name: "שורה לדוגמה", qty: null, unit: null, line_key: null, bought: true, sort: 1 }],
  };
}

/** Monday's lessons: two transports (one arranged), a draft that asked for one, a payment approved and not paid, a lesson printed the same day with no file. */
function dayWeek(): Week {
  const w = emptyWeek();
  w.edition.kind = "real";
  w.team = [{ id: 5, display_name: "לוגיסטיקה (לדוגמה)", gender: null, role: "logistics" }] as Week["team"];
  const a = addSpeaker(w, "f", "מרצה לדוגמה א");
  const b = addSpeaker(w, "m", "מרצה לדוגמה ב");
  closeWith(w, addLesson(w, 1, 960, 1050, { transport: "round_trip", approval: "approved", pay_amount: 100, title: "שיעור לדוגמה ב" }), b);
  closeWith(w, addLesson(w, 1, 510, 600, { transport: "one_way", transport_arranged: true, print_when: "same_day", self_intro: true }), a);
  addLesson(w, 1, 690, 780, { transport: "one_way" }); // a draft: not on the board
  closeWith(w, addLesson(w, 2, 510, 600, { transport: "one_way" }), a); // Tuesday's
  return w;
}

describe("one day of the week (dayView) — the Week and the rota alone", () => {
  it("the day's transports by lesson time: the speaker, the way, the state — the counts, the board on that day", () => {
    const v = dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 1, MONDAY);
    expect([v.day, v.today, v.title]).toEqual([1, true, "יום שני 15.2"]);
    expect(v.transports).toMatchObject({ requested: 1, arranged: 1, to: "/logistics/speakers/transports?day=1" });
    expect(v.transports!.rows.map((r) => [r.start, r.speaker, r.roundTrip, r.state])).toEqual([
      [510, "מרצה לדוגמה א", false, "arranged"],
      [960, "מרצה לדוגמה ב", true, "requested"],
    ]);
    // nothing personal: no pickup, no address, no driver, no phone — not even a key for one
    const keys = new Set<string>();
    const walk = (o: unknown) => {
      if (o && typeof o === "object") for (const [k, x] of Object.entries(o)) (keys.add(k), walk(x));
    };
    walk(v);
    expect([...keys].filter((k) => /pickup|address|phone|driver|contact/i.test(k))).toEqual([]);
    // not this viewer's here: none
    expect(dayView({ week: dayWeek(), rota: dayRota(), seesTransports: false }, 1, MONDAY).transports).toBeNull();
  });

  it("the caterer's meals of the day: who eats and by diet, the food page's message (v24 cateringText)", () => {
    const week = dayWeek();
    const rota = dayRota();
    const v = dayView({ week, rota, seesTransports: true }, 1, MONDAY);
    const lunch = shoppingOf(rota, week.edition, week.rows).meals.filter((m) => m.day === 1 && m.kind === "catering");
    expect(lunch.length).toBeGreaterThan(0);
    expect(v.catering!.map((m) => [m.key, m.text, m.sentAt])).toEqual(lunch.map((m) => [`1:${m.start}`, cateringText(m, week.edition), null]));
    expect(v.catering![0].title).toBe("ארוחת צהריים, יום שני 15.2");
    expect(v.catering![0].trainees).toBe(10); // «א» on campus
    // the rota not read: unknown, not «none»
    expect(dayView({ week, rota: null, seesTransports: true }, 1, MONDAY).catering).toBeNull();
  });

  it("the run that goes out that day — its lines, bought, its list to print — and the next one after the day", () => {
    const v = dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 1, MONDAY);
    expect(v.runs!.today).toEqual([
      {
        id: 1, name: "שני", time: 600, lines: 2, bought: 1, tbd: 1, to: "/print/rota?view=shop&run=1",
        // the cooked meals from 10:00 Monday to Wednesday's run (the food page's words)
        covers: ["ארוחת ערב, שני", "ארוחת חצות וניגונים, ליל שני–שלישי", "ארוחת בוקר, שלישי", "ארוחת ערב, שלישי", "ארוחת חצות וניגונים, ליל שלישי–רביעי", "ארוחת בוקר, רביעי"],
      },
    ]);
    expect(v.runs!.next).toEqual({ name: "רביעי", when: runWhen(dayRota().shopRuns[1]) });
    const sunday = dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 0, MONDAY);
    expect(sunday.runs).toEqual({ today: [], next: { name: "שני", when: runWhen(dayRota().shopRuns[0]) } });
    expect(dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 3, MONDAY).runs!.next).toBeNull();
  });

  it("on campus now — today only: the staff whose own hours hold this minute (a team member by the team's name), the cohorts marked in the shift, its duties", () => {
    const v = dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 1, MONDAY);
    expect(v.onCampus).toEqual({
      shift: 0,
      shiftLabel: "בוקר",
      staff: [
        { id: 1, who: "איש/אשת צוות לדוגמה", start: 390, end: 720 },
        { id: 3, who: "לוגיסטיקה (לדוגמה)", start: 600, end: 800 },
      ],
      cohorts: ["מכינה לדוגמה א"],
      cohortsOf: 2,
      duties: [{ name: "תורנות לדוגמה", codes: ["א1"] }],
    });
    // another day, or outside the week: nobody «now»
    expect(dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 2, MONDAY)).toMatchObject({ today: false, onCampus: null });
    expect(dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 1, NOW)).toMatchObject({ today: false, onCampus: null });
    expect(dayView({ week: dayWeek(), rota: null, seesTransports: true }, 1, MONDAY)).toMatchObject({ today: true, onCampus: null });
  });

  it("what is still open that day — each the pages' rule kept to the day, each to its page", () => {
    const v = dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 1, MONDAY);
    expect(v.open).toEqual([
      { key: "catering", text: "קייטרינג: עוד לא סומן «נשלח»", to: "/logistics/rota/food" },
      { key: "transports", text: "הסעה אחת עוד לא סודרה", to: "/logistics/speakers/transports?day=1" },
      { key: "escorts", text: "שיעור אחד בלי מלווה", to: "/logistics/trainees/escorts" }, // the self-introduced one needs none
      { key: "prints", text: "שיעור אחד להדפסה עוד בלי קבצים", to: "/logistics/prints/day" },
      { key: "shopping", text: "קניות «שני»: נקנו 1 מתוך 2", to: "/logistics/rota/food" },
      { key: "payments", text: "תשלום אחד עוד לא שולם", to: "/logistics/speakers/payments" },
    ]);
    // Tuesday: its transport and its escort only
    expect(dayView({ week: dayWeek(), rota: dayRota(), seesTransports: true }, 2, MONDAY).open.map((o) => o.key)).toEqual(["catering", "transports", "escorts"]);
  });
});

describe("v26 — «שלי» and «חדש מאז הביקור הקודם»", () => {
  it("my areas first, each part in its own order; nobody's areas: as it was", () => {
    const w = emptyWeek();
    w.team = [5, 6].map((id) => ({ id, display_name: `לוגיסטיקה ${id}`, gender: null, role: "logistics" as const }));
    w.areaOwners = [{ area: "prints", member_id: 5 }, { area: "rota", member_id: 6 }];
    expect([...myAreas(w, 5)]).toEqual(["prints"]);
    expect(areaOwnerOf(w, "rota")).toBe(6);
    expect(areaOwnerOf(w, "staff")).toBeNull();
    const keys = AREA_CARDS.map((a) => a.key);
    expect(mineFirst(keys, (k) => k, myAreas(w, 5))).toEqual(["prints", "speakers", "rota", "staff", "trainees"]);
    expect(mineFirst(keys, (k) => k, myAreas(w, 9))).toEqual(keys);
    expect(taskArea({ page: "rota/food" })).toBe("rota");
  });

  it("an owner no longer of the logistics team (deactivated, or moved to another role) is nobody — on the cards and in «שלי»; the select still names who is stored", () => {
    const w = emptyWeek();
    w.team = [
      { id: 5, display_name: "לוגיסטיקה א׳", gender: null, role: "logistics" },
      { id: 6, display_name: "מדריך/ה", gender: null, role: "admin" }, // moved from logistics to admin
    ];
    w.areaOwners = [{ area: "prints", member_id: 5 }, { area: "rota", member_id: 6 }, { area: "staff", member_id: 7 }]; // 7: deactivated
    expect([areaOwnerOf(w, "prints"), areaOwnerOf(w, "rota"), areaOwnerOf(w, "staff")]).toEqual([5, 6, 7]); // as stored
    expect([activeAreaOwner(w, "prints"), activeAreaOwner(w, "rota"), activeAreaOwner(w, "staff")]).toEqual([5, null, null]);
    expect([...myAreas(w, 6)]).toEqual([]);
    expect([...myAreas(w, 5)]).toEqual(["prints"]);
    expect(ownerLabel(w.team, 7)).toBe("חבר/ת צוות (לא פעיל/ה)");
    expect(ownerLabel(w.team, 6)).toBe("מדריך/ה (לא בצוות הלוגיסטי)");
    expect(ownerLabel(w.team, 5)).toBe("לוגיסטיקה א׳");
  });

  it("counts what was asked after the last visit — a transport still asked, an amount still asked — each a link; the first visit: nothing", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const at = (iso: string | null) => iso;
    const a = closeWith(w, addLesson(w, 1, 510, 600, { transport: "one_way", transport_asked_at: at("2026-12-15T10:00:00.000Z"), pay_amount: 200, pay_asked_at: at("2026-12-15T10:00:00.000Z") }), s);
    closeWith(w, addLesson(w, 2, 510, 600, { transport: "round_trip", transport_asked_at: at("2026-12-01T10:00:00.000Z") }), addSpeaker(w, "m"));
    closeWith(w, addLesson(w, 3, 510, 600, { transport: "none", transport_asked_at: at("2026-12-15T10:00:00.000Z") }), addSpeaker(w, "m")); // withdrawn since
    addLesson(w, 4, 510, 600, { transport: "one_way", transport_asked_at: at("2026-12-15T10:00:00.000Z") }); // a draft: never
    expect(a.id).toBeGreaterThan(0);
    expect(newSince(w, null)).toBeNull();
    const n = newSince(w, "2026-12-10T00:00:00.000Z")!;
    expect([n.transports, n.payments]).toEqual([1, 1]);
    expect([n.transportsTo, n.paymentsTo]).toEqual([logisticsPath("speakers/transports"), logisticsPath("speakers/payments")]);
    expect(newSinceText(n)).toEqual({ transports: "בקשת הסעה אחת", payments: "תשלום אחד" });
    expect(newSinceText({ ...n, transports: 2, payments: 3 })).toEqual({ transports: "2 בקשות הסעה", payments: "3 תשלומים" });
    expect(newSince(w, "2026-12-16T00:00:00.000Z")).toMatchObject({ transports: 0, payments: 0 });
  });
});
