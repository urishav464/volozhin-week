// What the escorts' page shares (EscortsPage.tsx, Suggestion.tsx, ByLesson.tsx): the lessons it lists — a speaker's
// closed lessons, in the grid's order, each with its lead speaker and room (a memorial time's liaison stays on
// «זמני זיכרון») — the list's order, and a clash in words.
import { escortable } from "../../domain/escorts";
import { displayName } from "../../domain/names";
import { dayRange } from "../../domain/time";
import type { Gender, Lesson, RosterMember, Week } from "../../domain/types";
import { gridOrder } from "../../exports/tracking";

export interface EscortLessonView {
  lesson: Lesson;
  /** The lead speaker as the grid names them, «TBD» without one. */
  speaker: string;
  speakerGender: Gender | null;
  room: string;
  title: string | null;
}

/** The lessons an escort is assigned to here: a speaker's closed lessons (never a memorial time), in the grid's order. */
export function escortLessons(week: Week): EscortLessonView[] {
  const speakers = new Map(week.speakers.map((s) => [s.id, s]));
  const rooms = new Map(week.rooms.map((r) => [r.id, r.name]));
  return week.lessons
    .filter((l) => escortable(l) && l.kind === "lesson")
    .sort(gridOrder(week))
    .map((l) => {
      const lead = week.lessonSpeakers.find((x) => x.lesson_id === l.id && x.role === "lead") ?? week.lessonSpeakers.find((x) => x.lesson_id === l.id);
      const s = lead ? speakers.get(lead.speaker_id) : undefined;
      return { lesson: l, speaker: s ? displayName(s) : "TBD", speakerGender: s?.gender ?? null, room: rooms.get(l.room_id) ?? "", title: l.title };
    });
}

/** «שני ‎10:00–11:30 · פרופ׳ מרצה 12» — a lesson inside a Hebrew string (a toast, a refusal's line): the range left to right. */
export function lessonLine(v: Pick<EscortLessonView, "lesson" | "speaker">): string {
  return `${dayRange(v.lesson.day, v.lesson.start_min, v.lesson.end_min)} · ${v.speaker}`;
}

/** The list's order — by name, as «הגדרות ← חניכים» and the pickers list it; the suggestion breaks a tie by it. */
export function rosterOrder<R extends Pick<RosterMember, "id" | "full_name">>(roster: readonly R[]): R[] {
  return [...roster].sort((a, b) => a.full_name.localeCompare(b.full_name, "he") || a.id - b.id);
}

/** How far a clashing lesson is: «באותה שעה», «צמוד, בלי הפסקה», «20 דקות ביניהם». */
export function gapText(gap: number): string {
  if (gap < 0) return "באותה שעה";
  if (gap === 0) return "צמוד, בלי הפסקה";
  return `${gap} דקות ביניהם`;
}
