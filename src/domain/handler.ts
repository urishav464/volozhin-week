// Who handles a lesson — the ONE rule (the reset, phase 3): the current lead speaker's approach's owner. «המרצים שלי»,
// the lesson page's stages, «אחרי השבוע» and the transport board all ask it here; the grid's «אחריות» lens
// (src/grid/owners.ts lessonOwner) adds a draft's first live pitch on top of it.
//
// v28: who ANSWERS for a lesson is wider than its handler: every member of the group whose slot it is in
// (settings.content_groups, src/domain/contentGroups.ts) works on it as the handler does. A command's or a button's
// question is answersFor.
//
// v29: the handler's whole content group handles the speaker with them, and one more member may be named beside them
// (approaches.second_member_id), who brings no group. Every «is it mine» asks isHandler, every «whose» names them all
// (handlersOf); lessonHandler stays the first — the one who chooses who handles.
import { contentGroups, inSlotGroup } from "./contentGroups";
import type { Approach, Edition, Lesson, Week } from "./types";

type Handled = Pick<Approach, "owner_member_id" | "second_member_id">;

/** The members of every group the member is in, themself included; none when they are in no group. */
function groupmates(edition: Pick<Edition, "settings">, member: number | null | undefined): number[] {
  if (member == null) return [];
  return contentGroups(edition.settings).flatMap((g) => (g.members.includes(member) ? g.members : []));
}

/** Are the two in one content group of the edition? ≡ app.same_group. */
export function sameGroup(edition: Pick<Edition, "settings">, a: number | null | undefined, b: number | null | undefined): boolean {
  return b != null && groupmates(edition, a).includes(b);
}

/** Is this member one of the approach's handlers — the first, the first's content group, or the second? An approach nobody holds is no one's. ≡ app.is_handler. */
export function isHandler(edition: Pick<Edition, "settings">, a: Handled | null | undefined, member: number | null | undefined): boolean {
  return a != null && member != null && (a.owner_member_id === member || a.second_member_id === member || sameGroup(edition, a.owner_member_id, member));
}

/** The approach's handlers, each once: the first one first, their group (who is on the team), the second. */
export function handlersOf(week: Pick<Week, "edition" | "team">, a: Handled | null | undefined): number[] {
  const mates = groupmates(week.edition, a?.owner_member_id).filter((id) => week.team.some((t) => t.id === id));
  return [...new Set([a?.owner_member_id, ...mates, a?.second_member_id].filter((m): m is number => m != null))];
}

/** Names as one phrase: «א», «א וב», «א, ב וג»; empty for none. */
export function joinNames(names: readonly string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ו${names[names.length - 1]}`;
}

/** The handlers' names as one phrase, or null when nobody handles them. */
export function handlerNames(week: Pick<Week, "edition" | "team">, a: Handled | null | undefined): string | null {
  return joinNames(handlersOf(week, a).map((id) => week.team.find((t) => t.id === id)?.display_name ?? "חבר/ת צוות")) || null;
}

/**
 * What a handler's own row says of the others. A groupmate took the speaker: who («מטפל/ת ראשי/ת: א»). Whoever is not of
 * the member's group is named beside them («יחד עם ב»); the rest of the group goes without saying. Null: nothing to say.
 */
export function handlersNote(week: Pick<Week, "edition" | "team">, a: Handled | null | undefined, member: number): string | null {
  const name = (id: number) => week.team.find((t) => t.id === id)?.display_name ?? "חבר/ת צוות";
  const first = a?.owner_member_id;
  const others = handlersOf(week, a).filter((id) => id !== member && !sameGroup(week.edition, member, id));
  const parts = [first != null && first !== member && sameGroup(week.edition, member, first) && `מטפל/ת ראשי/ת: ${name(first)}`, others.length > 0 && `יחד עם ${joinNames(others.map(name))}`];
  return parts.filter(Boolean).join(" · ") || null;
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

/** …and with everyone who handles beside them (v29), the first one first. */
export function lessonHandlers(week: Pick<Week, "lessonSpeakers" | "approaches" | "edition" | "team">, lessonId: number): number[] {
  return handlersOf(week, leadApproach(week, lessonId));
}

/** …by name (handlerNames). */
export function lessonHandlerNames(week: Pick<Week, "lessonSpeakers" | "approaches" | "edition" | "team">, lessonId: number): string | null {
  return handlerNames(week, leadApproach(week, lessonId));
}

/** May this member do on a closed lesson what its handler does? One of its handlers, or its slot's group. ≡ app.answers_for_lesson. */
export function answersFor(week: Pick<Week, "lessonSpeakers" | "approaches" | "edition" | "rows">, lesson: Pick<Lesson, "id" | "kind" | "day" | "start_min">, member: number | null): boolean {
  return member != null && (isHandler(week.edition, leadApproach(week, lesson.id), member) || inSlotGroup(week, lesson, member));
}

/**
 * May this member act on a draft's pitch (set, close, remove it)? One of the speaker's handlers — or, in their group's
 * slot, a groupmate of the second; never an outsider's speaker (closing opens the contacts). ≡ app.answers_for_pitch.
 */
export function answersForPitch(week: Pick<Week, "edition" | "rows">, lesson: Pick<Lesson, "kind" | "day" | "start_min">, approach: Handled | null | undefined, member: number | null): boolean {
  if (member == null) return false;
  return isHandler(week.edition, approach, member) || (inSlotGroup(week, lesson, member) && inSlotGroup(week, lesson, approach?.second_member_id ?? null));
}
