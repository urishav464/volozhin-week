import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek, pitch } from "../testing/week";
import type { Approach, Week } from "../domain/types";
import { buildModel } from "./model";
import { lessonOwner, ownerColors } from "./owners";

// 1 the instructor, 2–4 trainees, 9 logistics. The week carries v18's day owners, as a loaded Week does: nothing reads them.
function week(): Week {
  const w = emptyWeek();
  w.team = [
    { id: 1, display_name: "מדריך/ה", gender: null, role: "admin" },
    { id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" },
    { id: 3, display_name: "חניך/ה ב׳", gender: null, role: "content" },
    { id: 4, display_name: "חניך/ה ג׳", gender: null, role: "content" },
    { id: 9, display_name: "לוגיסטיקה", gender: null, role: "logistics" },
  ];
  w.dayOwners = [
    { day: 1, member_id: 3, seen_at: null },
    { day: 1, member_id: 2, seen_at: null },
    { day: 1, member_id: 2, seen_at: null }, // a duplicate row is one owner
    { day: 3, member_id: 4, seen_at: null },
  ];
  return w;
}
const own = (a: Approach, owner: number | null) => Object.assign(a, { owner_member_id: owner });

describe("ownerColors", () => {
  it("every member who can handle, in the team's order — never logistics", () => {
    expect(ownerColors(week().team).map((o) => o.id)).toEqual([1, 2, 3, 4]);
  });
});

describe("lessonOwner", () => {
  it("a closed lesson's handler; a draft's first live candidate's; nobody for a bare draft or a memorial slot", () => {
    const w = week();
    const outsider = own(addApproach(w, addSpeaker(w, "f"), "positive"), 4);
    const closed = closeWith(w, addLesson(w, 1, 510, 600), w.speakers.find((s) => s.id === outsider.speaker_id)!);
    const mixed = addLesson(w, 1, 600, 690);
    pitch(w, mixed, own(addApproach(w, addSpeaker(w, "f"), "approached"), 2), "candidate"); // pitched first
    pitch(w, mixed, own(addApproach(w, addSpeaker(w, "m"), "claimed"), 4), "candidate");
    const left = addSpeaker(w, "m");
    own(addApproach(w, left, "positive"), 77);
    const gone = closeWith(w, addLesson(w, 1, 690, 780), left);
    const bare = addLesson(w, 1, 870, 960);
    const memorial = addLesson(w, 1, 780, 795, { kind: "memorial" });
    const m = buildModel(w);
    expect(lessonOwner(m, closed)).toBe(4);
    expect(lessonOwner(m, mixed)).toBe(2); // its stripe: the first live candidate's handler
    expect(lessonOwner(m, gone)).toBe(77); // the handler as stored (the card draws no colour for a member who left)
    expect(lessonOwner(m, bare)).toBeNull();
    expect(lessonOwner(m, memorial)).toBeNull();
  });
});
