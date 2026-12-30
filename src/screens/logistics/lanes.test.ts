// The transport board's lane model (the reset, phase 3): which lessons get a lane, the outbound leg (a bar, clamped at
// 06:30; a marker when the pickup is unknown; the time typed over a stale pickup_min), the return marker of a round trip
// at the teaching's end with no length,
// the two states (v25: «התבקשה», «סודרה» — the lesson's), the order by pickup time, the staff shifts of the day (a member, a typed name, a cohort's staff), and a day with nothing; and
// (v20) who could drive: the staff on shift during the trip — a pickup before 06:30 against the night before — and the
// cohorts that can drive and are on campus in the pickup's shift, with what a pick writes; (v25) the arrangement form's patch.
import { describe, expect, it } from "vitest";
import type { LessonTransport } from "../../data/commands";
import type { RotaCohort, RotaStaffShift } from "../../data/rota";
import type { Day } from "../../domain/time";
import { type Approach, LESSON_STAGE_DEFAULTS, type Lesson, type LessonSpeaker, type Speaker, type Week } from "../../domain/types";
import {
  AXIS, AXIS_TICKS, axisPercent, boardCounts, boardDayParam, boardPickupMin, cohortDriverText, defaultBoardDay, driveCohorts, arrangePatch, driverSuggestions, lanesPerDay, onBoard,
  outboundOf, pickupText, teachEndOf, transportLanes, tripPieces,
} from "./lanes";

const speaker = (id: number, title: string | null = null): Speaker => ({
  id, title, name: `מרצה לדוגמה ${id}`, disambiguator: null, gender: null, affiliation: null, bio_short: null, topics: [], contact_pref: null,
  vetted: "approved", vetted_by: 1, vetted_note: null, retired: false, name_key: `מרצה לדוגמה ${id}`, version: 1,
});

const lesson = (id: number, extra: Partial<Lesson> = {}): Lesson => ({
  id, kind: "lesson", state: "closed", day: 0, start_min: 510, end_min: 600, room_id: 1, title: `שיעור לדוגמה ${id}`, category_id: null, audience: null,
  teach_min: null, parallel_reason: null, ...LESSON_STAGE_DEFAULTS, transport: "one_way", version: 1, updated_by: null, ...extra,
});

const transport = (lesson_id: number, extra: Partial<LessonTransport> = {}): LessonTransport => ({
  lesson_id, pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: null, arranged: false, state: "requested", pickup_min: null, ...extra,
});

const shift = (id: number, day: Day, start: number, end: number, extra: Partial<RotaStaffShift> = {}): RotaStaffShift => ({
  id, edition_id: 1, day, start_min: start, end_min: end, member_id: null, name: null, cohort_id: null, note: null, ...extra,
});

type BoardWeek = Pick<Week, "lessons" | "lessonSpeakers" | "speakers" | "approaches" | "team" | "edition">;

function weekOf(lessons: Lesson[], links: [number, number, number | null][] = []): BoardWeek {
  // links: [lesson, lead speaker, its approach's owner]
  const lessonSpeakers: LessonSpeaker[] = links.map(([lesson_id, speaker_id]) => ({ lesson_id, speaker_id, role: "lead" }));
  const approaches: Approach[] = links.map(([, speaker_id, owner], i) => ({ id: i + 1, speaker_id, owner_member_id: owner, status: "positive", avail_note: null, offered_to: null, version: 1 }));
  return {
    lessons,
    lessonSpeakers,
    approaches,
    speakers: links.map(([, s]) => speaker(s, s === 1 ? "ד״ר" : null)),
    team: [
      { id: 1, display_name: "מדריך/ה לדוגמה", gender: null, role: "admin" },
      { id: 2, display_name: "חניך/ה לדוגמה", gender: null, role: "content" },
      { id: 5, display_name: "לוגיסטיקה לדוגמה", gender: null, role: "logistics" },
    ],
    edition: { id: 1, label: "לדוגמה", kind: "real", start_date: null, first_day_from: 510, last_day_until: 1140, status: "planning", settings: {} },
  };
}

