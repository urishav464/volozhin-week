// v26: the staff's recommendations as the screens read them (src/domain/recommend.ts).
import { describe, expect, it } from "vitest";
import { addApproach, addSpeaker, emptyWeek } from "../testing/week";
import { filterRecommendations, openRecommendations, openSuggestedTo, recommendationRows, recommendedFor, suggestable, suggestedLabel, takenBy } from "./recommend";
import type { Recommendation, Week } from "./types";

function week(): Week {
  const w = emptyWeek();
  w.team = [
    { id: 1, display_name: "מדריך/ה", gender: null, role: "admin" },
    { id: 2, display_name: "חניך/ה ב׳", gender: null, role: "content" },
    { id: 3, display_name: "חניך/ה א׳", gender: null, role: "content" },
    { id: 5, display_name: "לוגיסטיקה", gender: null, role: "logistics" },
  ];
  const [a, b, c, d, e, f, g] = ["א", "ב", "ג", "ד", "ה", "ו", "ז"].map((n) => addSpeaker(w, "f", `מרצה ${n}`));
  Object.assign(addApproach(w, e, "claimed"), { owner_member_id: 3 }); // taken
  Object.assign(addApproach(w, f, "declined"), { owner_member_id: null }); // back in the pool: free
  g.retired = true;
  const rec = (id: number, speaker_id: number, priority: Recommendation["priority"], suggested_to: number | null): Recommendation => ({
    id, speaker_id, priority, note: null, suggested_to, created_by: 1, created_at: "2026-12-01T10:00:00.000Z",
  });
  w.recommendations = [
    rec(1, a.id, "normal", null),
    rec(2, b.id, "high", null),
    rec(3, c.id, "normal", 2),
    rec(4, d.id, "high", 3),
    rec(5, e.id, "high", 2), // taken by another
    rec(6, f.id, "normal", 2),
    rec(7, g.id, "high", null), // retired: never shown
  ];
  return w;
}
const names = (rows: { speaker: { name: string } }[]) => rows.map((r) => r.speaker.name);

describe("recommendations", () => {
  it("«נלקח/ה» is someone handling them this edition — an approach back in the pool is free", () => {
    const w = week();
    expect(recommendationRows(w).map((r) => [r.speaker.name, r.taken])).toEqual([
      ["מרצה ב", false], ["מרצה ד", false], ["מרצה א", false], ["מרצה ג", false], ["מרצה ו", false], ["מרצה ה", true],
    ]);
    expect(takenBy(w, w.speakers[4].id)).toBe(3);
    expect(takenBy(w, w.speakers[5].id)).toBeNull();
  });

  it("a trainee's home: suggested to me first, then to nobody — «בעדיפות» first in each; another's suggestion and the taken never", () => {
    const w = week();
    expect(names(recommendedFor(w, 2))).toEqual(["מרצה ג", "מרצה ו", "מרצה ב", "מרצה א"]);
    expect(names(recommendedFor(w, 3))).toEqual(["מרצה ד", "מרצה ב", "מרצה א"]);
    expect(names(openSuggestedTo(w, 2))).toEqual(["מרצה ג", "מרצה ו"]);
    expect(openRecommendations(w)).toHaveLength(5);
  });

  it("the table's filters: suggested to a member, to nobody, not yet taken", () => {
    const rows = recommendationRows(week());
    expect(names(filterRecommendations(rows, { to: 2 }))).toEqual(["מרצה ג", "מרצה ו", "מרצה ה"]);
    expect(names(filterRecommendations(rows, { to: 2, open: true }))).toEqual(["מרצה ג", "מרצה ו"]);
    expect(names(filterRecommendations(rows, { to: "none" }))).toEqual(["מרצה ב", "מרצה א"]);
  });

  it("«מוצע ל-» offers the edition's content members, by name", () => {
    expect(suggestable(week().team).map((t) => t.id)).toEqual([3, 2]);
  });

  it("a suggestion to a member no longer an active content member counts as a suggestion to nobody — on the home, in the counts, in the filter; the row still says who it named", () => {
    const w = week();
    w.recommendations.push(
      { id: 8, speaker_id: addSpeaker(w, "m", "מרצה ח").id, priority: "high", note: null, suggested_to: 4, created_by: 1, created_at: "2026-12-01T10:00:00.000Z" }, // deactivated: not in the team
      { id: 9, speaker_id: addSpeaker(w, "m", "מרצה ט").id, priority: "normal", note: null, suggested_to: 5, created_by: 1, created_at: "2026-12-01T10:00:00.000Z" }, // moved to logistics
    );
    expect(names(recommendedFor(w, 2))).toEqual(["מרצה ג", "מרצה ו", "מרצה ב", "מרצה ח", "מרצה א", "מרצה ט"]);
    expect(names(openSuggestedTo(w, 5))).toEqual([]);
    expect(names(openSuggestedTo(w, 4))).toEqual([]);
    const rows = recommendationRows(w);
    expect(names(filterRecommendations(rows, { to: "none" }))).toEqual(["מרצה ב", "מרצה ח", "מרצה א", "מרצה ט"]);
    const h = rows.find((r) => r.speaker.name === "מרצה ח")!;
    expect([h.rec.suggested_to, h.to]).toEqual([4, null]);
    // the forms name what is stored: never a member's address, a word for who it was
    expect(suggestedLabel(w.team, 4)).toBe("חבר/ת צוות (לא פעיל/ה)");
    expect(suggestedLabel(w.team, 5)).toBe("לוגיסטיקה (לא בצוות התוכן)");
    expect(suggestedLabel(w.team, 2)).toBe("חניך/ה ב׳");
  });
});
