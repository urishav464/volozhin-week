// The logistics home's tasks (the reset, phase 4; the logistics areas; שלב ו): every task in each of its states — done,
// open, empty, unknown (or the states it has), the words exact; a read that failed turns only its own tasks «לא נטען»;
// the requests and transports outside a real live edition «לא זמין במחזור הזה»; every task once, in the stages' order,
// each linking to a page of the tree; each task's units (progress) and what is left (left); the week's line.
import { describe, expect, it } from "vitest";
import type { KkData, KkGroup } from "../../data/kk";
import {
  EMPTY_ROTA, type RotaAssignment, type RotaCohort, type RotaData, type RotaDuty, type RotaGroup, type RotaPrepTask, type RotaPresence, type RotaStaffShift, type ShiftIndex,
} from "../../data/rota";
import type { Day } from "../../domain/time";
import type { SourceFile, Week } from "../../domain/types";
import { addLesson, addSpeaker, addTrainee, closeWith, emptyWeek } from "../../testing/week";
import { LOGISTICS_PAGES, logisticsPath } from "./areas";
import { homeLine, homeTasks, NOT_HERE, NOT_LOADED, type Task, type TaskKey, TASK_STATE_LABEL, type TasksInput, weekLine } from "./tasks";

const NOW = "2027-01-24T10:00:00Z"; // three weeks before the week (Sunday 14.2.2027)

/** v23: `staff` 0 by default — known (no staff come: nothing of theirs to count); the staff's own test sets it. */
const cohort = (id: number, letter: string, extra: Partial<RotaCohort> = {}): RotaCohort => ({
  id, edition_id: 1, letter, name: `מכינה לדוגמה ${letter}`, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: id, staff: 0, ...extra,
});
const group = (id: number, cohort_id: number, extra: Partial<RotaGroup> = {}): RotaGroup => ({ id, edition_id: 1, cohort_id, number: id, size: 10, head_name: "ראש/ת קבוצה לדוגמה", ...extra });
const duty = (id: number, extra: Partial<RotaDuty> = {}): RotaDuty => ({
  id, edition_id: 1, name: `תורנות לדוגמה ${id}`, description: null, need_morning: 0, need_afternoon: 0, need_night: 0, min_people: null, sort: id, ...extra,
});
const at = (cohort_id: number, day: number, shift: number): RotaPresence => ({ cohort_id, day: day as Day, shift: shift as ShiftIndex });
const assign = (id: number, day: number, shift: number, duty_id: number, group_id: number): RotaAssignment => ({ id, edition_id: 1, day: day as Day, shift: shift as ShiftIndex, duty_id, group_id, source: "hand" });
/** Someone of the staff on duty the whole of every day (v20: no «אחראי/ת משמרת» — nothing on the home asks for one). */
const leads = (): RotaStaffShift[] =>
  [0, 1, 2, 3, 4].map((day, i) => ({ id: 100 + i, edition_id: 1, day: day as Day, start_min: 390, end_min: 1830, member_id: null, name: "איש/אשת צוות לדוגמה", cohort_id: null, note: null }));
/** v20: every cohort given helps in every duty given (the duties a cohort helps in). */
const helping = (cohorts: number[], duties: number[]): RotaData["cohortDuties"] => cohorts.flatMap((cohort_id) => duties.map((duty_id) => ({ cohort_id, duty_id })));
const prep = (id: number, done: boolean, extra: Partial<RotaPrepTask> = {}): RotaPrepTask => ({ id, edition_id: 1, text: `משימה לדוגמה ${id}`, cohort_id: null, done, sort: id, ...extra });

/** v20: the three diet numbers typed (0 is a number, not TBD). */
const DIETS = { diet_veg: 0, diet_gf: 0, diet_both: 0 } as const;

/** A rota where nothing is left: one cohort on campus (its trainees typed) helping in its duty, one group with a size and a head, a duty that needs nobody, staff all week. */
function readyRota(): RotaData {
  return { ...EMPTY_ROTA, cohorts: [cohort(1, "א", { trainees: 10, ...DIETS })], cohortDuties: helping([1], [1]), presence: [at(1, 0, 1)], groups: [group(11, 1)], duties: [duty(1)], staff: leads() };
}

const kkGroup = (id: number, title: string | null): KkGroup => ({ id, title, author: null, place: null, capacity: null, open: false });
const kkOf = (groups: KkGroup[], orders: KkData["orders"] = [], signups: KkData["signups"] = [], leaders: KkData["leaders"] = []): KkData => ({ groups, leaders, signups, orders });
const signup = (id: number, group_id: number, roster_id: number): KkData["signups"][number] => ({ id, group_id, roster_id, via: "link", created_at: "2027-01-20T10:00:00Z" });

let fileSeq = 1;
function addFile(w: Week, lessonId: number, speakerId: number, extra: Partial<SourceFile> = {}): SourceFile {
  const f: SourceFile = {
    id: fileSeq++, lesson_id: lessonId, cover: false, kind: "source", speaker_id: speakerId, fallen_id: null, storage_path: `1/${lessonId}/x-${fileSeq}.pdf`,
    display_name: "קובץ לדוגמה.pdf", mime: "application/pdf", size_bytes: 1000, page_count: 2, uploaded_by: null, uploaded_at: "2027-01-10T10:00:00.000Z", ...extra,
  };
  w.sourceFiles!.push(f);
  return f;
}

function input(patch: Partial<TasksInput> = {}): TasksInput {
  return { week: emptyWeek(), rota: EMPTY_ROTA, kk: kkOf([]), seesTransports: true, ...patch };
}

function tasksOf(i: TasksInput, now = NOW): Map<TaskKey, Task> {
  return new Map(homeTasks(i, now).map((t) => [t.key, t] as const));
}
const one = (key: TaskKey, i: TasksInput, now = NOW) => tasksOf(i, now).get(key)!;
const stateLine = (t: Task) => [t.state, t.line];
/** שלב ו: a task's units done of all, and what its card counts as left. */
const counts = (t: Task) => [t.progress?.done ?? null, t.progress?.of ?? null, t.left];

/** The home's tasks, in the stages' order (dashboard.ts STAGES), each its page. */
const ORDER: [TaskKey, string, string][] = [
  ["presence", "נוכחות המכינות", "rota/cohorts"],
  ["assign", "שיבוץ התורנויות", "rota/board"],
  ["staff", "משמרות הצוות", "staff/shifts"], // שלב ו
  ["escorts", "מלווים", "trainees/escorts"],
  ["signups", "ההרשמה", "trainees/kk"],
  ["books", "ספרים", "trainees/kk"],
  ["requests", "בקשות שממתינות", "speakers/requests"],
  ["drivers", "הסעות", "speakers/transports"], // v25: every transport asked, «סודרה» or not
  ["payments", "תשלומים", "speakers/payments"],
  ["shopping", "יציאות קניות", "rota/food"], // v24
  ["prints", "הדפסות", "prints/day"],
  ["reader", "המקראה לדפוס", "prints/reader"],
  ["prep", "מוצ״ש", "rota/prep"],
  ["catering", "קייטרינג", "rota/food"], // v24
];

