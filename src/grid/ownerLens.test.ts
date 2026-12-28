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
import { FreeLabel, freeCellOwner } from "./FreeLabel";
import { lensOwners, type OwnerKey } from "./owners";

function fixture() {
  const w: Week = emptyWeek();
  w.team = [
    { id: 2, display_name: "חניך/ה א׳", gender: null, role: "content" },
    { id: 3, display_name: "חניך/ה ב׳", gender: null, role: "content" },
    { id: 4, display_name: "חניך/ה ג׳", gender: null, role: "content" },
  ];
  const s = addSpeaker(w, "f", "מרצה לדוגמה");
  Object.assign(addApproach(w, s, "positive"), { owner_member_id: 4 });
  const monday = closeWith(w, addLesson(w, 1, 510, 600), s);
  const t = addSpeaker(w, "m");
  Object.assign(addApproach(w, t, "positive"), { owner_member_id: 4 });
  const tuesday = closeWith(w, addLesson(w, 2, 510, 600), t);
  return { w, monday, tuesday };
}

const card = (w: Week, lessonId: number, lens: Lens, only: OwnerKey | "none" | null = null) => {
  const model = buildModel(w);
  const owners = { of: new Map(lensOwners(model).map((o) => [o.key, o])), only };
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

  it("v28: with content groups, a group's slot is all of its members' — a lesson there and a free cell, one colour; outside the slots, the handler's", () => {
    const { w, monday, tuesday } = fixture();
    w.edition.settings.content_groups = [
      { name: "קבוצה א", topics: ["תנ\"ך"], members: [2, 3], slots: [{ day: 1, start: monday.start_min, topic: null }, { day: 3, start: 870, topic: "נושא לדוגמה" }] },
      { name: "קבוצה ב", topics: [], members: [4], slots: [] },
    ];
    const model = buildModel(w);
    const list = lensOwners(model);
    expect(list.map((o) => [o.key, o.name, o.who])).toEqual([["g0", "קבוצה א", "חניך/ה א׳, חניך/ה ב׳"], ["g1", "קבוצה ב", "חניך/ה ג׳"], [4, "חניך/ה ג׳", "חניך/ה ג׳"]]);
    expect(new Set(list.map((o) => o.color)).size).toBe(3);

    const mon = card(w, monday.id, "owner");
    expect(mon).toContain('data-owner="g0"');
    expect(mon).toContain("חניך/ה א׳, חניך/ה ב׳ · בטיפול חניך/ה ג׳"); // the handler is from outside the group
    expect(card(w, tuesday.id, "owner")).toContain('data-owner="4"');
    expect(card(w, monday.id, "owner", "g0")).not.toContain("opacity-30");
    expect(card(w, monday.id, "owner", "g1")).toContain("opacity-30");
    expect(card(w, monday.id, "diversity")).not.toContain("data-owner");

    const owners = { of: new Map(list.map((o) => [o.key, o])), only: "g1" as const };
    expect(freeCellOwner(model, "owner", owners, 3, 870)).toMatchObject({ key: "g0", who: "חניך/ה א׳, חניך/ה ב׳", fade: "opacity-30", style: { borderInlineStartColor: list[0].color } });
    expect(freeCellOwner(model, "owner", { ...owners, only: null }, 3, 960)).toMatchObject({ key: "none", who: undefined, fade: "" });
    expect(freeCellOwner(model, "diversity", owners, 3, 870)).toMatchObject({ key: undefined, who: undefined, fade: "" });
    const cell = renderToStaticMarkup(createElement(FreeLabel, { rowLabel: "", group: { name: "קבוצה א", topic: "נושא לדוגמה", mine: false }, who: "חניך/ה א׳" }));
    expect(cell).toContain("חניך/ה א׳");
    expect(cell).not.toContain("· נושא לדוגמה"); // the topic is the other lenses'
  });
});
