// «לינה»'s proposal (lodgingPlan.ts). Synthetic only; every proposal is also put through the port's own rules (checkStay).
import { describe, expect, it } from "vitest";
import { checkStay, type NewStay, type RotaLodging, type RotaLodgingStay } from "../data/rota";
import { type Keep, type PlanGroup, planLodging } from "./lodgingPlan";

const b = (id: number, gender: "m" | "f" | null, beds: number | null, kind: RotaLodging["kind"] = "caravan"): RotaLodging => ({
  id, edition_id: 1, name: `מבנה ${id}`, kind, gender, beds, map_x: null, map_y: null, map_angle: null, sort: id,
});
const g = (cohort_id: number, gender: "m" | "f", people: number, over: Partial<PlanGroup> = {}): PlanGroup => ({ cohort_id, who: "trainees", gender, people, days: [0, 1], ...over });
const stay = (id: number, s: NewStay): RotaLodgingStay => ({ id, edition_id: 1, ...s });
function plan(lodgings: RotaLodging[], groups: PlanGroup[], over: { stays?: RotaLodgingStay[]; keep?: [number, Keep][]; largeMen?: number | null } = {}) {
  const stays = over.stays ?? [];
  const p = planLodging({ lodgings, stays, groups, keep: new Map(over.keep), largeMen: over.largeMen });
  const all: NewStay[] = [...stays];
  for (const r of p.rows) {
    const there = all.filter((s) => s.lodging_id === r.lodging_id);
    checkStay(lodgings.find((l) => l.id === r.lodging_id)!, there, r);
    expect(there.some((s) => s.day === r.day && s.cohort_id === r.cohort_id && s.who === r.who)).toBe(false);
    all.push(r);
  }
  return p;
}
/** «building:cohort=people» on a night. */
const on = (rows: NewStay[], day = 0) => rows.filter((r) => r.day === day).map((r) => `${r.lodging_id}:${r.cohort_id}=${r.people}`).sort();

