// v26 — the staff's recommendations, as every screen reads them (DECISIONS «גרסה 26») — pure, from the loaded Week:
// «מרצים ← המלצות» (the staff's table, the trainees' read-only list), «הצוות ממליץ» on a trainee's home, «המלצות שעוד
// לא נלקחו» and the per-trainee counts on «תמונת מצב», the «מומלצים» filter of the list. A recommendation is never
// exclusive: «נלקח/ה» is derived — someone handles the speaker this edition (an approach with an owner). «מוצע ל-» is read
// live: a member who is no longer an active content member of the edition (deactivated, or moved to another role since the
// row was written) is nobody — the row keeps their id, and the forms name it (suggestedLabel) so it can be cleared.
import type { Approach, Recommendation, Speaker, TeamMember, Week } from "./types";

export interface RecRow {
  rec: Recommendation;
  speaker: Speaker;
  /** Someone handles them this edition (an approach with an owner). */
  taken: boolean;
  /** Who handles them (members.id), when taken. */
  handler: number | null;
  approach: Approach | null;
  /** «מוצע ל-» as it stands: the member named, while an active content member of the edition (`team`) — else null. */
  to: number | null;
}

type Recs = Pick<Week, "recommendations" | "speakers" | "approaches" | "team">;

/** The member a recommendation names, while they may be named — an active content member of the edition — else null. */
export function liveSuggestion(team: readonly Pick<TeamMember, "id" | "role">[], suggestedTo: number | null): number | null {
  return suggestedTo != null && team.some((t) => t.id === suggestedTo && t.role === "content") ? suggestedTo : null;
}

/** The speaker's approach this edition with someone handling it — «נלקח/ה». */
export function takenBy(week: Pick<Week, "approaches">, speakerId: number): number | null {
  return week.approaches.find((a) => a.speaker_id === speakerId)?.owner_member_id ?? null;
}

/** Every recommendation with its speaker and whether they were taken — never a retired speaker's, in the order given. */
function rowsOf(week: Recs, recs: readonly Recommendation[]): RecRow[] {
  const speakerById = new Map(week.speakers.map((s) => [s.id, s]));
  const out: RecRow[] = [];
  for (const rec of recs) {
    const speaker = speakerById.get(rec.speaker_id);
    if (!speaker || speaker.retired) continue;
    const approach = week.approaches.find((a) => a.speaker_id === rec.speaker_id) ?? null;
    const handler = approach?.owner_member_id ?? null;
    out.push({ rec, speaker, taken: handler != null, handler, approach, to: liveSuggestion(week.team, rec.suggested_to) });
  }
  return out;
}

const byPriority = (a: RecRow, b: RecRow) =>
  Number(b.rec.priority === "high") - Number(a.rec.priority === "high") || a.speaker.name.localeCompare(b.speaker.name, "he") || a.speaker.id - b.speaker.id;

/** «מרצים ← המלצות»: the ones nobody took first, then those taken; «בעדיפות» first in each; then by name. */
export function recommendationRows(week: Recs): RecRow[] {
  return rowsOf(week, week.recommendations).sort((a, b) => Number(a.taken) - Number(b.taken) || byPriority(a, b));
}

/** «המלצות שעוד לא נלקחו». */
export function openRecommendations(week: Recs): RecRow[] {
  return recommendationRows(week).filter((r) => !r.taken);
}

/** The recommendations suggested to a member that nobody took yet («בעדיפות» first). */
export function openSuggestedTo(week: Recs, memberId: number): RecRow[] {
  return openRecommendations(week).filter((r) => r.to === memberId);
}

/**
 * «הצוות ממליץ» on a trainee's home: first the speakers suggested to me that nobody has taken, then the open
 * recommendations suggested to nobody — «בעדיפות» first in each. (Suggested to someone else: theirs, not here.)
 */
export function recommendedFor(week: Recs, memberId: number): RecRow[] {
  const open = openRecommendations(week);
  return [...open.filter((r) => r.to === memberId), ...open.filter((r) => r.to == null)];
}

/** The speaker's recommendation this edition, if any. */
export function recommendationOf(week: Pick<Week, "recommendations">, speakerId: number): Recommendation | null {
  return week.recommendations.find((r) => r.speaker_id === speakerId) ?? null;
}

/** «מוצע ל-»: the content members a recommendation may name (the guard's rule — an active content member of the edition). */
export function suggestable(team: readonly TeamMember[]): TeamMember[] {
  return team.filter((t) => t.role === "content").sort((a, b) => a.display_name.localeCompare(b.display_name, "he") || a.id - b.id);
}

/**
 * A member a row names, in words: their name while they may be named; else what became of them — «<name> (לא בצוות
 * התוכן)» when they moved to another role, «חבר/ת צוות (לא פעיל/ה)» when they are not on the team (deactivated).
 */
export function suggestedLabel(team: readonly TeamMember[], memberId: number): string {
  const m = team.find((t) => t.id === memberId);
  if (!m) return "חבר/ת צוות (לא פעיל/ה)";
  return m.role === "content" ? m.display_name : `${m.display_name} (לא בצוות התוכן)`;
}

/** «מרצים ← המלצות» filtered: suggested to a member (or to nobody: "none"), and/or only those nobody took. */
export function filterRecommendations(rows: readonly RecRow[], q: { to?: number | "none"; open?: boolean }): RecRow[] {
  return rows.filter(
    (r) => (!q.open || !r.taken) && (q.to == null || (q.to === "none" ? r.to == null : r.to === q.to)),
  );
}
