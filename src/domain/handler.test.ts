import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek } from "../testing/week";
import { answersFor, answersForPitch, handlerNames, handlersOf, handlersNote, isHandler, joinNames, lessonHandler, lessonHandlers } from "./handler";

const by = (owner_member_id: number | null, second_member_id: number | null = null) => ({ owner_member_id, second_member_id });

describe("lessonHandler", () => {
  it("the lead speaker's approach's owner — never the co-speaker's", () => {
    const w = emptyWeek();
    const lead = addSpeaker(w, "f");
    const co = addSpeaker(w, "m");
    Object.assign(addApproach(w, lead, "positive"), { owner_member_id: 7 });
    Object.assign(addApproach(w, co, "positive"), { owner_member_id: 8 });
    const l = closeWith(w, addLesson(w, 1, 510, 600), lead, co);
    expect(lessonHandler(w, l.id)).toBe(7);
  });

  it("null: no lead, no approach, or nobody handles them", () => {
    const w = emptyWeek();
    const bare = addLesson(w, 1, 510, 600);
    expect(lessonHandler(w, bare.id)).toBeNull();
    const s = addSpeaker(w, "f");
    const l = closeWith(w, addLesson(w, 1, 600, 690), s);
    expect(lessonHandler(w, l.id)).toBeNull();
    Object.assign(addApproach(w, s, "positive"), { owner_member_id: null });
    expect(lessonHandler(w, l.id)).toBeNull();
    expect(lessonHandler(w, 99999)).toBeNull();
  });
});

// v28 (≡ app.answers_for_lesson, app.answers_for_pitch — tests/parity scenariosV28 holds the two equal)
describe("answersFor", () => {
  const groups = (slots: { day: 1; start: number; topic: null }[]) => [{ name: "קבוצה א", topics: [], members: [2, 3], slots }];

  it("the handler, and every member of the slot's group — nobody else, and nobody for a viewer with no row", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    Object.assign(addApproach(w, s, "positive"), { owner_member_id: 7 });
    const l = closeWith(w, addLesson(w, 1, 870, 960), s);
    expect([2, 3, 7, 4, null].map((m) => answersFor(w, l, m))).toEqual([false, false, true, false, false]);
    w.edition.settings.content_groups = groups([{ day: 1, start: 870, topic: null }]);
    expect([2, 3, 7, 4, null].map((m) => answersFor(w, l, m))).toEqual([true, true, true, false, false]);
    w.edition.settings.content_groups = groups([{ day: 1, start: 960, topic: null }]);
    expect(answersFor(w, l, 2)).toBe(false);
    // a memorial slot is never a group's
    w.edition.settings.content_groups = groups([{ day: 1, start: 870, topic: null }]);
    expect(answersFor(w, addLesson(w, 1, 870, 885, { kind: "memorial" }), 2)).toBe(false);
  });

  it("a draft's pitch: the handler, or a groupmate of theirs in the group's slot — never on an outsider's speaker", () => {
    const w = emptyWeek();
    const l = addLesson(w, 1, 870, 960);
    w.edition.settings.content_groups = groups([{ day: 1, start: 870, topic: null }]);
    expect(answersForPitch(w, l, by(3), 2)).toBe(true);
    expect(answersForPitch(w, l, by(7), 2)).toBe(false);
    expect(answersForPitch(w, l, by(2), 7)).toBe(false);
    expect(answersForPitch(w, l, by(7), 7)).toBe(true);
    expect(answersForPitch(w, l, null, 2)).toBe(false);
    expect(answersForPitch(w, l, by(null), 2)).toBe(false);
    // v29: one of the two in the group is enough; the second acts as the first, in the group or not
    expect(answersForPitch(w, l, by(7, 3), 2)).toBe(true);
    expect(answersForPitch(w, l, by(7, 4), 2)).toBe(false);
    expect(answersForPitch(w, l, by(7, 4), 4)).toBe(true);
  });
});

describe("v29: two handlers", () => {
  it("either is a handler; both are named, the first one first; an approach nobody holds is no one's", () => {
    const team = [{ id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" as const }];
    const w = { ...emptyWeek(), team };
    expect([2, 3, 4, null].map((m) => isHandler(w.edition, by(2, 3), m))).toEqual([true, true, false, false]);
    expect(isHandler(w.edition, by(null), null)).toBe(false);
    expect(isHandler(w.edition, undefined, 2)).toBe(false);
    expect([handlersOf(w, by(3, 2)), handlersOf(w, by(2)), handlersOf(w, null)]).toEqual([[3, 2], [2], []]);
    expect([handlerNames(w, by(2, 9)), handlerNames(w, by(2)), handlerNames(w, by(null))]).toEqual(["חניך/ה א׳ וחבר/ת צוות", "חניך/ה א׳", null]);
  });

  it("the first's whole group handles with them, once each — never the second's group, nor one who left the team", () => {
    const person = (id: number, display_name: string) => ({ id, display_name, gender: null, role: "content" as const });
    const w = { ...emptyWeek(), team: [person(2, "א"), person(3, "ב"), person(4, "ג"), person(5, "ד")] };
    w.edition.settings.content_groups = [
      { name: "קבוצה א", topics: [], members: [2, 3, 4, 99], slots: [] },
      { name: "קבוצה ב", topics: [], members: [5, 6], slots: [] },
    ];
    expect([2, 3, 4, 5, 6].map((m) => isHandler(w.edition, by(3), m))).toEqual([true, true, true, false, false]);
    expect([2, 3, 4, 5, 6].map((m) => isHandler(w.edition, by(3, 5), m))).toEqual([true, true, true, true, false]);
    expect(isHandler(w.edition, by(null), 2)).toBe(false);
    expect([handlersOf(w, by(3)), handlersOf(w, by(3, 5)), handlersOf(w, by(3, 2)), handlersOf(w, by(null))]).toEqual([[3, 2, 4], [3, 2, 4, 5], [3, 2, 4], []]);
    expect(handlerNames(w, by(3))).toBe("ב, א וג");
    // a handler's own row: who took the speaker, and whoever is not of the group — never the group again
    expect([handlersNote(w, by(3), 3), handlersNote(w, by(3), 2), handlersNote(w, by(3, 5), 3), handlersNote(w, by(3, 5), 2), handlersNote(w, by(3, 5), 5)]).toEqual([
      null, "מטפל/ת ראשי/ת: ב", "יחד עם ד", "מטפל/ת ראשי/ת: ב · יחד עם ד", "יחד עם ב, א וג",
    ]);
    expect(["", "א", "א וב", "א, ב וג"]).toEqual([[], ["א"], ["א", "ב"], ["א", "ב", "ג"]].map(joinNames));
  });

  it("the second answers for the lead speaker's closed lesson", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f");
    Object.assign(addApproach(w, s, "positive"), by(7, 8));
    const l = closeWith(w, addLesson(w, 1, 510, 600), s);
    expect(lessonHandlers(w, l.id)).toEqual([7, 8]);
    expect([7, 8, 9].map((m) => answersFor(w, l, m))).toEqual([true, true, false]);
  });
});
