// «לינה»: a proposal of who sleeps where, for a person to look at and approve — nothing here writes. The database's rules
// hold (men and women apart, trainees and staff apart, no staff in a yurt, never more than the beds), and on top of them
// the logistics team's wishes (29.12.2026): a cohort together, in as few buildings as it fits, the same ones every night;
// caravans before yurts, but a large group of men a yurt first; a building kept for a cohort is that cohort's only, and
// what does not fit in it goes as near to it as there is room; a cohort that lives here all week is not sent to a yurt. What
// is already placed stays as it is. A building whose beds are TBD is never proposed.
import type { NewStay, RotaLodging, RotaLodgingStay, StayWho } from "../data/rota";
import type { Day } from "./time";

/** People of one cohort who need the same thing: how many, on which nights. */
export interface PlanGroup {
  cohort_id: number;
  who: StayWho;
  gender: "m" | "f";
  people: number;
  days: Day[];
  /** false: never a yurt (a cohort that lives here all week), unless one is kept for it. */
  yurt?: boolean;
}
/** What a building is kept for: a cohort's trainees (its id), staff, or nobody. */
export type Keep = number | "staff" | "off";
export interface Plan {
  rows: NewStay[];
  /** Who has no bed left for them, night by night. */
  missing: (Omit<PlanGroup, "days" | "yurt"> & { day: Day })[];
}
/** «הצעה», not confirmed: a group of men this large sleeps in a yurt first (the team said «about 30»; a yurt has 25). */
export const LARGE_MEN = 25;

type Free = { l: RotaLodging; free: number };

/** The fewest buildings that hold `n`, then the fewest beds left over; null: together they do not. */
function pack(from: readonly Free[], n: number): Free[] | null {
  let best = new Map<number, Free[]>([[0, []]]);
  for (const f of from) {
    const next = new Map(best);
    for (const [sum, picks] of best) {
      if (sum >= n) continue; // enough already
      const s = sum + f.free;
      const had = next.get(s);
      if (!had || had.length > picks.length + 1) next.set(s, [...picks, f]);
    }
    best = next;
  }
  const enough = [...best].filter(([sum]) => sum >= n).sort(([a, x], [b, y]) => x.length - y.length || a - b)[0];
  return enough ? enough[1] : null;
}