describe("the home's tasks", () => {
  it("every task once, in the stages' order, each linking to its page of the tree — whatever was read", () => {
    for (const i of [input(), input({ rota: null, kk: null }), input({ seesTransports: false })]) {
      const tasks = homeTasks(i, NOW);
      expect(tasks.map((t) => [t.key, t.title, t.page])).toEqual(ORDER);
      for (const t of tasks) {
        expect(LOGISTICS_PAGES, t.key).toContain(t.page);
        expect(t.to, t.key).toBe(logisticsPath(t.page));
      }
    }
  });

  it("an edition with nothing yet: every task «empty» — no transport asked is not a false «done»", () => {
    const tasks = homeTasks(input(), NOW);
    expect(tasks.map((t) => [t.key, t.state])).toEqual(ORDER.map(([k]) => [k, "empty"])); // the caterer before the week: nothing sent yet
    // nothing to count: no units, nothing left — never a 0 or a 100 by default
    for (const t of tasks) expect(counts(t), t.key).toEqual([null, null, null]);
  });

  it("the chips' words", () => {
    expect(TASK_STATE_LABEL).toEqual({ done: "הושלם", open: "לטיפול", empty: "עוד לא התחיל", unknown: "לא ידוע" });
  });
});

describe("the week's line (daysToWeek, Israel's calendar days)", () => {
  it("in words", () => {
    expect([null, -9, -5, -4, -3, -1, 0, 1, 2, 3, 21].map(weekLine)).toEqual([
      "תאריך השבוע עוד לא נקבע",
      "השבוע כבר התחיל", // by days alone (whether it ended is homeLine's: today is no day of it)
      "השבוע כבר התחיל",
      "השבוע כבר התחיל", // Thursday
      "השבוע כבר התחיל",
      "השבוע כבר התחיל",
      "היום",
      "מחר",
      "בעוד יומיים",
      "בעוד 3 ימים",
      "בעוד 21 ימים",
    ]);
  });

  it("from the edition's start date and now, in Israel: TBD, weeks ahead, the evening before, the day, after", () => {
    const line = (start: string | null, now: string) => {
      const w = emptyWeek();
      w.edition.start_date = start;
      return homeLine(w, now);
    };
    expect(line(null, NOW)).toBe("תאריך השבוע עוד לא נקבע");
    expect(line("2027-02-14", NOW)).toBe("בעוד 21 ימים");
    expect(line("2027-02-14", "2027-02-12T21:59:00Z")).toBe("בעוד יומיים"); // Friday 23:59 in Israel
    expect(line("2027-02-14", "2027-02-12T22:00:00Z")).toBe("מחר"); // Saturday 00:00 in Israel
    expect(line("2027-02-14", "2027-02-13T22:30:00Z")).toBe("היום");
    expect(line("2027-02-14", "2027-02-16T08:00:00Z")).toBe("השבוע כבר התחיל");
    expect(line("2027-02-14", "2027-02-18T20:00:00Z")).toBe("השבוע כבר התחיל"); // Thursday 22:00
    expect(line("2027-02-14", "2027-02-19T08:00:00Z")).toBe("השבוע הסתיים"); // Friday
    // the review (M1): Thursday's night after midnight is still Thursday's (todayColumn) — the home shows Thursday as today
    expect(line("2027-02-14", "2027-02-18T23:00:00Z")).toBe("השבוע כבר התחיל"); // Friday 01:00 in Israel
    expect(line("2027-02-14", "2027-02-19T04:14:00Z")).toBe("השבוע כבר התחיל"); // Friday 06:14 (v27: the grid's day opens at 06:15)
    expect(line("2027-02-14", "2027-02-19T04:15:00Z")).toBe("השבוע הסתיים"); // Friday 06:15: over
  });
});

describe("a read that failed (null) turns only its own tasks «לא נטען»", () => {
  it("the rota: «נוכחות המכינות», «שיבוץ התורנויות», (שלב ו) «משמרות הצוות», (v24) «יציאות קניות», «מוצ״ש» and «קייטרינג» — nothing else", () => {
    const t = tasksOf(input({ rota: null }));
    for (const k of ["presence", "assign", "staff", "shopping", "prep", "catering"] as const) expect(stateLine(t.get(k)!)).toEqual(["unknown", NOT_LOADED]);
    expect([...t.values()].filter((x) => x.state === "unknown").map((x) => x.key)).toEqual(["presence", "assign", "staff", "shopping", "prep", "catering"]);
    expect(NOT_LOADED).toBe("לא נטען");
  });

  it("מכריכה לכריכה: «ההרשמה» and «ספרים» alone", () => {
    const t = tasksOf(input({ kk: null }));
    expect(stateLine(t.get("signups")!)).toEqual(["unknown", "לא נטען"]);
    expect(stateLine(t.get("books")!)).toEqual(["unknown", "לא נטען"]);
    expect([...t.values()].filter((x) => x.state === "unknown").map((x) => x.key)).toEqual(["signups", "books"]);
  });

  it("both at once: the Week's own tasks still say what stands (שלב ו: no transports read at all — «הסעות» is the Week's)", () => {
    const t = tasksOf(input({ rota: null, kk: null }));
    expect([...t.values()].filter((x) => x.state === "unknown").map((x) => x.key)).toEqual(["presence", "assign", "staff", "signups", "books", "shopping", "prep", "catering"]);
    expect(["requests", "drivers", "prints", "payments", "reader", "escorts"].map((k) => t.get(k as TaskKey)!.state)).toEqual(["empty", "empty", "empty", "empty", "empty", "empty"]);
  });
});

describe("a viewer whose edition's transports are not followed here (seesTransports false: a practice or demo week, an archive)", () => {
  it("«בקשות שממתינות» and «הסעות» are «לא זמין במחזור הזה» — whatever the Week says", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 300, transport: "one_way" }), s);
    closeWith(w, addLesson(w, 1, 510, 600, { transport: "one_way" }), s);
    const t = tasksOf(input({ week: w, seesTransports: false }));
    expect(stateLine(t.get("requests")!)).toEqual(["unknown", NOT_HERE]);
    expect(stateLine(t.get("drivers")!)).toEqual(["unknown", NOT_HERE]);
    expect(counts(t.get("drivers")!)).toEqual([null, null, null]);
    expect(NOT_HERE).toBe("לא זמין במחזור הזה");
    // the payments come from the Week: still counted
    expect(one("payments", input({ week: w, seesTransports: false })).state).toBe("empty"); // none approved
  });
});