describe("which lessons get a lane", () => {
  it("closed lessons that asked for a transport, whatever their payment (v25) — by start, then id, of that day only, when no pickup time is known", () => {
    const w = weekOf([
      lesson(1, { start_min: 870, end_min: 960 }),
      lesson(2, { start_min: 510, pay_amount: 300, approval: "pending" }),
      lesson(3, { start_min: 510 }),
      lesson(4, { state: "draft" }),
      lesson(5, { kind: "memorial", start_min: 780, end_min: 795 }),
      lesson(6, { transport: "none", pay_amount: 300, approval: "approved" }),
      lesson(7, { start_min: 690, end_min: 780, pay_amount: 300, approval: "rejected" }), // the payment's refusal: the transport stands
      lesson(8, { transport: "none" }),
      lesson(9, { day: 1 }),
    ]);
    expect(transportLanes(w, null, null, 0).transports.map((t) => t.lesson.id)).toEqual([2, 3, 7, 1]);
    expect(transportLanes(w, null, null, 1).transports.map((t) => t.lesson.id)).toEqual([9]);
    expect(w.lessons.filter(onBoard).map((l) => l.id)).toEqual([1, 2, 3, 7, 9]);
    expect(lanesPerDay(w)).toEqual({ 0: 4, 1: 1, 2: 0, 3: 0, 4: 0 });
  });

  it("v25: by pickup time — the lesson's start standing in for one not known; then by start, then id", () => {
    const w = weekOf([
      lesson(1, { start_min: 510 }), // pickup 07:50
      lesson(2, { start_min: 600, end_min: 690 }), // pickup 06:10 — earliest
      lesson(3, { start_min: 690, end_min: 780 }), // no pickup: at its start
      lesson(4, { start_min: 480, end_min: 510 }), // pickup 07:50 too — the earlier start first
    ]);
    const read = [transport(1, { pickup_time: "07:50", pickup_min: 470 }), transport(2, { pickup_time: "06:10", pickup_min: 370 }), transport(4, { pickup_time: "07:50", pickup_min: 470 })];
    expect(transportLanes(w, read, null, 0).transports.map((t) => t.lesson.id)).toEqual([2, 4, 1, 3]);
  });

  it("a day with nothing: no lanes, no shifts — with or without a read and a rota", () => {
    const w = weekOf([lesson(1)]);
    expect(transportLanes(w, null, null, 4)).toEqual({ day: 4, transports: [], shifts: [], drivers: [] });
    expect(transportLanes(w, [transport(1)], { staff: [shift(1, 0, 510, 870)], cohorts: [], presence: [] }, 4)).toEqual({ day: 4, transports: [], shifts: [], drivers: [] });
    expect(transportLanes(weekOf([]), [], { staff: [], cohorts: [], presence: [] }, 0)).toEqual({ day: 0, transports: [], shifts: [], drivers: [] });
  });

  it("names the speakers (lead first), the title (TBD when none)", () => {
    const w = weekOf([lesson(1), lesson(2, { start_min: 600, end_min: 690, title: null })], [
      [1, 1, 2],
      [2, 3, null],
    ]);
    const [a, b] = transportLanes(w, null, null, 0).transports;
    expect(a).toMatchObject({ speaker: "ד״ר מרצה לדוגמה 1", title: "שיעור לדוגמה 1" });
    expect(b).toMatchObject({ speaker: "מרצה לדוגמה 3", title: "TBD" });
    // a lesson whose speaker is not in the Week: no name
    expect(transportLanes(weekOf([lesson(3)]), null, null, 0).transports[0]).toMatchObject({ speaker: "" });
  });
});

