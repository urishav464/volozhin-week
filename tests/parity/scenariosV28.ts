// v28's scenarios (docs/CONTRACT.md «v28 — a slot's group»): settings.content_groups gives a slot of the grid to a group
// — A and C hold Tuesday 08:30 and 14:30, B Wednesday 08:30. Every member of the group works on the closed lesson there
// as its handler does (whoever closed it, whoever's speaker it is), and reads its speaker's contacts and transport; the
// handler keeps every right they had. A draft: a member handles the pitch of a speaker someone else OF THE GROUP handles —
// never an outsider's speaker (or closing them would open their phone). No group, another group, a practice or an
// archived edition: as before v28. Every step pinned (`is`). Synthetic only.
import type { Step } from "./fixture";

const GROUPS: Step = {
  contentGroups: [
    { name: "קבוצה א", members: ["A", "C"], slots: [[2, 510], [2, 870]] },
    { name: "קבוצה ב", members: ["B"], slots: [[3, 510]] },
  ],
  is: "ok",
};
const SEEN = "seen|p=טלפון לדוגמה|e=-|s=נתון לדוגמה|n=-";

/** `who`'s speaker, agreed and closed at Tuesday 08:30. */
const closedBy = (who: "A" | "B", cell: [number, number, number] = [2, 510, 600]): Step[] => [
  { as: who, propose: "אלפא", cell, is: "ok" },
  { as: who, setStatus: "אלפא", status: "positive", is: "ok" },
  { as: who, close: "אלפא", at: [cell[0], cell[1]], is: "ok" },
];