describe("«נוכחות המכינות»", () => {
  it("empty: no cohort entered", () => {
    expect(stateLine(one("presence", input()))).toEqual(["empty", "עוד לא הוזנו מכינות"]);
  });

  it("open: the cohorts never marked on campus (presence_unknown), by the cohorts' order", () => {
    const t = { trainees: 10, ...DIETS };
    const rota: RotaData = { ...EMPTY_ROTA, cohorts: [cohort(2, "ב", t), cohort(1, "א", t), cohort(3, "ג", t)], presence: [at(2, 1, 0)] };
    expect(stateLine(one("presence", input({ rota })))).toEqual(["open", "לא סומן מתי בקמפוס: מכינה לדוגמה א, מכינה לדוגמה ג"]);
    // a cohort that helps in no duty is still asked: its presence feeds the meal counts
    const notHelping: RotaData = { ...EMPTY_ROTA, cohorts: [cohort(1, "א", t)], presence: [] };
    expect(stateLine(one("presence", input({ rota: notHelping })))).toEqual(["open", "לא סומן מתי בקמפוס: מכינה לדוגמה א"]);
  });

  it("v20 open: a cohort whose trainees are TBD (the meals count them), after the presence — each by the cohorts' order", () => {
    const rota: RotaData = { ...EMPTY_ROTA, cohorts: [cohort(2, "ב", DIETS), cohort(1, "א", { trainees: 0, ...DIETS }), cohort(3, "ג", DIETS)], presence: [at(1, 0, 0), at(2, 1, 0), at(3, 2, 2)] };
    expect(stateLine(one("presence", input({ rota })))).toEqual(["open", "לא הוזן כמה חניכים: מכינה לדוגמה ב, מכינה לדוגמה ג"]); // 0 is a number, not TBD
    const both: RotaData = { ...rota, presence: [at(2, 1, 0)] };
    expect(stateLine(one("presence", input({ rota: both })))).toEqual([
      "open",
      "לא סומן מתי בקמפוס: מכינה לדוגמה א, מכינה לדוגמה ג · לא הוזן כמה חניכים: מכינה לדוגמה ב, מכינה לדוגמה ג",
    ]);
  });

  it("done: every cohort marked somewhere and its trainees typed — added up; those that help in a duty (v20) and those that can drive counted (absent: does not drive)", () => {
    const rota: RotaData = {
      ...EMPTY_ROTA,
      cohorts: [cohort(1, "א", { trainees: 48, diet_veg: 5, diet_gf: 2, diet_both: 1 }), cohort(2, "ב", { can_drive: true, trainees: 47, ...DIETS }), cohort(3, "ג", { can_drive: true, trainees: 40, ...DIETS }), cohort(4, "ד", { can_drive: false, trainees: 0, ...DIETS })],
      cohortDuties: [...helping([1, 2], [1]), ...helping([4], [1, 2])], // «ג» helps in none
      presence: [at(1, 0, 0), at(2, 4, 2), at(3, 2, 1), at(4, 1, 1)],
    };
    expect(stateLine(one("presence", input({ rota })))).toEqual(["done", "4 מכינות · 135 חניכים · עוזרות בתורנויות: 3 · יכולות להסיע: 2"]);
    const single: RotaData = { ...EMPTY_ROTA, cohorts: [cohort(1, "א", { trainees: 12, ...DIETS })], cohortDuties: helping([1], [1]), presence: [at(1, 0, 0)] };
    expect(stateLine(one("presence", input({ rota: single })))).toEqual(["done", "מכינה אחת · 12 חניכים · עוזרות בתורנויות: 1 · יכולות להסיע: 0"]);
  });

  it("the review: open while a cohort's diet numbers are TBD — four of the five columns of «כמויות אוכל» need them; after the trainees, by the cohorts' order", () => {
    const rota: RotaData = {
      ...EMPTY_ROTA,
      cohorts: [cohort(1, "א", { trainees: 40 }), cohort(2, "ב", { trainees: 20, diet_veg: 2, diet_gf: 1, diet_both: 0 }), cohort(3, "ג", { trainees: 10, diet_veg: 1, diet_gf: 0 })],
      presence: [at(1, 0, 0), at(2, 0, 0), at(3, 0, 0)],
    };
    expect(stateLine(one("presence", input({ rota })))).toEqual(["open", "לא הוזנה תזונה: מכינה לדוגמה א, מכינה לדוגמה ג"]);
    const both: RotaData = { ...rota, cohorts: [cohort(1, "א"), ...rota.cohorts.slice(1)] };
    expect(stateLine(one("presence", input({ rota: both })))).toEqual(["open", "לא הוזן כמה חניכים: מכינה לדוגמה א · לא הוזנה תזונה: מכינה לדוגמה א, מכינה לדוגמה ג"]);
  });
});

describe("«נוכחות המכינות» — v23, the cohorts' staff (the review)", () => {
  it("open while a cohort's staff is unknown — its number TBD, or more than 0 with a diet TBD (0 is known: none come); after the trainees' lines, by the cohorts' order", () => {
    const known = { trainees: 10, ...DIETS };
    const rota: RotaData = {
      ...EMPTY_ROTA,
      cohorts: [
        cohort(1, "א", { ...known, staff: null }),
        cohort(2, "ב", { ...known, staff: 0 }), // none come: known, the rest 0
        cohort(3, "ג", { ...known, staff: 3, staff_diet_veg: 1, staff_diet_gf: null, staff_diet_both: 0 }),
        cohort(4, "ד", { ...known, staff: 2, staff_diet_veg: 0, staff_diet_gf: 0, staff_diet_both: 0 }), // its lodging TBD: not the meals'
        cohort(5, "ה", { ...known, staff: undefined }), // a row from before v23: TBD
      ],
      presence: [1, 2, 3, 4, 5].map((c) => at(c, 0, 0)),
    };
    expect(stateLine(one("presence", input({ rota })))).toEqual(["open", "לא הוזן צוות המכינה: מכינה לדוגמה א, מכינה לדוגמה ג, מכינה לדוגמה ה"]);
    const all: RotaData = { ...rota, cohorts: [cohort(1, "א", { staff: null }), ...rota.cohorts.slice(1)], presence: rota.presence.slice(1) };
    expect(stateLine(one("presence", input({ rota: all })))).toEqual([
      "open",
      "לא סומן מתי בקמפוס: מכינה לדוגמה א · לא הוזן כמה חניכים: מכינה לדוגמה א · לא הוזנה תזונה: מכינה לדוגמה א · לא הוזן צוות המכינה: מכינה לדוגמה א, מכינה לדוגמה ג, מכינה לדוגמה ה",
    ]);
    // all known: done
    const done: RotaData = { ...rota, cohorts: rota.cohorts.filter((c) => c.id === 2 || c.id === 4) };
    expect(stateLine(one("presence", input({ rota: done })))[0]).toBe("done");
  });
});