describe("the outbound leg", () => {
  it("no pickup_min (or no read at all): a bar-less marker at the lesson's start, «שעת איסוף לא ידועה»", () => {
    const w = weekOf([lesson(1, { start_min: 600, end_min: 690 })]);
    expect(transportLanes(w, null, null, 0).transports[0]).toMatchObject({ details: null, outbound: { kind: "marker", at: 600, known: false } });
    const [t] = transportLanes(w, [transport(1, { pickup_time: "אחרי השיעור" })], null, 0).transports;
    expect(t.outbound).toEqual({ kind: "marker", at: 600, known: false });
    expect(t.details).toMatchObject({ lesson_id: 1, pickup_time: "אחרי השיעור" });
  });

  it("a pickup before the start: a bar from it to the start; before 06:15 (v32), from the axis' edge and `clamped`", () => {
    expect(outboundOf(510, 435)).toEqual({ kind: "bar", from: 435, to: 510, clamped: false });
    expect(outboundOf(510, 390)).toEqual({ kind: "bar", from: 390, to: 510, clamped: false }); // 06:30: on the axis
    expect(outboundOf(510, 375)).toEqual({ kind: "bar", from: 375, to: 510, clamped: false }); // exactly 06:15: on the axis
    expect(outboundOf(510, 370)).toEqual({ kind: "bar", from: 375, to: 510, clamped: true }); // 06:10
    expect(outboundOf(510, 0)).toEqual({ kind: "bar", from: AXIS.start, to: 510, clamped: true }); // midnight before the day
    expect(outboundOf(1470, 1420)).toEqual({ kind: "bar", from: 1420, to: 1470, clamped: false }); // 23:40 before a 00:30 lesson
    const w = weekOf([lesson(1, { transport: "round_trip" })]);
    expect(transportLanes(w, [transport(1, { pickup_time: "06:10", pickup_min: 370 })], null, 0).transports[0].outbound).toEqual({ kind: "bar", from: 375, to: 510, clamped: true });
  });

  it("a pickup at or after the start (typed so): a marker at the pickup, never a bar backwards", () => {
    expect(outboundOf(510, 510)).toEqual({ kind: "marker", at: 510, known: true });
    expect(outboundOf(510, 540)).toEqual({ kind: "marker", at: 540, known: true });
    expect(outboundOf(510, undefined)).toEqual({ kind: "marker", at: 510, known: false });
  });

  it("what the list says of it: the minute (and «before 06:30»), the words typed, or nothing known", () => {
    const at510 = lesson(1);
    const night = lesson(1, { start_min: 1470, end_min: 1560 });
    expect(pickupText({ lesson: at510, details: transport(1, { pickup_min: 435, pickup_time: "07:15" }) })).toEqual({ time: "07:15", early: false, words: null });
    expect(pickupText({ lesson: at510, details: transport(1, { pickup_min: 370, pickup_time: "06:10" }) })).toEqual({ time: "06:10", early: true, words: null });
    expect(pickupText({ lesson: night, details: transport(1, { pickup_min: 1450, pickup_time: "00:10" }) })).toEqual({ time: "00:10", early: false, words: null });
    expect(pickupText({ lesson: at510, details: transport(1, { pickup_time: " אחרי השיעור " }) })).toEqual({ time: null, early: false, words: "אחרי השיעור" });
    expect(pickupText({ lesson: at510, details: transport(1, { pickup_time: "  " }) })).toEqual({ time: null, early: false, words: null });
    expect(pickupText({ lesson: at510, details: null })).toEqual({ time: null, early: false, words: null });
  });

  // the old screens' «עריכת פרטי ההסעה» (set_transport_details — the grid's panel until the reset's phase 5) rewrote
  // pickup_time and never pickup_min; its rows remain — the board says and draws what every other reader shows, never the
  // minute left behind
  it("a pickup_min that is not the time typed (changed since by the old form) gives way to the time; words or a cleared time leave nothing", () => {
    const wed = lesson(1, { start_min: 600, end_min: 690 });
    // (a) «08:45» / 525, then 07:30 typed in the old form: 07:30 in the list and the bar from it
    const moved = transport(1, { pickup_time: "07:30", pickup_min: 525 });
    expect(boardPickupMin(600, moved)).toBe(450);
    expect(pickupText({ lesson: wed, details: moved })).toEqual({ time: "07:30", early: false, words: null });
    expect(transportLanes(weekOf([wed]), [moved], null, 0).transports[0].outbound).toEqual({ kind: "bar", from: 450, to: 600, clamped: false });
    // words typed there: said as typed, no bar; a cleared time: nothing known
    const words = transport(1, { pickup_time: "אחרי השיעור", pickup_min: 525 });
    expect(pickupText({ lesson: wed, details: words })).toEqual({ time: null, early: false, words: "אחרי השיעור" });
    expect(transportLanes(weekOf([wed]), [words], null, 0).transports[0].outbound).toEqual({ kind: "marker", at: 600, known: false });
    const cleared = transport(1, { pickup_time: null, pickup_min: 525 });
    expect(pickupText({ lesson: wed, details: cleared })).toEqual({ time: null, early: false, words: null });
    expect(transportLanes(weekOf([wed]), [cleared], null, 0).transports[0].outbound).toEqual({ kind: "marker", at: 600, known: false });
    // (b) a round trip, «06:10» / 370 (clamped), then 07:00: no longer early, no longer clamped
    const mon = lesson(1, { transport: "round_trip" });
    const later = transport(1, { pickup_time: "07:00", pickup_min: 370 });
    expect(pickupText({ lesson: mon, details: later })).toEqual({ time: "07:00", early: false, words: null });
    expect(transportLanes(weekOf([mon]), [later], null, 0).transports[0].outbound).toEqual({ kind: "bar", from: 420, to: 510, clamped: false });
    // the same minute of the clock: pickup_min kept — it holds the request's choice of the night after the day
    expect(boardPickupMin(510, transport(1, { pickup_time: "00:10", pickup_min: 1450 }))).toBe(1450);
    expect(boardPickupMin(1470, transport(1, { pickup_time: "23:40", pickup_min: 1420 }))).toBe(1420);
    // a time typed by the old form on a row that never had a minute: its own minute on the lesson's day
    expect(boardPickupMin(510, transport(1, { pickup_time: "7:05" }))).toBe(425);
    expect(boardPickupMin(510, null)).toBeNull();
  });
});

