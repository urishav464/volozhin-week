// Who handles a lesson — the ONE rule (the reset, phase 3): the current lead speaker's approach's owner. «המרצים שלי»,
// the lesson page's stages, «אחרי השבוע» and the transport board all ask it here; the grid's «אחריות» lens
// (src/grid/owners.ts lessonOwner) adds a draft's first live pitch on top of it.
//
// v28: who ANSWERS for a lesson is wider than its handler: every member of the group whose slot it is in
// (settings.content_groups, src/domain/contentGroups.ts) works on it as the handler does. A command's or a button's
// question is answersFor; «בטיפול» stays the one name the speaker is with.
import { inSlotGroup } from "./contentGroups";
import type { Lesson, Week } from "./types";

/** The handler of a lesson: its lead speaker's approach's owner. Null: no lead, no approach, or nobody handles them. */
export function lessonHandler(week: Pick<Week, "lessonSpeakers" | "approaches">, lessonId: number): number | null {
  const lead = week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead");
  if (!lead) return null;
  return week.approaches.find((a) => a.speaker_id === lead.speaker_id)?.owner_member_id ?? null;
}

/** May this member do on a closed lesson what its handler does? Its handler, or its slot's group. ≡ app.answers_for_lesson. */
export function answersFor(week: Pick<Week, "lessonSpeakers" | "approaches" | "edition" | "rows">, lesson: Pick<Lesson, "id" | "kind" | "day" | "start_min">, member: number | null): boolean {
  return member != null && (lessonHandler(week, lesson.id) === member || inSlotGroup(week, lesson, member));
}

/**
 * May this member act on a draft's pitch (set, close, remove it)? The speaker's handler — or, in their group's slot, a
 * groupmate of that handler; never an outsider's speaker (closing opens the contacts). ≡ app.answers_for_pitch.
 */
export function answersForPitch(week: Pick<Week, "edition" | "rows">, lesson: Pick<Lesson, "kind" | "day" | "start_min">, owner: number | null, member: number | null): boolean {
  if (owner == null || member == null) return false;
  return owner === member || (inSlotGroup(week, lesson, member) && inSlotGroup(week, lesson, owner));
}