describe("«שיבוץ התורנויות»", () => {
  it("empty: no groups yet; groups but no duties yet", () => {
    expect(stateLine(one("assign", input()))).toEqual(["empty", "עוד אין קבוצות"]);
    expect(stateLine(one("assign", input({ rota: { ...EMPTY_ROTA, duties: [duty(1)] } })))).toEqual(["empty", "עוד אין קבוצות"]);
    expect(stateLine(one("assign", input({ rota: { ...EMPTY_ROTA, cohorts: [cohort(1, "א")], groups: [group(11, 1)] } })))).toEqual(["empty", "עוד אין תורנויות"]);
  });

  it("done: nothing the board asks to fill in", () => {
    expect(stateLine(one("assign", input({ rota: readyRota() })))).toEqual(["done", "כל המשמרות שובצו"]);
    // one target not set is enough to keep it open
    const unset = readyRota();
    unset.duties = [duty(1, { need_afternoon: null })];
    expect(stateLine(one("assign", input({ rota: unset })))).toEqual(["open", "תורנות אחת בלי מספר קבוצות"]);
  });

  it("open, one of each in the singular", () => {
    const r = readyRota();
    r.cohorts = [cohort(1, "א"), cohort(2, "נ")];
    r.presence = [at(1, 1, 1), at(2, 1, 0)];
    r.groups = [group(11, 1, { size: null }), group(12, 1, { head_name: null }), group(21, 2)];
    // duty 1 needs nobody in the afternoon; duty 2's night is not set; duty 3 needs a group every morning but Monday's
    r.duties = [duty(1), duty(2, { need_night: null }), duty(3, { need_morning: 1 })];
    // «א» helps in every duty; «נ» (v20) only in duty 1
    r.cohortDuties = [...helping([1], [1, 2, 3]), ...helping([2], [1])];
    r.assignments = [
      assign(1, 1, 1, 1, 11), // Monday afternoon on duty 1 (needs 0): too many in one shift
      assign(2, 0, 0, 3, 21), // Sunday morning, by hand, a group whose cohort does not help in duty 3
      assign(3, 1, 0, 3, 12),
      assign(4, 2, 0, 3, 12),
      assign(5, 3, 0, 3, 11),
    ];
    // Thursday morning is short; the staff's hours ask for nothing (v20: no «אחראי/ת משמרת»)
    r.staff = [];
    expect(stateLine(one("assign", input({ rota: r })))).toEqual([
      "open",
      [
        "קבוצה אחת בלי גודל",
        "קבוצה אחת בלי ראש/ת קבוצה",
        "תורנות אחת בלי מספר קבוצות",
        "חסרות קבוצות במשמרת אחת",
        "יותר מדי קבוצות במשמרת אחת",
        "שיבוץ אחד בתורנות שהמכינה לא עוזרת בה",
      ].join(" · "),
    ]);
  });

  it("open, in the plural — the shifts counted once each, whatever the duties in them", () => {
    const r = readyRota();
    r.groups = [group(11, 1, { size: null, head_name: null }), group(12, 1, { size: null, head_name: null })];
    r.cohorts = [cohort(1, "א")];
    // duties 1 and 2 need nobody (two groups on them are too many); 3 and 4 are short every afternoon; 5 and 6 have no target
    r.duties = [duty(1), duty(2), duty(3, { need_afternoon: 1 }), duty(4, { need_afternoon: 2 }), duty(5, { need_afternoon: null }), duty(6, { need_morning: null, need_night: null })];
    // v20: «א» helps in duties 3–6 only — the four rows on duties 1 and 2 are on duties it does not help in
    r.cohortDuties = helping([1], [3, 4, 5, 6]);
    r.assignments = [assign(1, 2, 2, 1, 11), assign(2, 2, 2, 2, 12), assign(3, 3, 0, 1, 11), assign(4, 3, 0, 2, 12)];
    r.staff = [];
    const line = one("assign", input({ rota: r })).line.split(" · ");
    expect(line).toEqual([
      "2 קבוצות בלי גודל",
      "2 קבוצות בלי ראש/ת קבוצה",
      "2 תורנויות בלי מספר קבוצות",
      "חסרות קבוצות ב-5 משמרות", // duties 3 and 4 both short every afternoon: five afternoons, each once
      "יותר מדי קבוצות ב-2 משמרות", // Tuesday night and Wednesday morning, each with two duties over
      "4 שיבוצים בתורנויות שהמכינה לא עוזרת בהן",
    ]);
  });

  it("an assignment on a duty the group's cohort helps in is not counted as «לא עוזרת»", () => {
    const r = readyRota();
    r.duties = [duty(1, { need_afternoon: 1 })];
    r.presence = [0, 1, 2, 3, 4].map((d) => at(1, d, 1));
    r.assignments = [0, 1, 2, 3, 4].map((d) => assign(d + 1, d, 1, 1, 11));
    expect(stateLine(one("assign", input({ rota: r })))).toEqual(["done", "כל המשמרות שובצו"]);
  });
});

describe("«בקשות שממתינות»", () => {
  it("empty: nobody asked for a payment yet (a draft's, a «none», or a transport alone does not count — v25: no approval)", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "m");
    closeWith(w, addLesson(w, 0, 510, 600), s);
    closeWith(w, addLesson(w, 2, 510, 600, { transport: "round_trip" }), s); // a transport: logistics', not a request to decide
    addLesson(w, 1, 510, 600, { approval: "pending", pay_amount: 300 }); // a draft: not a request
    expect(stateLine(one("requests", input({ week: w })))).toEqual(["empty", "עוד לא התבקשו תשלומים"]);
  });

  it("open: the payment requests that wait (pendingPayments), singular and plural; done: none waits", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const a = closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 300 }), s);
    expect(stateLine(one("requests", input({ week: w })))).toEqual(["open", "בקשת תשלום אחת ממתינה"]);
    closeWith(w, addLesson(w, 1, 510, 600, { approval: "pending", pay_amount: 250, transport: "round_trip" }), s);
    closeWith(w, addLesson(w, 2, 510, 600, { approval: "pending", pay_amount: 100 }), s);
    expect(stateLine(one("requests", input({ week: w })))).toEqual(["open", "3 בקשות תשלום ממתינות"]);
    for (const l of w.lessons) l.approval = l.id === a.id ? "rejected" : "approved";
    expect(stateLine(one("requests", input({ week: w })))).toEqual(["done", "אין בקשות תשלום שממתינות"]);
  });
});

describe("«ספרים»", () => {
  it("empty: no group has a book yet (an order line on a group with no book does not count)", () => {
    expect(stateLine(one("books", input()))).toEqual(["empty", "עוד אין ספרים"]);
    expect(stateLine(one("books", input({ kk: kkOf([kkGroup(1, null)], [{ group_id: 1, copies: 5, ordered_at: null }]) })))).toEqual(["empty", "עוד אין ספרים"]);
  });

  it("open: a book with no order line, or a line not marked «הוזמן» — singular and plural", () => {
    const kk = kkOf([kkGroup(1, "ספר לדוגמה א"), kkGroup(2, "ספר לדוגמה ב"), kkGroup(3, "ספר לדוגמה ג"), kkGroup(4, null)], [
      { group_id: 1, copies: 12, ordered_at: "2027-01-20T10:00:00Z" },
      { group_id: 2, copies: 8, ordered_at: null },
    ]);
    expect(stateLine(one("books", input({ kk })))).toEqual(["open", "2 ספרים עוד לא הוזמנו"]);
    kk.orders.push({ group_id: 3, copies: 4, ordered_at: "2027-01-21T10:00:00Z" });
    expect(stateLine(one("books", input({ kk })))).toEqual(["open", "ספר אחד עוד לא הוזמן"]);
  });

  it("«ההרשמה עדיין פתוחה» while the sign-up window is open (kkWindowState), not before or after", () => {
    const w = emptyWeek();
    w.edition.settings = { kk_window: { opens_at: "2027-01-20T10:00:00.000Z", closes_at: "2027-01-30T10:00:00.000Z" } };
    const kk = kkOf([kkGroup(1, "ספר לדוגמה")]);
    expect(one("books", input({ week: w, kk })).line).toBe("ספר אחד עוד לא הוזמן · ההרשמה עדיין פתוחה");
    expect(one("books", input({ week: w, kk }), "2027-01-19T10:00:00Z").line).toBe("ספר אחד עוד לא הוזמן");
    expect(one("books", input({ week: w, kk }), "2027-01-30T10:00:00Z").line).toBe("ספר אחד עוד לא הוזמן");
  });

  it("done: every book ordered", () => {
    const kk = kkOf([kkGroup(1, "ספר לדוגמה א"), kkGroup(2, null)], [{ group_id: 1, copies: 12, ordered_at: "2027-01-20T10:00:00Z" }]);
    expect(stateLine(one("books", input({ kk })))).toEqual(["done", "כל הספרים הוזמנו"]);
  });
});

