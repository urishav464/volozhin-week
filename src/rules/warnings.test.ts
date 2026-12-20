import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, addTrainee, closeWith, emptyWeek, pitch } from "../testing/week";
import { type Day, LRM } from "../domain/time";
import { ESCORT_MIN_GAP, escortClashes, warningsFor, weekGap } from "./warnings";

const kinds = (w: ReturnType<typeof emptyWeek>) => warningsFor(w).map((x) => x.kind).sort();

describe("warningsFor", () => {
  it("is quiet on a clean day", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 1, 510, 600, { title: "א", category_id: 1 }), addSpeaker(w, "m"));
    closeWith(w, addLesson(w, 1, 600, 690, { title: "ב", category_id: 2 }), addSpeaker(w, "f"));
    expect(warningsFor(w)).toEqual([]);
  });

  it("keeps every range left to right inside its Hebrew message (an LRM before it, as the files do)", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 1, 510, 600, { category_id: 1 }), addSpeaker(w, "m"));
    closeWith(w, addLesson(w, 1, 510, 600, { title: "ב", category_id: 2, room_id: 2 }), addSpeaker(w, "f"));
    const msgs = warningsFor(w).map((x) => x.message);
    expect(msgs.length).toBeGreaterThan(1);
    for (const m of msgs.filter((x) => /\d\d:\d\d–/.test(x))) expect(m, m).toMatch(new RegExp(`${LRM}\\d\\d:\\d\\d–\\d\\d:\\d\\d`));
    expect(msgs).toContain(`2 שיעורים במקביל בשני ${LRM}08:30–10:00`);
  });

  it("says a day is not balanced once its closed women and men are more than the tolerance apart — «הצעה» 1 until set (v13)", () => {
    const w = emptyWeek();
    const gender = () => warningsFor(w).filter((x) => x.kind === "gender_day");
    closeWith(w, addLesson(w, 1, 510, 600, { title: "א", category_id: 1 }), addSpeaker(w, "m"));
    expect(gender()).toEqual([]); // 1 to 0: within 1
    // a pitch in a draft only tints the open cells — never this warning
    pitch(w, addLesson(w, 1, 960, 1050), addApproach(w, addSpeaker(w, "m")), "approached");
    expect(gender()).toEqual([]);
    closeWith(w, addLesson(w, 1, 600, 690, { title: "ב", category_id: 2 }), addSpeaker(w, "m"));
    expect(gender()).toEqual([{ key: "gender_day:1", kind: "gender_day", severity: "warn", day: 1, lessonIds: [], message: "שני לא מאוזן: נסגרו 0 מרצות ו-2 מרצים (הצעה: הפרש של עד 1)" }]);
    w.edition.settings.gender_tolerance = 2;
    expect(gender()).toEqual([]);
    w.edition.settings.gender_tolerance = 0;
    closeWith(w, addLesson(w, 2, 510, 600, { category_id: 1 }), addSpeaker(w, "f"));
    expect(warningsFor(w).find((x) => x.key === "gender_day:2")?.message).toBe("שלישי לא מאוזן: נסגרו 1 מרצות ו-0 מרצים (הפרש של עד 0)");
  });

  it("reports parallel lessons as information", () => {
    const w = emptyWeek();
    addLesson(w, 2, 960, 1050, { room_id: 1 });
    addLesson(w, 2, 960, 1050, { room_id: 2 });
    const [p] = warningsFor(w);
    expect(p.kind).toBe("parallel");
    expect(p.severity).toBe("info");
    expect(p.lessonIds).toHaveLength(2);
  });

  it("warns on the same category back to back, not across a meal", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 1, 510, 600, { title: "א", category_id: 1 }), addSpeaker(w, "m"));
    closeWith(w, addLesson(w, 1, 600, 690, { title: "ב", category_id: 1 }), addSpeaker(w, "f"));
    closeWith(w, addLesson(w, 1, 1140 - 90, 1140, { title: "ג", category_id: 2 }), addSpeaker(w, "m"));
    closeWith(w, addLesson(w, 1, 1200, 1290, { title: "ד", category_id: 2 }), addSpeaker(w, "f")); // after dinner (60 min)
    expect(kinds(w)).toEqual(["back_to_back"]);
  });

  it("reports three in a row as one run", () => {
    const w = emptyWeek();
    for (const [s, g] of [[510, "m"], [600, "f"], [690, "m"]] as const) {
      closeWith(w, addLesson(w, 2, s, s + 90, { title: "x", category_id: 2 }), addSpeaker(w, g));
    }
    const runs = warningsFor(w).filter((x) => x.kind === "back_to_back");
    expect(runs).toHaveLength(1);
    expect(runs[0].lessonIds).toHaveLength(3);
    expect(runs[0].message).toBe("3 שיעורי «פילוסופיה» ברצף בשלישי");
  });

  it("warns when one category fills a day past the suggestion", () => {
    const w = emptyWeek();
    w.edition.settings.max_category_per_day = 2;
    for (const [s, g] of [[510, "m"], [690, "f"], [960, "m"]] as const) {
      closeWith(w, addLesson(w, 3, s, s + 90, { title: "x", category_id: 1 }), addSpeaker(w, g));
    }
    expect(kinds(w)).toEqual(["category_load"]);
    expect(warningsFor(w)[0].message).toMatch(/\(עד 2\)$/); // the instructor's number: no «הצעה»
    delete w.edition.settings.max_category_per_day;
    closeWith(w, addLesson(w, 3, 1050, 1140, { title: "x", category_id: 1 }), addSpeaker(w, "f")); // a fourth: past the «הצעה» of 3
    expect(warningsFor(w).find((x) => x.kind === "category_load")?.message).toMatch(/\(הצעה: עד 3\)$/);
  });

  it("warns on a speaker closed twice, by name and gender", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f", "פלונית");
    closeWith(w, addLesson(w, 1, 510, 600, { title: "א", category_id: 1 }), s);
    closeWith(w, addLesson(w, 3, 510, 600, { title: "ב", category_id: 2 }), s);
    const [x] = warningsFor(w);
    expect(x.kind).toBe("speaker_twice");
    expect(x.message).toContain("פלונית משובצת");
  });

  it("warns on a pitch outside the speaker's stated availability and on a declined speaker", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "m", "פלוני");
    const a = addApproach(w, s, "declined");
    w.slotAvailability.push({ id: 1, speaker_id: s.id, day: 2, row_id: 4, kind: "cannot", note: null, updated_by: null }); // Tuesday 08:30
    pitch(w, addLesson(w, 2, 510, 600), a);
    expect(kinds(w)).toEqual(["declined_pitch", "outside_availability"]);
    expect(warningsFor(w).find((x) => x.kind === "outside_availability")!.message).toBe(`פלוני אמר שלא יכול בשלישי ${LRM}08:30–10:00`);
    expect(warningsFor(w).find((x) => x.kind === "declined_pitch")!.message).toBe("פלוני סירב השנה, ועדיין מוצע כאן");
  });

  it("judges availability per slot over every lesson row a lesson covers: «לא» on any of them warns, «יכול/ה» never does (v14)", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f", "פלונית");
    const a = addApproach(w, s, "claimed");
    const slot = (day: 0 | 1 | 2 | 3 | 4, row_id: number, kind: "can" | "cannot") =>
      w.slotAvailability.push({ id: w.slotAvailability.length + 1, speaker_id: s.id, day, row_id, kind, note: null, updated_by: null });
    const outside = () => warningsFor(w).filter((x) => x.kind === "outside_availability").map((x) => x.lessonIds[0]);
    slot(1, 18, "can"); // Monday 00:30
    slot(1, 19, "cannot"); // Monday 02:00
    const night = addLesson(w, 1, 1470, 1740); // the merged night 00:30–05:00: covers both rows
    pitch(w, night, a, "candidate");
    const early = addLesson(w, 1, 1470, 1560); // 00:30 alone: «יכול/ה»
    pitch(w, early, a, "candidate");
    expect(outside()).toEqual([night.id]);
    expect(warningsFor(w).find((x) => x.kind === "outside_availability")!.message).toBe(`פלונית אמרה שלא יכולה בשני ${LRM}00:30–05:00`);
    // another speaker's «לא», the same day and row, is not hers; another day is not this one
    const other = addSpeaker(w, "m");
    w.slotAvailability.push({ id: 9, speaker_id: other.id, day: 1, row_id: 18, kind: "cannot", note: null, updated_by: null });
    slot(2, 18, "cannot");
    expect(outside()).toEqual([night.id]);
    // a withdrawn pitch says nothing
    w.pitches.find((p) => p.lesson_id === night.id)!.state = "withdrawn";
    expect(outside()).toEqual([]);
  });

  it("warns on a lesson outside the week's hours or over a fixed block", () => {
    const w = emptyWeek();
    addLesson(w, 4, 1200, 1290); // Thursday 20:00 — the week ended at 19:00
    addLesson(w, 1, 1140, 1200); // over dinner
    expect(kinds(w)).toEqual(["fixed_overlap", "outside_window"]);
  });

  it("v32: a row of one day alone, under another days' row — its own lesson is in the week; that day outside it is not", () => {
    const w = emptyWeek();
    // 10:00–11:30 for Monday to Thursday; Sunday has its own 10:30–11:30 under it
    w.rows = [...w.rows.map((r) => (r.start_min === 600 ? { ...r, days: [1, 2, 3, 4] as Day[] } : r)), { id: 900, start_min: 630, end_min: 690, kind: "lesson", label: "פתיחה", days: [0] as Day[] }];
    const sunday = addLesson(w, 0, 630, 690);
    addLesson(w, 1, 600, 690);
    expect(kinds(w)).toEqual([]);
    const early = addLesson(w, 0, 600, 630); // Sunday under Monday's row alone
    expect(warningsFor(w).filter((x) => x.kind === "outside_window").map((x) => x.lessonIds)).toEqual([[early.id]]);
    expect(sunday.id).not.toBe(early.id);
  });

  it("lists what a closed lesson is missing", () => {
    const w = emptyWeek();
    closeWith(w, addLesson(w, 1, 510, 600), addSpeaker(w, null));
    const [x] = warningsFor(w);
    expect(x.kind).toBe("missing_info");
    expect(x.message).toContain("כותרת");
    expect(x.message).toContain("קטגוריה");
    expect(x.message).toContain("מגדר המרצה");
  });

  it("gives every warning a stable key for «מכוון»", () => {
    const w = emptyWeek();
    addLesson(w, 2, 960, 1050, { room_id: 1 });
    addLesson(w, 2, 960, 1050, { room_id: 2 });
    expect(warningsFor(w)[0].key).toBe(warningsFor(w)[0].key);
    expect(warningsFor(w)[0].key).toMatch(/^parallel:\d+,\d+$/);
  });

  it("warns when one escort has two lessons less than 30 minutes apart («הצעה») — across midnight too, and at the same time", () => {
    expect(ESCORT_MIN_GAP).toBe(30);
    const w = emptyWeek();
    const t = addTrainee(w, "חניכה לדוגמה", "f");
    const lesson = (day: 0 | 1 | 2 | 3 | 4, start: number, end: number) => {
      const l = addLesson(w, day, start, end, { title: "x", category_id: (start % 2) + 1, escort_roster_id: t.id });
      return closeWith(w, l, addSpeaker(w, start % 2 ? "f" : "m"));
    };
    const a = lesson(1, 510, 600);
    const b = lesson(1, 600, 690); // right after: 0 minutes
    lesson(1, 870, 960); // 3 hours later: fine
    const night = lesson(1, 1650, 1740); // 03:30–05:00 …
    const morning = lesson(2, 390, 435); // … then 06:30 the next day column: 90 minutes, fine
    const gaps = warningsFor(w).filter((x) => x.kind === "escort_gap");
    expect(gaps.map((g) => [g.lessonIds, g.severity])).toEqual([[[a.id, b.id], "warn"]]);
    expect(gaps[0].message).toBe(`«חניכה לדוגמה» מלווה שני שיעורים צמודים, בלי הפסקה ביניהם (שני ${LRM}10:00–11:30; הצעה: לפחות 30 דקות)`);
    expect([night.id, morning.id].some((id) => gaps.some((g) => g.lessonIds.includes(id)))).toBe(false);

    lesson(2, 410, 500); // overlaps the 06:30 opening
    lesson(3, 600, 690);
    lesson(3, 710, 780); // 20 minutes
    const more = warningsFor(w).filter((x) => x.kind === "escort_gap").map((g) => g.message);
    expect(more).toContain(`«חניכה לדוגמה» מלווה שני שיעורים חופפים (שלישי ${LRM}06:50–08:20)`);
    expect(more).toContain(`«חניכה לדוגמה» מלווה שני שיעורים עם 20 דקות ביניהם (רביעי ${LRM}11:50–13:00; הצעה: לפחות 30)`);
  });

  it("compares every pair of an escort's lessons, not only neighbours — the picker's rule exactly", () => {
    const w = emptyWeek();
    const t = addTrainee(w, "חניכה לדוגמה", "f");
    const long = addLesson(w, 1, 510, 720, { state: "closed", escort_roster_id: t.id }); // 08:30–12:00
    const short = addLesson(w, 1, 540, 570, { state: "closed", escort_roster_id: t.id, room_id: 2 }); // 09:00–09:30, inside it
    const late = addLesson(w, 1, 710, 750, { state: "closed", escort_roster_id: t.id, room_id: 3 }); // 11:50–12:30: overlaps the long one only
    const pairs = warningsFor(w).filter((x) => x.kind === "escort_gap").map((g) => g.lessonIds);
    expect(pairs).toEqual([[long.id, short.id], [long.id, late.id]]);
    expect(escortClashes(w, late, t.id).map((x) => x.lesson.id)).toEqual([long.id]);
  });

  it("the escort picker sees the same rule before saving: the escort's lessons closer than 30 minutes, on the week's clock", () => {
    const w = emptyWeek();
    const t = addTrainee(w);
    const other = addTrainee(w);
    const here = addLesson(w, 1, 600, 690, { state: "closed" });
    const before = addLesson(w, 1, 510, 600, { state: "closed", escort_roster_id: t.id }); // back to back
    addLesson(w, 1, 870, 960, { state: "closed", escort_roster_id: t.id }); // 3 hours later: fine
    const same = addLesson(w, 1, 630, 720, { state: "closed", escort_roster_id: t.id, room_id: 2 }); // at the same time
    addLesson(w, 1, 690, 720, { state: "cancelled", escort_roster_id: t.id }); // cancelled: never counts
    addLesson(w, 1, 690, 780, { state: "closed", escort_roster_id: other.id }); // someone else
    expect(escortClashes(w, here, t.id).map((x) => [x.lesson.id, x.gap])).toEqual([
      [before.id, 0],
      [same.id, -60],
    ]);
    expect(escortClashes(w, here, other.id).map((x) => x.gap)).toEqual([0]);
    expect(escortClashes(w, before, t.id)).toEqual([]); // `here` has no escort yet; 10:30 is exactly 30 minutes after 10:00
    // across midnight: 05:00–06:30 and the next morning's 06:30 are back to back
    const night = addLesson(w, 2, 1650, 1830, { state: "closed", escort_roster_id: t.id });
    expect(weekGap(night, addLesson(w, 3, 390, 435))).toBe(0);
    expect(weekGap(addLesson(w, 3, 420, 510), night)).toBe(30); // order does not matter
    expect(ESCORT_MIN_GAP).toBe(30);
  });
});
