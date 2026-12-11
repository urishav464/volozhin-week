import { describe, expect, it } from "vitest";
import { escortClashes } from "../rules/warnings";
import { addLesson, addTrainee, emptyWeek } from "../testing/week";
import { escortLoad } from "./escorts";
import { suggestEscorts, waitsForEscort } from "./escortSuggest";
import type { Week } from "./types";

/** The week as it would be once the suggestion is approved. */
function applied(w: Week, picks: { lessonId: number; rosterId: number }[]): Week {
  const by = new Map(picks.map((p) => [p.lessonId, p.rosterId]));
  return { ...w, lessons: w.lessons.map((l) => (by.has(l.id) ? { ...l, escort_roster_id: by.get(l.id)! } : l)) };
}

describe("suggestEscorts («הצעה»)", () => {
  it("fills only a speaker's closed lesson with no escort — never an assignment made, a draft, a cancelled lesson, a memorial time or a self-introduced lesson", () => {
    const w = emptyWeek();
    const [a, b] = [addTrainee(w), addTrainee(w)];
    const open = addLesson(w, 0, 510, 600, { state: "closed" });
    const taken = addLesson(w, 0, 690, 780, { state: "closed", escort_roster_id: b.id, escort_note: "נתון לדוגמה" });
    const draft = addLesson(w, 1, 510, 600);
    const cancelled = addLesson(w, 1, 690, 780, { state: "cancelled" });
    const memorial = addLesson(w, 2, 780, 795, { kind: "memorial" });
    const selfIntro = addLesson(w, 2, 1380, 1470, { state: "closed", self_intro: true });
    const before = structuredClone(w);
    const s = suggestEscorts(w, [a, b]);
    expect(s).toEqual({ picks: [{ lessonId: open.id, rosterId: a.id }], unfilled: [] });
    for (const l of [taken, draft, cancelled, memorial, selfIntro]) expect(waitsForEscort(l), String(l.id)).toBe(false);
    expect(waitsForEscort(open)).toBe(true);
    expect(w).toEqual(before); // the week itself is never changed
  });

  it("never gives one trainee two lessons that clash — at the same time, back to back, or with a saved one — by escortClashes' own rule", () => {
    const w = emptyWeek();
    const [a, b, c] = [addTrainee(w), addTrainee(w), addTrainee(w)];
    // a already escorts Sunday 08:30–10:00; the next lesson starts 10:00 (no break) and another overlaps it
    addLesson(w, 0, 510, 600, { state: "closed", escort_roster_id: a.id });
    const next = addLesson(w, 0, 600, 690, { state: "closed" });
    const parallel = addLesson(w, 0, 600, 690, { state: "closed", room_id: 2 });
    const later = addLesson(w, 0, 720, 810, { state: "closed" }); // 30 minutes after: no clash for anyone
    const s = suggestEscorts(w, [a, b, c]);
    const by = new Map(s.picks.map((p) => [p.lessonId, p.rosterId]));
    expect(by.get(next.id)).toBe(b.id); // a would escort it with no break: b, the next in the list
    expect(by.get(parallel.id)).toBe(c.id); // b took the same hour
    expect(by.get(later.id)).toBe(a.id); // a has 1, b 1, c 1: the list's order
    const after = applied(w, s.picks);
    for (const l of after.lessons) {
      if (l.escort_roster_id == null) continue;
      expect(escortClashes(after, l, l.escort_roster_id), `lesson ${l.id}`).toEqual([]);
    }
  });

  it("counts the week across days on one clock: a night lesson and the next morning's are one escort's only with a break between", () => {
    const w = emptyWeek();
    const [a, b] = [addTrainee(w), addTrainee(w)];
    const night = addLesson(w, 0, 1710, 1830, { state: "closed" }); // Sunday's night, 04:30–06:30
    const dawn = addLesson(w, 1, 390, 480, { state: "closed" }); // Monday 06:30: right after it, in the next day's column
    const s = suggestEscorts(w, [a, b]);
    expect(s.picks).toEqual([
      { lessonId: night.id, rosterId: a.id },
      { lessonId: dawn.id, rosterId: b.id },
    ]);
  });

  it("spreads evenly: the fewest escorts first, every assignment of the week counted (a memorial liaison too), a tie by the list's order", () => {
    const w = emptyWeek();
    const [a, b, c] = [addTrainee(w), addTrainee(w), addTrainee(w)];
    addLesson(w, 4, 510, 600, { state: "closed", escort_roster_id: a.id });
    addLesson(w, 4, 690, 780, { state: "closed", escort_roster_id: a.id });
    addLesson(w, 4, 780, 795, { kind: "memorial", escort_roster_id: b.id }); // a liaison counts as one
    const waiting = [0, 1, 2, 3].flatMap((d) => [510, 690].map((start) => addLesson(w, d as 0 | 1 | 2 | 3, start, start + 90, { state: "closed" })));
    const s = suggestEscorts(w, [c, b, a]); // the list's order: c, then b, then a
    expect(s.unfilled).toEqual([]);
    expect(s.picks.map((p) => p.lessonId)).toEqual(waiting.map((l) => l.id)); // the week's order
    // c (none) takes the first; then c and b tie at one — c, the earlier in the list; then b (one) before c (two)
    expect(s.picks.slice(0, 3).map((p) => p.rosterId)).toEqual([c.id, c.id, b.id]);
    const load = escortLoad(applied(w, s.picks));
    const counts = [a, b, c].map((r) => load.get(r.id) ?? 0);
    expect(counts.reduce((x, y) => x + y)).toBe(3 + waiting.length);
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
  });

  it("is deterministic: the same week and list give the same suggestion, whatever order the lessons arrive in", () => {
    const w = emptyWeek();
    const list = [addTrainee(w), addTrainee(w), addTrainee(w), addTrainee(w)];
    for (const d of [0, 1, 2] as const) for (const start of [510, 600, 690, 780]) addLesson(w, d, start, start + 75, { state: "closed", room_id: start === 600 ? 2 : 1 });
    const one = suggestEscorts(w, list);
    expect(suggestEscorts(w, list)).toEqual(one);
    expect(suggestEscorts({ lessons: [...w.lessons].reverse() }, list)).toEqual(one);
  });

  it("leaves a lesson unfilled when every trainee clashes with it, and everything when the list is empty", () => {
    const w = emptyWeek();
    const a = addTrainee(w);
    const first = addLesson(w, 0, 510, 600, { state: "closed" });
    const same = addLesson(w, 0, 510, 600, { state: "closed", room_id: 2 });
    expect(suggestEscorts(w, [a])).toEqual({ picks: [{ lessonId: first.id, rosterId: a.id }], unfilled: [same.id] });
    expect(suggestEscorts(w, [])).toEqual({ picks: [], unfilled: [first.id, same.id] });
  });
});