describe("«הדפסות»", () => {
  it("empty: no lesson is printed ahead or on the day", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 0, 510, 600, { print_when: "none" }), addSpeaker(w, "m"));
    addLesson(w, 1, 510, 600, { print_when: "before" }); // a draft: not printed
    expect(stateLine(one("prints", input({ week: w })))).toEqual(["empty", "אין שיעורים להדפסה"]);
  });

  it("open: lessons to print with no file of their current speaker — singular and plural; done: every one has files", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "m");
    const other = addSpeaker(w, "f");
    const a = closeWith(w, addLesson(w, 0, 510, 600, { print_when: "before" }), s);
    const b = closeWith(w, addLesson(w, 1, 510, 600, { print_when: "same_day" }), s);
    addFile(w, b.id, other.id); // a previous speaker's file is not printed
    expect(stateLine(one("prints", input({ week: w })))).toEqual(["open", "2 שיעורים עוד בלי קבצים"]);
    addFile(w, a.id, s.id);
    expect(stateLine(one("prints", input({ week: w })))).toEqual(["open", "שיעור אחד עוד בלי קבצים"]);
    addFile(w, b.id, s.id, { kind: "presentation" }); // a presentation is never printed
    expect(one("prints", input({ week: w })).state).toBe("open");
    addFile(w, b.id, s.id);
    expect(stateLine(one("prints", input({ week: w })))).toEqual(["done", "לכל השיעורים להדפסה יש קבצים"]);
  });
});

describe("«הסעות» (v25: logistics' own — no approval before it)", () => {
  function withTransports() {
    const w = emptyWeek();
    w.edition.kind = "real";
    const s = addSpeaker(w, "f");
    const a = closeWith(w, addLesson(w, 0, 510, 600, { transport: "one_way" }), s);
    const b = closeWith(w, addLesson(w, 1, 510, 600, { transport: "round_trip" }), s);
    const c = closeWith(w, addLesson(w, 2, 510, 600, { transport: "one_way" }), s);
    const d = closeWith(w, addLesson(w, 3, 510, 600, { approval: "pending", pay_amount: 300, transport: "one_way" }), s); // its payment waits: the transport does not
    closeWith(w, addLesson(w, 3, 600, 690, { approval: "approved", transport: "none", pay_amount: 200 }), s); // a payment alone
    addLesson(w, 4, 510, 600, { transport: "one_way" }); // a draft: not on the board
    return { w, a, b, c, d };
  }

  it("empty: no transport asked (a payment alone, a draft's)", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 300 }), addSpeaker(w, "m"));
    addLesson(w, 1, 510, 600, { transport: "one_way" });
    expect(stateLine(one("drivers", input({ week: w })))).toEqual(["empty", "עוד לא התבקשו הסעות"]);
  });

  it("open: asked and not «סודרה» (the lesson's, in the Week) — singular and plural; done: all arranged. שלב ו: from the Week alone (no pickup time: the board's)", () => {
    const { w, a, b, c, d } = withTransports();
    a.transport_arranged = true;
    expect(stateLine(one("drivers", input({ week: w })))).toEqual(["open", "3 הסעות עוד לא סודרו"]);
    expect(counts(one("drivers", input({ week: w })))).toEqual([1, 4, 3]); // arranged of asked; left: not arranged
    b.transport_arranged = true;
    c.transport_arranged = true;
    expect(stateLine(one("drivers", input({ week: w })))).toEqual(["open", "הסעה אחת עוד לא סודרה"]);
    d.transport_arranged = true;
    expect(stateLine(one("drivers", input({ week: w })))).toEqual(["done", "כל ההסעות סודרו"]);
    expect(counts(one("drivers", input({ week: w })))).toEqual([4, 4, 0]);
  });
});

describe("«תשלומים»", () => {
  it("empty: no amount approved (a pending one, or an approved transport with no amount, does not count)", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "m");
    closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 300 }), s);
    closeWith(w, addLesson(w, 1, 510, 600, { approval: "approved", transport: "one_way" }), s);
    expect(stateLine(one("payments", input({ week: w })))).toEqual(["empty", "אין תשלומים שאושרו"]);
  });

  it("open: approved and not «שולם» — singular and plural; done: all paid", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "m");
    const a = closeWith(w, addLesson(w, 0, 510, 600, { approval: "approved", pay_amount: 300 }), s);
    const b = closeWith(w, addLesson(w, 1, 510, 600, { approval: "approved", pay_amount: 200 }), s);
    expect(stateLine(one("payments", input({ week: w })))).toEqual(["open", "2 תשלומים עוד לא שולמו"]);
    a.paid_at = "2027-02-10T10:00:00Z";
    expect(stateLine(one("payments", input({ week: w })))).toEqual(["open", "תשלום אחד עוד לא שולם"]);
    b.paid_at = "2027-02-11T10:00:00Z";
    expect(stateLine(one("payments", input({ week: w })))).toEqual(["done", "כל התשלומים שולמו"]);
  });
});

describe("«המקראה לדפוס»", () => {
  function readerWeek() {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const l = closeWith(w, addLesson(w, 0, 510, 600, { in_reader: true, sources_kind: "sheet" }), s);
    return { w, s, l };
  }

  it("empty: not sent, and nothing in the reader to print (a lesson not marked, a Word file, a presentation do not count)", () => {
    expect(stateLine(one("reader", input()))).toEqual(["empty", "עוד אין חומרים במקראה"]);
    const { w, s, l } = readerWeek();
    addFile(w, l.id, s.id, { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", page_count: null });
    addFile(w, l.id, s.id, { kind: "presentation" });
    const notMarked = closeWith(w, addLesson(w, 1, 510, 600, { in_reader: false, sources_kind: "sheet" }), s);
    addFile(w, notMarked.id, s.id);
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["empty", "עוד אין חומרים במקראה"]);
  });

  it("open: something to print and not sent yet", () => {
    const { w, s, l } = readerWeek();
    addFile(w, l.id, s.id);
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["open", "עוד לא נשלחה לדפוס"]);
  });

  it("done: sent (the date in Israel), nothing uploaded since; open again once a file came after it — singular and plural", () => {
    const { w, s, l } = readerWeek();
    addFile(w, l.id, s.id, { uploaded_at: "2027-02-01T10:00:00.000Z" });
    w.edition.settings = { reader_sent: { at: "2027-02-04T22:30:00.000Z", by: 5 } }; // 5.2 at 00:30 in Israel
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["done", "נשלחה לדפוס ב-5.2.2027"]);
    addFile(w, l.id, s.id, { uploaded_at: "2027-02-06T10:00:00.000Z" });
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["open", "נשלחה ב-5.2.2027 · נוסף קובץ אחד אחרי השליחה"]);
    addFile(w, l.id, s.id, { uploaded_at: "2027-02-07T10:00:00.000Z" });
    addFile(w, l.id, s.id, { uploaded_at: "2027-02-07T11:00:00.000Z", kind: "presentation" }); // never the reader's
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["open", "נשלחה ב-5.2.2027 · נוספו 2 קבצים אחרי השליחה"]);
  });

  it("sent with nothing in it is still «done»: the mark is logistics' word", () => {
    const w = emptyWeek();
    w.edition.settings = { reader_sent: { at: "2027-02-04T10:00:00.000Z", by: null } };
    expect(stateLine(one("reader", input({ week: w })))).toEqual(["done", "נשלחה לדפוס ב-4.2.2027"]);
  });
});

