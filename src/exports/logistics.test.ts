// «לוגיסטיקה»'s four lists, from a Week: the transports asked (v25: requested or arranged — the pickup address and the
// driver's phone only when asked for) and «לוח ההסעות» by day and by driver, the approved payments and their totals, the book orders (never a number nobody entered), and
// the prints by «מתי» and day (the current speaker's files, their pages, «אין קבצים»).
import { describe, expect, it } from "vitest";
import type { LessonTransport } from "../data/commands";
import type { KkData } from "../data/kk";
import type { SourceFile } from "../domain/types";
import { addLesson, addSpeaker, addTrainee, closeWith, emptyWeek } from "../testing/week";
import { toCsv } from "./csv";
import {
  bookRows, bookTable, NOT_ARRANGED, pagesText, paymentRows, paymentTable, paymentTotals, printGroups, printRows, printTable, transportLegs, transportRows, transportScheduleByDay,
  transportScheduleByDriver, transportStaffTable, transportTable,
} from "./logistics";
import { LRM } from "./table";

function week() {
  const w = emptyWeek();
  const a = addSpeaker(w, "f", "פלונית לדוגמה");
  a.title = "ד״ר";
  const b = addSpeaker(w, "m", "פלוני לדוגמה");
  const c = addSpeaker(w, null, "אלמוני/ת לדוגמה");
  const paidRide = closeWith(w, addLesson(w, 1, 510, 600, { title: "שיעור א", transport: "round_trip", transport_arranged: true, approval: "approved", pay_amount: 1500, paid_at: "2026-11-12T10:00:00Z", print_when: "same_day" }), a);
  const ride = closeWith(w, addLesson(w, 0, 960, 1050, { title: "שיעור ב", transport: "one_way", print_when: "before" }), b); // v25: a transport alone — no approval
  const waiting = closeWith(w, addLesson(w, 0, 510, 600, { title: "שיעור ג", transport: "one_way", approval: "pending", pay_amount: 800, print_when: "before" }), c);
  const unpaid = closeWith(w, addLesson(w, 2, 510, 600, { title: "שיעור ד", approval: "approved", pay_amount: 700 }), c);
  const draft = addLesson(w, 0, 690, 780, { transport: "one_way", print_when: "before" });
  return { w, a, b, c, paidRide, ride, waiting, unpaid, draft };
}

let n = 0;
function file(lessonId: number, speakerId: number | null, o: Partial<SourceFile> = {}): SourceFile {
  n++;
  return {
    id: n, lesson_id: lessonId, cover: false, speaker_id: speakerId, fallen_id: null, storage_path: `1/${lessonId}/${n}`, display_name: `דף ${n}.pdf`,
    mime: "application/pdf", size_bytes: 10, page_count: 2, uploaded_by: 1, uploaded_at: "2026-11-01T00:00:00Z", ...o,
  };
}

