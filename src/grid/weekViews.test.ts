// Logistics' three views on «השבוע» (weekViews.ts), on synthetic data: the address's view; the duties without the
// staff line; the staff per shift with their own hours (a whole day on every shift, one after Thursday's close kept in
// the shift it starts in); the transports per shift — the pickup on the staff's clock (before 06:30 the night before;
// Sunday's own morning), no pickup time at the lesson's start, a round trip's way back at the teaching's end, the
// states and the driver's name; the cells' words; the one link of each kind; and no key for an address or a phone
// anywhere in a cell, whatever the reads held.
import { describe, expect, it } from "vitest";
import type { LessonTransport } from "../data/commands";
import type { RotaData, RotaStaffShift } from "../data/rota";
import type { Day } from "../domain/time";
import { type Approach, LESSON_STAGE_DEFAULTS, type Lesson, type LessonSpeaker, type Speaker, type Week } from "../domain/types";
import {
  dutyCells, editHref, staffCells, staffShiftText, TRANSPORT_STATE_LABEL, transportCells, transportShiftText, transportsBoardDay, transportText, WEEK_VIEWS, weekViewParam,
} from "./weekViews";

const LRM = "‎";
const EDITION = { id: 1, label: "לדוגמה", kind: "real" as const, start_date: null, first_day_from: 510, last_day_until: 1140, status: "planning" as const, settings: {} };

const speaker = (id: number): Speaker => ({
  id, title: null, name: `מרצה לדוגמה ${id}`, disambiguator: null, gender: null, affiliation: null, bio_short: null, topics: [], contact_pref: null,
  vetted: "approved", vetted_by: 1, vetted_note: null, retired: false, name_key: `מרצה לדוגמה ${id}`, version: 1,
});

const lesson = (id: number, day: Day, start: number, extra: Partial<Lesson> = {}): Lesson => ({
  id, kind: "lesson", state: "closed", day, start_min: start, end_min: start + 90, room_id: 1, title: `שיעור לדוגמה ${id}`, category_id: null, audience: null,
  teach_min: null, parallel_reason: null, ...LESSON_STAGE_DEFAULTS, transport: "one_way", version: 1, updated_by: null, ...extra,
});

/** As get_transports_for returns a row — with the address and the driver's phone it holds for whom may read them. */
const transport = (lesson_id: number, extra: Partial<LessonTransport> = {}): LessonTransport => ({
  lesson_id, pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: "טלפון לדוגמה", arranged: false, state: "requested", pickup_min: null, ...extra,
});

type TransportWeek = Pick<Week, "lessons" | "lessonSpeakers" | "speakers" | "approaches" | "team" | "edition">;

function weekOf(lessons: Lesson[]): TransportWeek {
  // every lesson's lead is speaker <id>, handled by member 2
  const lessonSpeakers: LessonSpeaker[] = lessons.map((l) => ({ lesson_id: l.id, speaker_id: l.id, role: "lead" }));
  const approaches: Approach[] = lessons.map((l, i) => ({ id: i + 1, speaker_id: l.id, owner_member_id: 2, status: "positive", avail_note: null, offered_to: null, version: 1 }));
  return {
    lessons,
    lessonSpeakers,
    approaches,
    speakers: lessons.map((l) => speaker(l.id)),
    team: [{ id: 2, display_name: "חניך/ה לדוגמה", gender: null, role: "content" }],
    edition: EDITION,
  };
}

const shift = (id: number, day: Day, start: number, end: number, extra: Partial<RotaStaffShift> = {}): RotaStaffShift => ({
  id, edition_id: 1, day, start_min: start, end_min: end, member_id: null, name: `שם לדוגמה ${id}`, cohort_id: null, note: null, ...extra,
});

