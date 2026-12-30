// «תורנויות» in the demo (DemoRota): the shared cases of src/testing/rotaCases.ts — the same table tests/sql/rota.test.ts
// runs on the database — each from ROTA_FIXTURE in a fresh real, live edition (Sunday opens 08:30, Thursday closes
// 19:00), as a logistics member (and the shifts' cases as an edition's admin); then what the cases do not reach: who
// reads and writes, the phones' rule, the cascades, presence, the suggestion's two statements, the demo's seed, the
// purge and the next year. Synthetic only.
import { describe, expect, it } from "vitest";
import { addDays, israelDate } from "../domain/israelTime";
import { rotaSlots } from "../domain/rota";
import { suggestRota } from "../domain/rotaSuggest";
import { assertWeekOnly, PERSONAL_KEYS } from "../offline/snapshot";
import { type FoodState, type LodgingState, MISSING_ID, ROTA_ADMIN_CASES, ROTA_CASES, ROTA_FIXTURE, type RotaCase } from "../testing/rotaCases";
import { CommandError } from "./commands";
import { DemoPort } from "./demoPort";
import type { Actor } from "./engine";
import {
  LAST_YEAR_DUTIES, type MealItemPatch, type MealKey, type MealPatch, type LodgingPatch, type NewLodging, type NewMealItem, type NewStay, type NewShopLine, type NewShopRun, type PrepKind, type PrepPatch, type RotaData,
  type RotaPort, type ShopLinePatch, type ShopRunPatch, staffCountsOf,
} from "./rota";

const LOGISTICS: Actor = { memberId: 5, role: "logistics" };
const EDITION_ADMIN: Actor = { memberId: 1, role: "admin" };
const CONTENT: Actor = { memberId: 2, role: "content" };

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : `raw:${String(e)}`;
  }
};

/** A fresh demo with a new real, live edition (08:30 / 19:00) — empty of any rota — as `actor`. */
async function edition(actor: Actor): Promise<{ port: DemoPort; e: number }> {
  const port = new DemoPort(actor);
  // start_edition is the global admin's — the demo's e-mail is one, whatever the actor its commands run as
  const e = await port.settings.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: 510 });
  const ed = port.engine(e).week.edition;
  expect([ed.kind, ed.status, ed.first_day_from, ed.last_day_until]).toEqual(["real", "planning", 510, 1140]);
  return { port, e };
}

/** ROTA_FIXTURE written through the port; its refs → ids (and «MISSING», an id nothing has). */
async function fixture(r: RotaPort, e: number): Promise<Map<string, number>> {
  const refs = new Map<string, number>([["MISSING", MISSING_ID]]);
  for (const c of ROTA_FIXTURE.cohorts) {
    const { ref, ...fields } = c;
    refs.set(ref, await r.addCohort(e, fields));
  }
  for (const x of ROTA_FIXTURE.duties) {
    const { ref: _ref, ...fields } = x;
    await r.addDuty(e, fields);
  }
  let d = await r.load(e);
  for (const x of ROTA_FIXTURE.duties) refs.set(x.ref, d.duties.find((y) => y.name === x.name)!.id);
  // v20: the duties each cohort helps in, before its groups (a group needs a cohort that helps)
  for (const c of ROTA_FIXTURE.cohorts) {
    await r.setCohortDuties(e, refs.get(c.ref)!, ROTA_FIXTURE.cohortDuties.filter((x) => x.cohort === c.ref).map((x) => refs.get(x.duty)!));
  }
  for (const g of ROTA_FIXTURE.groups) await r.addGroup(e, { cohort_id: refs.get(g.cohort)!, number: g.number, size: g.size, head_name: g.head_name });
  d = await r.load(e);
  for (const g of ROTA_FIXTURE.groups) refs.set(g.ref, d.groups.find((x) => x.cohort_id === refs.get(g.cohort) && x.number === g.number)!.id);
  for (const a of ROTA_FIXTURE.assignments) await r.assign(e, { day: a.day, shift: a.shift, duty_id: refs.get(a.duty)!, group_id: refs.get(a.group)! });
  // v24: the food — Monday's dinner, an item of its menu, a run with a line of its own and a mark
  const f = ROTA_FIXTURE.food;
  await r.setMeal(e, { day: f.meal.day, start_min: f.meal.start_min }, { kind: f.meal.kind, base_n: f.meal.base_n });
  await r.addMealItems(e, { day: f.item.day, start_min: f.item.start_min }, [{ name: f.item.name, qty: f.item.qty, unit: f.item.unit, diet: f.item.diet }]);
  refs.set(f.run.ref, await r.addShopRun(e, { name: f.run.name, day: f.run.day, time_min: f.run.time_min }));
  await r.addShopLines(e, refs.get(f.run.ref)!, [{ name: f.line.name, qty: f.line.qty, unit: f.line.unit }]);
  await r.setBought(e, refs.get(f.run.ref)!, f.mark, true);
  d = await r.load(e);
  refs.set(f.item.ref, d.mealItems[0].id);
  refs.set(f.line.ref, d.shopExtras.find((x) => x.kind === "line")!.id);
  // v31: the lodging
  const h = ROTA_FIXTURE.lodging;
  await r.addLodgings(e, h.buildings.map(({ ref: _ref, sort: _sort, ...b }) => b));
  d = await r.load(e);
  for (const b of h.buildings) refs.set(b.ref, d.lodgings!.find((x) => x.name === b.name)!.id);
  await r.addStays(e, [{ lodging_id: refs.get(h.stay.lodging)!, day: h.stay.day, cohort_id: refs.get(h.stay.cohort)!, who: h.stay.who, gender: h.stay.gender, people: h.stay.people }]);
  refs.set(h.stay.ref, (await r.load(e)).lodgingStays![0].id);
  return refs;
}

/** v31: the edition's lodging as a case compares it (LodgingState), from load(). */
function lodgingOf(d: RotaData): Required<LodgingState> {
  return {
    buildings: d.lodgings!.map((l) => [l.name, l.kind, l.gender, l.beds, l.map_x, l.map_y, l.map_angle]),
    stays: d.lodgingStays!.map((s) => [d.lodgings!.find((l) => l.id === s.lodging_id)!.name, s.day, d.cohorts.find((c) => c.id === s.cohort_id)!.letter, s.who, s.gender, s.people]),
  };
}

