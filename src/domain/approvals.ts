// «אישורים» (the reset, phase 3): who may decide a payment request, what the header's badge counts for each viewer, and
// the requests' rows — pure, one rule for the approvals page, the lesson page's pay step and the old panel's payment
// stage. The database decides (public.decide_payments): a global admin anywhere; else (v22) a member whose row OF the
// lesson's real, live edition is «צוות לוגיסטיקה» (logistics_staff; never an all-editions row — the review) — never the
// edition's admins or its logistics trainees, who see the requests and read the transports (maySeeTransports) but
// decide nothing. v25: a payment alone — a transport has no approval; logistics arrange it (mayArrangeTransport, the
// rule of set_transport_driver). Vetting a speaker stays the global admin's (public.vet_speakers).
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
 * app.require_logistics in the browser — who marks «שולם» (set_paid) and «נשלח לדפוס» (set_reader_sent): logistics
 * (either role) or an admin of the edition; an archived edition (or an archive) its admins only. (v18–v24 also the
 * driver: since v25 mayArrangeTransport.)
 */
export function mayLogisticsWrite(actor: Pick<DecideActor, "isAdmin" | "role">, edition: Pick<Edition, "kind" | "status">): boolean {
  return actor.isAdmin || (isLogisticsRole(actor.role) && edition.kind !== "archive" && edition.status !== "archived");
}

/**
 * v25: who arranges a transport, un-arranges and cancels it — the rule of set_transport_driver (app.require_transport_
 * logistics, then app.may_see_transport): a global admin anywhere; logistics (either role) of a real, live edition.
 * Never an edition's admin (the instructor: only logistics close a transport), never content.
 */
export function mayArrangeTransport(actor: Pick<DecideActor, "global" | "role">, edition: Pick<Edition, "kind" | "status"> | null | undefined): boolean {
  if (actor.global) return true;
  return liveReal(edition) && isLogisticsRole(actor.role);
}

/** Who decides a payment here, said to a viewer who sees it with no buttons (mayDecide false). */
export function decideNote(edition: Pick<Edition, "kind" | "status"> | null | undefined): string {
  return liveReal(edition) ? DECIDERS_NOTE : "אישור תשלום פתוח רק במחזור האמיתי של השנה.";
}

/** v22: who approves a payment in the year's real week — the global admin too. (v25: a transport has no approval.) */
export const DECIDERS_NOTE = "את התשלומים מאשרים צוות לוגיסטיקה והמדריך/ה של כל המחזורים.";

/**
 * The header's badge, per viewer — what THIS viewer may act on: a global admin counts the speakers who agreed and wait
 * for the vetting and the payment requests; a «צוות לוגיסטיקה» member of a live real edition, the payment requests;
 * anyone else nothing (an edition's admin and a logistics trainee see the requests, but decide none of them). v25:
 * payments only — a transport waits for no approval.
 */
export function approvalsBadge(week: Week | null, actor: DecideActor): number {
  if (!week) return 0;
  return (actor.global ? agreedPending(week).length : 0) + (mayDecide(actor, week.edition) ? pendingPayments(week).length : 0);
}

/** A payment request on the approvals page: the lesson, its speaker and its handler (v25: no pickup — a payment alone). */
export type RequestRow = PaymentRow;

/** The payment requests waiting for a decision, by time. */
export function requestRows(week: Week): RequestRow[] {
  return pendingPayments(week);
}