function rota(): RotaData {
  return {
    cohorts: [
      { id: 1, edition_id: 1, letter: "א", name: "מכינה לדוגמה א", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: "איש/אשת קשר לדוגמה", sort: 1 },
    ],
    cohortDuties: [{ cohort_id: 1, duty_id: 1 }],
    presence: [],
    groups: [{ id: 11, edition_id: 1, cohort_id: 1, number: 1, size: 8, head_name: "ראש/ת קבוצה לדוגמה" }],
    duties: [{ id: 1, edition_id: 1, name: "מטבח", description: null, need_morning: 1, need_afternoon: 1, need_night: 1, min_people: null, sort: 1 }],
    assignments: [{ id: 1, edition_id: 1, day: 0, shift: 0, duty_id: 1, group_id: 11, source: "suggested" }],
    staff: [
      // Sunday: the morning from the 08:30 opening, a whole day (every shift), the cohort's staff at night
      shift(1, 0, 510, 870),
      shift(2, 0, 390, 1830),
      shift(3, 0, 1350, 1830, { name: null, cohort_id: 1 }),
      // Monday: across the cut — on the morning and the afternoon, with its own hours in both
      shift(4, 1, 780, 960, { note: "הערה לדוגמה" }),
      // Thursday after the 19:00 close: overlaps no shift of the day — kept in the one it starts in (the afternoon)
      shift(5, 4, 1170, 1260),
    ],
    prep: [], meals: [], mealItems: [], shopRuns: [], shopExtras: [],
  };
}

describe("the view in the address", () => {
  it("«?view=» is one of the three kinds, anything else the lessons; the switcher's four in order", () => {
    expect(weekViewParam("duties")).toBe("duties");
    expect(weekViewParam("staff")).toBe("staff");
    expect(weekViewParam("transports")).toBe("transports");
    for (const v of [null, undefined, "", "lessons", "rota", "Duties", "transports "]) expect(weekViewParam(v)).toBe("lessons");
    expect(WEEK_VIEWS.map((v) => v.label)).toEqual(["שיעורים", "תורנויות חניכים", "משמרות צוות", "הסעות"]);
  });
});

describe("«תורנויות חניכים»", () => {
  it("the lens's duties and codes, the staff line left to «משמרות צוות»", () => {
    const cells = dutyCells(EDITION, rota());
    expect(cells[0][0].duties).toEqual([{ id: 1, name: "מטבח", groups: [{ id: 11, code: "א1", suggested: true }] }]);
    expect(cells.flat().every((c) => c.staff.length === 0)).toBe(true);
    expect(cells[4][2].range).toBeNull(); // Thursday's night: not part of the week
  });
});

describe("«משמרות צוות»: who is on in each shift, with their own hours", () => {
  const cells = staffCells(EDITION, rota());

  it("each shift's staff in their order (start, id), each with their own hours; a whole day on every shift", () => {
    expect(cells[0][0].staff).toEqual([
      { id: 2, who: "שם לדוגמה 2", start: 390, end: 1830 },
      { id: 1, who: "שם לדוגמה 1", start: 510, end: 870 },
    ]);
    expect(cells[0][1].staff.map((s) => s.id)).toEqual([2]);
    expect(cells[0][2].staff).toEqual([
      { id: 2, who: "שם לדוגמה 2", start: 390, end: 1830 },
      { id: 3, who: "צוות מכינה לדוגמה א", start: 1350, end: 1830 },
    ]);
  });

  it("a shift across the cut is on both, its hours whole; one after Thursday's close is in the shift it starts in; nobody: none", () => {
    expect(cells[1][0].staff).toEqual([{ id: 4, who: "שם לדוגמה 4", start: 780, end: 960 }]);
    expect(cells[1][1].staff).toEqual([{ id: 4, who: "שם לדוגמה 4", start: 780, end: 960 }]);
    expect(cells[1][2].staff).toEqual([]);
    expect(cells[4][1].staff.map((s) => s.id)).toEqual([5]);
    expect(cells[4][2]).toEqual({ day: 4, shift: 2, range: null, staff: [] });
    expect(cells[0][0].range).toEqual({ start: 510, end: 870 }); // Sunday from the opening
  });

  it("in words, the hours left to right", () => {
    expect(staffShiftText(cells[1][0])).toBe(`שם לדוגמה 4 ${LRM}13:00–16:00`);
    expect(staffShiftText(cells[1][2])).toBe("אין משמרות צוות");
  });
});

