// «הצעת שיבוץ» on the escorts' page (/escorts, «לוגיסטיקה ← חניכים ← מלווים»): a trainee of the list for every
// speaker's lesson that still waits for an escort — «הצעה», nothing is saved until «אישור», and then one set_escort per
// lesson. The rules, and only these (the owner asked for no more): an assignment already made is never touched; no
// trainee gets two lessons that clash — the escort picker's own rule (escortClashes: at the same time, or less than
// ESCORT_MIN_GAP apart), checked against what is saved AND what the suggestion has given so far; the fewest escorts
// first (escortLoad: every assignment of the week counted, a memorial time's liaison too), a tie by the list's order.
// Gender, מכריכה לכריכה's leaders and who handles the lesson are not considered (the page says so). Pure, deterministic.
import { escortClashes } from "../rules/warnings";
import { escortable, escortLoad } from "./escorts";
import type { Lesson, RosterMember, Week } from "./types";

/**
 * A lesson the suggestion fills: a speaker's closed lesson (a memorial time's escort is the family's liaison, the
 * instructor's on «זמני זיכרון») with no escort yet — and not one the speaker introduces themself: that one needs no
 * escort (its stage is done, and «עוד בלי מלווה» leaves it out — DECISIONS).
 */
export function waitsForEscort(l: Pick<Lesson, "state" | "kind" | "escort_roster_id" | "self_intro">): boolean {
  return escortable(l) && l.kind === "lesson" && l.escort_roster_id == null && !l.self_intro;
}

export interface EscortPick {
  lessonId: number;
  rosterId: number;
}

export interface EscortSuggestion {
  /** One trainee per waiting lesson, in the week's order (day, start, id). */
  picks: EscortPick[];
  /** The waiting lessons no trainee on the list can take without a clash (or the list is empty), in the same order. */
  unfilled: number[];
}

/**
 * The suggestion for the week: its waiting lessons in time order, each given the trainee with the fewest escorts so
 * far who has no clash with it — `roster` in the list's order breaks a tie. The week is not changed.
 */
export function suggestEscorts(week: Pick<Week, "lessons">, roster: readonly Pick<RosterMember, "id">[]): EscortSuggestion {
  const load = escortLoad(week);
  // the week as it would be: what the suggestion gives is checked against the next lessons, as a saved escort is
  const lessons: Lesson[] = week.lessons.map((l) => ({ ...l }));
  const waiting = lessons
    .filter(waitsForEscort)
    .sort((a, b) => a.day - b.day || a.start_min - b.start_min || a.id - b.id);
  const picks: EscortPick[] = [];
  const unfilled: number[] = [];
  for (const l of waiting) {
    let best: { id: number; load: number } | null = null;
    for (const r of roster) {
      const n = load.get(r.id) ?? 0;
      if (best && n >= best.load) continue; // the earlier in the list keeps a tie
      if (escortClashes({ lessons }, l, r.id).length > 0) continue;
      best = { id: r.id, load: n };
    }
    if (!best) {
      unfilled.push(l.id);
      continue;
    }
    l.escort_roster_id = best.id;
    load.set(best.id, best.load + 1);
    picks.push({ lessonId: l.id, rosterId: best.id });
  }
  return { picks, unfilled };
}
