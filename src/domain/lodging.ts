// v31 «לינה»: one night of the week read out of the rota — every building with who sleeps in it and the beds left, and
// every cohort here that night with how many of it still have no bed. Counts only, never a name. What is not known stays
// TBD (null): a building's beds, a cohort's trainees, its staff who need lodging. The rules of who may sleep with whom
// are the port's (checkStay, src/data/rota.ts).
import { type RotaCohort, type RotaData, type RotaLodging, type RotaLodgingStay, staffKnown, type StayWho } from "../data/rota";
import { byCohortOrder, nightLodged, presenceMarked, presentAt, ROTA_DAYS, type WeekEdges } from "./rota";
import type { Day } from "./time";

export interface BuildingNight {
  lodging: RotaLodging;
  stays: RotaLodgingStay[];
  taken: number;
  /** null: its beds are TBD. */
  free: number | null;
}

/** People of a cohort to lodge: `need` null = TBD (then `left` too); `left` below 0 = more placed than there are. */
export interface ToPlace {
  need: number | null;
  placed: number;
  left: number | null;
}

export interface CohortNight {
  cohort: RotaCohort;
  /** here: marked on campus that night; unmarked: no shift of the week marked yet; away: marked, but not that night. */
  presence: "here" | "unmarked" | "away";
  trainees: ToPlace;
  men: ToPlace;
  women: ToPlace;
}

export interface LodgingAt {
  day: Day;
  /** Never a «place» (v33: a name on the map). */
  buildings: BuildingNight[];
  /** The cohorts here that night, the unmarked ones, and one marked away that has beds all the same. */
  cohorts: CohortNight[];
}

/** The nights people sleep here (never the Thursday the week ends in). */
export function lodgingDays(edition: WeekEdges): Day[] {
  return ROTA_DAYS.filter((d) => nightLodged(edition, d));
}

/** v33: whose the building is on that night — its own, else of who already sleeps in it; null: still either. */
export const nightGender = (b: Pick<BuildingNight, "lodging" | "stays">): "m" | "f" | null => b.lodging.gender ?? b.stays[0]?.gender ?? null;

/** v33: the free beds that night by whose they are; a building whose beds are TBD is not in them. */
export function freeBy(buildings: readonly BuildingNight[]): { m: number; f: number; either: number } {
  const out = { m: 0, f: 0, either: 0 };
  for (const b of buildings) out[nightGender(b) ?? "either"] += Math.max(0, b.free ?? 0);
  return out;
}

const sum = (rows: readonly Pick<RotaLodgingStay, "people">[]) => rows.reduce((n, r) => n + r.people, 0);
const toPlace = (need: number | null, placed: number): ToPlace => ({ need, placed, left: need == null ? null : need - placed });

export function lodgingAt(data: Pick<RotaData, "cohorts" | "presence" | "lodgings" | "lodgingStays">, day: Day): LodgingAt {
  const stays = (data.lodgingStays ?? []).filter((s) => s.day === day);
  const buildings = (data.lodgings ?? []).filter((l) => l.kind !== "place")
    .sort((a, b) => a.sort - b.sort || a.id - b.id)
    .map((lodging): BuildingNight => {
      const mine = stays.filter((s) => s.lodging_id === lodging.id);
      const taken = sum(mine);
      return { lodging, stays: mine, taken, free: lodging.beds == null ? null : lodging.beds - taken };
    });
  const cohorts = [...data.cohorts].sort(byCohortOrder).flatMap((cohort): CohortNight[] => {
    const mine = stays.filter((s) => s.cohort_id === cohort.id);
    const presence = presentAt(data, cohort.id, day, 2) ? "here" : presenceMarked(data, cohort.id) ? "away" : "unmarked";
    if (presence === "away" && mine.length === 0) return [];
    const of = (who: StayWho, gender?: "m" | "f") => sum(mine.filter((s) => s.who === who && (gender == null || s.gender === gender)));
    // away: nobody of it needs a bed that night
    const away = presence === "away";
    const k = staffKnown(cohort);
    return [{
      cohort, presence,
      trainees: toPlace(away ? 0 : cohort.trainees, of("trainees")),
      men: toPlace(away ? 0 : k.staff_lodge_m, of("staff", "m")),
      women: toPlace(away ? 0 : k.staff_lodge_f, of("staff", "f")),
    }];
  });
  return { day, buildings, cohorts };
}