describe("the return of a round trip", () => {
  it("a marker at the END OF THE TEACHING with no length (the data has no return time); a one-way transport has none", () => {
    const w = weekOf([lesson(1, { transport: "round_trip", start_min: 870, end_min: 960 }), lesson(2, { transport: "one_way", start_min: 1200, end_min: 1290 })]);
    const [round, one] = transportLanes(w, null, null, 0).transports;
    // a 90-minute row teaches 75 (the default): back from 15:45, as the card's «14:30–15:45» says — not the row's 16:00
    expect(round).toMatchObject({ roundTrip: true, teachEnd: 945, returnAt: 945 });
    expect(one).toMatchObject({ roundTrip: false, teachEnd: 1275, returnAt: null });
    // the lane carries a minute, never a span: nothing says when the return ends
    expect(Object.keys(round)).not.toContain("returnEnd");
  });

  it("the teaching's end is app.teach_end — what the speaker's message and the escort's page say: the lesson's own time, else the edition's, within the row", () => {
    const round = (extra: Partial<Lesson>) => lesson(1, { transport: "round_trip", start_min: 510, end_min: 600, ...extra });
    const at = (l: Lesson, lesson_minutes?: number) => {
      const w = weekOf([l]);
      if (lesson_minutes != null) w.edition = { ...w.edition, settings: { lesson_minutes } };
      return transportLanes(w, null, null, 0).transports[0];
    };
    expect(at(round({}))).toMatchObject({ teachEnd: 585, returnAt: 585 }); // 08:30 + 75 = 09:45
    expect(at(round({}), 60)).toMatchObject({ teachEnd: 570, returnAt: 570 }); // the edition teaches 60
    expect(at(round({}), 120)).toMatchObject({ teachEnd: 600, returnAt: 600 }); // never past the row
    expect(at(round({ teach_min: 45 }), 60)).toMatchObject({ teachEnd: 555, returnAt: 555 }); // the lesson's own
    expect(teachEndOf({ start_min: 1470, end_min: 1560, teach_min: null })).toBe(1545); // a night lesson: 00:30 → 01:45
  });
});

describe("the states", () => {
  it("v25: «התבקשה» or «סודרה» — the lesson's own (the Week), whatever the read says or whether it came at all", () => {
    const w = weekOf([
      lesson(1, { pay_amount: 300, approval: "pending" }),
      lesson(2, { start_min: 600, end_min: 690, transport_arranged: true }),
      lesson(3, { start_min: 690, end_min: 780 }),
      lesson(4, { start_min: 870, end_min: 960, transport_arranged: true }),
    ]);
    const read = [transport(1, { arranged: true, state: "arranged" }), transport(2, { arranged: true, state: "arranged", driver_name: "נהג/ת לדוגמה" }), transport(3)];
    expect(transportLanes(w, read, null, 0).transports.map((t) => [t.lesson.id, t.state])).toEqual([
      [1, "requested"], // a read that says otherwise: the lesson decides
      [2, "arranged"],
      [3, "requested"],
      [4, "arranged"], // not in the read: still arranged, no details
    ]);
    expect(transportLanes(w, null, null, 0).transports.map((t) => t.state)).toEqual(["requested", "arranged", "requested", "arranged"]);
  });

  it("the counts, the whole week, from the Week alone: requested · arranged", () => {
    const w = weekOf([
      lesson(1, { pay_amount: 300, approval: "pending" }),
      lesson(2, { day: 1, transport_arranged: true }),
      lesson(3, { day: 2 }),
      lesson(4, { day: 3, transport_arranged: true }),
      lesson(5, { pay_amount: 300, approval: "rejected" }),
      lesson(6, { transport: "none" }),
      lesson(7, { state: "draft" }),
    ]);
    expect(boardCounts(w)).toEqual({ requested: 3, arranged: 2 });
    expect(boardCounts(weekOf([]))).toEqual({ requested: 0, arranged: 0 });
  });
});