describe("«הסעות»: the transports per shift", () => {
  const sunday = lesson(1, 0, 510, { transport_arranged: true }); // pickup 07:15 — arranged
  const monday = lesson(2, 1, 510, { transport: "round_trip" }); // pickup 06:10 — before 06:30
  const sundayEarly = lesson(3, 0, 600); // pickup 06:00 on Sunday — no night before it in the week
  const unknown = lesson(4, 2, 870); // no pickup time
  const across = lesson(5, 3, 900); // pickup 14:00, the lesson at 15:00: the pickup's shift, the morning
  // v25: a rejected payment is the payment's — its transport stays on the board, asked
  const payRejected = lesson(7, 2, 600, { pay_amount: 500, approval: "rejected" });
  const none = [lesson(6, 2, 510, { transport: "none" }), lesson(8, 2, 690, { state: "draft" })];
  const week = weekOf([sunday, monday, sundayEarly, unknown, across, payRejected, ...none]);
  const details = [
    transport(1, { pickup_time: "07:15", pickup_min: 435, driver_name: "נהג/ת לדוגמה", arranged: true, state: "arranged" }),
    transport(2, { pickup_time: "06:10", pickup_min: 370, driver_name: "שם שנשאר לדוגמה" }), // a name left on a requested row: no driver
    transport(7, { pickup_time: "08:00", pickup_min: 480 }),
    transport(3, { pickup_time: "06:00", pickup_min: 360 }),
    transport(4, { pickup_time: "אחרי השיעור" }),
    transport(5, { pickup_time: "14:00", pickup_min: 840 }),
    ...none.map((l) => transport(l.id, { pickup_time: "08:00", pickup_min: 480 })),
  ];
  const cells = transportCells(week, details);
  const at = (day: Day, s: 0 | 1 | 2) => cells[day][s].transports.map((t) => `${t.lessonId}:${t.leg}`);

  it("the pickup in the shift its time falls in; a pickup before 06:15 (v32) in the night of the day before", () => {
    expect(at(0, 0)).toEqual(["3:pickup", "1:pickup"]); // in time order
    expect(cells[0][0].transports[1]).toMatchObject({ min: 435, at: 435, lessonDay: 0, state: "arranged", driver: "נהג/ת לדוגמה", text: `הסעה ${LRM}07:15 · מרצה לדוגמה 1` });
    // Monday's 06:10 is Sunday's night on the staff's clock
    expect(at(0, 2)).toEqual(["2:pickup"]);
    expect(cells[0][2].transports[0]).toMatchObject({ min: 370, at: 1810, lessonDay: 1, state: "requested", driver: null, text: `הסעה ${LRM}06:10 · מרצה לדוגמה 2` });
    // Sunday's 06:00 has no night before it in the week: Sunday's morning, at 06:15
    expect(cells[0][0].transports[0]).toMatchObject({ lessonId: 3, min: 360, at: 375, lessonDay: 0, text: `הסעה ${LRM}06:00 · מרצה לדוגמה 3` });
    // a 14:00 pickup for a 15:00 lesson: the morning (to 14:30), where its time is
    expect(at(3, 0)).toEqual(["5:pickup"]);
    expect(at(3, 1)).toEqual([]);
  });

  it("a round trip's way back at the teaching's end (start + 75), in that shift — no length, no invented time", () => {
    expect(at(1, 0)).toEqual(["2:return"]);
    expect(cells[1][0].transports[0]).toMatchObject({ leg: "return", min: 585, at: 585, state: "requested", text: `חזרה ${LRM}09:45 · מרצה לדוגמה 2` });
    // one way: no way back anywhere
    expect(cells.flat().flatMap((c) => c.transports).filter((t) => t.leg === "return").map((t) => t.lessonId)).toEqual([2]);
  });

  it("no pickup time: at the lesson's start, said TBD; only the board's lessons — closed and asked for, whatever the payment", () => {
    expect(at(2, 1)).toEqual(["4:pickup"]);
    expect(cells[2][1].transports[0]).toMatchObject({ min: null, at: 870, state: "requested", text: "הסעה TBD · מרצה לדוגמה 4" });
    expect(at(2, 0)).toEqual(["7:pickup"]); // its payment rejected: the transport stands
    expect(cells[2][0].transports[0]).toMatchObject({ state: "requested", driver: null });
    for (const id of [6, 8]) expect(cells.flat().some((c) => c.transports.some((t) => t.lessonId === id))).toBe(false);
  });

  it("the states in words, and a shift in words", () => {
    expect(TRANSPORT_STATE_LABEL).toEqual({ requested: "התבקשה", arranged: "סודרה" });
    expect(transportShiftText(cells[0][0])).toBe(`הסעה ${LRM}06:00 · מרצה לדוגמה 3 (התבקשה) · הסעה ${LRM}07:15 · מרצה לדוגמה 1 (סודרה)`);
    expect(transportShiftText(cells[4][0])).toBe("אין הסעות");
    expect(transportText({ leg: "pickup", min: 1470, speaker: "" })).toBe(`הסעה ${LRM}00:30 · TBD`);
  });

  it("a read that came back empty for a lesson still places it (the board's lane): TBD at its start, its state from the lesson", () => {
    const c = transportCells(weekOf([lesson(9, 1, 600, { transport_arranged: true })]), []);
    expect(c[1][0].transports).toEqual([
      { lessonId: 9, leg: "pickup", min: null, at: 600, lessonDay: 1, start: 600, speaker: "מרצה לדוגמה 9", title: "שיעור לדוגמה 9", state: "arranged", driver: null, text: "הסעה TBD · מרצה לדוגמה 9" },
    ]);
  });
});

