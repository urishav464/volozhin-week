// «מטפל/ת שני/ה» on the speaker page as markup (no browser): who is offered what (set_second_handler's rule), and both
// names beside the speaker (ApproachView). The flow itself: tests/e2e/speakers-page.spec.ts.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { addApproach, addSpeaker, emptyWeek } from "../../testing/week";
import type { Actor } from "../weekStore";
import { ApproachView, SecondHandler } from "./sheetParts";

const w = emptyWeek();
const s = addSpeaker(w, "f", "מרצה לדוגמה");
const a = Object.assign(addApproach(w, s, "claimed"), { owner_member_id: 2, second_member_id: null as number | null });
const names = new Map([[2, "חניך/ה א׳"], [3, "חניך/ה ב׳"]]);
const nameOf = (id: number | null) => names.get(id ?? -1) ?? "—";
const actor = (memberId: number, patch: Partial<Actor> = {}) => ({ memberId, isAdmin: false, global: false, canEdit: true, role: "content", ...patch }) as Actor;
const offer = (who: Actor, second: number | null, mayChoose: boolean) =>
  renderToStaticMarkup(createElement(SecondHandler, { week: w, a: { ...a, second_member_id: second }, actor: who, mayChoose, busy: null, onSet: async () => true }));
const line = (me: number, second: number | null) =>
  renderToStaticMarkup(createElement(ApproachView, { week: w, s, a: { ...a, second_member_id: second }, actor: actor(me), handler: me === 2 || me === second, nameOf })).replace(/<[^>]+>/g, "");

describe("a second handler on the speaker page", () => {
  it("the first handler or an admin adds or changes; the second only steps down; nobody else is offered anything", () => {
    expect(offer(actor(2), null, true)).toContain("הוספת מטפל/ת שני/ה");
    expect(offer(actor(2), 3, true)).toContain("שינוי מטפל/ת שני/ה");
    expect(offer(actor(3), 3, false)).toContain("יציאה מהטיפול");
    expect(offer(actor(3, { canEdit: false }), 3, false)).toBe("");
    expect(offer(actor(4), 3, false)).toBe("");
  });

  it("both names, mine as «בטיפולך»", () => {
    expect(line(4, 3)).toContain("בטיפול חניך/ה א׳ וחניך/ה ב׳");
    expect(line(2, 3)).toContain("בטיפולך יחד עם חניך/ה ב׳");
    expect(line(3, 3)).toContain("בטיפולך יחד עם חניך/ה א׳");
    expect(line(2, null)).not.toContain("יחד");
  });

  it("the first's content group handles already: the button is for one from outside it, and a groupmate has nothing to leave", () => {
    w.edition.settings.content_groups = [{ name: "קבוצה א", topics: [], members: [2, 3], slots: [] }];
    try {
      expect(offer(actor(2), null, true)).toContain("הוספת מטפל/ת מחוץ לקבוצה");
      expect(offer(actor(2), 4, true)).toContain("שינוי מטפל/ת שני/ה");
      expect(offer(actor(3), null, false)).toBe("");
      expect(offer(actor(3), 3, false)).toBe("");
      expect(offer(actor(4), 4, false)).toContain("יציאה מהטיפול");
    } finally {
      delete w.edition.settings.content_groups;
    }
  });
});
