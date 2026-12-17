// v26's scenarios (docs/CONTRACT.md «v26 — the week built speaker-first»): «לחזור ב-» through set_approach_status —
// with the call's result, on its own, cleared, kept when not named; who may; one log line per change — and «תקוע»'s
// touched_at, which every step's state compares (`t=y`: the drivers set each approach to a sentinel before a step, so the
// state says what THAT step touched): the call's result, availability, a proposal and a pitch, closing, every stage
// write, the reopen — and not a step that changes nothing; when a transport and an amount were asked (`tra`, `paa`);
// stale_days through set_grid_rules. Every step pinned (`is`). Synthetic only.
import type { Step } from "./fixture";

const followLog = (by: string, status: string, fu: string | null, note?: string) => `follow_up|אלפא|by=${by}|${status}|fu=${fu ?? "-"}${note ? `|note=${note}` : ""}`;

export const V26: Record<string, Step[]> = {
  "v26 «לחזור ב-»: with the call's result, on its own, cleared, kept when not named — the handler or an edition admin; one log line each": [
    { as: "A", claim: "אלפא", is: "ok" },
    { as: "A", setStatus: "אלפא", status: "no_answer", followUp: "2027-01-10", is: "ok" },
    { as: "A", setStatus: "אלפא", status: "no_answer", followUp: "2027-01-10", is: "ok" }, // the same: nothing, untouched
    { as: "A", setStatus: "אלפא", status: "no_answer", followUp: "2027-01-12", is: "ok" }, // on its own
    { as: "A", setStatus: "אלפא", status: "approached", is: "ok" }, // the result alone: the date kept
    { as: "B", setStatus: "אלפא", status: "approached", followUp: "2027-01-01", is: "not_handler" },
    { as: "L", setStatus: "אלפא", status: "approached", followUp: "2027-01-01", is: "forbidden" },
    { as: "S", setStatus: "אלפא", status: "approached", followUp: "2027-01-01", is: "forbidden" },
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "2027-01-01", staleBy: 1, is: "stale" },
    { as: "E", setStatus: "אלפא", status: "approached", followUp: null, is: "ok" }, // the edition's admin clears it
    { as: "admin", setStatus: "אלפא", status: "approached", note: "נתון לדוגמה", followUp: "2027-02-01", is: "ok" },
    // a date of this millennium only (cleanFollowUp's 2000–2999): never infinity, year 1, the last century or the next
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "infinity", is: "bad_value" },
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "0001-01-01", is: "bad_value" },
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "1999-12-31", is: "bad_value" },
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "3000-01-01", is: "bad_value" },
    { as: "A", setStatus: "אלפא", status: "approached", followUp: "2999-12-31", is: "ok" },
    {
      log: ["follow_up"],
      is: [followLog("A", "no_answer", "2027-01-10"), followLog("A", "no_answer", "2027-01-12"), followLog("E", "approached", null), followLog("admin", "approached", "2027-02-01", "נתון לדוגמה"), followLog("A", "approached", "2999-12-31")].join(" ; "),
    },
  ],

  "v26 «תקוע»: every action on the speaker in the edition touches their approach — none that changes nothing; the asked-at times": [
    { as: "A", propose: "בטא", cell: [2, 510, 600], is: "ok" }, // a new approach: touched
    { as: "B", slot: "בטא", day: 2, row: 600, kind: "can", is: "ok" }, // availability, by anyone
    { as: "B", slot: "בטא", day: 2, row: 600, kind: "can", is: "ok" }, // the same mark: nothing
    { as: "B", ranges: "בטא", days: [3], list: [], rest: "can", is: "marked=12" },
    { as: "A", setStatus: "בטא", status: "positive", is: "ok" },
    { as: "A", setPitch: "בטא", at: [2, 510], state: "approached", is: "ok" },
    { as: "A", close: "בטא", at: [2, 510], is: "ok" },
    { as: "A", pay: [2, 510], amount: 300, is: "ok" }, // paa=y
    { as: "A", pay: [2, 510], amount: 300, is: "ok" }, // the same amount: nothing
    { as: "A", transportRequest: [2, 510], fields: { transport: "one_way" }, is: "ok" }, // tra=y
    { as: "S", decide: [[2, 510]], decision: "approved", is: "ok" },
    { as: "A", sent: [2, 510], is: "ok" },
    { as: "B", escort: [2, 510], trainee: null, selfIntro: true, is: "ok" },
    { as: "B", sources: [2, 510], kind: "sheet", print: "before", inReader: true, is: "ok" },
    { as: "L", paid: [2, 510], value: true, is: "ok" },
    { as: "L", transportDriver: [2, 510], fields: { driver_name: "נהג/ת לדוגמה", pickup_min: 430, arranged: true }, is: "ok" }, // logistics: touched, never «asked»
    { as: "L", paid: [2, 510], value: false, is: "ok" },
    { as: "E", reopen: [2, 510], is: "ok" }, // the stages start over: tra and paa cleared
    { as: "A", unpropose: "בטא", at: [2, 510], is: "ok" },
  ],

  "v26 stale_days: set_grid_rules takes it with the grid's two — 1…60, null removes it; an edition admin only": [
    { as: "A", gridRules: { gender_tolerance: null, max_category_per_day: null, stale_days: 5 }, is: "forbidden" },
    { as: "E", gridRules: { gender_tolerance: null, max_category_per_day: null, stale_days: 0 }, is: "bad_value" },
    { as: "E", gridRules: { gender_tolerance: null, max_category_per_day: null, stale_days: 61 }, is: "bad_value" },
    { as: "E", gridRules: { gender_tolerance: 2, max_category_per_day: null, stale_days: 10 }, is: "ok" },
    { as: "admin", gridRules: { gender_tolerance: 2, max_category_per_day: null, stale_days: null }, is: "ok" },
  ],
};