describe("the one link of each kind", () => {
  it("the duties' board, the staff's shifts, the transport board on the lessons' own day", () => {
    expect(editHref("duties", { day: 3 })).toBe("/logistics/rota/board");
    expect(editHref("staff", { day: 3 })).toBe("/logistics/staff");
    expect(editHref("transports", { day: 2, transports: [] })).toBe("/logistics/speakers/transports?day=2");
    // Sunday's night holding Monday's early pickup alone: the board lists it under Monday
    const leg = (lessonDay: Day) => ({ lessonDay });
    expect(editHref("transports", { day: 0, transports: [leg(1)] })).toBe("/logistics/speakers/transports?day=1");
    expect(transportsBoardDay({ day: 0, transports: [leg(0), leg(1)] })).toBe(0); // two days' legs: the cell's day
  });
});

describe("no address and no phone in any cell", () => {
  /** Every key of a value, deep. */
  const keys = (v: unknown, out = new Set<string>()): Set<string> => {
    if (Array.isArray(v)) for (const x of v) keys(x, out);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        out.add(k);
        keys(x, out);
      }
    }
    return out;
  };

  it("the three kinds' cells have no field for one, and none of the reads' addresses or phones reaches them", () => {
    const l = lesson(1, 0, 510, { transport: "round_trip", transport_arranged: true });
    const week = weekOf([l]);
    const all = [
      dutyCells(EDITION, rota()),
      staffCells(EDITION, rota()),
      transportCells(week, [transport(1, { pickup_time: "07:15", pickup_min: 435, driver_name: "נהג/ת לדוגמה", arranged: true })]),
    ];
    const found = [...keys(all)];
    expect(found).toEqual(expect.arrayContaining(["duties", "groups", "staff", "who", "transports", "driver", "text", "state"]));
    expect(found.filter((k) => /address|phone|contact|note|head/i.test(k))).toEqual([]);
    const text = JSON.stringify(all);
    for (const s of ["כתובת לדוגמה", "טלפון לדוגמה", "איש/אשת קשר לדוגמה", "ראש/ת קבוצה לדוגמה", "הערה לדוגמה"]) expect(text).not.toContain(s);
    expect(text).toContain("נהג/ת לדוגמה"); // the driver's name may show
  });
});
