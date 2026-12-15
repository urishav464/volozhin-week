// «אישורים» (the reset, phase 3): who may decide a payment/transport request, what the header's badge counts for each
// viewer, and the requests' rows with their pickup — pure, one rule for the approvals page, the lesson page's pay
// step, the old panel's payment stage and the transport board. The database decides (public.decide_payments): a global
// admin anywhere; else (v22) a member whose row OF the lesson's real, live edition is «צוות לוגיסטיקה» (logistics_staff;
// never an all-editions row — the review) — never the edition's admins or its logistics trainees, who see the requests
// and read the transports (maySeeTransports) but decide nothing. Vetting a speaker stays the global admin's (public.vet_speakers).
import type { LessonTransport } from "../data/commands";
import { isLogisticsRole, type Role } from "../data/types";
import { agreedPending, type PaymentRow, pendingPayments } from "./mine";
import type { Edition, Week } from "./types";

/** What the rule reads of who is looking (an `Actor` of src/screens/weekStore.tsx fits). */
export interface DecideActor {
  global: boolean;
  isAdmin: boolean;
  role: Role;
  /** The role of the member's row OF the edition on screen (members.edition_id = its id); null: none (the review). */
  editionRole: Role | null;
}

/** A real edition that is neither archived nor an archive: where an edition's own staff decide and read transports. */
const liveReal = (edition: Pick<Edition, "kind" | "status"> | null | undefined): boolean => !!edition && edition.kind === "real" && edition.status !== "archived";

/**
 * May this viewer approve or refuse a request in this edition — the rule of public.decide_payments (v22): a global admin
 * anywhere; a member whose row OF this edition (`editionRole` — never an all-editions row: the review) is «צוות
 * לוגיסטיקה», in a real, live edition. An edition's admin, a logistics trainee, content: never.
 */
export function mayDecide(actor: DecideActor, edition: Pick<Edition, "kind" | "status"> | null | undefined): boolean {
  if (actor.global) return true;
  return liveReal(edition) && actor.editionRole === "logistics_staff";
}

/**
 * Whose ONE transports read (public.get_transports_for) answers the edition's transports — app.may_see_transport for
 * the whole edition: a global admin anywhere; an admin or a logistics member (either role) of a real, live edition (a
 * handler alone reads their own lessons' — not this read's question). The transport board, the logistics home and
 * «השבוע»'s transports ask this before reading; deciding is mayDecide's (v22: no longer the same people).
 */
export function maySeeTransports(actor: DecideActor, edition: Pick<Edition, "kind" | "status"> | null | undefined): boolean {
  if (actor.global) return true;
  return liveReal(edition) && (actor.isAdmin || isLogisticsRole(actor.role));
}

/**
 * app.require_logistics in the browser — who writes the driver (set_transport_driver) and marks «נשלח לדפוס»
 * (set_reader_sent): logistics (either role) or an admin of the edition; an archived edition (or an archive) its admins only.
 */
export function mayLogisticsWrite(actor: Pick<DecideActor, "isAdmin" | "role">, edition: Pick<Edition, "kind" | "status">): boolean {
  return actor.isAdmin || (isLogisticsRole(actor.role) && edition.kind !== "archive" && edition.status !== "archived");
}

/** Who decides a request here, said to a viewer who sees it with no buttons (mayDecide false). */
export function decideNote(edition: Pick<Edition, "kind" | "status"> | null | undefined): string {
  return liveReal(edition) ? DECIDERS_NOTE : "אישור תשלום והסעה פתוח רק במחזור האמיתי של השנה.";
}

/** v22: who approves a payment (and the transport asked with it) in the year's real week — the global admin too. */
export const DECIDERS_NOTE = "את הבקשות מאשרים צוות לוגיסטיקה והמדריך/ה של כל המחזורים.";

/**
 * The header's badge, per viewer — what THIS viewer may act on: a global admin counts the speakers who agreed and wait
 * for the vetting and the requests; a «צוות לוגיסטיקה» member of a live real edition, the requests; anyone else nothing
 * (an edition's admin and a logistics trainee see the requests, but decide none of them).
 */
export function approvalsBadge(week: Week | null, actor: DecideActor): number {
  if (!week) return 0;
  return (actor.global ? agreedPending(week).length : 0) + (mayDecide(actor, week.edition) ? pendingPayments(week).length : 0);
}

/** A request on the approvals page: the lesson, its speaker and handler, and the pickup when the viewer may read it. */
export interface RequestRow extends PaymentRow {
  /** null: no transport row for the lesson in the read (not sent yet, not visible to this viewer, or the read failed). */
  pickup: Pick<LessonTransport, "pickup_address" | "pickup_time" | "pickup_min"> | null;
}

/** The requests waiting for a decision, by time, each with its lesson's pickup from ONE transports read (or none). */
export function requestRows(week: Week, transports: readonly LessonTransport[] | null): RequestRow[] {
  const byLesson = new Map((transports ?? []).map((t) => [t.lesson_id, t]));
  return pendingPayments(week).map((row) => {
    const t = row.lesson.transport === "none" ? undefined : byLesson.get(row.lesson.id);
    return { ...row, pickup: t ? { pickup_address: t.pickup_address, pickup_time: t.pickup_time, pickup_min: t.pickup_min } : null };
  });
}