/** v24: the edition's food as a case compares it (FoodState), from load(). */
function foodOf(d: RotaData): Required<FoodState> {
  return {
    meals: d.meals.map((m) => [m.day, m.start_min, m.kind, m.base_n, m.catering_sent_at != null]),
    items: d.mealItems.map((i) => [i.day, i.start_min, i.name, i.qty, i.unit, i.diet]),
    runs: d.shopRuns.map((r) => [r.name, r.day, r.time_min]),
    lines: d.shopExtras.filter((x) => x.kind === "line").map((x) => [x.name!, x.qty, x.unit, x.bought]),
    marks: d.shopExtras.filter((x) => x.kind === "mark").map((x) => x.line_key!),
  };
}

/** One case, as DemoRota's method. */
function run(r: RotaPort, e: number, refs: Map<string, number>, c: RotaCase): Promise<unknown> {
  const ref = (x: string) => refs.get(x)!;
  switch (c.op) {
    case "addCohort":
      return r.addCohort(e, c.args);
    case "updateCohort":
      return r.updateCohort(ref(c.ref), c.args);
    case "deleteCohort":
      return r.deleteCohort(ref(c.ref));
    case "addGroup": {
      const { cohort, ...g } = c.args;
      return r.addGroup(e, { ...g, cohort_id: ref(cohort) });
    }
    case "addDuty":
      return r.addDuty(e, c.args);
    case "assign":
      return r.assign(e, { day: c.args.day, shift: c.args.shift, duty_id: ref(c.args.duty), group_id: ref(c.args.group) });
    case "applySuggestion":
      return r.applySuggestion(e, c.args.map((a) => ({ day: a.day, shift: a.shift, duty_id: ref(a.duty), group_id: ref(a.group) })));
    case "addStaffShift": {
      const { cohort, ...s } = c.args;
      return r.addStaffShift(e, { ...s, cohort_id: cohort ? ref(cohort) : null });
    }
    case "addPrepTasks":
      return r.addPrepTasks(e, c.args);
    case "addPrepRows":
      return r.addPrepTasks(e, c.args, c.kind as PrepKind);
    case "updatePrep":
      return r.load(e).then((d) => r.updatePrepTask(d.prep[0].id, c.args as PrepPatch));
    case "setShifts":
      return r.setShifts(e, c.args);
    case "setContact":
      return r.setContact({ group: ref(c.ref) }, c.args);
    case "setCohortDuties":
      return r.setCohortDuties(e, ref(c.ref), c.duties.map(ref));
    case "splitCohort":
      return r.splitCohort(e, ref(c.ref), c.args);
    case "setCohortContact":
      return r.setContact({ cohort: ref(c.ref) }, c.args);
    // v23
    case "addPrepFor":
      return r.addPrepTasks(e, c.args, c.kind, c.cohort == null ? null : ref(c.cohort));
    case "setPrepCohort":
      return r.load(e).then((d) => r.updatePrepTask(d.prep[0].id, { cohort_id: c.cohort == null ? null : ref(c.cohort) }));
    // v24 (raw values: the port's cleaners refuse first, as SupabaseRota's do)
    case "setMeal":
      return r.setMeal(e, c.meal as MealKey, c.args as MealPatch);
    case "addMealItems":
      return r.addMealItems(e, c.meal as MealKey, c.args as unknown as NewMealItem[]);
    case "updateMealItem":
      return r.updateMealItem(ref("MI"), c.args as MealItemPatch);
    case "addShopRun":
      return r.addShopRun(e, c.args as unknown as NewShopRun);
    case "updateShopRun":
      return r.updateShopRun(ref("R"), c.args as ShopRunPatch);
    case "addShopLines":
      return r.addShopLines(e, ref(c.run), c.args as unknown as NewShopLine[]);
    case "updateShopLine":
      return r.updateShopLine(ref("L"), c.args as ShopLinePatch);
    case "setBought":
      return r.setBought(e, ref(c.run), c.key, c.bought);
    // v31
    case "addLodgings":
      return r.addLodgings(e, c.args as unknown as NewLodging[]);
    case "updateLodging":
      return r.updateLodging(ref(c.ref), c.args as LodgingPatch);
    case "deleteLodging":
      return r.deleteLodging(ref(c.ref));
    case "addStays":
      return r.addStays(e, c.args.map(({ lodging, cohort, ...s }) => ({ ...s, lodging_id: ref(lodging), cohort_id: ref(cohort) }) as NewStay));
    case "setStayPeople":
      return r.setStayPeople(ref("ST"), c.args as number);
    case "deleteStay":
      return r.deleteStay(ref("ST"));
  }
}

describe("the shared cases (src/testing/rotaCases.ts) on the demo", () => {
  for (const c of ROTA_CASES) {
    it(`${c.name} → ${c.expect}`, async () => {
      const { port, e } = await edition(LOGISTICS);
      const refs = await fixture(port.rota, e);
      if (c.op === "updatePrep" || c.op === "setPrepCohort") await port.rota.addPrepTasks(e, [{ text: "פריט לדוגמה", qty: "1" }], c.kind);
      const before = await port.rota.load(e);
      expect(await code(run(port.rota, e, refs, c))).toBe(c.expect);
      // a refusal changes nothing (an all-or-nothing apply included)
      if (c.expect !== "ok") expect(await port.rota.load(e)).toEqual(before);
      // v19: what the guard wrote of the rows
      if ((c.op === "addPrepRows" || c.op === "updatePrep") && c.prep) expect((await port.rota.load(e)).prep.map(({ text, kind, qty }) => ({ text, kind, qty }))).toEqual(c.prep);
      // v23: each row's cohort afterwards
      if ((c.op === "addPrepFor" || c.op === "setPrepCohort") && c.cohorts) {
        expect((await port.rota.load(e)).prep.map((t) => t.cohort_id)).toEqual(c.cohorts.map((x) => (x == null ? null : refs.get(x)!)));
      }
      // v20: the cohort's duties, or its groups, afterwards
      if (c.op === "setCohortDuties" && c.after) {
        const after = (await port.rota.load(e)).cohortDuties.filter((x) => x.cohort_id === refs.get(c.ref)).map((x) => x.duty_id);
        expect(after).toEqual(c.after.map((x) => refs.get(x)!).sort((a, b) => a - b));
      }
      if (c.op === "splitCohort" && c.groups) {
        const d = await port.rota.load(e);
        expect(d.groups.filter((g) => g.cohort_id === refs.get(c.ref)).map((g) => [g.number, g.size])).toEqual(c.groups);
        expect(d.groups.filter((g) => g.cohort_id === refs.get(c.ref)).every((g) => g.head_name == null)).toBe(true);
      }
      // v24: the food afterwards, the lists the case gives
      if ("food" in c && c.food) {
        const now = foodOf(await port.rota.load(e));
        for (const k of Object.keys(c.food) as (keyof FoodState)[]) expect(now[k], k).toEqual(c.food[k]);
      }
      // v31: the lodging afterwards
      if ("lodging" in c && c.lodging) {
        const now = lodgingOf(await port.rota.load(e));
        for (const k of Object.keys(c.lodging) as (keyof LodgingState)[]) expect(now[k], k).toEqual(c.lodging[k]);
      }
    });
  }
  for (const c of ROTA_ADMIN_CASES) {
    it(`as an edition's admin: ${c.name} → ${c.expect}`, async () => {
      const { port, e } = await edition(EDITION_ADMIN);
      const refs = await fixture(port.rota, e);
      const before = structuredClone(port.engine(e).week.edition.settings);
      expect(await code(run(port.rota, e, refs, c))).toBe(c.expect);
      if (c.expect !== "ok") expect(port.engine(e).week.edition.settings).toEqual(before);
    });
  }
});

