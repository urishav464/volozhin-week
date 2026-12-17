// v26: the browser's cleaners are the guards' twins — the same cases (src/testing/v26Cases.ts) the SQL test runs
// through app.speaker_recommendations_guard and app.logistics_area_owners_guard, the same answers.
import { describe, expect, it } from "vitest";
import type { TeamMember } from "../domain/types";
import { AREA_OWNER_CASES, RECOMMENDATION_CASES } from "../testing/v26Cases";
import { CommandError } from "./commands";
import { cleanAreaOwner, cleanRecommendation, mayOwnArea, mayRecommend } from "./recommendations";

/** The edition's team as public.team gives it: active members only — so the inactive trainee and another edition's are not in it. */
const TEAM: TeamMember[] = [
  { id: 1, display_name: "חניך/ה א׳", gender: null, role: "content" },
  { id: 2, display_name: "חניך/ה ב׳", gender: null, role: "content" },
  { id: 5, display_name: "לוגיסטיקה", gender: null, role: "logistics" },
  { id: 6, display_name: "צוות לוגיסטיקה", gender: null, role: "logistics_staff" },
  { id: 9, display_name: "מדריך/ה", gender: null, role: "admin" },
];
const SUGGESTED = { t1: 1, t2: 2, off: 3, logistics: 5, admin: 9, other: 40 } as const;
const OWNER = { logistics: 5, staff: 6, content: 1, admin: 9, other: 40 } as const;

const outcome = (fn: () => string) => {
  try {
    return fn();
  } catch (e) {
    return e instanceof CommandError ? e.code : String(e);
  }
};

describe("cleanRecommendation ≡ app.speaker_recommendations_guard", () => {
  for (const c of RECOMMENDATION_CASES) {
    it(`${JSON.stringify(c).slice(0, 110)} → ${c.expect.slice(0, 40)}`, () => {
      const got = outcome(() => {
        const id = (k: keyof typeof SUGGESTED | null | undefined) => (k == null ? null : SUGGESTED[k]);
        const r = cleanRecommendation({ priority: c.priority, note: c.note, suggested_to: id(c.suggested) }, TEAM, c.stored === undefined ? undefined : id(c.stored));
        const to = (Object.entries(SUGGESTED).find(([, v]) => v === r.suggested_to)?.[0]) ?? "-";
        return `ok:${r.priority}:${r.note ?? "-"}${c.stored === undefined ? "" : `:${to}`}`;
      });
      expect(got).toBe(c.expect);
    });
  }
});

describe("cleanAreaOwner ≡ app.logistics_area_owners_guard", () => {
  for (const c of AREA_OWNER_CASES) {
    it(`${c.area} · ${c.member} → ${c.expect}`, () => {
      expect(outcome(() => (cleanAreaOwner(c.area, OWNER[c.member], TEAM), "ok"))).toBe(c.expect);
    });
  }
  it("an area's owner is a logistics role of the team, either one", () => {
    expect([5, 6, 1, 9, 40].map((id) => mayOwnArea(id, TEAM))).toEqual([true, true, false, false, false]);
  });
});

describe("mayRecommend ≡ the policies", () => {
  it("an admin of the edition (a global admin is one), while it is neither an archive nor archived; nobody else", () => {
    const live = { kind: "real", status: "planning" } as const;
    expect(mayRecommend({ isAdmin: true, memberId: 9 }, live)).toBe(true);
    expect(mayRecommend({ isAdmin: true, memberId: 9 }, { kind: "practice", status: "active" })).toBe(true);
    expect(mayRecommend({ isAdmin: true, memberId: 9 }, { kind: "real", status: "archived" })).toBe(false);
    expect(mayRecommend({ isAdmin: true, memberId: 9 }, { kind: "archive", status: "planning" })).toBe(false);
    expect(mayRecommend({ isAdmin: false, memberId: 1 }, live)).toBe(false);
    expect(mayRecommend({ isAdmin: true, memberId: -1 }, live)).toBe(false);
  });
});