describe("the transports (v25: every one asked, requested or arranged)", () => {
  const five = { pickup_address: "כתובת לדוגמה", pickup_time: "07:15", driver_name: "נהג/ת לדוגמה", driver_phone: "טלפון לדוגמה", arranged: true };

  it("list the closed lessons that ask for a transport, in grid order, each with its state — whatever the payment; never a draft's", () => {
    const { w, ride, paidRide, waiting } = week();
    const rows = transportRows(w, [{ lesson_id: paidRide.id, ...five, state: "arranged", pickup_min: 435 }]);
    expect(rows.map((r) => [r.lesson.id, r.state])).toEqual([[waiting.id, "requested"], [ride.id, "requested"], [paidRide.id, "arranged"]]);
    expect(rows[1]).toMatchObject({ dayLabel: "ראשון", speaker: "פלוני לדוגמה", title: "שיעור ב", legs: "הלוך", details: null }); // nothing came back for it
    expect(rows[2]).toMatchObject({ speaker: "ד״ר פלונית לדוגמה", legs: "הלוך ושוב" });
    expect(rows[2].details).toEqual(five); // exactly the five: no state, no pickup_min
  });

  it("the state is the lesson's (the Week), not the read's; the read failed: the rows stay, without details", () => {
    const { w, ride, waiting } = week();
    const rows = transportRows(w, [{ lesson_id: ride.id, ...five, state: "arranged", pickup_min: 435 }]);
    expect(rows.find((r) => r.lesson.id === ride.id)?.state).toBe("requested");
    expect(transportRows(w, null).map((r) => [r.lesson.id, r.details])).toEqual([[waiting.id, null], [ride.id, null], [w.lessons.find((l) => l.title === "שיעור א")!.id, null]]);
  });

  it("leave the pickup address and the driver's phone out of the file unless «כולל כתובות וטלפונים» — and guard every cell; a driver only once arranged", () => {
    const { w, ride, paidRide } = week();
    const details: LessonTransport[] = [
      // a requested row that kept a v24 driver's name: no driver said
      { lesson_id: ride.id, pickup_address: "כתובת לדוגמה", pickup_time: "=אחרי השיעור", driver_name: "נהג/ת שנשאר/ה לדוגמה", driver_phone: "טלפון שנשאר לדוגמה", arranged: false, state: "requested", pickup_min: null },
      { lesson_id: paidRide.id, ...five, state: "arranged", pickup_min: 435 },
    ];
    const rows = transportRows(w, details);
    const plain = transportTable(rows, "הדגמה", false);
    expect(plain.headers).toEqual(["יום ושעה", "מרצה", "כותרת", "הסעה", "שעת איסוף", "נהג/ת", "מצב"]);
    expect(JSON.stringify(plain)).not.toMatch(/כתובת לדוגמה|טלפון לדוגמה|שנשאר/);
    expect(plain.rows[0]).toEqual([`ראשון ${LRM}08:30–09:45`, "אלמוני/ת לדוגמה", "שיעור ג", "הלוך", "", "", "התבקשה"]); // nothing read: nothing made up
    expect(plain.rows[1]).toEqual([`ראשון ${LRM}16:00–17:15`, "פלוני לדוגמה", "שיעור ב", "הלוך", "=אחרי השיעור", "", "התבקשה"]);
    expect(plain.rows[2].slice(5)).toEqual(["נהג/ת לדוגמה", "סודרה"]);
    expect(toCsv(plain)).toContain(",'=אחרי השיעור,"); // the formula guard
    const full = transportTable(rows, "הדגמה", true);
    expect(full.headers).toEqual(["יום ושעה", "מרצה", "כותרת", "הסעה", "שעת איסוף", "כתובת איסוף", "נהג/ת", "טלפון הנהג/ת", "מצב"]);
    expect(full.rows[1].slice(5, 8)).toEqual(["כתובת לדוגמה", "", ""]);
    expect(full.rows[2].slice(5, 8)).toEqual(["כתובת לדוגמה", "נהג/ת לדוגמה", `${LRM}טלפון לדוגמה`]);
    expect(JSON.stringify(full)).not.toMatch(/שנשאר/);
    expect(full.widths).toHaveLength(full.headers.length);
  });
});

describe("the payments", () => {
  it("list the approved amounts, «שולם» or not, with the totals — never a request still waiting, never a transport without an amount", () => {
    const { w, paidRide, unpaid } = week();
    const rows = paymentRows(w);
    expect(rows.map((r) => [r.lesson.id, r.amount, r.paidAt])).toEqual([
      [paidRide.id, 1500, "2026-11-12T10:00:00Z"],
      [unpaid.id, 700, null],
    ]);
    expect(paymentTotals(rows)).toEqual({ count: 2, total: 2200, paidCount: 1, paid: 1500, unpaid: 700 });
    const t = paymentTable(rows, "הדגמה", () => "12.11.2026");
    expect(t.rows.map((r) => r.slice(3))).toEqual([
      ["1500", "שולם · 12.11.2026"],
      ["700", "טרם שולם"],
      ["2200", "שולם 1500 · טרם שולם 700"],
    ]);
    expect(t.rows[2][0]).toBe("סה״כ");
  });
});