describe("who reads and who writes", () => {
  it("every member reads; content writes nothing", async () => {
    const content = new DemoPort(CONTENT);
    const c = await edition(CONTENT);
    expect(await code(c.port.rota.load(c.e))).toBe("ok");
    expect(await code(c.port.rota.addCohort(c.e, { letter: "א", name: "מכינה לדוגמה" }))).toBe("forbidden");
    expect(await code(c.port.rota.addDuty(c.e, { name: "מטבח" }))).toBe("forbidden");
    expect(await code(c.port.rota.addPrepTasks(c.e, ["משימה לדוגמה"]))).toBe("forbidden");
    // the demo refuses; SupabaseRota answers 0, RLS filtering the delete without an error (CONTRACT «תורנויות», the port;
    // tests/sql/rota.test.ts and src/data/supabaseRota.test.ts pin that side) — the screens never offer it to a non-writer
    expect(await code(c.port.rota.clearSuggested(c.e))).toBe("forbidden");
    expect(await code(c.port.rota.setPresence(c.e, 1, {}, true))).toBe("forbidden");
    // and on the demo's seeded week: reads, cannot touch a row
    const seeded = await content.rota.load(1);
    expect(seeded.groups).toHaveLength(17);
    expect(await code(content.rota.updateGroup(seeded.groups[0].id, { size: 9 }))).toBe("forbidden");
    expect(await code(content.rota.deleteDuty(seeded.duties[0].id))).toBe("forbidden");
    expect(await code(content.rota.updatePrepTask(seeded.prep[0].id, { done: true }))).toBe("forbidden");
    expect(await code(content.rota.deleteStaffShift(seeded.staff[0].id))).toBe("forbidden");
    expect(await code(content.rota.setShifts(1, null))).toBe("forbidden");
    expect(await content.rota.load(1)).toEqual(seeded);
  });

  it("v24's review: «נקנה» unticked by a member who may not write — nothing deleted and no error, as the real port's delete under RLS; ticking is `forbidden`", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const run = refs.get("R")!;
    const before = await port.rota.load(e);
    port.engine(e).week.edition.status = "archived"; // logistics now reads only
    expect(await code(port.rota.setBought(e, run, ROTA_FIXTURE.food.mark, false))).toBe("ok");
    expect(await code(port.rota.setBought(e, run, "פריט חדש|", true))).toBe("forbidden");
    expect(await port.rota.load(e)).toEqual(before);
    // an edition the member cannot see: the same — a delete of nothing
    expect(await code(port.rota.setBought(999, run, ROTA_FIXTURE.food.mark, false))).toBe("ok");
    expect(await code(port.rota.setBought(999, run, ROTA_FIXTURE.food.mark, true))).toBe("forbidden");
    // the content team: the same
    const c = await edition(CONTENT);
    expect(await code(c.port.rota.setBought(c.e, run, ROTA_FIXTURE.food.mark, true))).toBe("forbidden");
    expect(await code(c.port.rota.setBought(c.e, run, ROTA_FIXTURE.food.mark, false))).toBe("ok");
    // a writer's untick still deletes
    port.engine(e).week.edition.status = "planning";
    await port.rota.setBought(e, run, ROTA_FIXTURE.food.mark, false);
    expect(foodOf(await port.rota.load(e)).marks).toEqual([]);
  });

  it("an edition the member cannot see, or none: not_member to read, forbidden to write", async () => {
    const port = new DemoPort(LOGISTICS);
    expect(await code(port.rota.load(999))).toBe("not_member");
    expect(await code(port.rota.addCohort(999, { letter: "א", name: "מכינה" }))).toBe("forbidden");
    expect(await code(port.rota.setShifts(999, null))).toBe("not_member");
    expect(await port.rota.contacts(999)).toEqual([]);
  });

  it("logistics writes while the edition is live, not once it is archived; its admin still does", async () => {
    const { port, e } = await edition(LOGISTICS);
    await fixture(port.rota, e);
    port.engine(e).week.edition.status = "archived";
    expect(await code(port.rota.addCohort(e, { letter: "ב", name: "מכינה לדוגמה ב" }))).toBe("forbidden");
    const d = await port.rota.load(e);
    expect(await code(port.rota.unassign(d.assignments[0].id))).toBe("forbidden");
    expect(await code(port.rota.updateDuty(d.duties[0].id, { need_night: 2 }))).toBe("forbidden");
    expect(await code(port.rota.clearSuggested(e))).toBe("forbidden"); // SupabaseRota: 0, as for content above
    expect(d.cohorts).toHaveLength(3); // still read
    const a = await edition(EDITION_ADMIN);
    a.port.engine(a.e).week.edition.status = "archived";
    expect(await code(a.port.rota.addCohort(a.e, { letter: "ב", name: "מכינה לדוגמה ב" }))).toBe("ok");
    // an archive (the import's kind) is the same: logistics reads only
    const b = await edition(LOGISTICS);
    b.port.engine(b.e).week.edition.kind = "archive";
    expect(await code(b.port.rota.addCohort(b.e, { letter: "ב", name: "מכינה לדוגמה ב" }))).toBe("forbidden");
  });
});

