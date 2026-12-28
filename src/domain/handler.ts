// Who handles a lesson — the ONE rule (the reset, phase 3): the current lead speaker's approach's owner. «המרצים שלי»,
// the lesson page's stages, «אחרי השבוע» and the transport board all ask it here; the grid's «אחריות» lens
// (src/grid/owners.ts lessonOwner) adds a draft's first live pitch on top of it.
//
// v28: who ANSWERS for a lesson is wider than its handler: every member of the group whose slot it is in
// (settings.content_groups, src/domain/contentGroups.ts) works on it as the handler does. A command's or a button's
// question is answersFor.
//
// v29: a speaker may have a second handler beside the first (approaches.second_member_id). Every «is it mine» asks
// isHandler, every «whose» names both (handlersOf); lessonHandler stays the first — the one who chooses who handles.
import { inSlotGroup } from "./contentGroups";
import type { Approach, Lesson, Week } from "./types";

type Handled = Pick<Approach, "owner_member_id" | "second_member_id">;

/** Is this member one of the approach's handlers? An approach nobody holds is no one's. ≡ app.is_handler. */
export function isHandler(a: Handled | null | undefined, member: number | null | undefined): boolean {
  return a != null && member != null && (a.owner_member_id === member || a.second_member_id === member);
}

/** The approach's handlers, the first one first. */
export function handlersOf(a: Handled | null | undefined): number[] {
  return [a?.owner_member_id, a?.second_member_id].filter((m): m is number => m != null);
}

/** Their names as one phrase — «א», «א וב» — or null when nobody handles them. */
export function handlerNames(team: Week["team"], a: Handled | null | undefined): string | null {
  return handlersOf(a).map((id) => team.find((t) => t.id === id)?.display_name ?? "חבר/ת צוות").join(" ו") || null;
}

/** The approach of a lesson's lead speaker. */
function leadApproach(week: Pick<Week, "lessonSpeakers" | "approaches">, lessonId: number): Approach | undefined {
  const lead = week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead");
  return lead && week.approaches.find((a) => a.speaker_id === lead.speaker_id);
}

/** The handler of a lesson: its lead speaker's approach's owner. Null: no lead, no approach, or nobody handles them. */
export function lessonHandler(week: Pick<Week, "lessonSpeakers" | "approaches">, lessonId: number): number | null {
  return leadApproach(week, lessonId)?.owner_member_id ?? null;
}

/** …and with the second beside them (v29), the first one first. */
export function lessonHandlers(week: Pick<Week, "lessonSpeakers" | "approaches">, lessonId: number): number[] {
  return handlersOf(leadApproach(week, lessonId));
}

/** …by name (handlerNames). */
export function lessonHandlerNames(week: Pick<Week, "lessonSpeakers" | "approaches" | "team">, lessonId: number): string | null {
  return handlerNames(week.team, leadApproach(week, lessonId));
}

/** May this member do on a closed lesson what its handler does? One of its handlers, or its slot's group. ≡ app.answers_for_lesson. */
export function answersFor(week: Pick<Week, "lessonSpeakers" | "approaches" | "edition" | "rows">, lesson: Pick<Lesson, "id" | "kind" | "day" | "start_min">, member: number | null): boolean {
  return member != null && (isHandler(leadApproach(week, lesson.id), member) || inSlotGroup(week, lesson, member));
}

/**
 * May this member act on a draft's pitch (set, close, remove it)? One of the speaker's handlers — or, in their group's
 * slot, a groupmate of either; never an outsider's speaker (closing opens the contacts). ≡ app.answers_for_pitch.
 */
export function answersForPitch(week: Pick<Week, "edition" | "rows">, lesson: Pick<Lesson, "kind" | "day" | "start_min">, approach: Handled | null | undefined, member: number | null): boolean {
  if (member == null) return false;
  return isHandler(approach, member) || (inSlotGroup(week, lesson, member) && handlersOf(approach).some((m) => inSlotGroup(week, lesson, m)));
}
