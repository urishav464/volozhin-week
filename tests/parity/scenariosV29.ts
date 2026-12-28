// v29's scenarios (docs/CONTRACT.md «v29 — a second handler»): the speaker's handler (or an edition's admin) names one
// more member who handles the speaker beside them. Both read and write the contacts, record the call, place, close and
// work on the closed lesson; only the handler and the admin choose who handles (a hand-over, the second) — the second may
// step down. Every step pinned (`is`). Synthetic only.
import type { Step } from "./fixture";

const SEEN = "seen|p=טלפון לדוגמה|e=-|s=נתון לדוגמה|n=-";
/** A's speaker, with B beside them. */
const SHARED: Step[] = [
  { as: "A", claim: "אלפא", is: "ok" },
  { as: "A", second: "אלפא", to: "B", is: "ok" },
];

export const V29: Record<string, Step[]> = {
  "v29 the second handler does what the handler does: contacts, the call, placing, closing, the closed lesson — a third member nothing": [
    { as: "A", claim: "אלפא", is: "ok" },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "B", propose: "אלפא", cell: [2, 510, 600], is: "approach_owned" },
    { as: "A", second: "אלפא", to: "B", is: "ok" },
    { as: "B", readContacts: "אלפא", is: SEEN },
    { as: "A", readContacts: "אלפא", is: SEEN },
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "B", setContacts: "אלפא", secretary_note: "נתון אחר לדוגמה", is: "ok" },
    { as: "B", claim: "אלפא", is: "ok" }, // already theirs: nothing changes
    { as: "C", claim: "אלפא", is: "approach_owned" },
    { as: "B", propose: "אלפא", cell: [2, 510, 600], is: "ok" },
    { as: "C", propose: "אלפא", cell: [2, 870, 960], is: "approach_owned" },
    { as: "B", setStatus: "אלפא", status: "positive", is: "ok" },
    { as: "C", setStatus: "אלפא", status: "approached", is: "not_handler" },
    { as: "B", updateSpeaker: "אלפא", patch: { public_bio: "תיאור לדוגמה" }, is: "ok" },
    { as: "B", publicOk: "אלפא", ok: true, is: "ok" },
    { as: "C", close: "אלפא", at: [2, 510], is: "forbidden" },
    { as: "B", setPitch: "אלפא", at: [2, 510], state: "declined", is: "ok" },
    { as: "B", setPitch: "אלפא", at: [2, 510], state: "candidate", is: "ok" },
    { as: "B", close: "אלפא", at: [2, 510], is: "ok" },
    { as: "B", pay: [2, 510], amount: 300, is: "ok" },
    { as: "A", pay: [2, 510], amount: 350, is: "ok" },
    { as: "C", pay: [2, 510], amount: 200, is: "not_handler" },
    { as: "B", transportRequest: [2, 510], fields: { transport: "one_way", pickup_address: "כתובת לדוגמה" }, is: "ok" },
    { as: "B", readTransport: [2, 510], is: "seen|addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false" },
    { as: "C", readTransport: [2, 510], is: "hidden" },
    { as: "B", reopen: [2, 510], is: "ok" },
    { as: "B", unpropose: "אלפא", at: [2, 510], is: "ok" },
  ],

  "v29 who names the second: the handler or an admin, one who may handle, never the handler — the second steps down": [
    { as: "A", second: "אלפא", to: "B", is: "stale" }, // no approach yet
    { as: "A", claim: "אלפא", is: "ok" },
    { as: "B", second: "אלפא", to: "B", is: "not_handler" },
    { as: "L", second: "אלפא", to: "B", is: "forbidden" },
    { as: "A", second: "אלפא", to: "A", is: "bad_member" },
    { as: "A", second: "אלפא", to: "L", is: "bad_member" },
    { as: "E", second: "אלפא", to: "S", is: "bad_member" },
    { as: "A", second: "אלפא", to: "B", staleBy: 1, is: "stale" },
    { as: "A", second: "אלפא", to: "B", is: "ok" },
    { as: "A", second: "אלפא", to: "B", is: "ok" }, // the same: nothing
    { as: "B", second: "אלפא", to: "C", is: "not_handler" }, // the second chooses nobody
    { as: "C", second: "אלפא", to: null, is: "not_handler" },
    { as: "B", handOver: "אלפא", to: "C", is: "not_handler" },
    { as: "B", second: "אלפא", to: null, is: "ok" },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "E", second: "אלפא", to: "C", is: "ok" },
    { as: "A", second: "אלפא", to: "B", is: "ok" }, // changed at once
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "A", second: "אלפא", to: null, is: "ok" },
    { as: "A", second: "אלפא", to: null, is: "ok" },
    {
      log: ["second"],
      is: [
        "second|אלפא|by=A|owner=A|second=B",
        "second|אלפא|by=B|owner=A|second=-",
        "second|אלפא|by=E|owner=A|second=C",
        "second|אלפא|by=A|owner=A|second=B",
        "second|אלפא|by=A|owner=A|second=-",
      ].join(" ; "),
    },
  ],

  "v29 a hand-over: the second stays beside the new handler — or becomes them; the pool clears both": [
    ...SHARED,
    { as: "A", handOver: "אלפא", to: "C", is: "ok" },
    { as: "C", answerHandOver: "אלפא", accept: true, is: "ok" },
    { as: "A", readContacts: "אלפא", is: "hidden" },
    { as: "B", readContacts: "אלפא", is: SEEN },
    { as: "C", readContacts: "אלפא", is: SEEN },
    { as: "C", handOver: "אלפא", to: "B", is: "ok" },
    { as: "B", answerHandOver: "אלפא", accept: false, is: "ok" }, // still the second
    { as: "C", handOver: "אלפא", to: "B", is: "ok" },
    { as: "B", answerHandOver: "אלפא", accept: true, is: "ok" },
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "B", second: "אלפא", to: "A", is: "ok" },
    { as: "admin", handOver: "אלפא", to: "A", is: "ok" }, // the second becomes the handler, alone
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "A", second: "אלפא", to: "B", is: "ok" },
    { as: "admin", handOver: "אלפא", to: null, is: "ok" },
    { as: "A", readContacts: "אלפא", is: "hidden" },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "admin", second: "אלפא", to: "B", is: "bad_member" }, // nobody's: a second beside no one
    { as: "B", claim: "אלפא", is: "ok" },
    { as: "B", second: "אלפא", to: "A", is: "ok" },
    { as: "A", setStatus: "אלפא", status: "approached", is: "ok" },
    {
      log: ["second"],
      is: [
        "second|אלפא|by=A|owner=A|second=B",
        "second|אלפא|by=B|owner=B|second=-",
        "second|אלפא|by=B|owner=B|second=A",
        "second|אלפא|by=admin|owner=A|second=-",
        "second|אלפא|by=A|owner=A|second=B",
        "second|אלפא|by=admin|owner=-|second=-",
        "second|אלפא|by=B|owner=B|second=A",
      ].join(" ; "),
    },
  ],

  "v29 a practice week and an archived edition: the second practises the work, never the phone": [
    ...SHARED,
    { sandbox: true },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "B", updateSpeaker: "אלפא", patch: { title: "ד\"ר" }, is: "not_handler" },
    { as: "B", publicOk: "אלפא", ok: true, is: "not_handler" },
    { as: "B", setStatus: "אלפא", status: "approached", is: "ok" },
    { archive: true },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "A", second: "אלפא", to: null, is: "archived" },
  ],

  "v29 a draft in a group's slot: one of the two in the group is enough for a groupmate": [
    { contentGroups: [{ name: "קבוצה א", members: ["B", "C"], slots: [[2, 510]] }], is: "ok" },
    { as: "A", propose: "אלפא", cell: [2, 510, 600], is: "ok" },
    { as: "A", setStatus: "אלפא", status: "positive", is: "ok" },
    { as: "C", close: "אלפא", at: [2, 510], is: "forbidden" }, // an outsider's speaker
    { as: "A", second: "אלפא", to: "B", is: "ok" },
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "C", setPitch: "אלפא", at: [2, 510], state: "declined", is: "ok" },
    { as: "C", setPitch: "אלפא", at: [2, 510], state: "candidate", is: "ok" },
    { as: "C", close: "אלפא", at: [2, 510], is: "ok" },
    { as: "C", readContacts: "אלפא", is: SEEN },
    { as: "A", pay: [2, 510], amount: 100, is: "ok" },
  ],

  "v29 the handler's whole group handles the speaker, before any lesson and in any slot — only the handler chooses who": [
    { contentGroups: [{ name: "קבוצה א", members: ["A", "C"], slots: [[2, 510]] }, { name: "קבוצה ב", members: ["B"], slots: [[3, 510]] }], is: "ok" },
    { as: "C", readContacts: "אלפא", is: "hidden" }, // nobody's yet
    { as: "A", claim: "אלפא", is: "ok" },
    { as: "C", readContacts: "אלפא", is: SEEN },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "C", claim: "אלפא", is: "ok" }, // already theirs: nothing changes
    { as: "B", claim: "אלפא", is: "approach_owned" },
    { as: "C", setStatus: "אלפא", status: "positive", is: "ok" },
    { as: "B", setStatus: "אלפא", status: "approached", is: "not_handler" },
    { as: "C", updateSpeaker: "אלפא", patch: { public_bio: "תיאור לדוגמה" }, is: "ok" },
    { as: "C", publicOk: "אלפא", ok: true, is: "ok" },
    { as: "C", handOver: "אלפא", to: "C", is: "not_handler" },
    { as: "C", second: "אלפא", to: "B", is: "not_handler" },
    { as: "C", propose: "אלפא", cell: [3, 510, 600], is: "ok" }, // another group's slot
    { as: "B", close: "אלפא", at: [3, 510], is: "forbidden" },
    { as: "C", close: "אלפא", at: [3, 510], is: "ok" },
    { as: "C", pay: [3, 510], amount: 100, is: "ok" },
    { as: "A", pay: [3, 510], amount: 150, is: "ok" },
  ],

  "v29 the group follows the handler: a hand-over moves it, a second from outside brings only themselves, the pool none": [
    { contentGroups: [{ name: "קבוצה א", members: ["A", "C"], slots: [[2, 510]] }], is: "ok" },
    { as: "B", claim: "אלפא", is: "ok" },
    { as: "B", second: "אלפא", to: "A", is: "ok" },
    { as: "A", readContacts: "אלפא", is: SEEN },
    { as: "C", readContacts: "אלפא", is: "hidden" }, // the second's groupmate
    { as: "admin", handOver: "אלפא", to: "A", is: "ok" },
    { as: "C", readContacts: "אלפא", is: SEEN },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { contentGroups: [{ name: "קבוצה א", members: ["A", "B"], slots: [] }], is: "ok" }, // the owner moved C out, B in
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "B", readContacts: "אלפא", is: SEEN },
    { sandbox: true },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "B", setStatus: "אלפא", status: "approached", is: "ok" },
    { as: "admin", handOver: "אלפא", to: null, is: "ok" },
    { as: "B", setStatus: "אלפא", status: "positive", is: "not_handler" },
  ],
};