describe("the heads' phones (app.may_see_rota_contacts) and (v20) the cohorts' contacts' (app.may_see_cohort_contacts)", () => {
  it("logistics and the edition's admins of a real, live edition — the phone by itself, never in load()", async () => {
    for (const actor of [LOGISTICS, EDITION_ADMIN]) {
      const { port, e } = await edition(actor);
      const refs = await fixture(port.rota, e);
      await port.rota.setContact({ group: refs.get("G1")! }, " 000-000-0001 ");
      await port.rota.setContact({ cohort: refs.get("A")! }, " 000-000-0002 ");
      expect(await port.rota.contacts(e)).toEqual([{ group_id: refs.get("G1"), head_phone: "000-000-0001" }, { cohort_id: refs.get("A"), phone: "000-000-0002" }]);
      expect(JSON.stringify(await port.rota.load(e))).not.toMatch(/000-000-000[12]/);
      // the contact's NAME is the team's: in load(), on its cohort
      expect((await port.rota.load(e)).cohorts.find((c) => c.id === refs.get("A"))!.contact_name).toBe("איש/אשת קשר לדוגמה");
      // archived: none — and not set either
      port.engine(e).week.edition.status = "archived";
      expect(await port.rota.contacts(e)).toEqual([]);
      expect(await code(port.rota.setContact({ group: refs.get("G1")! }, "000-000-0003"))).toBe("rota_contact_hidden");
      expect(await code(port.rota.setContact({ cohort: refs.get("A")! }, "000-000-0003"))).toBe("rota_contact_hidden");
    }
  });

  it("v20: a cohort's contact phone — blank removes, a bad one refused, a cohort gone stale; deleting the cohort takes it", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    await port.rota.setContact({ cohort: refs.get("N")! }, "000-000-0002");
    await port.rota.setContact({ cohort: refs.get("Z")! }, "000-000-0003");
    await port.rota.setContact({ cohort: refs.get("N")! }, "  ");
    expect(await port.rota.contacts(e)).toEqual([{ cohort_id: refs.get("Z"), phone: "000-000-0003" }]);
    expect(await code(port.rota.setContact({ cohort: refs.get("N")! }, "12345"))).toBe("bad_phone");
    expect(await code(port.rota.setContact({ cohort: 9999 }, "000-000-0001"))).toBe("stale");
    await port.rota.deleteCohort(refs.get("Z")!);
    expect(await port.rota.contacts(e)).toEqual([]);
    expect(port.shared.rotaCohortContacts[refs.get("Z")!]).toBeUndefined();
  });

  it("a practice or demo week gives none — but to a global admin; content none anywhere", async () => {
    const logistics = new DemoPort(LOGISTICS);
    const g = (await logistics.rota.load(1)).groups[0].id; // the demo's own week: kind «demo»
    expect(await logistics.rota.contacts(1)).toEqual([]);
    expect(await code(logistics.rota.setContact({ group: g }, "000-000-0001"))).toBe("rota_contact_hidden");
    const global = new DemoPort();
    const all = await global.rota.contacts(1);
    expect(all).toHaveLength(17 + 3); // the heads' and (v20) the three cohorts' contacts'
    expect(new Set(all.map((c) => ("head_phone" in c ? c.head_phone : c.phone)))).toEqual(new Set(["טלפון לדוגמה"]));
    const content = await edition(CONTENT);
    expect(await content.port.rota.contacts(content.e)).toEqual([]);
    expect(await code(content.port.rota.setContact({ group: 1 }, "000-000-0001"))).toBe("rota_contact_hidden");
  });

  it("blank removes; a bad phone and a group gone are refused", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    await port.rota.setContact({ group: refs.get("G1")! }, "000-000-0001");
    await port.rota.setContact({ group: refs.get("G1")! }, "   ");
    expect(await port.rota.contacts(e)).toEqual([]);
    expect(await code(port.rota.setContact({ group: refs.get("G1")! }, "12345"))).toBe("bad_phone");
    expect(await code(port.rota.setContact({ group: 9999 }, "000-000-0001"))).toBe("stale");
  });

  it("a head's phone is personal data: PERSONAL_KEYS has it, and a Week carrying one is never written to the device", async () => {
    expect(PERSONAL_KEYS).toContain("head_phone");
    const port = new DemoPort();
    const week = await port.loadWeek(1);
    expect(() => assertWeekOnly(week)).not.toThrow();
    const leak = structuredClone(week);
    leak.roster.push({ id: 99, full_name: "חניך/ה לדוגמה", gender: null, head_phone: "x" } as never);
    expect(() => assertWeekOnly(leak)).toThrow(/personal data at .*head_phone/);
    // nothing load() answers has a personal key, anywhere
    const keys = new Set<string>();
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (keys.add(k), walk(x));
    };
    const rota = await port.rota.load(1);
    walk(rota);
    // v20: but a cohort's `contact_name` — its staff contact's NAME, the team's to read (a bereaved family's contact
    // person shares the key in PERSONAL_KEYS: the rota is never in a Week, so the offline copy never meets it)
    expect(PERSONAL_KEYS.filter((k) => keys.has(k))).toEqual(["contact_name"]);
    const where = new Set<string>();
    const find = (v: unknown, path: string): void => {
      if (Array.isArray(v)) v.forEach((x) => find(x, `${path}[]`));
      else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) (k === "contact_name" && where.add(path), find(x, `${path}.${k}`));
    };
    find(rota, "rota");
    expect([...where]).toEqual(["rota.cohorts[]"]);
  });
});

