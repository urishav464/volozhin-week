// v31 «לינה»: a night read out of the rota, and a pasted list of buildings (src/data/rota.ts parseLodgings). Synthetic only.
import { describe, expect, it } from "vitest";
import { EMPTY_ROTA, parseLodgings, type RotaCohort, type RotaData, type RotaLodgingStay } from "../data/rota";
import { leftWords } from "../screens/logistics/rota/LodgingPage";
import { freeBy, lodgingAt } from "./lodging";

const cohort = (id: number, letter: string, over: Partial<RotaCohort> = {}): RotaCohort => ({
  id, edition_id: 1, letter, name: `מכינה לדוגמה ${letter}`, trainees: 10, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: id, ...over,
});
const stay = (id: number, over: Partial<RotaLodgingStay>): RotaLodgingStay => ({ id, edition_id: 1, lodging_id: 1, day: 1, cohort_id: 1, who: "trainees", gender: "m", people: 4, ...over });
const data = (over: Partial<RotaData> = {}): RotaData => ({
  ...EMPTY_ROTA,
  cohorts: [cohort(1, "א"), cohort(2, "ב", { trainees: null, staff: 3, staff_lodge_m: 2, staff_lodge_f: 1 }), cohort(3, "ג"), cohort(4, "ד", { staff: 0 })],
  presence: [{ cohort_id: 1, day: 1, shift: 2 }, { cohort_id: 2, day: 1, shift: 2 }, { cohort_id: 3, day: 2, shift: 2 }],
  lodgings: [
    { id: 2, edition_id: 1, name: "קרוואן ב", kind: "caravan", gender: "m", beds: null, map_x: null, map_y: null, map_angle: null, sort: 2 },
    { id: 1, edition_id: 1, name: "קרוואן א", kind: "caravan", gender: "m", beds: 8, map_x: null, map_y: null, map_angle: null, sort: 1 },
  ],
  lodgingStays: [stay(1, {}), stay(2, { lodging_id: 2, cohort_id: 2, who: "staff", people: 2 }), stay(3, { day: 2, people: 9 })],
  ...over,
});

describe("lodgingAt", () => {
  it("each building's taken and free that night — free TBD where its beds are", () => {
    expect(lodgingAt(data(), 1).buildings.map((b) => [b.lodging.name, b.taken, b.free])).toEqual([["קרוואן א", 4, 4], ["קרוואן ב", 2, null]]);
    expect(lodgingAt(data(), 0).buildings.map((b) => [b.taken, b.free])).toEqual([[0, 8], [0, null]]);
  });

  it("v33: the free beds by whose they are that night; a name on the map is no building", () => {
    const row = { edition_id: 1, map_x: null, map_y: null, map_angle: null };
    const lodgings: RotaData["lodgings"] = [
      { ...row, id: 1, name: "קרוואן א", kind: "caravan", gender: "m", beds: 8, sort: 1 },
      { ...row, id: 2, name: "קרוואן ב", kind: "caravan", gender: "f", beds: null, sort: 2 },
      { ...row, id: 3, name: "יורטה א", kind: "yurt", gender: null, beds: 25, sort: 3 },
      { ...row, id: 4, name: "יורטה ב", kind: "yurt", gender: null, beds: 25, sort: 4 },
      { ...row, id: 5, name: "אולם", kind: "place", gender: null, beds: null, sort: 5 },
    ];
    const at = lodgingAt(data({ lodgings, lodgingStays: [stay(1, {}), stay(2, { lodging_id: 3, gender: "f", people: 5 })] }), 1);
    expect(at.buildings.map((b) => b.lodging.id)).toEqual([1, 2, 3, 4]);
    expect(freeBy(at.buildings)).toEqual({ m: 4, f: 20, either: 25 });
  });

  it("the cohorts here that night and those not marked yet — never one away, unless it has beds; TBD stays TBD", () => {
    const at = lodgingAt(data(), 1);
    expect(at.cohorts.map((c) => [c.cohort.letter, c.presence])).toEqual([["א", "here"], ["ב", "here"], ["ד", "unmarked"]]);
    expect(at.cohorts[0].trainees).toEqual({ need: 10, placed: 4, left: 6 });
    expect(at.cohorts[1]).toMatchObject({ trainees: { need: null, placed: 0, left: null }, men: { need: 2, placed: 2, left: 0 }, women: { need: 1, placed: 0, left: 1 } });
    expect(at.cohorts[2].men).toEqual({ need: 0, placed: 0, left: 0 }); // no staff comes: nobody to lodge
    // placed on a night the cohort is away: shown, and more than there are
    const away = lodgingAt(data({ lodgingStays: [stay(1, { cohort_id: 3 })] }), 1).cohorts.find((c) => c.cohort.letter === "ג")!;
    expect([away.presence, away.trainees.left]).toEqual(["away", -4]);
  });

  it("says who still has no bed", () => {
    expect(leftWords("חניכים", { need: 10, placed: 4, left: 6 })?.text).toBe("חניכים: 6 מתוך 10 עוד בלי מיטה");
    expect(leftWords("חניכים", { need: 10, placed: 10, left: 0 })?.text).toBe("חניכים: לכולם יש מיטה (10)");
    expect(leftWords("חניכים", { need: 10, placed: 12, left: -2 })).toEqual({ text: "חניכים: שובצו 12, ויש רק 10", tone: "bad" });
    expect(leftWords("חניכים", { need: null, placed: 3, left: null })?.text).toBe("חניכים: שובצו 3, הסך הכול TBD");
    expect(leftWords("צוות בנים", { need: 0, placed: 0, left: 0 })).toBeNull();
  });
});

describe("parseLodgings", () => {
  const code = (text: string) => {
    try {
      parseLodgings(text);
      return "ok";
    } catch (e) {
      return (e as { code: string }).code;
    }
  };
  it("a building per line, by commas or a spreadsheet's columns; what is not given stays unknown", () => {
    expect(parseLodgings("קרוואן לדוגמה 1, בנים, 8, 2, 3, -30\nאולם לדוגמה, שם במפה, , 500, 600\n\nקרוואן לדוגמה 2\tבנות\tTBD\nיורטה לדוגמה, , 25\nאחר לדוגמה")).toEqual([
      { name: "קרוואן לדוגמה 1", kind: "caravan", gender: "m", beds: 8, map_x: 2, map_y: 3, map_angle: -30 },
      { name: "אולם לדוגמה", kind: "place", gender: null, beds: null, map_x: 500, map_y: 600, map_angle: 0 },
      { name: "קרוואן לדוגמה 2", kind: "caravan", gender: "f", beds: null, map_x: null, map_y: null, map_angle: null },
      { name: "יורטה לדוגמה", kind: "yurt", gender: null, beds: 25, map_x: null, map_y: null, map_angle: null },
      { name: "אחר לדוגמה", kind: "caravan", gender: null, beds: null, map_x: null, map_y: null, map_angle: null },
    ]);
    expect(parseLodgings(" \n ")).toEqual([]);
  });
  it("a line it cannot read refuses the whole list", () => {
    for (const bad of ["קרוואן, בנים, שמונה", "קרוואן, מעורב, 8", "קרוואן, בנים, 8, 2", "קרוואן, בנים, 8, 2, 3, 4, 5", "קרוואן, בנים, 8, 1100, 1"]) expect(code(`תקין, בנים, 8\n${bad}`), bad).toBe("bad_value");
    expect(code(", בנים, 8")).toBe("name_required");
    expect(code("קרוואן 000-000-0055, בנים, 8")).toBe("rota_contact_in_text");
  });
});
