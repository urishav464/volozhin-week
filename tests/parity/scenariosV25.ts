// v25's scenarios (docs/CONTRACT.md «v25 — the transports are logistics' own»): a transport has its own state with no
// approval step — asked, changed and withdrawn by the handler (or the edition's admin) until logistics arrange it; then
// refused (`transport_arranged`) until logistics un-arrange or cancel it — and the approval is the payment's alone.
// Every step pinned (`is`), so a twin that agrees with the other on a WRONG answer still fails. Synthetic only.
import type { Step } from "./fixture";

/** A get_transports_for line of lesson [1, 510]. */
const line = (rest: string) => `1|510-600|בית מדרש|${rest}`;

export const V25: Record<string, Step[]> = {
  "v25 a transport: requested, changed while requested, arranged, refused once arranged, un-arranged, cancelled": [
    { as: "A", propose: "אלפא", cell: [1, 510, 600], is: "ok" },
    { as: "A", close: "אלפא", at: [1, 510], is: "ok" },
    // request: the kind and the pickup in one call — «התבקשה»
    { as: "A", transportRequest: [1, 510], fields: { transport: "round_trip", pickup_address: "כתובת לדוגמה", pickup_time: "07:15", pickup_min: 435 }, is: "ok" },
    { as: "L", readTransports: true, is: line("addr=כתובת לדוגמה|time=07:15|drv=-|ph=-|arr=false|st=requested|min=435") },
    { as: "S", readTransport: [1, 510], is: "seen|addr=כתובת לדוגמה|time=07:15|drv=-|ph=-|arr=false" },
    { as: "B", readTransport: [1, 510], is: "hidden" },
    // no approval: nothing to decide, by anyone
    { as: "S", decide: [[1, 510]], decision: "approved", is: "stale" },
    { as: "admin", decide: [[1, 510]], decision: "approved", is: "stale" },
    // change while requested: the handler and the edition's admin
    { as: "A", transportRequest: [1, 510], fields: { transport: "one_way", pickup_time: "07:00", pickup_min: 420 }, is: "ok" },
    { as: "E", transportRequest: [1, 510], fields: { pickup_address: "כתובת אחרת לדוגמה" }, is: "ok" },
    { as: "B", transportRequest: [1, 510], fields: { pickup_min: 400 }, is: "not_handler" },
    { as: "L", transportRequest: [1, 510], fields: { pickup_min: 400 }, is: "forbidden" },
    { as: "L", readTransports: true, is: line("addr=כתובת אחרת לדוגמה|time=07:00|drv=-|ph=-|arr=false|st=requested|min=420") },
    // arrange: logistics (either role) or a global admin — never the handler or the edition's admin
    { as: "A", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "forbidden" },
    { as: "E", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "forbidden" },
    { as: "L", transportDriver: [1, 510], fields: { arranged: true }, is: "bad_value" }, // a driver, first
    { as: "L", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", driver_phone: "555 0100 25", pickup_time: "06:50", pickup_min: 410, arranged: true }, is: "ok" },
    { as: "L", readTransports: true, is: line("addr=כתובת אחרת לדוגמה|time=06:50|drv=נהג/ת לדוגמה|ph=555 0100 25|arr=true|st=arranged|min=410") },
    { as: "A", readTransport: [1, 510], is: "seen|addr=כתובת אחרת לדוגמה|time=06:50|drv=נהג/ת לדוגמה|ph=555 0100 25|arr=true" },
    // refused change once arranged — the handler, the edition's admin, a withdrawal, a reopen
    { as: "A", transportRequest: [1, 510], fields: { pickup_min: 400 }, is: "transport_arranged" },
    { as: "E", transportRequest: [1, 510], fields: { transport: "round_trip" }, is: "transport_arranged" },
    { as: "A", transportRequest: [1, 510], fields: { transport: "none" }, is: "transport_arranged" },
    { as: "A", reopen: [1, 510], is: "transport_arranged" },
    // edited while arranged, by logistics
    { as: "S", transportDriver: [1, 510], fields: { driver_phone: "555 0100 26" }, is: "ok" },
    { as: "S", transportDriver: [1, 510], fields: { pickup_min: null }, is: "bad_value" }, // never arranged with no time
    // un-arrange: back to «התבקשה», the driver cleared — and the handler changes it again
    { as: "S", transportDriver: [1, 510], fields: { arranged: false }, is: "ok" },
    { as: "L", readTransports: true, is: line("addr=כתובת אחרת לדוגמה|time=06:50|drv=-|ph=-|arr=false|st=requested|min=410") },
    { as: "A", transportRequest: [1, 510], fields: { transport: "round_trip" }, is: "ok" },
    // arranged again, then cancelled by logistics: none, the row gone
    { as: "admin", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "ok" },
    { as: "L", transportDriver: [1, 510], fields: { cancel: true }, is: "ok" },
    { as: "L", readTransports: true, is: "none" },
    { as: "L", readTransport: [1, 510], is: "hidden" }, // none asked: nothing of logistics'
    { as: "A", readTransport: [1, 510], is: "seen|addr=-|time=-|drv=-|ph=-|arr=false" },
    { as: "L", transportDriver: [1, 510], fields: { cancel: true }, is: "no_transport" },
    // asked again — and withdrawn by the handler while requested
    { as: "A", transportRequest: [1, 510], fields: { transport: "one_way" }, is: "ok" },
    { as: "A", transportRequest: [1, 510], fields: { transport: "none" }, is: "ok" },
    { as: "admin", readTransports: true, is: "none" },
    {
      log: ["transport"],
      is: [
        "transport|lessons|1|510-600|בית מדרש|by=A|{\"fields\":[\"transport\",\"pickup_address\",\"pickup_time\",\"pickup_min\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=A|{\"fields\":[\"transport\",\"pickup_time\",\"pickup_min\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=E|{\"fields\":[\"pickup_address\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=L|{\"fields\":[\"driver_name\",\"driver_phone\",\"arranged\",\"pickup_time\",\"pickup_min\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=S|{\"fields\":[\"driver_phone\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=S|{\"fields\":[\"driver_name\",\"driver_phone\",\"arranged\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=A|{\"fields\":[\"transport\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=admin|{\"fields\":[\"driver_name\",\"arranged\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=L|{\"fields\":[\"transport\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=A|{\"fields\":[\"transport\"]}",
        "transport|lessons|1|510-600|בית מדרש|by=A|{\"fields\":[\"transport\"]}",
      ].join(" ; "),
    },
  ],

  "v25 payment decisions without the transport: 'pending' only with an amount; a transport's change never touches the approval": [
    { as: "A", propose: "אלפא", cell: [1, 510, 600], is: "ok" },
    { as: "A", close: "אלפא", at: [1, 510], is: "ok" },
    { as: "A", transportRequest: [1, 510], fields: { transport: "round_trip", pickup_min: 435 }, is: "ok" },
    { as: "S", decide: [[1, 510]], decision: "approved", is: "stale" }, // a transport alone: nothing waits
    { as: "A", pay: [1, 510], amount: 400, is: "ok" }, // an amount: it waits
    { as: "S", decide: [[1, 510]], decision: "approved", is: "ok" },
    // the transport changes, is arranged, un-arranged, cancelled: the payment stays approved (lessonLine's `ap=`)
    { as: "A", transportRequest: [1, 510], fields: { transport: "one_way" }, is: "ok" },
    { as: "L", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "ok" },
    { as: "S", decide: [[1, 510]], decision: "rejected", is: "stale" }, // still decided: nothing new to decide
    { as: "L", transportDriver: [1, 510], fields: { cancel: true }, is: "ok" },
    { as: "L", paid: [1, 510], value: true, is: "ok" }, // the approved amount is paid, the transport gone
    // a payment refused leaves the transport as it is, and logistics' sight of it
    { as: "L", paid: [1, 510], value: false, is: "ok" },
    { as: "A", pay: [1, 510], amount: 500, is: "ok" },
    { as: "A", transportRequest: [1, 510], fields: { transport: "round_trip", pickup_address: "כתובת לדוגמה", pickup_min: 435 }, is: "ok" },
    { as: "S", decide: [[1, 510]], decision: "rejected", note: "לא מאושר (נתון לדוגמה)", is: "ok" },
    { as: "L", readTransports: true, is: line("addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false|st=requested|min=435") },
    { as: "A", sent: [1, 510], is: "approval_rejected" }, // the message waits for the payment, never for the transport
    { as: "A", pay: [1, 510], amount: 500, is: "ok" }, // asked again
    { as: "A", sent: [1, 510], is: "approval_pending" },
    { as: "S", decide: [[1, 510]], decision: "approved", is: "ok" },
    { as: "A", sent: [1, 510], is: "ok" }, // the transport still «התבקשה»: the message says logistics will arrange it
    // none asked: 'none'
    { as: "E", paid: [1, 510], value: false, is: "ok" },
    { as: "A", pay: [1, 510], amount: null, is: "ok" },
    { as: "S", decide: [[1, 510]], decision: "approved", is: "stale" },
    { as: "L", readTransports: true, is: line("addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false|st=requested|min=435") },
  ],

  // the review of d90a386: M1 a move of an arranged lesson, L3 logistics fix an arranged transport's address and kind,
  // L4 the edition admin's reopen of an arranged lesson — each logged
  "v25 review: an arranged lesson moved to another day or start — refused to the handler, «התבקשה» again by an admin (a room-only move keeps it); logistics fix an arranged transport's address and kind; a reopen that removes it is logged": [
    { as: "A", propose: "אלפא", cell: [1, 510, 600], is: "ok" },
    { as: "A", close: "אלפא", at: [1, 510], is: "ok" },
    { as: "A", transportRequest: [1, 510], fields: { transport: "round_trip", pickup_address: "כתובת לדוגמה", pickup_time: "07:15", pickup_min: 435 }, is: "ok" },
    { as: "L", transportDriver: [1, 510], fields: { driver_name: "נהג/ת לדוגמה", driver_phone: "555 0100 25", arranged: true }, is: "ok" },
    // L3: the address and the kind, by logistics, the driver kept — «none» is cancel's word; nobody else
    { as: "L", transportDriver: [1, 510], fields: { pickup_address: "כתובת מתוקנת לדוגמה", transport: "one_way" }, is: "ok" },
    { as: "L", transportDriver: [1, 510], fields: { transport: "none" }, is: "bad_value" },
    { as: "L", transportDriver: [1, 510], fields: { transport: "both" }, is: "bad_value" },
    { as: "A", transportDriver: [1, 510], fields: { pickup_address: "כתובת אחרת לדוגמה" }, is: "forbidden" },
    { as: "E", transportDriver: [1, 510], fields: { transport: "round_trip" }, is: "forbidden" },
    { as: "L", readTransports: true, is: line("addr=כתובת מתוקנת לדוגמה|time=07:15|drv=נהג/ת לדוגמה|ph=555 0100 25|arr=true|st=arranged|min=435") },
    // M1: another room only — anyone's, still arranged
    { as: "A", move: [1, 510], to: [1, 510, 600, "כיתה"], is: "ok" },
    { as: "L", readTransports: true, is: "1|510-600|כיתה|addr=כתובת מתוקנת לדוגמה|time=07:15|drv=נהג/ת לדוגמה|ph=555 0100 25|arr=true|st=arranged|min=435" },
    // the second review: another day or start is refused to the handler — the lock holds, nothing written
    { as: "A", move: [1, 510, "כיתה"], to: [1, 600, 690, "כיתה"], is: "transport_arranged" },
    { as: "A", move: [1, 510, "כיתה"], to: [3, 870, 960], is: "transport_arranged" },
    { as: "L", readTransports: true, is: "1|510-600|כיתה|addr=כתובת מתוקנת לדוגמה|time=07:15|drv=נהג/ת לדוגמה|ph=555 0100 25|arr=true|st=arranged|min=435" },
    // the edition's admin: another start — «התבקשה», the driver cleared, the address and the time kept
    { as: "E", move: [1, 510, "כיתה"], to: [1, 600, 690, "כיתה"], is: "ok" },
    { as: "L", readTransports: true, is: "1|600-690|כיתה|addr=כתובת מתוקנת לדוגמה|time=07:15|drv=-|ph=-|arr=false|st=requested|min=435" },
    // arranged again, then another day — by the global admin
    { as: "L", transportDriver: [1, 600, "כיתה"], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "ok" },
    { as: "admin", move: [1, 600, "כיתה"], to: [3, 870, 960], is: "ok" },
    { as: "L", readTransports: true, is: "3|870-960|בית מדרש|addr=כתובת מתוקנת לדוגמה|time=07:15|drv=-|ph=-|arr=false|st=requested|min=435" },
    { as: "A", transportRequest: [3, 870], fields: { pickup_time: "13:15", pickup_min: 795 }, is: "ok" }, // the handler's to change again
    // L4: the edition's admin reopens it arranged — the transport goes, and the log says so
    { as: "L", transportDriver: [3, 870], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "ok" },
    { as: "E", reopen: [3, 870], is: "ok" },
    { as: "admin", readTransports: true, is: "none" },
    {
      log: ["transport"],
      is: [
        "transport|lessons|3|870-960|בית מדרש|by=A|{\"fields\":[\"transport\",\"pickup_address\",\"pickup_time\",\"pickup_min\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=L|{\"fields\":[\"driver_name\",\"driver_phone\",\"arranged\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=L|{\"fields\":[\"transport\",\"pickup_address\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=E|{\"fields\":[\"driver_name\",\"driver_phone\",\"arranged\"],\"via\":\"move\"}",
        "transport|lessons|3|870-960|בית מדרש|by=L|{\"fields\":[\"driver_name\",\"arranged\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=admin|{\"fields\":[\"driver_name\",\"arranged\"],\"via\":\"move\"}",
        "transport|lessons|3|870-960|בית מדרש|by=A|{\"fields\":[\"pickup_time\",\"pickup_min\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=L|{\"fields\":[\"driver_name\",\"arranged\"]}",
        "transport|lessons|3|870-960|בית מדרש|by=E|{\"fields\":[\"transport\"],\"via\":\"reopen\"}",
      ].join(" ; "),
    },
  ],
};