describe("the cascades and the rules between tables", () => {
  it("a group's delete takes its assignments and its head's phone; v23 its cohort's preparations stay its cohort's", async () => {
    const { port, e } = await edition(EDITION_ADMIN);
    const refs = await fixture(port.rota, e);
    const g2 = refs.get("G2")!;
    await port.rota.setContact({ group: g2 }, "000-000-0001");
    await port.rota.addPrepTasks(e, ["משימה לדוגמה"], "task", refs.get("A")!);
    const task = (await port.rota.load(e)).prep[0];
    await port.rota.updatePrepTask(task.id, { done: true });
    await port.rota.deleteGroup(g2);
    const d = await port.rota.load(e);
    expect(d.assignments.filter((a) => a.group_id === g2)).toEqual([]);
    expect(d.prep[0]).toMatchObject({ text: "משימה לדוגמה", cohort_id: refs.get("A"), done: true });
    expect(await port.rota.contacts(e)).toEqual([]);
    expect(port.shared.rotaContacts[g2]).toBeUndefined();
  });

  it("a duty's delete takes its assignments (and v20 its rows of the cohorts' duties); a cohort's — once it has no groups — its presence, its staff shift and its duties", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    await port.rota.deleteDuty(refs.get("D2")!);
    let d = await port.rota.load(e);
    expect(d.assignments).toEqual([]);
    expect(d.cohortDuties).toEqual([{ cohort_id: refs.get("A"), duty_id: refs.get("D1") }, { cohort_id: refs.get("N"), duty_id: refs.get("D1") }]);
    const n = refs.get("N")!;
    await port.rota.setPresence(e, n, { day: 1 }, true);
    await port.rota.addStaffShift(e, { day: 1, start_min: 510, end_min: 780, member_id: null, name: null, cohort_id: n, note: null });
    // v23: its Saturday-night task stays, without a cohort
    await port.rota.addPrepTasks(e, ["משימה לדוגמה"], "task", n);
    await port.rota.deleteCohort(n);
    d = await port.rota.load(e);
    expect([d.presence, d.staff, d.cohorts.map((c) => c.letter), d.cohortDuties.map((x) => x.cohort_id)]).toEqual([[], [], ["א", "ז"], [refs.get("A")]]);
    expect(d.prep.map((t) => [t.text, t.cohort_id])).toEqual([["משימה לדוגמה", null]]);
  });

  it("v20: a cohort with groups keeps a duty — its last one stays (in_use), deleting the duty included; without groups it may help in none", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const [a, d1, d2] = [refs.get("A")!, refs.get("D1")!, refs.get("D2")!];
    await port.rota.setCohortDuties(e, a, [d2]);
    expect(await code(port.rota.deleteDuty(d2))).toBe("in_use"); // «א»'s last, and «א» has groups
    expect(await code(port.rota.setCohortDuties(e, a, []))).toBe("in_use");
    expect((await port.rota.load(e)).cohortDuties.filter((x) => x.cohort_id === a).map((x) => x.duty_id)).toEqual([d2]);
    // its groups deleted (the screen asks first), it may help in none
    for (const g of ["G1", "G2"]) await port.rota.deleteGroup(refs.get(g)!);
    expect(await code(port.rota.setCohortDuties(e, a, []))).toBe("ok");
    expect(await code(port.rota.addGroup(e, { cohort_id: a, number: 1 }))).toBe("cohort_not_helping");
    await port.rota.setCohortDuties(e, a, [d1]);
    expect(await code(port.rota.addGroup(e, { cohort_id: a, number: 1 }))).toBe("ok");
    // a duty that is no cohort's last goes, its rows with it
    expect(await code(port.rota.deleteDuty(d2))).toBe("ok");
  });

  it("v20: «חלוקה לקבוצות» replaces the cohort's groups — their assignments and heads' phones go; v23 the cohort's tasks stay its own", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const [a, g1] = [refs.get("A")!, refs.get("G1")!];
    await port.rota.setContact({ group: g1 }, "000-000-0001");
    await port.rota.addPrepTasks(e, ["משימה לדוגמה"]);
    await port.rota.updatePrepTask((await port.rota.load(e)).prep[0].id, { cohort_id: a });
    const made = await port.rota.splitCohort(e, a, [8, 8, 7]);
    expect(made.map((g) => [g.number, g.size, g.head_name])).toEqual([[1, 8, null], [2, 8, null], [3, 7, null]]);
    const d = await port.rota.load(e);
    expect(d.groups.filter((g) => g.cohort_id === a)).toEqual(made);
    expect(made.some((g) => g.id === g1 || g.id === refs.get("G2"))).toBe(false); // new rows, new ids
    expect(d.assignments).toEqual([]);
    expect(await port.rota.contacts(e)).toEqual([]);
    expect(d.prep[0].cohort_id).toBe(a);
    // a writer only: content may not
    const c = await edition(CONTENT);
    expect(await code(c.port.rota.splitCohort(c.e, 1, [5]))).toBe("forbidden");
  });

  it("a group, a prep task or a staff shift pointing at a row gone (or another edition's) is stale", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    expect(await code(port.rota.addGroup(e, { cohort_id: 9999, number: 1 }))).toBe("stale");
    expect(await code(port.rota.assign(e, { day: 2, shift: 0, duty_id: 9999, group_id: refs.get("G1")! }))).toBe("stale");
    expect(await code(port.rota.moveAssignment((await port.rota.load(e)).assignments[0].id, 9999))).toBe("stale");
    expect(await code(port.rota.addStaffShift(e, { day: 1, start_min: 510, end_min: 780, member_id: null, name: null, cohort_id: 9999, note: null }))).toBe("stale");
    await port.rota.addPrepTasks(e, ["משימה"]);
    expect(await code(port.rota.updatePrepTask((await port.rota.load(e)).prep[0].id, { cohort_id: 9999 }))).toBe("stale");
    // v23: another edition's cohort (the demo's own week's) is stale too
    expect(await code(port.rota.updatePrepTask((await port.rota.load(e)).prep[0].id, { cohort_id: (await port.rota.load(1)).cohorts[0].id }))).toBe("stale");
    // the demo's own week's group from this edition
    const other = (await port.rota.load(1)).groups[0].id;
    expect(await code(port.rota.assign(e, { day: 2, shift: 0, duty_id: refs.get("D1")!, group_id: other }))).toBe("stale");
  });

  it("an update keeps the unique rules: a letter, a group's number, a duty's name", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    expect(await code(port.rota.updateCohort(refs.get("N")!, { letter: "א" }))).toBe("rota_letter_taken");
    expect(await code(port.rota.updateCohort(refs.get("N")!, { letter: "ב", name: " מכינה לדוגמה ב " }))).toBe("ok");
    expect(await code(port.rota.updateGroup(refs.get("G2")!, { number: 1 }))).toBe("rota_group_taken");
    expect(await code(port.rota.updateGroup(refs.get("G2")!, { number: 3, head_name: "טל' 1234567" }))).toBe("rota_contact_in_text");
    expect(await code(port.rota.updateDuty(refs.get("D2")!, { name: "מטבח" }))).toBe("rota_duty_exists");
    expect(await code(port.rota.updateDuty(refs.get("D1")!, { name: " מטבח ", need_night: null }))).toBe("ok");
    expect(await code(port.rota.updateCohort(9999, { name: "x" }))).toBe("forbidden");
    const d = await port.rota.load(e);
    expect(d.cohorts.map((c) => [c.letter, c.name])).toEqual([["א", "מכינה לדוגמה א"], ["ב", "מכינה לדוגמה ב"], ["ז", "מכינה לדוגמה ז"]]);
  });

  it("a staff shift's member: an active member of the edition or of every edition", async () => {
    const { port, e } = await edition(LOGISTICS);
    const s = { day: 1 as const, start_min: 510, end_min: 780, name: "חבר/ת צוות", cohort_id: null, note: null };
    expect(await code(port.rota.addStaffShift(e, { ...s, member_id: 1 }))).toBe("ok"); // the global admin
    expect(await code(port.rota.addStaffShift(e, { ...s, member_id: 5 }))).toBe("bad_value"); // the demo week's logistics member
    expect(await code(port.rota.addStaffShift(e, { ...s, member_id: 9999 }))).toBe("bad_value");
    const id = (await port.rota.load(e)).staff[0].id;
    expect(await code(port.rota.updateStaffShift(id, { note: "הקפצת מרצה" }))).toBe("ok");
    expect(await code(port.rota.updateStaffShift(id, { start_min: 900 }))).toBe("bad_value"); // after its end
    expect(await code(port.rota.updateStaffShift(id, { name: null }))).toBe("name_required");
    expect((await port.rota.load(e)).staff[0]).toEqual(expect.objectContaining({ member_id: 1, name: "חבר/ת צוות", note: "הקפצת מרצה" }));
    expect("kind" in (await port.rota.load(e)).staff[0]).toBe(false); // v20: no kind
  });
});