describe("«מוצ״ש»", () => {
  it("empty: no task", () => {
    expect(stateLine(one("prep", input()))).toEqual(["empty", "עוד אין משימות"]);
  });

  it("open: the tasks done of all (absent kind = a task; v24: an old item is no task of it)", () => {
    const some: RotaData = { ...EMPTY_ROTA, prep: [prep(1, true), prep(2, false, { kind: "task" }), prep(3, false, { kind: "item", qty: "2 (לדוגמה)" })] };
    expect(stateLine(one("prep", input({ rota: some })))).toEqual(["open", "1/2 משימות בוצעו"]);
  });

  it("done: every task done", () => {
    expect(stateLine(one("prep", input({ rota: { ...EMPTY_ROTA, prep: [prep(1, true)] } })))).toEqual(["done", "1/1 משימות בוצעו"]);
  });
});

/** v24: Sunday's dinner (cooked) for 10 — an item «פריט לדוגמה» 1 per 10 — and the run «מוצ״ש» 21:00. */
function foodRota(extra: Partial<RotaData> = {}): RotaData {
  return {
    ...readyRota(),
    presence: [at(1, 0, 1)], // «א» (10 trainees, no staff) on campus Sunday afternoon: Sunday's dinner eats 10 and the staff on shift (leads: 1)
    meals: [{ id: 1, edition_id: 1, day: 0, start_min: 1140, kind: null, base_n: 10, catering_sent_at: null }],
    mealItems: [{ id: 1, edition_id: 1, day: 0, start_min: 1140, name: "פריט לדוגמה", qty: 1, unit: null, diet: null, sort: 1 }],
    shopRuns: [{ id: 1, edition_id: 1, name: "מוצ״ש", day: -1, time_min: 1260 }],
    shopExtras: [],
    ...extra,
  };
}
const mark = (id: number, run_id: number, line_key: string): RotaData["shopExtras"][number] => ({ id, edition_id: 1, run_id, kind: "mark", name: null, qty: null, unit: null, line_key, bought: true, sort: 0 });
const line = (id: number, run_id: number, bought: boolean): RotaData["shopExtras"][number] => ({ id, edition_id: 1, run_id, kind: "line", name: `שורה לדוגמה ${id}`, qty: null, unit: null, line_key: null, bought, sort: id });

describe("v24 «יציאות קניות»", () => {
  it("empty: no run yet", () => {
    expect(stateLine(one("shopping", input()))).toEqual(["empty", "עוד אין יציאות קניות"]);
  });

  it("open: the runs, the lines bought of all — computed and typed —, the lists with a TBD line, the cooked meals before the first run", () => {
    expect(stateLine(one("shopping", input({ rota: foodRota() })))).toEqual(["open", "יציאות קניות: 1 · נקנו 0 מתוך 1"]);
    const two = foodRota({ shopExtras: [mark(1, 1, "פריט לדוגמה|"), line(2, 1, false)] });
    expect(stateLine(one("shopping", input({ rota: two })))).toEqual(["open", "יציאות קניות: 1 · נקנו 1 מתוך 2"]);
    // a run on Monday 10:00: Sunday's dinner and night meal and Monday's breakfast before it (Sunday's breakfast ends before the
    // 08:30 opening); Monday's dinner's item with no base N: TBD
    const tbd = foodRota({
      meals: [],
      mealItems: [{ id: 1, edition_id: 1, day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 1, unit: null, diet: null, sort: 1 }],
      shopRuns: [{ id: 1, edition_id: 1, name: "שני", day: 1, time_min: 600 }],
    });
    expect(stateLine(one("shopping", input({ rota: tbd })))).toEqual(["open", "יציאות קניות: 1 · נקנו 0 מתוך 1 · ברשימה אחת חסרים נתונים (TBD) · 3 ארוחות לפני היציאה הראשונה"]);
    // runs with no menu yet: nothing to buy
    expect(stateLine(one("shopping", input({ rota: foodRota({ mealItems: [] }) })))).toEqual(["open", "יציאות קניות: 1 · עוד אין פריטים ברשימות"]);
  });

  it("done: every line bought, none TBD, none left out", () => {
    const all = foodRota({ shopExtras: [mark(1, 1, "פריט לדוגמה|"), line(2, 1, true)] });
    expect(stateLine(one("shopping", input({ rota: all })))).toEqual(["done", "יציאות קניות: 1 · נקנו 2 מתוך 2"]);
  });
});

describe("v24 «קייטרינג»", () => {
  const MONDAY = "2027-02-15T09:00:00Z"; // 11:00 in Israel, the week's Monday
  it("before the week (or its date TBD): nothing sent yet — how many meals are the caterer's; none: said so", () => {
    expect(stateLine(one("catering", input({ rota: foodRota() })))).toEqual(["empty", "5 ארוחות בקייטרינג · שולחים את המספרים בכל יום"]);
    const w = emptyWeek();
    w.edition.start_date = null;
    expect(stateLine(one("catering", input({ week: w, rota: foodRota() }), MONDAY))).toEqual(["empty", "5 ארוחות בקייטרינג · שולחים את המספרים בכל יום"]);
    const cooked = foodRota({ meals: [0, 1, 2, 3, 4].map((day, i) => ({ id: 10 + i, edition_id: 1, day: day as Day, start_min: 795, kind: "cook" as const, base_n: null, catering_sent_at: null })) });
    expect(stateLine(one("catering", input({ rota: cooked })))).toEqual(["empty", "אין ארוחות בקייטרינג"]);
  });

  it("during the week: today's caterer's meal not sent — open; sent — done, at its time in Israel; none today — done", () => {
    expect(stateLine(one("catering", input({ rota: foodRota() }), MONDAY))).toEqual(["open", "לא נשלח היום"]);
    const sent = foodRota({ meals: [{ id: 2, edition_id: 1, day: 1, start_min: 795, kind: null, base_n: null, catering_sent_at: "2027-02-15T08:05:00.000Z" }] });
    expect(stateLine(one("catering", input({ rota: sent }), MONDAY))).toEqual(["done", "נשלח היום ב-10:05"]);
    // yesterday's sent is not today's
    const yesterday = foodRota({ meals: [{ id: 2, edition_id: 1, day: 0, start_min: 795, kind: null, base_n: null, catering_sent_at: "2027-02-14T08:05:00.000Z" }] });
    expect(stateLine(one("catering", input({ rota: yesterday }), MONDAY))).toEqual(["open", "לא נשלח היום"]);
    const noneToday = foodRota({ meals: [{ id: 2, edition_id: 1, day: 1, start_min: 795, kind: "cook", base_n: null, catering_sent_at: null }] });
    expect(stateLine(one("catering", input({ rota: noneToday }), MONDAY))).toEqual(["done", "אין קייטרינג היום"]);
  });

  it("after the week: nothing to do", () => {
    expect(stateLine(one("catering", input({ rota: foodRota() }), "2027-02-25T09:00:00Z"))).toEqual(["empty", "השבוע הסתיים"]);
  });
});