describe("the staff shifts of the day", () => {
  const cohorts: RotaCohort[] = [{ id: 7, edition_id: 1, letter: "נ", name: "מכינה לדוגמה נ", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 1 }];
  const staff = [
    shift(1, 0, 870, 1350, { name: "איש/אשת צוות לדוגמה", note: "הקפצת מרצה (לדוגמה)" }),
    shift(2, 0, 510, 870, { member_id: 5, name: "שם שנשמר לדוגמה" }),
    shift(3, 0, 510, 600, { cohort_id: 7 }),
    shift(4, 0, 1350, 1830, { cohort_id: 99 }),
    shift(5, 1, 390, 720, { name: "איש/אשת צוות לדוגמה ב׳" }),
    shift(6, 0, 600, 700, { member_id: 42, name: "חבר/ת צוות שעזב/ה" }),
  ];

  it("by start then id; a team member by the team's name, a typed name as typed, a cohort's whole staff (v20: no lead)", () => {
    const shifts = transportLanes(weekOf([]), null, { staff, cohorts, presence: [] }, 0).shifts;
    expect(shifts.map((s) => [s.shift.id, s.who])).toEqual([
      [2, "לוגיסטיקה לדוגמה"],
      [3, "צוות מכינה לדוגמה נ"],
      [6, "חבר/ת צוות שעזב/ה"], // not in the team any more: the name it was saved with
      [1, "איש/אשת צוות לדוגמה"],
      [4, "TBD"], // a cohort that is gone
    ]);
    expect(shifts.every((s) => !("lead" in s))).toBe(true);
    expect(shifts.find((s) => s.shift.id === 1)!.shift.note).toBe("הקפצת מרצה (לדוגמה)");
    expect(transportLanes(weekOf([]), null, { staff, cohorts, presence: [] }, 1).shifts.map((s) => s.who)).toEqual(["איש/אשת צוות לדוגמה ב׳"]);
  });

  it("no rota yet (loading, or the read failed): no shift lanes, no cohorts that drive, the transports still drawn", () => {
    const d = transportLanes(weekOf([lesson(1)]), null, null, 0);
    expect(d.shifts).toEqual([]);
    expect(d.drivers).toEqual([]);
    expect(d.transports).toHaveLength(1);
  });
});

describe("the cohorts whose staff can drive (v19), beside the shifts", () => {
  const cohort = (id: number, letter: string, sort: number, extra: Partial<RotaCohort> = {}): RotaCohort => ({
    id, edition_id: 1, letter, name: `מכינה לדוגמה ${letter}`, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort, ...extra,
  });
  const cohorts = [
    cohort(1, "א", 1, { can_drive: true }),
    cohort(2, "ב", 2, { can_drive: true }), // whatever duties it helps in: it drives
    cohort(3, "ג", 3), // can_drive absent = no
    cohort(4, "ד", 2, { can_drive: true }),
    cohort(5, "ה", 5, { can_drive: false }),
  ];
  const presence = [
    { cohort_id: 4, day: 0 as Day, shift: 2 as const },
    { cohort_id: 2, day: 0 as Day, shift: 0 as const },
    { cohort_id: 2, day: 0 as Day, shift: 1 as const },
    { cohort_id: 3, day: 0 as Day, shift: 0 as const },
    { cohort_id: 1, day: 1 as Day, shift: 0 as const },
  ];

  it("only those marked «הצוות שלה יכול להסיע»; on campus that day (any shift) first, then by sort, letter and id", () => {
    const d = transportLanes(weekOf([]), null, { staff: [], cohorts, presence }, 0).drivers;
    expect(d.map((x) => [x.cohort.letter, x.present])).toEqual([
      ["ב", true],
      ["ד", true],
      ["א", false],
    ]);
    expect(driveCohorts({ cohorts, presence }, 1).map((x) => [x.cohort.letter, x.present])).toEqual([
      ["א", true],
      ["ב", false],
      ["ד", false],
    ]);
    // no presence marked anywhere: none is on campus, never assumed
    expect(driveCohorts({ cohorts, presence: [] }, 0).map((x) => [x.cohort.id, x.present])).toEqual([
      [1, false],
      [2, false],
      [4, false],
    ]);
  });

  it("names only: the cohort as loaded (load_rota has no phone), nothing when none can drive", () => {
    const [first] = driveCohorts({ cohorts, presence }, 0);
    expect(Object.keys(first).sort()).toEqual(["cohort", "present"]);
    expect(first.cohort.name).toBe("מכינה לדוגמה ב");
    expect(driveCohorts({ cohorts: [cohort(9, "ט", 1)], presence: [] }, 0)).toEqual([]);
    expect(driveCohorts(null, 0)).toEqual([]);
  });
});