describe("the book orders", () => {
  it("list every group with a book or an order line — the week's, by title: its place, leaders and sign-ups; the copies only as logistics entered them", () => {
    const w = emptyWeek();
    const leader = addTrainee(w, "חניך/ה מעביר/ה");
    const kk: KkData = {
      groups: [
        { id: 5, title: "ספר ב", author: null, place: "הספרייה", capacity: 10, open: true },
        { id: 4, title: "ספר א", author: "מחבר/ת לדוגמה", place: "הדשא", capacity: null, open: false },
        { id: 6, title: null, author: null, place: null, capacity: null, open: true }, // leaders only, no book and no line: not a book row
        { id: 7, title: null, author: null, place: null, capacity: null, open: true }, // its book taken off after the line was written
      ],
      leaders: [
        { id: 2, group_id: 4, kind: "staff", roster_id: null, label: "מדריך/ה לדוגמה" },
        { id: 1, group_id: 4, kind: "trainee", roster_id: leader.id, label: null },
        { id: 3, group_id: 7, kind: "ein_prat", roster_id: null, label: "מעביר/ה לדוגמה" },
      ],
      signups: [
        { id: 1, group_id: 5, roster_id: 7, via: "link", created_at: "2026-11-01T00:00:00Z" },
        { id: 2, group_id: 5, roster_id: 8, via: "staff", created_at: "2026-11-01T00:00:00Z" },
      ],
      orders: [
        { group_id: 4, copies: 12, ordered_at: "2026-11-03T08:00:00Z" },
        { group_id: 7, copies: 3, ordered_at: null },
      ],
    };
    const rows = bookRows(w, kk);
    expect(rows.map((r) => [r.group.id, r.title, r.place, r.signups, r.copies, r.orderedAt])).toEqual([
      [4, "ספר א", "הדשא", 0, 12, "2026-11-03T08:00:00Z"],
      [5, "ספר ב", "הספרייה", 2, null, null], // 2 signed up — and still no copies until someone writes them
      [7, "עוד לא נבחר ספר · מעביר/ה לדוגמה", "", 0, 3, null],
    ]);
    expect(rows[0].leaders).toBe("מדריך/ה לדוגמה (מהצוות), חניך/ה מעביר/ה (חניך/ה)"); // in their order
    expect(rows[0].leaderCount).toBe(2);
    expect(rows[2].leaders).toBe("מעביר/ה לדוגמה (מעין פרת)");
    const t = bookTable(rows, "הדגמה", () => "3.11.2026");
    expect(t.headers).toEqual(["ספר", "מחבר/ת", "מרחב", "מעבירים", "נרשמו", "עותקים להזמנה", "הוזמן"]);
    expect(t.widths).toHaveLength(t.headers.length);
    expect(t.rows[0].slice(0, 3)).toEqual(["ספר א", "מחבר/ת לדוגמה", "הדשא"]);
    expect(t.rows.map((r) => r.slice(4))).toEqual([
      ["0", "12", "הוזמן · 3.11.2026"],
      ["2", "", ""],
      ["0", "3", "טרם הוזמן"],
    ]);
  });
});