describe("«מלווים» (escortable, escort_roster_id)", () => {
  it("empty: no closed lesson yet — a draft, a cancelled lesson and a memorial slot are not counted", () => {
    const w = emptyWeek();
    addLesson(w, 0, 510, 600);
    addLesson(w, 1, 510, 600, { state: "cancelled" });
    addLesson(w, 2, 510, 600, { kind: "memorial" });
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["empty", "עוד אין שיעורים סגורים"]);
  });

  it("open: the closed lessons without an escort, in words; done: each has one", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const t = addTrainee(w);
    const a = closeWith(w, addLesson(w, 0, 510, 600), s);
    const b = closeWith(w, addLesson(w, 1, 510, 600), s);
    closeWith(w, addLesson(w, 2, 510, 600, { escort_roster_id: t.id }), s);
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["open", "2 שיעורים בלי מלווה"]);
    a.escort_roster_id = t.id;
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["open", "שיעור אחד בלי מלווה"]);
    b.escort_roster_id = t.id;
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["done", "לכל השיעורים הסגורים יש מלווה"]);
  });

  it("a lesson whose speaker introduces themself needs no escort (as its stage, the escorts' page and the suggestion say)", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const t = addTrainee(w);
    closeWith(w, addLesson(w, 0, 510, 600, { escort_roster_id: t.id }), s);
    const self = closeWith(w, addLesson(w, 0, 1470, 1530, { self_intro: true }), s);
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["done", "לכל השיעורים הסגורים יש מלווה"]);
    self.self_intro = false;
    expect(stateLine(one("escorts", input({ week: w })))).toEqual(["open", "שיעור אחד בלי מלווה"]);
  });
});

describe("«ההרשמה» to מכריכה לכריכה (kkStatus)", () => {
  it("empty: no roster; a roster but nothing offered and nobody signed up", () => {
    expect(stateLine(one("signups", input()))).toEqual(["empty", "עוד אין רשימת חניכים"]);
    const w = emptyWeek();
    addTrainee(w);
    expect(stateLine(one("signups", input({ week: w, kk: kkOf([kkGroup(1, "ספר לדוגמה")]) })))).toEqual(["empty", "עוד אין קבוצות פתוחות להרשמה"]);
  });

  it("open: «נרשמו N מתוך M» — M the roster without the trainee leaders; done: all of them signed up", () => {
    const w = emptyWeek();
    const [a, b, c, leader] = [addTrainee(w), addTrainee(w), addTrainee(w), addTrainee(w)];
    const offered = { ...kkGroup(1, "ספר לדוגמה"), capacity: 10, open: true };
    const leaders: KkData["leaders"] = [{ id: 1, group_id: 1, kind: "trainee", roster_id: leader.id, label: null }];
    expect(stateLine(one("signups", input({ week: w, kk: kkOf([offered], [], [], leaders) })))).toEqual(["open", "נרשמו 0 מתוך 3"]);
    expect(stateLine(one("signups", input({ week: w, kk: kkOf([offered], [], [signup(1, 1, a.id)], leaders) })))).toEqual(["open", "נרשמו 1 מתוך 3"]);
    const all = [signup(1, 1, a.id), signup(2, 1, b.id), signup(3, 1, c.id)];
    expect(stateLine(one("signups", input({ week: w, kk: kkOf([offered], [], all, leaders) })))).toEqual(["done", "נרשמו 3 מתוך 3"]);
    // the window closed and nothing offered any more: what was signed up still counts
    expect(stateLine(one("signups", input({ week: w, kk: kkOf([kkGroup(1, "ספר לדוגמה")], [], [signup(1, 1, a.id)], leaders) })))).toEqual(["open", "נרשמו 1 מתוך 3"]);
  });
});

describe("one week with every task done", () => {
  it("every task «done» — on the week's Monday (v24: today's caterer's meal sent, the run's list bought)", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    w.edition.settings = { reader_sent: { at: "2027-02-10T10:00:00.000Z", by: 5 } };
    const s = addSpeaker(w, "f");
    const escort = addTrainee(w);
    const l = closeWith(w, addLesson(w, 0, 510, 600, { approval: "approved", pay_amount: 300, transport: "one_way", transport_arranged: true, paid_at: "2027-02-09T10:00:00Z", print_when: "before", in_reader: true, sources_kind: "sheet", escort_roster_id: escort.id }), s);
    closeWith(w, addLesson(w, 1, 510, 600, { approval: "rejected", pay_amount: 900, escort_roster_id: escort.id }), s);
    addFile(w, l.id, s.id);
    const rota = foodRota({ shopExtras: [mark(1, 1, "פריט לדוגמה|")] });
    rota.prep = [prep(1, true)];
    rota.meals = [...rota.meals, { id: 2, edition_id: 1, day: 1, start_min: 795, kind: null, base_n: null, catering_sent_at: "2027-02-15T08:05:00.000Z" }];
    const kk = kkOf([kkGroup(1, "ספר לדוגמה")], [{ group_id: 1, copies: 3, ordered_at: "2027-02-01T10:00:00Z" }], [signup(1, 1, escort.id)]);
    const t = tasksOf({ week: w, rota, kk, seesTransports: true }, "2027-02-15T09:00:00Z");
    expect([...t.values()].map((x) => [x.key, x.state])).toEqual(ORDER.map(([k]) => [k, "done"])); // fourteen (שלב ו: the staff's shifts too)
    // done is all of its units, nothing left
    for (const x of t.values()) {
      expect(x.progress!.done, x.key).toBe(x.progress!.of);
      expect(x.left, x.key).toBe(0);
    }
  });
});

describe("שלב ו «משמרות הצוות»: every shift of the week with someone of the staff on in it", () => {
  // the test week: Sunday from 08:30 (three shifts), Monday–Wednesday three each, Thursday to 19:00 (no night) — fourteen
  it("unknown while the rota is not read; empty with no staff shift yet", () => {
    expect(stateLine(one("staff", input({ rota: null })))).toEqual(["unknown", NOT_LOADED]);
    expect(stateLine(one("staff", input()))).toEqual(["empty", "עוד אין משמרות צוות"]);
  });

  it("open: the shifts nobody of the staff is on in — singular and plural; done: someone in each", () => {
    const sunday = { ...EMPTY_ROTA, staff: leads().filter((x) => x.day === 0) };
    // the review: the threshold is ours — said «הצעה»
    expect(stateLine(one("staff", input({ rota: sunday })))).toEqual(["open", "11 משמרות בלי איש/אשת צוות (הצעה: לפחות אחד/ת בכל משמרת)"]);
    expect(counts(one("staff", input({ rota: sunday })))).toEqual([3, 14, 11]);
    const allButThursdayEvening = { ...EMPTY_ROTA, staff: [...leads().filter((x) => x.day < 4), { ...leads()[4], end_min: 870 }] };
    expect(stateLine(one("staff", input({ rota: allButThursdayEvening })))).toEqual(["open", "משמרת אחת בלי איש/אשת צוות (הצעה: לפחות אחד/ת בכל משמרת)"]);
    expect(stateLine(one("staff", input({ rota: { ...EMPTY_ROTA, staff: leads() } })))).toEqual(["done", "בכל המשמרות יש איש/אשת צוות"]);
    expect(counts(one("staff", input({ rota: { ...EMPTY_ROTA, staff: leads() } })))).toEqual([14, 14, 0]);
  });
});

