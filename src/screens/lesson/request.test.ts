import { describe, expect, it } from "vitest";
import { cleanTransportRequest } from "../../data/stageRules";
import type { Lesson, TransportDetails } from "../../domain/types";
import { NEED_AMOUNT, NEED_PICKUP, type PaymentInput, paymentPlan, type TransportInput, transportPlan } from "./request";

// v25: the payment and the transport are two requests — each its own plan, its own call.
type P = Pick<Lesson, "pay_amount" | "pay_none" | "approval" | "transport">;
type T = Pick<Lesson, "transport" | "start_min">;
const unpaid: P = { pay_amount: null, approval: "none", transport: "none" };
const noTransport: T = { transport: "none", start_min: 600 };
const nothingRead: TransportDetails = { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null, arranged: false };
const pay = (f: Partial<PaymentInput> = {}): PaymentInput => ({ kind: "none", amount: "", ...f });
const ride = (f: Partial<TransportInput> = {}): TransportInput => ({ transport: "none", address: null, time: null, ...f });

describe("paymentPlan: the payment alone", () => {
  it("v30: «בלי תשלום» is saved, with no transport too — once: saved, there is nothing to send", () => {
    expect(paymentPlan(unpaid, pay())).toMatchObject({ nothing: false, problem: null, amount: null, label: "שמירה: בלי תשלום", ok: "נשמר: בלי תשלום ובלי הסעה" });
    expect(paymentPlan({ ...unpaid, transport: "one_way" }, pay())).toMatchObject({ nothing: false, amount: null, ok: "נשמר: בלי תשלום" });
    expect(paymentPlan({ ...unpaid, pay_none: true }, pay())).toMatchObject({ nothing: true, amount: undefined });
    expect(paymentPlan({ ...unpaid, pay_none: true }, pay({ kind: "paid", amount: "300" }))).toMatchObject({ nothing: false, amount: 300 });
  });

  it("an amount: set_payment with it — the request goes to approval", () => {
    expect(paymentPlan(unpaid, pay({ kind: "paid", amount: "1,500 ₪" }))).toMatchObject({ value: 1500, nothing: false, label: "שליחה לאישור", amount: 1500, ok: "בקשת התשלום נשלחה לאישור" });
  });

  it("an amount that is not one: said beside the form, nothing sent", () => {
    expect(paymentPlan(unpaid, pay({ kind: "paid", amount: "" }))).toMatchObject({ problem: NEED_AMOUNT, amount: undefined });
    const bad = paymentPlan(unpaid, pay({ kind: "paid", amount: "12.5" }));
    expect(bad.value).toBe("bad");
    expect(bad.amount).toBeUndefined();
    expect(bad.problem).not.toBeNull();
  });

  it("an amount taken back: «בלי תשלום» is a save of its own — an amount of none", () => {
    expect(paymentPlan({ ...unpaid, pay_amount: 500, approval: "pending" }, pay())).toMatchObject({ nothing: false, amount: null, label: "שמירה: בלי תשלום", ok: "נשמר: בלי תשלום ובלי הסעה" });
  });

  it("the same amount again: nothing — unless it was rejected, then «בקשה מחדש» re-opens it", () => {
    expect(paymentPlan({ ...unpaid, pay_amount: 500, approval: "pending" }, pay({ kind: "paid", amount: "500" })).nothing).toBe(true);
    expect(paymentPlan({ ...unpaid, pay_amount: 500, approval: "rejected" }, pay({ kind: "paid", amount: "500" }))).toMatchObject({ nothing: false, label: "בקשה מחדש", amount: 500 });
  });
});

