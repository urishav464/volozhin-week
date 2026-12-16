// «אישורים» (the reset, phase 3): who may decide a request (public.decide_payments' rule — v22: «צוות לוגיסטיקה» and a
// global admin), who reads the edition's transports (maySeeTransports — no longer the same people), the header's badge
// per viewer, and the requests' rows with the pickup from one transports read.
import { describe, expect, it } from "vitest";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek } from "../testing/week";
import { approvalsBadge, DECIDERS_NOTE, type DecideActor, decideNote, mayArrangeTransport, mayDecide, mayLogisticsWrite, maySeeTransports, requestRows } from "./approvals";
import type { Edition, Week } from "./types";

const globalAdmin: DecideActor = { global: true, isAdmin: true, role: "admin", editionRole: null };
const editionAdmin: DecideActor = { global: false, isAdmin: true, role: "admin", editionRole: "admin" };
const logistics: DecideActor = { global: false, isAdmin: false, role: "logistics", editionRole: "logistics" };
const staff: DecideActor = { global: false, isAdmin: false, role: "logistics_staff", editionRole: "logistics_staff" };
const trainee: DecideActor = { global: false, isAdmin: false, role: "content", editionRole: "content" };
/** The review: an all-editions «צוות לוגיסטיקה» row, and no row of the edition on screen. */
const staffEverywhere: DecideActor = { global: false, isAdmin: false, role: "logistics_staff", editionRole: null };

const edition = (kind: Edition["kind"], status: Edition["status"] = "planning") => ({ kind, status });
const ELSEWHERE = [edition("real", "archived"), edition("demo"), edition("practice"), edition("archive"), null];

describe("mayDecide (v22 — public.decide_payments)", () => {
  it("a global admin anywhere — a demo, a practice week, an archive", () => {
    for (const e of [edition("real"), edition("demo"), edition("practice"), edition("archive"), edition("real", "archived"), null]) expect(mayDecide(globalAdmin, e)).toBe(true);
  });

  it("«צוות לוגיסטיקה» only in a real, live edition", () => {
    expect(mayDecide(staff, edition("real"))).toBe(true);
    expect(mayDecide(staff, edition("real", "active"))).toBe(true);
    for (const e of ELSEWHERE) expect(mayDecide(staff, e)).toBe(false);
  });

  it("the review: by the member's row OF the edition — an all-editions staff row decides nowhere (and reads the transports, as logistics)", () => {
    for (const e of [edition("real"), ...ELSEWHERE]) expect(mayDecide(staffEverywhere, e)).toBe(false);
    expect(maySeeTransports(staffEverywhere, edition("real"))).toBe(true);
    // a staff row here under any other answer of app.my_role still decides here
    expect(mayDecide({ ...trainee, editionRole: "logistics_staff" }, edition("real"))).toBe(true);
    expect(approvalsBadge(waiting("real"), staffEverywhere)).toBe(0);
  });

  it("an edition's admin, a logistics trainee and content never — their own live real week too (v18–v21 the first two did)", () => {
    for (const a of [editionAdmin, logistics, trainee]) {
      expect(mayDecide(a, edition("real"))).toBe(false);
      expect(mayDecide(a, edition("real", "active"))).toBe(false);
      for (const e of ELSEWHERE) expect(mayDecide(a, e)).toBe(false);
    }
  });
});

describe("maySeeTransports — whom get_transports_for answers the edition's transports", () => {
  it("a global admin anywhere; an edition's admin and both logistics roles in a real, live edition; content never", () => {
    for (const e of [edition("real"), edition("practice"), edition("archive"), null]) expect(maySeeTransports(globalAdmin, e)).toBe(true);
    for (const a of [editionAdmin, logistics, staff]) {
      expect(maySeeTransports(a, edition("real"))).toBe(true);
      for (const e of ELSEWHERE) expect(maySeeTransports(a, e)).toBe(false);
    }
    expect(maySeeTransports(trainee, edition("real"))).toBe(false);
  });

  it("reading is not deciding: the admin and the logistics trainee read what they no longer decide", () => {
    for (const a of [editionAdmin, logistics]) expect([maySeeTransports(a, edition("real")), mayDecide(a, edition("real"))]).toEqual([true, false]);
    expect([maySeeTransports(staff, edition("real")), mayDecide(staff, edition("real"))]).toEqual([true, true]);
  });
});

describe("mayLogisticsWrite (app.require_logistics)", () => {
  it("both logistics roles and an admin; an archived edition or an archive its admins' alone; content never", () => {
    for (const a of [logistics, staff, editionAdmin]) expect(mayLogisticsWrite(a, edition("real"))).toBe(true);
    for (const a of [logistics, staff]) {
      expect(mayLogisticsWrite(a, edition("practice"))).toBe(true);
      expect(mayLogisticsWrite(a, edition("real", "archived"))).toBe(false);
      expect(mayLogisticsWrite(a, edition("archive"))).toBe(false);
    }
    expect(mayLogisticsWrite(editionAdmin, edition("archive"))).toBe(true);
    expect(mayLogisticsWrite(trainee, edition("real"))).toBe(false);
  });
});