describe("שלב ו: each task's units (progress) and what its card counts as left", () => {
  it("«נוכחות המכינות»: a cohort is a unit, done with nothing missing", () => {
    const rota = { ...readyRota(), cohorts: [cohort(1, "א", { trainees: 10, ...DIETS }), cohort(2, "ב", { ...DIETS })], presence: [at(1, 0, 1), at(2, 0, 1)] };
    expect(counts(one("presence", input({ rota })))).toEqual([1, 2, 1]);
    expect(counts(one("presence", input({ rota: readyRota() })))).toEqual([1, 1, 0]);
  });

  it("«שיבוץ התורנויות»: every shift, group and duty a unit; its card counts the shifts short of groups", () => {
    expect(stateLine(one("assign", input({ rota: readyRota() })))).toEqual(["done", "כל המשמרות שובצו"]);
    expect(counts(one("assign", input({ rota: readyRota() })))).toEqual([16, 16, 0]); // 14 shifts + 1 group + 1 duty
    // a duty that needs a group every morning, none placed: five mornings short; a group with no head
    const short = { ...readyRota(), duties: [duty(1, { need_morning: 1 })], groups: [group(11, 1, { head_name: null })] };
    expect(stateLine(one("assign", input({ rota: short })))).toEqual(["open", "קבוצה אחת בלי ראש/ת קבוצה · חסרות קבוצות ב-5 משמרות"]);
    expect(counts(one("assign", input({ rota: short })))).toEqual([10, 16, 5]);
    // a hand-made assignment on a duty its cohort does not help in: a unit never done
    const byHand = { ...readyRota(), duties: [duty(1), duty(2)], assignments: [assign(1, 1, 0, 2, 11)] };
    // (a duty that needs no group then: the shift has one too many — that shift is not done either)
    expect(stateLine(one("assign", input({ rota: byHand })))).toEqual(["open", "יותר מדי קבוצות במשמרת אחת · שיבוץ אחד בתורנות שהמכינה לא עוזרת בה"]);
    expect(counts(one("assign", input({ rota: byHand })))).toEqual([16, 18, 0]);
  });

  it("the requests, the books, the prints, the payments, the escorts, the sign-up: one unit each", () => {
    const w = emptyWeek();
    w.edition.kind = "real";
    const s = addSpeaker(w, "f");
    const t = addTrainee(w);
    closeWith(w, addLesson(w, 0, 510, 600, { approval: "pending", pay_amount: 300 }), s);
    closeWith(w, addLesson(w, 1, 510, 600, { approval: "approved", pay_amount: 200, escort_roster_id: t.id }), s);
    closeWith(w, addLesson(w, 2, 510, 600, { approval: "approved", pay_amount: 200, paid_at: "2027-02-01T10:00:00Z", print_when: "same_day" }), s);
    expect(counts(one("requests", input({ week: w })))).toEqual([2, 3, 1]); // decided of asked
    expect(counts(one("payments", input({ week: w })))).toEqual([1, 2, 1]); // paid of approved
    expect(counts(one("escorts", input({ week: w })))).toEqual([1, 3, 2]); // with an escort of those that need one
    expect(counts(one("prints", input({ week: w })))).toEqual([0, 1, 1]); // with files of those printed
    const kk = kkOf([kkGroup(1, "ספר לדוגמה"), kkGroup(2, "ספר לדוגמה ב")], [{ group_id: 1, copies: 3, ordered_at: "2027-01-01T10:00:00Z" }], [signup(1, 1, t.id)]);
    expect(counts(one("books", input({ week: w, kk })))).toEqual([1, 2, 1]);
    addTrainee(w);
    expect(counts(one("signups", input({ week: w, kk: { ...kk, groups: [{ ...kk.groups[0], open: true, capacity: 5 }] } })))).toEqual([1, 2, 1]);
  });

  it("«המקראה לדפוס» is one unit (sent, nothing since); «מוצ״ש» its tasks", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    const l = closeWith(w, addLesson(w, 0, 510, 600, { in_reader: true, sources_kind: "sheet" }), s);
    addFile(w, l.id, s.id);
    expect(counts(one("reader", input({ week: w })))).toEqual([0, 1, 1]);
    w.edition.settings = { reader_sent: { at: "2027-02-10T10:00:00.000Z", by: 5 } };
    expect(counts(one("reader", input({ week: w })))).toEqual([1, 1, 0]);
    expect(counts(one("prep", input({ rota: { ...EMPTY_ROTA, prep: [prep(1, true), prep(2, false), prep(3, false)] } })))).toEqual([1, 3, 2]);
  });

  it("v24 «יציאות קניות»: every line a unit (a computed one done when bought and known), every cooked meal before the first run one never done; its card counts the lines not bought", () => {
    expect(counts(one("shopping", input({ rota: foodRota() })))).toEqual([0, 1, 1]);
    expect(counts(one("shopping", input({ rota: foodRota({ shopExtras: [mark(1, 1, "פריט לדוגמה|"), line(2, 1, false)] }) })))).toEqual([1, 2, 1]);
    const tbd = foodRota({
      meals: [],
      mealItems: [{ id: 1, edition_id: 1, day: 1, start_min: 1140, name: "פריט לדוגמה", qty: 1, unit: null, diet: null, sort: 1 }],
      shopRuns: [{ id: 1, edition_id: 1, name: "שני", day: 1, time_min: 600 }],
    });
    expect(counts(one("shopping", input({ rota: tbd })))).toEqual([0, 4, 1]); // the TBD line and three meals before the run
    expect(counts(one("shopping", input({ rota: foodRota({ mealItems: [] }) })))).toEqual([0, 1, 0]); // runs with nothing on them yet
    expect(counts(one("shopping", input({ rota: foodRota({ shopExtras: [mark(1, 1, "פריט לדוגמה|"), line(2, 1, true)] }) })))).toEqual([2, 2, 0]);
  });

  it("v24 «קייטרינג»: today's caterer's meals, each sent a unit; nothing to count before or after the week", () => {
    const MONDAY = "2027-02-15T09:00:00Z";
    expect(counts(one("catering", input({ rota: foodRota() }), MONDAY))).toEqual([0, 1, 1]);
    const sent = foodRota({ meals: [{ id: 2, edition_id: 1, day: 1, start_min: 795, kind: null, base_n: null, catering_sent_at: "2027-02-15T08:05:00.000Z" }] });
    expect(counts(one("catering", input({ rota: sent }), MONDAY))).toEqual([1, 1, 0]);
    expect(counts(one("catering", input({ rota: foodRota() })))).toEqual([null, null, null]);
  });
});
