// The «אחריות» lens (v13): who handles each lesson, and a colour per member who
// handles speakers — in the team's order, from the categories' palette (each
// dark enough for a stripe, none the gender lens's pink or blue). «הבית לפי מרצים»: the days have no owners on screen
// any more (v18's day owners still load with the Week; nothing here reads them) — so no pair, and no «חריג».
//
// v28: when the edition has content groups (settings.content_groups), a lesson in a group's slot is the whole group's —
// one colour and one legend entry per group, on its free slots too; a lesson outside every group's slots stays its
// handler's. Without groups the lens is as it was.
import { isLogisticsRole } from "../data/types";
import { contentGroups, lessonGroup, memberNames } from "../domain/contentGroups";
import { handlersOf, lessonHandlers } from "../domain/handler";
import type { Day } from "../domain/time";
import type { Lesson, Week } from "../domain/types";
import { PALETTE } from "../settings/palette";
import type { GridModel } from "./model";

/** The team members who can handle a speaker (content and admins), in the team's order, each with a colour. */
export function ownerColors(team: Week["team"]): { id: number; name: string; color: string }[] {
  return team.filter((m) => !isLogisticsRole(m.role)).map((m, i) => ({ id: m.id, name: m.display_name ?? "חבר/ת צוות", color: PALETTE[i % PALETTE.length].color }));
}

/** Who handles a lesson (v29: both of them, the first one first): a closed lesson's handlers (src/domain/handler.ts); a draft's — its first live pitch's. */
export function lessonOwners(model: GridModel, lesson: Lesson): number[] {
  if (lesson.kind !== "lesson") return [];
  if (lesson.state === "closed") return lessonHandlers(model.week, lesson.id);
  const first = (model.pitchesByLesson.get(lesson.id) ?? []).find((p) => p.state !== "declined");
  return handlersOf(model.week, first && model.approachById.get(first.approach_id));
}

/** …the first of them: the lens has one colour for a lesson. Null: nobody yet. */
export function lessonOwner(model: GridModel, lesson: Lesson): number | null {
  return lessonOwners(model, lesson)[0] ?? null;
}

/** Whose a lesson or a slot is in the lens: a member's id, or a group by its place in the settings («g0»). */
export type OwnerKey = number | `g${number}`;

export interface LensOwner {
  key: OwnerKey;
  /** The legend's word: the member, or the group. */
  name: string;
  /** Who they are: the member, or every member of the group. */
  who: string;
  color: string;
}

/** The lens's owners, for the legend and the cards: the groups, then every member who handles a lesson outside their slots; no groups — the whole team. */
export function lensOwners(model: GridModel): LensOwner[] {
  const { team, edition, lessons } = model.week;
  const groups = contentGroups(edition.settings);
  const members = ownerColors(team).map((m) => ({ key: m.id as OwnerKey, name: m.name, who: m.name, color: m.color }));
  if (groups.length === 0) return members;
  const outside = new Set(lessons.filter((l) => l.state !== "cancelled").map((l) => lessonOwnerKey(model, l)));
  return [
    ...groups.map((g, i) => ({ key: `g${i}` as OwnerKey, name: g.name, who: memberNames(g, team).join(", ") })),
    ...members.filter((m) => outside.has(m.key)).map(({ key, name, who }) => ({ key, name, who })),
  ].map((o, i) => ({ ...o, color: PALETTE[i % PALETTE.length].color }));
}

/** The free slot's owner: the group that holds it. Null: nobody's. */
export function slotOwnerKey(model: GridModel, day: Day, start: number): OwnerKey | null {
  const i = contentGroups(model.week.edition.settings).findIndex((g) => g.slots.some((s) => s.day === day && s.start === start));
  return i < 0 ? null : `g${i}`;
}

/** A lesson's owner in the lens: its slot's group — else its handler (lessonOwner). */
export function lessonOwnerKey(model: GridModel, lesson: Lesson): OwnerKey | null {
  const group = lessonGroup(model.week, lesson);
  if (!group) return lessonOwner(model, lesson);
  const i = contentGroups(model.week.edition.settings).findIndex((g) => g.name === group.name);
  return `g${i}`;
}