describe("transportPlan: nothing asked yet", () => {
  it("as it stands: nothing to send", () => {
    expect(transportPlan(noTransport, ride(), nothingRead)).toMatchObject({ pickupShown: false, nothing: true, patch: null, label: "ביטול ההסעה" });
  });

  it("a transport: both pickup fields are asked for, then one call — the kind, and the pickup with its minute", () => {
    expect(transportPlan(noTransport, ride({ transport: "round_trip" }), nothingRead).problem).toBe(NEED_PICKUP);
    expect(transportPlan(noTransport, ride({ transport: "round_trip", address: "רחוב לדוגמה 1" }), nothingRead).problem).toBe(NEED_PICKUP);
    expect(transportPlan(noTransport, ride({ transport: "round_trip", address: "  ", time: "08:00" }), nothingRead).problem).toBe(NEED_PICKUP);
    const p = transportPlan(noTransport, ride({ transport: "round_trip", address: " רחוב לדוגמה 1 ", time: "08:00" }), nothingRead);
    expect(p).toMatchObject({ problem: null, label: "בקשת הסעה", ok: "ההסעה התבקשה — הלוגיסטיקה תסדר אותה" });
    expect(p.patch).toEqual({ transport: "round_trip", pickup_address: "רחוב לדוגמה 1", pickup_time: "08:00", pickup_min: 480 });
    expect(cleanTransportRequest(p.patch!)).toEqual(p.patch);
  });

  it("a night lesson: the pickup's minute is on the grid's clock", () => {
    const p = transportPlan({ transport: "none", start_min: 1470 }, ride({ transport: "one_way", address: "כתובת לדוגמה", time: "00:05" }), nothingRead);
    expect(p.patch?.pickup_min).toBe(1445);
  });
});

describe("transportPlan: where the pickup may not be kept, or is still being read", () => {
  it("null (a practice or demo week): the kind alone is sent", () => {
    expect(transportPlan(noTransport, ride({ transport: "one_way" }), null)).toMatchObject({ pickupShown: false, problem: null, patch: { transport: "one_way" } });
  });

  it("undefined (loading, or the read failed): no pickup on the form, and nothing sent but a withdrawal (the review, L6)", () => {
    expect(transportPlan(noTransport, ride({ transport: "one_way" }), undefined)).toMatchObject({ pickupShown: false, patch: null });
    expect(transportPlan({ transport: "one_way", start_min: 600 }, ride({ transport: "round_trip" }), undefined).patch).toBeNull();
    expect(transportPlan({ transport: "one_way", start_min: 600 }, ride(), undefined).patch).toEqual({ transport: "none" });
  });
});

describe("transportPlan: a request already sent (not arranged — the form is closed once it is)", () => {
  const asked: T = { transport: "one_way", start_min: 600 };
  const saved: TransportDetails = { ...nothingRead, pickup_address: "רחוב לדוגמה 1", pickup_time: "08:15" };
  const asSent = ride({ transport: "one_way" });

  it("opened again as it is: the saved pickup on the form, nothing to send", () => {
    expect(transportPlan(asked, asSent, saved)).toMatchObject({ address: "רחוב לדוגמה 1", time: "08:15", nothing: true, patch: null });
  });

  it("only the pickup changed: the pickup alone — no kind, and no payment touched", () => {
    const p = transportPlan(asked, { ...asSent, time: "08:30" }, saved);
    expect(p).toMatchObject({ nothing: false, label: "שמירת השינוי", ok: "השינוי בהסעה נשמר" });
    expect(p.patch).toEqual({ pickup_address: "רחוב לדוגמה 1", pickup_time: "08:30", pickup_min: 510 });
  });

  it("the kind changed: the kind and the pickup together", () => {
    expect(transportPlan(asked, { ...asSent, transport: "round_trip" }, saved).patch).toEqual({ transport: "round_trip", pickup_address: "רחוב לדוגמה 1", pickup_time: "08:15", pickup_min: 495 });
  });

  it("a pickup an older screen wrote as words: the time input starts empty, and must be filled to send", () => {
    const p = transportPlan(asked, asSent, { ...saved, pickup_time: "אחרי השיעור" });
    expect(p.time).toBe("");
    expect(p.problem).toBe(NEED_PICKUP);
  });

  it("«בלי הסעה»: the withdrawal, alone (it deletes the pickup)", () => {
    const p = transportPlan(asked, ride(), saved);
    expect(p).toMatchObject({ pickupShown: false, patch: { transport: "none" }, label: "ביטול ההסעה", ok: "ההסעה בוטלה" });
    expect(cleanTransportRequest({ transport: "none" })).toEqual({ transport: "none" });
  });
});