describe("planLodging", () => {
  it("15 men in two caravans, 8 and 7, the same on every night", () => {
    const p = plan([b(1, "m", 6), b(2, "m", 8), b(3, "f", 9), b(4, "m", 8), b(5, null, 25, "yurt")], [g(1, "m", 15)]);
    expect(on(p.rows)).toEqual(["2:1=8", "4:1=7"]);
    expect(on(p.rows, 1)).toEqual(on(p.rows));
    expect(p.missing).toEqual([]);
  });

  it("the tightest caravan that holds a group; one whose beds are TBD never", () => {
    expect(on(plan([b(1, "f", null), b(2, "f", 9), b(3, "f", 6)], [g(1, "f", 6)]).rows)).toEqual(["3:1=6"]);
    expect(plan([b(1, "f", null)], [g(1, "f", 2)]).missing).toHaveLength(2);
  });

  it("a large group of men takes a yurt first, the rest a caravan; women caravans first, a yurt only when those do not hold them", () => {
    const at = [b(1, "m", 6), b(2, "m", 8), b(3, "f", 8), b(4, "f", 8), b(5, null, 25, "yurt"), b(6, null, 25, "yurt")];
    expect(on(plan(at, [g(1, "m", 30)]).rows)).toEqual(["1:1=5", "5:1=25"]);
    expect(on(plan(at, [g(1, "m", 14)]).rows)).toEqual(["1:1=6", "2:1=8"]);
    expect(on(plan(at, [g(1, "f", 16)]).rows)).toEqual(["3:1=8", "4:1=8"]);
    expect(on(plan(at, [g(1, "f", 20)]).rows)).toEqual(["5:1=20"]);
    expect(on(plan([...at, b(7, "m", 30)], [g(1, "m", 30)], { largeMen: null }).rows)).toEqual(["7:1=30"]);
    // men in one yurt, women in the other: never together
    expect(on(plan(at, [g(1, "m", 25), g(2, "f", 20)]).rows)).toEqual(["5:1=25", "6:2=20"]);
  });

  it("a building kept for a cohort: its first and only its; one kept out is never proposed", () => {
    const at = [b(1, "m", 8), b(2, "m", 8), b(3, "m", 8)];
    expect(on(plan(at, [g(1, "m", 8), g(2, "m", 5)], { keep: [[3, 2], [1, "off"]] }).rows)).toEqual(["2:1=8", "3:2=5"]);
    // past what was kept for it: the open ones too
    expect(on(plan(at, [g(2, "m", 12)], { keep: [[3, 2], [1, "off"]] }).rows)).toEqual(["2:2=4", "3:2=8"]);
    expect(plan(at, [g(1, "m", 9)], { keep: [[2, 2], [3, "staff"]] }).missing.map((m) => [m.day, m.people])).toEqual([[0, 1], [1, 1]]);
  });

  it("a cohort not for a yurt: a caravan however many they are, before the others take them; past the caravans it is missing", () => {
    const at = [b(1, "m", 8), b(2, "m", 8), b(3, "m", 8), b(4, "m", 8), b(5, null, 25, "yurt"), b(6, null, 25, "yurt")];
    expect(on(plan(at, [g(1, "m", 28, { yurt: false })]).rows)).toEqual(["1:1=8", "2:1=8", "3:1=8", "4:1=4"]);
    expect(on(plan(at, [g(2, "m", 24), g(1, "m", 20, { yurt: false })]).rows)).toEqual(["1:1=8", "2:1=8", "3:1=4", "5:2=24"]);
    const p = plan(at.slice(4), [g(1, "m", 28, { yurt: false })]);
    expect([p.rows, p.missing.map((m) => m.people)]).toEqual([[], [28, 28]]);
    expect(on(plan(at.slice(4), [g(1, "m", 20, { yurt: false })], { keep: [[5, 1]] }).rows)).toEqual(["5:1=20"]);
  });

  it("past the buildings kept for it: the nearest ones, even with beds left over — one of its own with beds TBD still says where it is", () => {
    const at = (id: number, beds: number | null, x: number) => ({ ...b(id, "f", beds), map_x: x, map_y: 0 });
    const lodgings = [at(1, 6, 900), at(2, 6, 100), at(3, null, 120), at(4, 9, 150)];
    expect(on(plan(lodgings, [g(1, "f", 12)], { keep: [[2, 1], [3, 1]] }).rows)).toEqual(["2:1=6", "4:1=6"]);
  });

  it("staff: one caravan for all the men and one for the women, apart from trainees and never a yurt", () => {
    const staff = { who: "staff" as const };
    const at = [b(1, "m", 8), b(2, "m", 6), b(3, "f", 6), b(4, null, 25, "yurt")];
    const p = plan(at, [g(1, "m", 3, staff), g(2, "m", 2, staff), g(1, "f", 1, staff), g(1, "m", 8), g(2, "f", 4)]);
    expect(on(p.rows)).toEqual(["1:1=8", "2:1=3", "2:2=2", "3:1=1", "4:2=4"]);
    expect(plan([b(4, null, 25, "yurt")], [g(1, "m", 1, staff)]).missing).toHaveLength(2);
    expect(on(plan(at, [g(1, "m", 2, staff)], { keep: [[1, "staff"]] }).rows)).toEqual(["1:1=2"]);
  });

  it("what is placed stays: only the rest is proposed, and a second proposal adds nothing", () => {
    const at = [b(1, "m", 8), b(2, "m", 8)];
    const groups = [g(1, "m", 12)];
    const stays = [stay(1, { lodging_id: 2, day: 0, cohort_id: 1, who: "trainees", gender: "m", people: 8 })];
    const p = plan(at, groups, { stays });
    expect(on(p.rows)).toEqual(["1:1=4"]);
    expect(p.rows.filter((r) => r.day === 1).reduce((n, r) => n + r.people, 0)).toBe(12);
    expect(plan(at, groups, { stays: [...stays, ...p.rows.map((r, i) => stay(10 + i, r))] })).toEqual({ rows: [], missing: [] });
  });

  it("a night with less room than the others: placed night by night, and what is missing is only that night's", () => {
    const at = [b(1, "f", 8)];
    const stays = [stay(1, { lodging_id: 1, day: 1, cohort_id: 2, who: "trainees", gender: "f", people: 5 })];
    const p = plan(at, [g(1, "f", 6, { days: [0, 1, 2] })], { stays });
    expect(p.missing.map((m) => [m.day, m.people])).toEqual([[1, 3]]);
  });
});