describe("presence", () => {
  it("«כל השבוע» marks every shift the week has, once; «כל היום» and one cell narrow it; absent deletes the scope", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const a = refs.get("A")!;
    await port.rota.setPresence(e, a, {}, true);
    await port.rota.setPresence(e, a, {}, true);
    let d = await port.rota.load(e);
    expect(d.presence).toEqual(rotaSlots(port.engine(e).week.edition).map((s) => ({ cohort_id: a, ...s })));
    expect(d.presence).toHaveLength(14); // Thursday night is not part of the week
    await port.rota.setPresence(e, a, { day: 2 }, false);
    await port.rota.setPresence(e, a, { day: 3, shift: 2 }, false);
    d = await port.rota.load(e);
    expect(d.presence).toHaveLength(10);
    expect(d.presence.some((p) => p.day === 2 || (p.day === 3 && p.shift === 2))).toBe(false);
    await port.rota.setPresence(e, a, { day: 4, shift: 2 }, true); // not part of the week: nothing
    expect((await port.rota.load(e)).presence).toHaveLength(10);
    expect(await code(port.rota.setPresence(e, 9999, {}, true))).toBe("stale");
    expect(await code(port.rota.setPresence(e, a, { day: 5 as never }, true))).toBe("bad_value");
  });
});

describe("assignments", () => {
  it("«העברה לכאן» makes a suggested row «hand»; «ניקוי» removes the suggested rows only and says how many", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const [g1, g2, d1, d2] = ["G1", "G2", "D1", "D2"].map((x) => refs.get(x)!);
    await port.rota.applySuggestion(e, [
      { day: 2, shift: 0, duty_id: d1, group_id: g1 },
      { day: 2, shift: 1, duty_id: d1, group_id: g2 },
      { day: 3, shift: 0, duty_id: d2, group_id: g1 },
    ]);
    let d = await port.rota.load(e);
    expect(d.assignments.map((a) => a.source)).toEqual(["hand", "suggested", "suggested", "suggested"]);
    const moved = d.assignments.find((a) => a.day === 2 && a.shift === 1)!;
    await port.rota.moveAssignment(moved.id, d2);
    d = await port.rota.load(e);
    expect(d.assignments.find((a) => a.id === moved.id)).toMatchObject({ duty_id: d2, source: "hand" });
    expect(await port.rota.clearSuggested(e)).toBe(2);
    expect(await port.rota.clearSuggested(e)).toBe(0);
    d = await port.rota.load(e);
    expect(d.assignments.map((a) => [a.day, a.shift, a.source])).toEqual([[1, 0, "hand"], [2, 1, "hand"]]);
    await port.rota.unassign(moved.id);
    expect((await port.rota.load(e)).assignments).toHaveLength(1);
    expect(await port.rota.applySuggestion(e, [])).toBeUndefined();
  });

  it("an apply with a row twice in the list, or on a shift the week has not, adds nothing", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    const [g1, d1, d2] = ["G1", "D1", "D2"].map((x) => refs.get(x)!);
    expect(await code(port.rota.applySuggestion(e, [{ day: 3, shift: 0, duty_id: d1, group_id: g1 }, { day: 3, shift: 0, duty_id: d2, group_id: g1 }]))).toBe("stale");
    expect(await code(port.rota.applySuggestion(e, [{ day: 3, shift: 0, duty_id: d1, group_id: g1 }, { day: 4, shift: 2, duty_id: d1, group_id: g1 }]))).toBe("outside_week");
    expect((await port.rota.load(e)).assignments).toHaveLength(1);
  });

  it("a moved opening: Sunday's morning is no longer the week's — a new row there is refused (an old one stays)", async () => {
    const { port, e } = await edition(LOGISTICS);
    const refs = await fixture(port.rota, e);
    await port.rota.assign(e, { day: 0, shift: 0, duty_id: refs.get("D1")!, group_id: refs.get("G1")! });
    port.engine(e).week.edition.first_day_from = 870;
    expect(await code(port.rota.assign(e, { day: 0, shift: 0, duty_id: refs.get("D1")!, group_id: refs.get("G2")! }))).toBe("outside_week");
    expect((await port.rota.load(e)).assignments).toHaveLength(2);
  });
});