describe("the axis", () => {
  it("06:15 → 06:30 the next morning (v32), a minute's place 0–100, clamped to its edges", () => {
    expect(AXIS).toEqual({ start: 375, end: 1830 });
    expect(axisPercent(375)).toBe(0);
    expect(axisPercent(1830)).toBe(100);
    expect(axisPercent(1102.5)).toBe(50);
    expect(axisPercent(370)).toBe(0);
    expect(axisPercent(2000)).toBe(100);
  });

  it("ticks every two hours on the hour, inside the axis", () => {
    expect(AXIS_TICKS[0]).toBe(480);
    expect(AXIS_TICKS.at(-1)).toBe(1800);
    expect(AXIS_TICKS.every((m, i) => i === 0 || m - AXIS_TICKS[i - 1] === 120)).toBe(true);
    expect(AXIS_TICKS.every((m) => m > AXIS.start && m < AXIS.end)).toBe(true);
  });
});

describe("the day the board opens on", () => {
  it("`?day=` 0–4, else nothing", () => {
    expect(["0", "4", "2"].map(boardDayParam)).toEqual([0, 4, 2]);
    expect(["5", "-1", "1.5", "", "x", null, undefined, " 1"].map(boardDayParam)).toEqual([null, null, null, null, null, null, null, null]);
  });

  it("today's column while the week is on; else the first day with a transport; else Sunday", () => {
    const w = weekOf([lesson(1, { day: 2 }), lesson(2, { day: 3, transport_arranged: true })]);
    expect(defaultBoardDay(w, "2027-02-14T08:00:00Z")).toBe(2); // no date: the first day with a lane
    expect(defaultBoardDay(weekOf([]), "2027-02-14T08:00:00Z")).toBe(0);
    const dated = { ...w, edition: { ...w.edition, start_date: "2027-02-14" } };
    expect(defaultBoardDay(dated, "2027-02-15T09:00:00Z")).toBe(1); // Monday, Israel time
    expect(defaultBoardDay(dated, "2027-02-16T02:00:00Z")).toBe(1); // 04:00 Tuesday in Israel: still Monday's night
    expect(defaultBoardDay(dated, "2027-03-01T09:00:00Z")).toBe(2); // after the week
  });
});

describe("v25: the arrangement form's patch («סידור ההסעה»)", () => {
  const requested = { driver_name: null, driver_phone: null, pickup_time: "07:15", pickup_min: 435, arranged: false };
  const arranged = { driver_name: "נהג/ת לדוגמה", driver_phone: null, pickup_time: "07:15", pickup_min: 435, arranged: true };

  it("a driver's name and a time are needed — the form says which is missing, nothing is sent", () => {
    expect(arrangePatch(requested, { name: "  ", phone: "", time: "07:15" }, 510)).toEqual({ patch: {}, missing: "name" });
    expect(arrangePatch(requested, { name: "נהג/ת לדוגמה", phone: "", time: "" }, 510)).toEqual({ patch: {}, missing: "time" });
    expect(arrangePatch(requested, { name: "נהג/ת לדוגמה", phone: "", time: "25:00" }, 510)).toEqual({ patch: {}, missing: "time" });
  });

  it("arranging a requested row: arranged, the name, the time and its minute always — the phone only when typed", () => {
    expect(arrangePatch(requested, { name: " נהג/ת לדוגמה ", phone: "  ", time: "07:15" }, 510)).toEqual({
      patch: { driver_name: "נהג/ת לדוגמה", pickup_time: "07:15", pickup_min: 435, arranged: true },
      missing: null,
    });
    expect(arrangePatch({ ...requested, pickup_time: null, pickup_min: null }, { name: "נהג/ת לדוגמה", phone: "555 0100 25", time: "00:10" }, 1470).patch).toEqual({
      driver_name: "נהג/ת לדוגמה", driver_phone: "555 0100 25", pickup_time: "00:10", pickup_min: 1450, arranged: true,
    });
  });

  it("an arranged row edited: only what differs — nothing changed, nothing sent", () => {
    expect(arrangePatch(arranged, { name: "נהג/ת לדוגמה", phone: "", time: "07:15" }, 510)).toEqual({ patch: {}, missing: null });
    expect(arrangePatch(arranged, { name: "נהג/ת ב׳ לדוגמה", phone: "", time: "07:15" }, 510).patch).toEqual({ driver_name: "נהג/ת ב׳ לדוגמה" });
    expect(arrangePatch(arranged, { name: "נהג/ת לדוגמה", phone: "", time: "07:30" }, 510).patch).toEqual({ pickup_time: "07:30", pickup_min: 450 });
    expect(arrangePatch({ ...arranged, driver_phone: "555 0100 25" }, { name: "נהג/ת לדוגמה", phone: "", time: "07:15" }, 510).patch).toEqual({ driver_phone: null });
    // a time typed as the same clock but a minute left behind by an older screen: written whole
    expect(arrangePatch({ ...arranged, pickup_min: 525 }, { name: "נהג/ת לדוגמה", phone: "", time: "07:15" }, 510).patch).toEqual({ pickup_time: "07:15", pickup_min: 435 });
  });
});

