import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek } from "../testing/week";
import { answersFor, answersForPitch, lessonHandler } from "./handler";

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
    expect(answersForPitch(w, l, 3, 2)).toBe(true);
    expect(answersForPitch(w, l, 7, 2)).toBe(false);
    expect(answersForPitch(w, l, 2, 7)).toBe(false);
    expect(answersForPitch(w, l, 7, 7)).toBe(true);
    expect(answersForPitch(w, l, null, 2)).toBe(false);
  });
});