describe("the preparations and the shifts", () => {
  it("a pasted list goes after the last, in order", async () => {
    const { port, e } = await edition(LOGISTICS);
    await port.rota.addPrepTasks(e, ["משימה לדוגמה 1", "משימה לדוגמה 2"]);
    const first = (await port.rota.load(e)).prep;
    await port.rota.updatePrepTask(first[0].id, { sort: 10 });
    await port.rota.addPrepTasks(e, [" משימה לדוגמה 3 "]);
    const d = await port.rota.load(e);
    expect(d.prep.map((t) => [t.text, t.sort])).toEqual([["משימה לדוגמה 2", 2], ["משימה לדוגמה 1", 10], ["משימה לדוגמה 3", 11]]);
    expect(await code(port.rota.updatePrepTask(first[0].id, { sort: 1.5 }))).toBe("bad_value");
    await port.rota.deletePrepTask(first[0].id);
    expect((await port.rota.load(e)).prep).toHaveLength(2);
    expect(await code(port.rota.addPrepTasks(e, []))).toBe("ok");
  });

  it("the shifts' setting is in the edition's settings — the Week shows it; null is last year's again", async () => {
    const { port, e } = await edition(EDITION_ADMIN);
    await port.rota.setShifts(e, { cuts: [840, 1320], labels: [" בוקר ", "צהריים", "לילה"] });
    expect((await port.loadWeek(e)).edition.settings.rota_shifts).toEqual({ cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] });
    await port.rota.setShifts(e, null);
    expect("rota_shifts" in (await port.loadWeek(e)).edition.settings).toBe(false);
  });
});

describe("the demo's seed", () => {
  it("three cohorts «לדוגמה» with their numbers and contacts, 6/6/5 groups with heads and a placeholder phone, «נ» on Monday and Tuesday helping in «בית מדרש» alone, last year's duties, no assignments", async () => {
    const port = new DemoPort();
    const d: RotaData = await port.rota.load(1);
    expect(d.cohorts.map((c) => [c.letter, c.name])).toEqual([["א", "מכינה לדוגמה א"], ["ב", "מכינה לדוגמה ב"], ["נ", "מכינה לדוגמה נ"]]);
    expect(d.cohorts.map((c) => d.groups.filter((g) => g.cohort_id === c.id).length)).toEqual([6, 6, 5]);
    expect(d.groups.every((g) => g.size != null && g.size >= 6 && g.size <= 10 && /^ראש\/ת קבוצה לדוגמה \d+$/.test(g.head_name ?? ""))).toBe(true);
    const nun = d.cohorts[2].id;
    expect(new Set(d.presence.filter((p) => p.cohort_id === nun).map((p) => p.day))).toEqual(new Set([1, 2]));
    expect(d.presence.filter((p) => p.cohort_id === d.cohorts[0].id)).toHaveLength(14);
    expect(d.duties.map((x) => x.name)).toEqual(LAST_YEAR_DUTIES.map((x) => x.name));
    expect(d.assignments).toEqual([]);
    // v20: each cohort's trainees are its groups' sizes added up, its diets within them, a staff contact by name; «נ» helps in «בית מדרש» alone
    for (const c of d.cohorts) {
      expect(c.trainees).toBe(d.groups.filter((g) => g.cohort_id === c.id).reduce((a, g) => a + (g.size ?? 0), 0));
      expect([c.diet_veg, c.diet_gf, c.diet_both].every((x) => x != null)).toBe(true);
      expect(c.contact_name).toMatch(/^איש\/אשת קשר לדוגמה /);
    }
    const dutyName = new Map(d.duties.map((x) => [x.id, x.name]));
    expect(d.cohorts.map((c) => d.cohortDuties.filter((x) => x.cohort_id === c.id).map((x) => dutyName.get(x.duty_id)))).toEqual([
      LAST_YEAR_DUTIES.map((x) => x.name), LAST_YEAR_DUTIES.map((x) => x.name), ["בית מדרש"],
    ]);
    expect(d.staff.every((s) => !("kind" in s))).toBe(true); // v20: no «אחראי/ת משמרת»
    expect(d.staff.map((s) => (s.cohort_id != null ? "cohort" : s.member_id != null ? "member" : "typed")).sort()).toEqual(["cohort", "member", "typed"]);
    expect(d.prep.map((t) => t.text)).toEqual([1, 2, 3, 4].map((i) => `משימת הכנה לדוגמה ${i}`));
    // v23: each cohort's staff (synthetic, passing the guard's rules), and the tasks by cohort — «א» two, «ב» one, one with none
    for (const c of d.cohorts) {
      expect(Object.values(staffCountsOf(c)).every((x) => x != null)).toBe(true);
      expect(c.staff_lodge_m! + c.staff_lodge_f!).toBeLessThanOrEqual(c.staff!);
    }
    expect(d.prep.map((t) => (t.cohort_id == null ? null : d.cohorts.find((c) => c.id === t.cohort_id)!.letter))).toEqual(["א", "א", "ב", null]);
    // no digit in a seeded phone (scripts/pii-scan.mjs reads git): «טלפון לדוגמה»
    expect(Object.values(port.shared.rotaContacts).every((p) => p === "טלפון לדוגמה")).toBe(true);
    expect(Object.values(port.shared.rotaCohortContacts)).toEqual(["טלפון לדוגמה", "טלפון לדוגמה", "טלפון לדוגמה"]);
    // the demo opens on «הצעה הוגנת»: it fills the whole week — «נ»'s groups on «בית מדרש» only
    const r = suggestRota({ data: d, edition: port.engine(1).week.edition });
    expect([r.add.length, r.unfilled.length]).toEqual([14 * 7, 0]);
    const nunGroups = new Set(d.groups.filter((g) => g.cohort_id === nun).map((g) => g.id));
    expect(r.add.filter((a) => nunGroups.has(a.group_id)).every((a) => dutyName.get(a.duty_id) === "בית מדרש")).toBe(true);
    // and applies, as one statement
    await port.rota.applySuggestion(1, r.add);
    expect((await port.rota.load(1)).assignments).toHaveLength(98);
  });
});