export function planLodging(input: {
  lodgings: readonly RotaLodging[];
  stays: readonly RotaLodgingStay[];
  groups: readonly PlanGroup[];
  keep?: ReadonlyMap<number, Keep>;
  /** null: no group goes to a yurt first. */
  largeMen?: number | null;
}): Plan {
  const { keep = new Map<number, Keep>(), largeMen = LARGE_MEN } = input;
  const lodgings = input.lodgings.filter((l) => l.kind !== "place" && l.beds != null).sort((a, b) => a.sort - b.sort || a.id - b.id);
  const placed: NewStay[] = [...input.stays];
  const rows: NewStay[] = [];
  const missing: Plan["missing"] = [];

  /** The beds `g` can have in `l` on every one of `days`. */
  const freeFor = (l: RotaLodging, g: PlanGroup, days: readonly Day[]): number => {
    const k = keep.get(l.id);
    if (k === "off" || (k === "staff" && g.who !== "staff") || (typeof k === "number" && (g.who !== "trainees" || k !== g.cohort_id))) return 0;
    if ((l.gender != null && l.gender !== g.gender) || (l.kind === "yurt" && (g.who === "staff" || (g.yurt === false && k !== g.cohort_id)))) return 0;
    return Math.min(
      ...days.map((d) => {
        const there = placed.filter((s) => s.lodging_id === l.id && s.day === d);
        // one line a night for a cohort in a building: one saved already is not added to, one of this proposal is
        if (there.some((s) => s.gender !== g.gender || s.who !== g.who || (s.cohort_id === g.cohort_id && !rows.includes(s)))) return 0;
        return Math.max(0, there.reduce((n, s) => n - s.people, l.beds!));
      }),
    );
  };
  const open = (g: PlanGroup, days: readonly Day[], which: (l: RotaLodging) => boolean = () => true): Free[] => {
    const known = (l: RotaLodging) => placed.some((s) => s.lodging_id === l.id && s.cohort_id === g.cohort_id && s.who === g.who);
    return lodgings.filter(which).map((l) => ({ l, free: freeFor(l, g, days) })).filter((f) => f.free > 0)
      .sort((a, b) => Number(known(b.l)) - Number(known(a.l))); // where it already sleeps on another night, first
  };
  /** `n` people into these, the roomiest first: whoever is left has none. */
  const fill = (g: PlanGroup, days: readonly Day[], into: readonly Free[], n: number): number => {
    let left = n;
    for (const f of [...into].sort((a, b) => b.free - a.free)) {
      const people = Math.min(left, f.free);
      if (people === 0) break;
      for (const day of days) {
        const mine = rows.find((r) => r.lodging_id === f.l.id && r.day === day && r.cohort_id === g.cohort_id);
        if (mine) {
          mine.people += people;
          continue;
        }
        const row: NewStay = { lodging_id: f.l.id, day, cohort_id: g.cohort_id, who: g.who, gender: g.gender, people };
        rows.push(row);
        placed.push(row);
      }
      left -= people;
    }
    return left;
  };

  const place = (g: PlanGroup, days: readonly Day[], n: number, first?: RotaLodging): void => {
    let left = n;
    if (first) left = fill(g, days, open(g, days, (l) => l === first), left);
    const own = open(g, days, (l) => keep.get(l.id) === (g.who === "staff" ? "staff" : g.cohort_id));
    if (left > 0) left = fill(g, days, pack(own, left) ?? own, left);
    if (left > 0 && isLarge(g, left)) {
      const yurts = open(g, days, (l) => l.kind === "yurt").sort((a, b) => a.free - b.free);
      const one = yurts.find((y) => y.free >= left) ?? yurts.find((y) => y.free === yurts.at(-1)!.free);
      if (one) left = fill(g, days, [one], left);
    }
    const home = g.who === "trainees" ? homeOf(g.cohort_id) : null;
    if (left > 0 && home) {
      // past the buildings kept for it: the nearest to them, so that it stays in one area — even with beds left over
      const near: Free[] = [];
      let beds = 0;
      const far = (l: RotaLodging) => Math.min(...home.map((h) => Math.hypot(h.map_x! - (l.map_x ?? 1e6), h.map_y! - (l.map_y ?? 1e6))));
      for (const f of open(g, days, (l) => l.kind === "caravan").sort((a, b) => far(a.l) - far(b.l))) {
        if (beds >= left) break;
        near.push(f);
        beds += f.free;
      }
      if (beds >= left) left = fill(g, days, near, left);
    }
    if (left > 0) {
      const all = open(g, days);
      left = fill(g, days, pack(all.filter((f) => f.l.kind === "caravan"), left) ?? pack(all, left) ?? all, left);
    }
    if (left === 0) return;
    if (days.length > 1) for (const d of days) place(g, [d], left);
    else missing.push({ cohort_id: g.cohort_id, who: g.who, gender: g.gender, people: left, day: days[0] });
  };
  /** The buildings kept for a cohort that are on the map (their beds known or not): its area. */
  const homeOf = (cohort: number) => {
    const own = input.lodgings.filter((l) => keep.get(l.id) === cohort && l.map_x != null);
    return own.length > 0 ? own : null;
  };
  const isLarge = (g: PlanGroup, n: number) => largeMen != null && g.who === "trainees" && g.gender === "m" && n >= largeMen;

  // how many of a group still have no bed, the nights with the same number together
  const todo = (g: PlanGroup): { days: Day[]; n: number }[] => {
    const by = new Map<number, Day[]>();
    for (const d of g.days) {
      const has = input.stays.filter((s) => s.day === d && s.cohort_id === g.cohort_id && s.who === g.who && s.gender === g.gender).reduce((n, s) => n + s.people, 0);
      if (g.people > has) by.set(g.people - has, [...(by.get(g.people - has) ?? []), d]);
    }
    return [...by].map(([n, days]) => ({ days, n })).sort((a, b) => b.days.length - a.days.length || b.n - a.n);
  };

  // staff first: one caravan for all the men and one for all the women, where one holds them (staff of different cohorts may share)
  for (const gender of ["m", "f"] as const) {
    const staff = input.groups.filter((g) => g.who === "staff" && g.gender === gender).map((g) => ({ g, todo: todo(g) })).filter((x) => x.todo.length > 0);
    if (staff.length === 0) continue;
    const days = [...new Set(staff.flatMap((x) => x.todo.flatMap((t) => t.days)))];
    const most = Math.max(...days.map((d) => staff.reduce((n, x) => n + (x.todo.find((t) => t.days.includes(d))?.n ?? 0), 0)));
    // nobody's cohort (0): the beds a building has for staff of this gender
    const holds = open({ cohort_id: 0, who: "staff", gender, people: most, days }, days).filter((f) => f.free >= most);
    const rank = (f: Free) => (keep.get(f.l.id) === "staff" ? 0 : placed.some((s) => s.lodging_id === f.l.id && s.who === "staff") ? 1 : 2);
    const one = holds.sort((a, b) => rank(a) - rank(b) || a.free - b.free)[0]?.l;
    for (const x of staff) for (const t of x.todo) place(x.g, t.days, t.n, one);
  }

  const kept = (g: PlanGroup) => [...keep.values()].includes(g.cohort_id);
  const trainees = input.groups.filter((g) => g.who === "trainees")
    .sort((a, b) => Number(kept(b)) - Number(kept(a)) || Number(b.yurt === false) - Number(a.yurt === false) || Number(isLarge(b, b.people)) - Number(isLarge(a, a.people)) || b.people - a.people);
  for (const g of trainees) for (const t of todo(g)) place(g, t.days, t.n);
  return { rows, missing };
}
