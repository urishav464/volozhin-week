// The «אחריות» lens drawn (no browser), after «הבית לפי מרצים»: the handler's colour on the card, and nothing of a pair —
// a week that still carries v18's day owners marks no card «חריג» and names no pair in a day's header.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek } from "../testing/week";
import type { Week } from "../domain/types";
import { DayHeader } from "./DayHeader";
import { type Lens, LessonCard } from "./LessonCard";
import { buildModel } from "./model";
import { ownerColors } from "./owners";

function fixture() {
  const w: Week = emptyWeek();
  w.team = [
    { id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" },
    { id: 3, display_name: "חניך/ה ב׳", gender: null, role: "content" },
    { id: 4, display_name: "חניך/ה ג׳", gender: null, role: "content" },
  ];
  w.dayOwners = [
    { day: 1, member_id: 2, seen_at: null },
    { day: 1, member_id: 3, seen_at: null },
  ];
  const s = addSpeaker(w, "f", "מרצה לדוגמה");
  Object.assign(addApproach(w, s, "positive"), { owner_member_id: 4 });
  const monday = closeWith(w, addLesson(w, 1, 510, 600), s);
  const t = addSpeaker(w, "m");
  Object.assign(addApproach(w, t, "positive"), { owner_member_id: 4 });
  const tuesday = closeWith(w, addLesson(w, 2, 510, 600), t);
  return { w, monday, tuesday };
}

const card = (w: Week, lessonId: number, lens: Lens) => {
  const model = buildModel(w);
  const owners = { colorOf: new Map(ownerColors(w.team).map((o) => [o.id, o.color])), only: null };
  return renderToStaticMarkup(createElement(LessonCard, { model, lesson: w.lessons.find((l) => l.id === lessonId)!, lens, owners, height: 80, onOpen: () => undefined }));
};

describe("the «אחריות» lens", () => {
  it("draws the handler on the card — and no «חריג», though the day has owners and its handler is not one of them", () => {
    const { w, monday, tuesday } = fixture();
    const out = card(w, monday.id, "owner");
    expect(out).toContain('data-owner="4"');
    for (const html of [out, card(w, tuesday.id, "owner"), card(w, monday.id, "diversity")]) {
      expect(html).not.toContain("data-exception");
      expect(html).not.toContain("חריג");
    }
  });

  it("the day header names no pair and marks no day as anyone's", () => {
    const { w } = fixture();
    const model = buildModel(w);
    for (const day of [1, 2] as const) {
      const head = renderToStaticMarkup(createElement(DayHeader, { model, dm: model.days[day] }));
      expect(head).not.toContain("data-day-pair");
      expect(head).not.toContain("זוג");
      expect(head).not.toContain("היום שלי");
    }
  });
});