describe("after the week and the next year", () => {
  const today = () => israelDate(new Date().toISOString());

  it("the purge deletes the edition's heads' phones and (v20) its cohorts' contacts' phones (counted together and logged), never another edition's, and keeps the rest", async () => {
    const port = new DemoPort();
    const s = port.settings;
    const real = await s.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: 510 });
    const refs = await fixture(port.rota, real);
    await port.rota.setContact({ group: refs.get("G1")! }, "000-000-0001");
    await port.rota.setContact({ group: refs.get("G2")! }, "000-000-0002");
    await port.rota.setContact({ cohort: refs.get("A")! }, "000-000-0003");
    port.engine(real).week.edition.start_date = addDays(today(), -5);
    const before = await port.rota.load(real);
    const report = await s.purgeEdition(real, "מחזור לדוגמה");
    expect(report).toMatchObject({ rota_contacts: 3 });
    expect(await port.rota.contacts(real)).toEqual([]);
    expect(await port.rota.load(real)).toEqual(before); // the groups, heads' names, contacts' names, assignments stay
    expect(await port.rota.contacts(1)).toHaveLength(17 + 3); // the demo week's untouched
    const log = port.shared.log.filter((x) => x.kind === "purge");
    expect(log.at(-1)?.detail).toMatchObject({ rota_contacts: 3 });
    expect((await s.purgeEdition(real, "מחזור לדוגמה")).rota_contacts).toBe(0);
  });

  it("start_edition carries the duties, the preparations (v23 a task's cohort by its letter, not done), the shifts and (v20) the cohorts with their duties — never their numbers (v23 nor their staff's), contacts, groups, presence, assignments or staff", async () => {
    const port = new DemoPort();
    const s = port.settings;
    const first = await s.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: 510 });
    const refs = await fixture(port.rota, first);
    await port.rota.updateDuty(refs.get("D1")!, { description: "תיאור לדוגמה", min_people: 12 });
    await port.rota.addPrepTasks(first, ["משימה לדוגמה 1", "משימה לדוגמה 2"]);
    const task = (await port.rota.load(first)).prep[0];
    await port.rota.updatePrepTask(task.id, { cohort_id: refs.get("N")!, done: true });
    await port.rota.addStaffShift(first, { day: 1, start_min: 510, end_min: 780, member_id: null, name: "איש/אשת צוות לדוגמה", cohort_id: null, note: null });
    await port.rota.setShifts(first, { cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] });
    await port.rota.updateCohort(refs.get("N")!, { can_drive: true });
    await port.rota.setContact({ cohort: refs.get("A")! }, "000-000-0002");
    expect(await s.previewStart(true)).toMatchObject({ carry_from: { id: first }, rota_duties: 2, rota_prep_tasks: 2, rota_shifts: true, rota_cohorts: 3, rota_cohort_duties: 3 });
    const next = await s.startEdition({ label: "מחזור לדוגמה הבא", start_date: null, first_day_from: 510 });
    const d = await port.rota.load(next);
    const was = await port.rota.load(first);
    expect(d.duties.map(({ id: _i, edition_id: _e, ...x }) => x)).toEqual(was.duties.map(({ id: _i, edition_id: _e, ...x }) => x));
    expect(d.duties.every((x) => x.edition_id === next && !was.duties.some((y) => y.id === x.id))).toBe(true);
    const letterOf = (r: RotaData, id: number | null) => (id == null ? null : r.cohorts.find((c) => c.id === id)!.letter);
    expect(d.prep.map((t) => [t.text, letterOf(d, t.cohort_id), t.done, t.sort])).toEqual([["משימה לדוגמה 1", "נ", false, 1], ["משימה לדוגמה 2", null, false, 2]]);
    expect(d.prep[0].cohort_id).not.toBe(refs.get("N")); // the new edition's «נ»
    expect([d.presence, d.groups, d.assignments, d.staff]).toEqual([[], [], [], []]);
    // v23: no staff number carried (the fixture's «א» had all six)
    expect(was.cohorts[0]).toMatchObject({ staff: 4, staff_lodge_m: 2 });
    expect(d.cohorts.map(staffCountsOf).every((x) => Object.values(x).every((v) => v === null))).toBe(true);
    // v20: the cohorts — letter, name, «יכול להסיע», order; every number TBD and no contact — and the duties each helps in, on the new duties
    expect(d.cohorts.map(({ letter, name, sort, can_drive, trainees, diet_veg, diet_gf, diet_both, contact_name }) => ({ letter, name, sort, can_drive, trainees, diet_veg, diet_gf, diet_both, contact_name }))).toEqual([
      { letter: "א", name: "מכינה לדוגמה א", sort: 1, can_drive: false, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null },
      { letter: "נ", name: "מכינה לדוגמה נ", sort: 2, can_drive: true, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null },
      { letter: "ז", name: "מכינה לדוגמה ז", sort: 3, can_drive: false, trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null },
    ]);
    const named = (r: RotaData) => r.cohortDuties.map((x) => `${r.cohorts.find((c) => c.id === x.cohort_id)!.letter}:${r.duties.find((y) => y.id === x.duty_id)!.name}`).sort();
    expect(named(d)).toEqual(named(was));
    expect(d.cohortDuties.every((x) => d.cohorts.some((c) => c.id === x.cohort_id) && d.duties.some((y) => y.id === x.duty_id))).toBe(true);
    expect(await port.rota.contacts(next)).toEqual([]); // no phone carried
    expect(port.engine(next).week.edition.settings.rota_shifts).toEqual({ cuts: [840, 1320], labels: ["בוקר", "צהריים", "לילה"] });
    // the first is archived now: what it had stays as it was
    expect(was.groups).toHaveLength(2);
  });

  it("the dry run counts nothing to carry when there is nothing", async () => {
    const port = new DemoPort();
    expect(await port.settings.previewStart(true)).toMatchObject({ carry_from: null, rota_duties: 0, rota_prep_tasks: 0, rota_shifts: false, rota_cohorts: 0, rota_cohort_duties: 0 });
    await port.settings.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: 510 });
    expect(await port.settings.previewStart(true)).toMatchObject({ rota_duties: 0, rota_prep_tasks: 0, rota_shifts: false, rota_cohorts: 0, rota_cohort_duties: 0 });
  });
});
