// What the lesson page's two requests send (TransportRequest.tsx), as plans: pure, so the rules are tested apart from the
// forms. v25 — the payment and the transport are two requests, each its own call (CONTRACT «v25»):
//   the payment — set_payment(lesson, version, amount): only when the amount changed, or a rejected one is asked again
//   (as it was, it re-opens it); «בלי תשלום» is an amount of none, saved once (v30: Lesson.pay_none);
//   the transport — set_transport_request(lesson, {transport, pickup_address, pickup_time, pickup_min}): the kind and the
//   pickup together (with its minute on the lesson's day) while it is not arranged; «בלי הסעה» withdraws it (the kind
//   alone). Where the caller may not keep a pickup (a practice or demo week: the read answered null), the kind alone.
import type { TransportRequestPatch } from "../../data/commands";
import { pickupInput, pickupMin } from "../../domain/pickup";
import type { Lesson, Transport, TransportDetails } from "../../domain/types";
import { NOTHING_NEEDED } from "../../domain/stages";
import { errorMessage } from "../../errors";
import { type AmountValue, amountValue } from "../stages/PaymentStage";

export const NEED_PICKUP = "צריך כתובת ושעת איסוף.";
export const NEED_AMOUNT = "צריך לכתוב את הסכום שסוכם, או לבחור «בלי תשלום (התנדבות)».";

/** The payment form as typed: «תשלום» or not, and the amount. */
export interface PaymentInput {
  kind: "none" | "paid";
  amount: string;
}

export interface PaymentPlan {
  value: AmountValue;
  /** Nothing to send: the button waits. */
  nothing: boolean;
  /** The button's name. */
  label: string;
  /** What stops the send, in the form's words; null when it may go. */
  problem: string | null;
  /** set_payment's amount, when it is sent. */
  amount: number | null | undefined;
  /** The toast once it went. */
  ok: string;
}

/** The payment's plan for the form as it stands (v25: the payment alone — 'pending' only with an amount). */
export function paymentPlan(l: Pick<Lesson, "pay_amount" | "pay_none" | "approval" | "transport">, f: PaymentInput): PaymentPlan {
  const value = amountValue(f.kind, f.amount);
  const changed = value !== l.pay_amount || (value === null && !l.pay_none);
  const again = l.approval === "rejected" && !changed && value != null;
  const problem = value === "empty" ? NEED_AMOUNT : value === "bad" ? errorMessage("bad_amount") : null;
  const sendable = problem == null && (changed || again);
  return {
    value,
    nothing: !changed && !again,
    label: again ? "בקשה מחדש" : value === null ? "שמירה: בלי תשלום" : "שליחה לאישור",
    problem,
    amount: sendable ? (value as number | null) : undefined,
    ok: value === null ? (l.transport === "none" ? `נשמר: ${NOTHING_NEEDED}` : "נשמר: בלי תשלום") : "בקשת התשלום נשלחה לאישור",
  };
}

/** The transport form as typed: the kind, and the pickup (null: not touched — what is saved stands). */
export interface TransportInput {
  transport: Transport;
  address: string | null;
  time: string | null;
}

export interface TransportPlan {
  /** The pickup fields are on the form (a transport is chosen, and the pickup was read and may be kept). */
  pickupShown: boolean;
  /** The pickup as the form shows it: what was typed, else what is saved. */
  address: string;
  time: string;
  nothing: boolean;
  label: string;
  problem: string | null;
  /** set_transport_request's patch, when it is sent. */
  patch: TransportRequestPatch | null;
  ok: string;
}

/**
 * The transport's plan for the form as it stands. `d`: the pickup as the caller may read it — undefined while it loads
 * or after its read failed (no pickup on the form, and nothing sent but a withdrawal), null when it is not theirs to
 * keep (a practice or demo week: the kind alone is sent).
 */
export function transportPlan(l: Pick<Lesson, "transport" | "start_min">, f: TransportInput, d: TransportDetails | null | undefined): TransportPlan {
  const pickupShown = f.transport !== "none" && d != null;
  const savedAddress = d?.pickup_address ?? "";
  const savedTime = pickupInput(d?.pickup_time);
  const address = f.address ?? savedAddress;
  const time = f.time ?? savedTime;
  const kindChanged = f.transport !== l.transport;
  const pickupChanged = pickupShown && (address.trim() !== savedAddress || time !== savedTime);
  const min = pickupShown ? pickupMin(time, l.start_min) : null;
  const problem = pickupShown && (!address.trim() || min == null) ? NEED_PICKUP : null;
  const withdraw = f.transport === "none";
  // the review (L6): a kind chosen while the pickup is not read (still loading, or the read failed) sends nothing — it
  // would go out with no address and no time
  const unread = !withdraw && d === undefined;
  const patch: TransportRequestPatch | null =
    problem != null || unread || (!kindChanged && !pickupChanged)
      ? null
      : withdraw
        ? { transport: "none" }
        : { ...(kindChanged ? { transport: f.transport } : {}), ...(pickupShown ? { pickup_address: address.trim(), pickup_time: time, pickup_min: min } : {}) };
  return {
    pickupShown,
    address,
    time,
    nothing: !kindChanged && !pickupChanged,
    label: withdraw ? "ביטול ההסעה" : l.transport === "none" ? "בקשת הסעה" : "שמירת השינוי",
    problem,
    patch,
    ok: withdraw ? "ההסעה בוטלה" : l.transport === "none" ? "ההסעה התבקשה — הלוגיסטיקה תסדר אותה" : "השינוי בהסעה נשמר",
  };
}
