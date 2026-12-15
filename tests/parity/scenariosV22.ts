// v22's scenarios (docs/CONTRACT.md «v22 — «צוות לוגיסטיקה»»): `logistics_staff` (S) is logistics (L) in everything —
// the driver, «שולם», the transports' read, מכריכה לכריכה's registration, the sign-up link, the escorts — and what
// logistics never does, neither does S (a request, the grid, a group, the other links); and S alone of the edition's
// staff decides a payment (and, until the transports are logistics' own, the transport asked with it) — the edition's
// admin (E) and its logistics trainee (L) are refused, the role before anything else. Every step pinned (`is`), so a
// twin that agrees with the other on a WRONG answer still fails. Synthetic only.
import type { Step } from "./fixture";

const NOW = Date.now();
const isoIn = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

export const V22: Record<string, Step[]> = {
  "v22 «צוות לוגיסטיקה»: decides the request, then does what logistics does — and nothing logistics does not": [
    { as: "A", propose: "אלפא", cell: [1, 510, 600], is: "ok" },
    { as: "A", close: "אלפא", at: [1, 510], is: "ok" },
    { as: "A", pay: [1, 510], amount: 400, transport: "round_trip", is: "ok" },
    { as: "A", transportRequest: [1, 510], fields: { pickup_address: "כתובת לדוגמה", pickup_min: 435 }, is: "ok" },
    // the request waits: both logistics roles read it, neither may write it
    { as: "L", readTransport: [1, 510], is: "seen|addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false" },
    { as: "S", readTransport: [1, 510], is: "seen|addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false" },
    { as: "S", readTransports: true, is: "1|510-600|בית מדרש|addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false|ap=pending|min=435" },
    { as: "S", transportRequest: [1, 510], fields: { pickup_min: 440 }, is: "forbidden" }, // the handler's part
    { as: "S", pay: [1, 510], amount: 500, transport: "round_trip", is: "forbidden" }, // never asks
    { as: "S", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה" }, is: "transport_hidden" }, // it waits
    // the decision: the staff of «צוות לוגיסטיקה» alone (and the instructor)
    { as: "E", decide: [[1, 510]], decision: "approved", is: "forbidden" },
    { as: "L", decide: [[1, 510]], decision: "approved", is: "forbidden" },
    { as: "S", decide: [[1, 510]], decision: "approved", note: "אושר (נתון לדוגמה)", is: "ok" },
    // after it: the driver and «שולם», by either logistics role
    { as: "S", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "ok" },
    { as: "L", transportDriver: [1, 510], fields: { driver_phone: "555 0100 99" }, is: "ok" },
    { as: "S", paid: [1, 510], value: true, is: "ok" },
    { as: "L", paid: [1, 510], value: false, is: "ok" },
    { as: "S", readTransports: true, is: "1|510-600|בית מדרש|addr=כתובת לדוגמה|time=-|drv=נהג/ת לדוגמה|ph=555 0100 99|arr=true|ap=approved|min=435" },
    // the escorts and מכריכה לכריכה's registration, as logistics
    { as: "S", escort: [1, 510], trainee: "חניכה לדוגמה", selfIntro: false, note: "הערה לדוגמה", is: "ok" },
    { as: "E", kkAdd: "א", fields: { title: "ספר א", place: "הדשא", capacity: 3 }, is: "ok" },
    { as: "S", kkAdd: "ב", fields: { title: "ספר ב" }, is: "forbidden" }, // the groups stay the admins'
    { as: "S", kkUpdate: "א", patch: { capacity: 4 }, is: "forbidden" },
    { as: "S", kkWindow: [isoIn(-1), isoIn(3)], is: "ok" },
    { as: "S", issue: "kk_signup", name: "k", is: "ok" },
    { as: "S", issue: "schedule", name: "x", is: "forbidden" }, // the other links stay the admins'
    { as: "S", kkPlace: "א", trainee: "חניך/ה שלישי/ת לדוגמה", is: "ok" },
    { as: "S", kkUnplace: "חניך/ה שלישי/ת לדוגמה", is: "ok" },
    { as: "S", revoke: "k", is: "ok" },
    // the grid is the editors'
    { as: "S", propose: "בטא", cell: [2, 510, 600], is: "forbidden" },
    // an archived edition: its admins' alone — S as L
    { archive: true },
    { as: "S", paid: [1, 510], value: true, is: "archived" },
    { as: "S", kkWindow: [null, null], is: "archived" },
    { as: "S", escort: [1, 510], trainee: "חניך לדוגמה", selfIntro: false, is: "archived" },
    { as: "S", readTransports: true, is: "none" },
  ],
};