describe("mayArrangeTransport (v25 — set_transport_driver: app.require_transport_logistics)", () => {
  it("a global admin anywhere; both logistics roles in a real, live edition — an all-editions row too (its role is the edition's answer)", () => {
    for (const e of [edition("real"), ...ELSEWHERE]) expect(mayArrangeTransport(globalAdmin, e)).toBe(true);
    for (const a of [logistics, staff, staffEverywhere]) {
      expect(mayArrangeTransport(a, edition("real"))).toBe(true);
      expect(mayArrangeTransport(a, edition("real", "active"))).toBe(true);
      for (const e of ELSEWHERE) expect(mayArrangeTransport(a, e)).toBe(false);
    }
  });

  it("an edition's admin never (the instructor asks, logistics arrange), nor content — though the admin reads it", () => {
    for (const a of [editionAdmin, trainee]) for (const e of [edition("real"), ...ELSEWHERE]) expect(mayArrangeTransport(a, e)).toBe(false);
    expect(maySeeTransports(editionAdmin, edition("real"))).toBe(true);
    // arranging is not deciding a payment: the logistics trainee arranges, and decides none
    expect([mayArrangeTransport(logistics, edition("real")), mayDecide(logistics, edition("real"))]).toEqual([true, false]);
  });
});

describe("decideNote — the line beside a request with no buttons", () => {
  it("in the year's real week: who decides; elsewhere: that it is not decided there (v25: a payment's alone)", () => {
    expect(decideNote(edition("real"))).toBe(DECIDERS_NOTE);
    // the review: the global admin decides too, and the line says so
    expect(DECIDERS_NOTE).toBe("את התשלומים מאשרים צוות לוגיסטיקה והמדריך/ה של כל המחזורים.");
    for (const e of ELSEWHERE) expect(decideNote(e)).toBe("אישור תשלום פתוח רק במחזור האמיתי של השנה.");
  });
});

/** A week with one request waiting and one speaker who agreed and waits for the vetting. */
function waiting(kind: Edition["kind"]): Week {
  const w = emptyWeek();
  w.edition.kind = kind;
  const s = addSpeaker(w, "f", "א");
  addApproach(w, s, "positive");
  closeWith(w, addLesson(w, 0, 870, 960, { pay_amount: 300, approval: "pending" }), s);
  const agreed = addSpeaker(w, "m", "ב");
  agreed.vetted = "pending";
  addApproach(w, agreed, "positive");
  return w;
}

describe("approvalsBadge", () => {
  it("a global admin: the vetting and the requests", () => {
    expect(approvalsBadge(waiting("demo"), globalAdmin)).toBe(2);
    expect(approvalsBadge(waiting("real"), globalAdmin)).toBe(2);
  });

  it("«צוות לוגיסטיקה» of a live real edition: the requests only; elsewhere nothing", () => {
    expect(approvalsBadge(waiting("real"), staff)).toBe(1);
    expect(approvalsBadge(waiting("demo"), staff)).toBe(0);
    const archived = waiting("real");
    archived.edition.status = "archived";
    expect(approvalsBadge(archived, staff)).toBe(0);
  });

  it("an edition's admin and a logistics trainee: nothing — they see the requests, and decide none (v22)", () => {
    for (const a of [editionAdmin, logistics]) expect(approvalsBadge(waiting("real"), a)).toBe(0);
  });

  it("a trainee, or no week loaded yet: nothing", () => {
    expect(approvalsBadge(waiting("real"), trainee)).toBe(0);
    expect(approvalsBadge(null, globalAdmin)).toBe(0);
  });

  it("counts who agreed and waits for the vetting — not every speaker waiting for it", () => {
    const w = emptyWeek();
    const s = addSpeaker(w, "f", "א");
    addApproach(w, s, "positive");
    closeWith(w, addLesson(w, 0, 870, 960, { pay_amount: 300, approval: "pending" }), s);
    expect(approvalsBadge(w, globalAdmin)).toBe(1);
    const [agreed, toCall] = [addSpeaker(w, "f", "ב"), addSpeaker(w, "m", "ג")];
    Object.assign(addSpeaker(w, null, "ד"), { vetted: "pending" }); // no approach this edition
    agreed.vetted = toCall.vetted = "pending";
    const a = addApproach(w, agreed, "approached");
    addApproach(w, toCall, "claimed");
    expect(approvalsBadge(w, globalAdmin)).toBe(1); // nobody of them agreed yet
    a.status = "positive";
    expect(approvalsBadge(w, globalAdmin)).toBe(2);
    agreed.vetted = "approved";
    expect(approvalsBadge(w, globalAdmin)).toBe(1);
  });
});

describe("requestRows (v25: payments only)", () => {
  it("the pending payment requests by time — a transport is none of them, asked or not", () => {
    const w = emptyWeek();
    const [a, b, c] = ["א", "ב", "ג"].map((n) => addSpeaker(w, "f", n));
    [a, b, c].forEach((s) => addApproach(w, s, "positive"));
    const later = closeWith(w, addLesson(w, 2, 510, 600, { pay_amount: 450, approval: "pending" }), a);
    const sooner = closeWith(w, addLesson(w, 0, 870, 960, { transport: "round_trip", pay_amount: 200, approval: "pending" }), b);
    closeWith(w, addLesson(w, 1, 510, 600, { transport: "one_way" }), c); // a transport alone: nothing to decide
    closeWith(w, addLesson(w, 3, 510, 600, { pay_amount: 300, transport: "one_way", approval: "approved" }), c); // decided: not a request

    const rows = requestRows(w);
    expect(rows.map((r) => r.lesson.id)).toEqual([sooner.id, later.id]);
    expect(rows[0].speaker?.name).toBe("ב");
    expect(rows.every((r) => !("pickup" in r))).toBe(true); // no pickup on the approvals page
  });

  it("the badge counts the same: a transport asked adds nothing", () => {
    const w = waiting("real");
    closeWith(w, addLesson(w, 1, 510, 600, { transport: "round_trip" }), w.speakers[0]);
    expect(approvalsBadge(w, staff)).toBe(1);
  });
});