describe("the review (L3): the arrangement form fixes the address and the kind — only what changed", () => {
  const arranged = { driver_name: "נהג/ת לדוגמה", driver_phone: null, pickup_time: "07:15", pickup_min: 435, arranged: true, pickup_address: "כתובת לדוגמה", transport: "round_trip" as const };
  const same = { name: "נהג/ת לדוגמה", phone: "", time: "07:15", address: "כתובת לדוגמה", kind: "round_trip" as const };

  it("nothing changed: nothing; the address trimmed or emptied, the kind changed: those keys alone", () => {
    expect(arrangePatch(arranged, same, 510)).toEqual({ patch: {}, missing: null });
    expect(arrangePatch(arranged, { ...same, address: " כתובת מתוקנת לדוגמה " }, 510).patch).toEqual({ pickup_address: "כתובת מתוקנת לדוגמה" });
    expect(arrangePatch(arranged, { ...same, address: "  " }, 510).patch).toEqual({ pickup_address: null });
    expect(arrangePatch(arranged, { ...same, kind: "one_way" }, 510).patch).toEqual({ transport: "one_way" });
  });

  it("a form that does not offer them sends neither", () => {
    const { pickup_address: _a, transport: _t, ...bare } = arranged;
    expect(arrangePatch(bare, { name: "נהג/ת לדוגמה", phone: "", time: "07:15", address: "x", kind: "one_way" }, 510).patch).toEqual({});
    expect(arrangePatch(bare, { name: "נהג/ת לדוגמה", phone: "", time: "07:15" }, 510).patch).toEqual({});
  });
});