export const V28: Record<string, Step[]> = {
  "v28 a closed lesson in the group's slot: every member works on it as its handler — another group's never": [
    GROUPS,
    ...closedBy("A"),
    { as: "C", readContacts: "אלפא", is: SEEN },
    { as: "B", readContacts: "אלפא", is: "hidden" },
    { as: "L", readContacts: "אלפא", is: "hidden" },
    { as: "C", setContacts: "אלפא", secretary_note: "נתון אחר לדוגמה", is: "ok" },
    { as: "B", setContacts: "אלפא", secretary_note: "נתון לדוגמה", is: "contacts_hidden" },
    { as: "B", sent: [2, 510], is: "not_handler" },
    { as: "C", sent: [2, 510], is: "ok" },
    { as: "B", pay: [2, 510], amount: 300, is: "not_handler" },
    { as: "C", pay: [2, 510], amount: 300, is: "ok" },
    { as: "B", transportRequest: [2, 510], fields: { transport: "one_way" }, is: "not_handler" },
    { as: "C", transportRequest: [2, 510], fields: { transport: "one_way", pickup_address: "כתובת לדוגמה" }, is: "ok" },
    { as: "C", readTransport: [2, 510], is: "seen|addr=כתובת לדוגמה|time=-|drv=-|ph=-|arr=false" },
    { as: "B", readTransport: [2, 510], is: "hidden" },
    { as: "C", transportDriver: [2, 510], fields: { driver_name: "נהג/ת לדוגמה", arranged: true }, is: "forbidden" }, // logistics' alone, as before
    { as: "B", move: [2, 510], to: [2, 870, 960], is: "forbidden" },
    { as: "C", move: [2, 510], to: [2, 870, 960], is: "ok" }, // still the group's slot
    { as: "B", reopen: [2, 870], is: "forbidden" },
    { as: "C", reopen: [2, 870], is: "ok" },
    { as: "C", readContacts: "אלפא", is: "hidden" }, // open again: the contacts are the handler's
    { as: "A", readContacts: "אלפא", is: "seen|p=-|e=-|s=נתון אחר לדוגמה|n=-" },
  ],

  "v28 the handler from outside the group keeps the lesson, and the group joins — until it leaves the slot": [
    GROUPS,
    ...closedBy("B"),
    { as: "A", readContacts: "אלפא", is: SEEN },
    { as: "C", pay: [2, 510], amount: 200, is: "ok" },
    { as: "B", pay: [2, 510], amount: 250, is: "ok" },
    { as: "B", readContacts: "אלפא", is: SEEN },
    { as: "C", setStatus: "אלפא", status: "approached", is: "not_handler" }, // the speaker stays with their handler
    { as: "C", handOver: "אלפא", to: "C", is: "not_handler" },
    { as: "C", updateSpeaker: "אלפא", patch: { title: "ד\"ר" }, is: "not_handler" },
    { as: "C", publicOk: "אלפא", ok: true, is: "not_handler" },
    { as: "B", move: [2, 510], to: [4, 510, 600], is: "ok" }, // nobody's slot
    { as: "A", readContacts: "אלפא", is: "hidden" },
    { as: "C", pay: [4, 510], amount: 100, is: "not_handler" },
    { as: "B", pay: [4, 510], amount: 100, is: "ok" },
  ],

  "v28 a draft: a member handles the pitch of a groupmate's speaker, never an outsider's": [
    GROUPS,
    { as: "A", propose: "אלפא", cell: [2, 510, 600], is: "ok" },
    { as: "B", propose: "בטא", at: [2, 510], is: "ok" },
    { as: "A", setStatus: "אלפא", status: "positive", is: "ok" },
    { as: "B", setStatus: "בטא", status: "positive", is: "ok" },
    { as: "C", readContacts: "אלפא", is: "hidden" }, // before closing: the handler's alone
    { as: "C", close: "בטא", at: [2, 510], is: "forbidden" },
    { as: "C", setPitch: "בטא", at: [2, 510], state: "declined", is: "forbidden" },
    { as: "C", unpropose: "בטא", at: [2, 510], is: "forbidden" },
    { as: "C", readContacts: "בטא", is: "hidden" },
    { as: "B", close: "אלפא", at: [2, 510], is: "forbidden" },
    { as: "C", setPitch: "אלפא", at: [2, 510], state: "declined", is: "ok" },
    { as: "C", setPitch: "אלפא", at: [2, 510], state: "candidate", is: "ok" },
    { as: "C", close: "אלפא", at: [2, 510], is: "ok" },
    { as: "C", readContacts: "אלפא", is: SEEN },
  ],

  "v28 a groupmate's pitch outside the group's slots, and one that nobody handles, are not the member's": [
    GROUPS,
    { as: "A", propose: "אלפא", cell: [3, 510, 600], is: "ok" }, // group B's slot
    { as: "C", unpropose: "אלפא", at: [3, 510], is: "forbidden" },
    { as: "B", unpropose: "אלפא", at: [3, 510], is: "forbidden" }, // B's slot, but not B's group's speaker
    { as: "A", unpropose: "אלפא", at: [3, 510], is: "ok" },
    { as: "A", propose: "אלפא", cell: [2, 510, 600], is: "ok" },
    { as: "admin", handOver: "אלפא", to: null, is: "ok" },
    { as: "C", unpropose: "אלפא", at: [2, 510], is: "forbidden" },
    { as: "A", unpropose: "אלפא", at: [2, 510], is: "ok" }, // who proposed it
  ],

  "v28 a lesson that starts inside the slot (a split) is the group's": [
    GROUPS,
    { as: "A", reshape: [2, 510], op: { op: "split_time", parts: [45, 45] }, is: "ok" },
    { as: "B", propose: "אלפא", at: [2, 555], is: "ok" },
    { as: "B", setStatus: "אלפא", status: "positive", is: "ok" },
    { as: "B", close: "אלפא", at: [2, 555], is: "ok" },
    { as: "C", pay: [2, 555], amount: 200, is: "ok" },
    { as: "C", readContacts: "אלפא", is: SEEN },
  ],

  "v28 a practice week, an archived edition, no groups: the contacts stay closed, and the rules as they were": [
    ...closedBy("A"),
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "C", pay: [2, 510], amount: 200, is: "not_handler" },
    GROUPS,
    { as: "C", readContacts: "אלפא", is: SEEN },
    { sandbox: true },
    { as: "C", readContacts: "אלפא", is: "hidden" },
    { as: "C", readTransport: [2, 510], is: "hidden" },
    { as: "C", pay: [2, 510], amount: 200, is: "ok" }, // practising the work, never the phone
    { archive: true },
    { as: "C", pay: [2, 510], amount: 300, is: "archived" },
    { as: "C", readContacts: "אלפא", is: "hidden" },
  ],

  "v28 «איך עבר»: the group writes it once the day has passed": [
    GROUPS,
    ...closedBy("B"),
    { startDate: "2020-01-05", is: "ok" },
    { as: "C", review: [2, 510], fields: { went_well: "עבד" }, is: "v=1" },
    { as: "A", review: [2, 510], fields: { went_well: "עבד היטב" }, is: "v=2" },
  ],
};