describe("the prints", () => {
  it("group «להדפיס מראש» before «באותו יום», by day — the current speaker's files and their pages, «אין קבצים» when none", () => {
    const { w, a, b, paidRide, ride, waiting } = week();
    w.sourceFiles.push(
      file(ride.id, b.id, { page_count: 3 }),
      file(ride.id, b.id, { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", page_count: null, display_name: "דף.docx" }),
      file(ride.id, a.id, { page_count: 9 }), // a previous speaker's: never printed
      file(paidRide.id, a.id, { page_count: 1 }),
    );
    const rows = printRows(w);
    expect(rows.map((r) => [r.lesson.id, r.when])).toEqual([
      [waiting.id, "before"],
      [ride.id, "before"],
      [paidRide.id, "same_day"],
    ]);
    expect(rows[0]).toMatchObject({ heading: "אלמוני/ת לדוגמה – שיעור ג", files: [], pages: 0 });
    expect(rows.map(pagesText)).toEqual(["אין קבצים", "3 עמודים · קובץ אחד בלי ספירת עמודים", "עמוד אחד"]);
    expect(rows[1].files.map((f) => f.display_name)).toEqual(["דף 1.pdf", "דף.docx"]);
    expect(printGroups(rows).map((g) => [g.when, g.days.map((d) => [d.day, d.rows.length])])).toEqual([
      ["before", [[0, 2]]],
      ["same_day", [[1, 1]]],
    ]);
    const t = printTable(rows, "הדגמה");
    // «אין קבצים» once: the files' column says it, the pages' cell stays empty (the print, the CSV and the xlsx alike)
    expect(t.rows[0]).toEqual(["להדפיס מראש", `ראשון ${LRM}08:30–09:45`, "אלמוני/ת לדוגמה – שיעור ג", "אין קבצים", ""]);
    expect(t.rows.every((r) => r.filter((c) => c === "אין קבצים").length <= 1)).toBe(true);
    expect(JSON.stringify(t)).not.toMatch(/עותקים/); // no copy count nobody entered
  });
});

describe("«הסעות וצוות» (v20) and «לוח ההסעות» (v25): the transports asked, by day and time — or by driver", () => {
  function setup() {
    const { w, ride, paidRide, waiting } = week();
    const five = { pickup_address: "כתובת לדוגמה", driver_name: "נהג/ת לדוגמה", driver_phone: "000-0000000", arranged: true };
    const details: LessonTransport[] = [
      // Monday 08:30's pickup at 06:10 — the night of Sunday on the staff's clock; arranged
      { lesson_id: paidRide.id, ...five, pickup_time: "06:10", pickup_min: 370, state: "arranged" },
      { lesson_id: ride.id, pickup_address: null, pickup_time: "15:00", pickup_min: 900, driver_name: null, driver_phone: null, arranged: false, state: "requested" },
      // requested (its payment waits — the transport does not): a driver's name the read still has is not shown
      { lesson_id: waiting.id, ...five, arranged: false, pickup_time: "07:00", pickup_min: 420, state: "requested" },
    ];
    const rota = {
      cohorts: [],
      staff: [
        { id: 1, edition_id: 1, day: 0 as const, start_min: 1350, end_min: 1830, member_id: null, name: "איש/אשת צוות לדוגמה", cohort_id: null, note: null },
        { id: 2, edition_id: 1, day: 1 as const, start_min: 390, end_min: 720, member_id: null, name: "שם לדוגמה", cohort_id: null, note: "הערה לדוגמה" },
      ],
    };
    return { w, ride, paidRide, waiting, details, rota };
  }

  it("the legs: every transport asked the read returned — the way there at the pickup as typed, a round trip's way back at the teaching's end", () => {
    const { w, ride, paidRide, waiting, details } = setup();
    expect(transportLegs(w, details)).toEqual([
      { lessonId: waiting.id, leg: "pickup", day: 0, min: 420, start: 510, speaker: "אלמוני/ת לדוגמה", state: "requested" },
      { lessonId: ride.id, leg: "pickup", day: 0, min: 900, start: 960, speaker: "פלוני לדוגמה", state: "requested" },
      { lessonId: paidRide.id, leg: "pickup", day: 1, min: 370, start: 510, speaker: "ד״ר פלונית לדוגמה", state: "arranged" },
      { lessonId: paidRide.id, leg: "return", day: 1, min: 585, start: 510, speaker: "ד״ר פלונית לדוגמה", state: "arranged" },
    ]);
    // nothing came back for a lesson (not the viewer's to see): no leg; no read at all: none
    expect(transportLegs(w, details.filter((d) => d.lesson_id !== ride.id)).map((l) => l.lessonId)).toEqual([waiting.id, paidRide.id, paidRide.id]);
    expect(transportLegs(w, null)).toEqual([]);
    // a pickup_min left behind by an older form gives way to the time typed; words are no time
    expect(transportLegs(w, [{ ...details[1], pickup_min: 600 }])[0].min).toBe(900);
    expect(transportLegs(w, [{ ...details[1], pickup_time: "אחרי השיעור" }])[0].min).toBeNull();
  });

  it("«הסעות וצוות»: the week by day and time on the staff's clock — a pickup before 06:30 among the night before's staff; no address or phone unless asked", () => {
    const { w, details, rota } = setup();
    const t = transportStaffTable({ week: w, details, rota, personal: false });
    expect(t.name).toBe("הסעות וצוות בדיקה");
    expect(t.headers).toEqual(["יום", "שעה", "מה", "מי", "פרטים", "נהג/ת", "מצב"]);
    expect(t.rows).toEqual([
      ["ראשון", `${LRM}07:00`, "הסעה הלוך", "אלמוני/ת לדוגמה", `לשיעור של ${LRM}08:30 · שיעור ג`, "", "התבקשה"],
      ["ראשון", `${LRM}15:00`, "הסעה הלוך", "פלוני לדוגמה", `לשיעור של ${LRM}16:00 · שיעור ב`, "", "התבקשה"],
      ["ראשון", `${LRM}22:30–06:30`, "צוות", "איש/אשת צוות לדוגמה", "", "", ""],
      ["ליל ראשון–שני", `${LRM}06:10`, "הסעה הלוך", "ד״ר פלונית לדוגמה", `לשיעור של ${LRM}08:30 (שני) · שיעור א`, "נהג/ת לדוגמה", "סודרה"],
      ["שני", `${LRM}06:30–12:00`, "צוות", "שם לדוגמה", "הערה לדוגמה", "", ""],
      ["שני", `${LRM}09:45`, "הסעה חזרה", "ד״ר פלונית לדוגמה", `מהשיעור של ${LRM}08:30 · שיעור א`, "נהג/ת לדוגמה", "סודרה"],
    ]);
    const csv = toCsv(t);
    expect(csv).not.toContain("כתובת");
    expect(csv).not.toContain("000-0000000");
  });

  it("«הסעות וצוות» with «כולל כתובות וטלפונים»: the pickup address on the way there, the driver's phone on both legs — once arranged", () => {
    const { w, details, rota } = setup();
    const t = transportStaffTable({ week: w, details, rota, personal: true });
    expect(t.headers).toEqual(["יום", "שעה", "מה", "מי", "פרטים", "נהג/ת", "כתובת איסוף", "טלפון הנהג/ת", "מצב"]);
    const legs = t.rows.filter((r) => r[3] === "ד״ר פלונית לדוגמה");
    expect(legs.map((r) => [r[6], r[7]])).toEqual([
      ["כתובת לדוגמה", `${LRM}000-0000000`],
      ["", `${LRM}000-0000000`],
    ]);
    expect(t.rows.find((r) => r[3] === "אלמוני/ת לדוגמה")!.slice(5, 8)).toEqual(["", "כתובת לדוגמה", ""]); // requested: the address, no driver
    for (const r of t.rows) expect(r).toHaveLength(t.headers.length);
  });

  it("«הסעות וצוות»: no read yet: the staff alone; no rota yet: the transports alone", () => {
    const { w, details, rota } = setup();
    expect(transportStaffTable({ week: w, details: null, rota, personal: false }).rows.map((r) => r[2])).toEqual(["צוות", "צוות"]);
    expect(transportStaffTable({ week: w, details, rota: null, personal: false }).rows.map((r) => r[2])).toEqual(["הסעה הלוך", "הסעה הלוך", "הסעה הלוך", "הסעה חזרה"]);
  });

  it("«לוח ההסעות» by day: every leg on the staff's clock with its state; the driver once arranged; the address and phone only when asked", () => {
    const { w, details } = setup();
    const t = transportScheduleByDay({ week: w, details, personal: false });
    expect(t.name).toBe("לוח ההסעות לפי יום בדיקה");
    expect(t.headers).toEqual(["יום", "שעה", "מה", "מרצה", "שיעור", "מצב", "נהג/ת"]);
    expect(t.rows).toEqual([
      ["ראשון", `${LRM}07:00`, "הסעה הלוך", "אלמוני/ת לדוגמה", `לשיעור של ${LRM}08:30 · שיעור ג`, "התבקשה", ""],
      ["ראשון", `${LRM}15:00`, "הסעה הלוך", "פלוני לדוגמה", `לשיעור של ${LRM}16:00 · שיעור ב`, "התבקשה", ""],
      ["ליל ראשון–שני", `${LRM}06:10`, "הסעה הלוך", "ד״ר פלונית לדוגמה", `לשיעור של ${LRM}08:30 (שני) · שיעור א`, "סודרה", "נהג/ת לדוגמה"],
      ["שני", `${LRM}09:45`, "הסעה חזרה", "ד״ר פלונית לדוגמה", `מהשיעור של ${LRM}08:30 · שיעור א`, "סודרה", "נהג/ת לדוגמה"],
    ]);
    expect(toCsv(t)).not.toMatch(/כתובת|000-0000000/);
    const full = transportScheduleByDay({ week: w, details, personal: true });
    expect(full.headers).toEqual(["יום", "שעה", "מה", "מרצה", "שיעור", "מצב", "נהג/ת", "כתובת איסוף", "טלפון הנהג/ת"]);
    expect(full.rows.map((r) => r.slice(7))).toEqual([
      ["כתובת לדוגמה", ""], // requested: no driver, no phone
      ["", ""],
      ["כתובת לדוגמה", `${LRM}000-0000000`],
      ["", `${LRM}000-0000000`], // the way back: no pickup address
    ]);
    for (const x of [t, full]) expect(x.widths).toHaveLength(x.headers.length);
    expect(transportScheduleByDay({ week: w, details: null, personal: true }).rows).toEqual([]);
  });

  it("«לוח ההסעות» by driver: each driver's legs together, by name then time; the requested ones last under «טרם סודרה»", () => {
    const { w, ride, details } = setup();
    ride.transport_arranged = true; // a second driver
    const two = details.map((d) => (d.lesson_id === ride.id ? { ...d, driver_name: "נהג/ת א לדוגמה", arranged: true, state: "arranged" as const } : d));
    const t = transportScheduleByDriver({ week: w, details: two, personal: false });
    expect(t.name).toBe("לוח ההסעות לפי נהג בדיקה");
    expect(t.headers).toEqual(["נהג/ת", "יום", "שעה", "מה", "מרצה", "שיעור"]);
    expect(t.rows.map((r) => r.slice(0, 4))).toEqual([
      ["נהג/ת א לדוגמה", "ראשון", `${LRM}15:00`, "הסעה הלוך"],
      ["נהג/ת לדוגמה", "ליל ראשון–שני", `${LRM}06:10`, "הסעה הלוך"],
      ["נהג/ת לדוגמה", "שני", `${LRM}09:45`, "הסעה חזרה"],
      [NOT_ARRANGED, "ראשון", `${LRM}07:00`, "הסעה הלוך"],
    ]);
    expect(NOT_ARRANGED).toBe("טרם סודרה");
    expect(toCsv(t)).not.toMatch(/כתובת|000-0000000/);
    const full = transportScheduleByDriver({ week: w, details: two, personal: true });
    expect(full.headers).toEqual(["נהג/ת", "יום", "שעה", "מה", "מרצה", "שיעור", "כתובת איסוף", "טלפון הנהג/ת"]);
    expect(full.rows.at(-1)!.slice(6)).toEqual(["כתובת לדוגמה", ""]);
    expect(full.widths).toHaveLength(full.headers.length);
  });
});