describe("v20: who could drive a transport", () => {
  const cohort = (id: number, letter: string, extra: Partial<RotaCohort> = {}): RotaCohort => ({
    id, edition_id: 1, letter, name: `מכינה לדוגמה ${letter}`, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: id, ...extra,
  });
  const cohorts = [
    cohort(1, "א", { can_drive: true, contact_name: "איש/אשת קשר לדוגמה א" }),
    cohort(2, "ב", { can_drive: true }),
    cohort(3, "ג"), // cannot drive
    cohort(4, "ד", { can_drive: true }),
  ];
  const staff = [
    shift(1, 0, 1350, 1830, { name: "לילה לדוגמה" }), // Sunday's night, to 06:30 Monday
    shift(2, 1, 390, 720, { name: "בוקר לדוגמה" }),
    shift(3, 1, 720, 870, { name: "צהריים לדוגמה" }),
    shift(4, 1, 510, 600, { member_id: 5, name: "שם שנשמר לדוגמה" }),
    shift(5, 1, 600, 870, { member_id: 5, name: "שם שנשמר לדוגמה" }), // the same person again: once
    shift(6, 1, 390, 870, { cohort_id: 3 }),
  ];
  const presence = [
    { cohort_id: 1, day: 0 as Day, shift: 2 as const }, // Sunday night
    { cohort_id: 2, day: 1 as Day, shift: 0 as const }, // Monday morning
    { cohort_id: 3, day: 1 as Day, shift: 0 as const }, // on campus, but cannot drive
    { cohort_id: 4, day: 1 as Day, shift: 1 as const }, // Monday afternoon only
  ];
  const rota = { staff, cohorts, presence };
  const w = weekOf([]);
  const names = (x: ReturnType<typeof driverSuggestions>) => x.staff.map((s) => s.who);

  it("the trip on the staff's clock: the lesson's day from the pickup to the start; before 06:15 (v32) from the night before; at or after the start the minute alone", () => {
    expect(tripPieces(1, 450, 510)).toEqual([{ day: 1, from: 450, to: 510 }]);
    expect(tripPieces(1, 370, 510)).toEqual([
      { day: 0, from: 1810, to: 1830 },
      { day: 1, from: 375, to: 510 },
    ]);
    expect(tripPieces(0, 370, 510)).toEqual([{ day: 0, from: 375, to: 510 }]); // Sunday: no night before it in the week
    expect(tripPieces(1, 600, 510)).toEqual([{ day: 1, from: 600, to: 601 }]);
  });

  it("«במשמרת בשעת האיסוף»: the staff whose hours overlap the trip — the team's name for a member, a name once", () => {
    const x = driverSuggestions(w, rota, { day: 1, start_min: 690 }, 540); // 09:00 → 11:30
    expect(x.at).toEqual({ day: 1, min: 540 });
    expect(names(x)).toEqual(["בוקר לדוגמה", "צוות מכינה לדוגמה ג", "לוגיסטיקה לדוגמה"]);
    // 12:00 → 14:30: the morning ends as the trip begins (half-open), the afternoon is on
    expect(names(driverSuggestions(w, rota, { day: 1, start_min: 870 }, 720))).toEqual(["צוות מכינה לדוגמה ג", "לוגיסטיקה לדוגמה", "צהריים לדוגמה"]);
  });

  it("a pickup before 06:30 is checked against the night before: the night staff first, then those who come on before the start", () => {
    const x = driverSuggestions(w, rota, { day: 1, start_min: 510 }, 370); // Monday 06:10 → 08:30
    expect(x.at).toEqual({ day: 0, min: 1810 });
    expect(names(x)).toEqual(["לילה לדוגמה", "בוקר לדוגמה", "צוות מכינה לדוגמה ג"]);
    // the night shift's cohort on campus then, and able to drive
    expect(x.cohorts.map((c) => c.cohort.id)).toEqual([1]);
  });

  it("«אחריות של מכינה»: only cohorts that can drive and are marked on campus in the pickup's shift (never assumed)", () => {
    expect(driverSuggestions(w, rota, { day: 1, start_min: 690 }, 540).cohorts.map((c) => c.cohort.id)).toEqual([2]);
    expect(driverSuggestions(w, rota, { day: 1, start_min: 960 }, 900).cohorts.map((c) => c.cohort.id)).toEqual([4]);
    expect(driverSuggestions(w, { ...rota, presence: [] }, { day: 1, start_min: 690 }, 540).cohorts).toEqual([]);
  });

  it("no pickup time: no suggestion (typing stays); no rota yet: the moment, no lists", () => {
    expect(driverSuggestions(w, rota, { day: 1, start_min: 510 }, null)).toEqual({ at: null, staff: [], cohorts: [] });
    expect(driverSuggestions(w, null, { day: 1, start_min: 510 }, 450)).toEqual({ at: { day: 1, min: 450 }, staff: [], cohorts: [] });
  });

  it("what a cohort pick writes: «צוות מכינת X — איש/אשת קשר: Y»; without a contact the cohort alone; never past the field's 80 characters", () => {
    expect(cohortDriverText({ name: "עין לדוגמה", contact_name: "איש/אשת קשר לדוגמה" })).toBe("צוות מכינת עין לדוגמה — איש/אשת קשר: איש/אשת קשר לדוגמה");
    expect(cohortDriverText({ name: "מכינה לדוגמה א", contact_name: null })).toBe("צוות מכינה לדוגמה א");
    expect(driverSuggestions(w, rota, { day: 1, start_min: 510 }, 370).cohorts[0].fill).toBe("צוות מכינה לדוגמה א — איש/אשת קשר: איש/אשת קשר לדוגמה א");
    const long = cohortDriverText({ name: "שם ארוך לדוגמה ".repeat(4).trim(), contact_name: "איש/אשת קשר לדוגמה ".repeat(2).trim() });
    expect([...long].length).toBeLessThanOrEqual(80);
    expect(long.startsWith("צוות מכינת שם ארוך")).toBe(true);
    expect([...cohortDriverText({ name: "א".repeat(80), contact_name: null })].length).toBe(80);
  });

  it("nothing of a phone in a suggestion: load_rota has none, and a pick carries the cohort and the shift as loaded", () => {
    const x = driverSuggestions(w, rota, { day: 1, start_min: 510 }, 370);
    expect(JSON.stringify(x)).not.toMatch(/phone|טלפון/);
  });
});
