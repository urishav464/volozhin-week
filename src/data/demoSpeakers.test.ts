// The pool in demo mode: the same engine as the parity tests, plus what only
// the demo has to get right — one speaker list across its editions, the
// contacts across them, the timeline, the hand-over's team, and synthetic data
// that shows every group a speaker can stand in (src/domain/mine.ts).
import { describe, expect, it } from "vitest";
import { timeline } from "../domain/activityText";
import { approvalsBadge } from "../domain/approvals";
import { groupOf, MINE_GROUPS, pendingSpeakers } from "../domain/mine";
import type { Week } from "../domain/types";
import { CommandError } from "./commands";
import { DemoPort } from "./demoPort";

/** How many of member `me`'s rows stand in each group (one per closed lesson, as groupOf puts them). */
const groupsOf = (week: Week, me: number): Map<string, number> => {
  const out = new Map<string, number>();
  for (const a of week.approaches.filter((x) => x.owner_member_id === me)) {
    const s = week.speakers.find((x) => x.id === a.speaker_id)!;
    const closed = week.lessons.filter((l) => l.state === "closed" && week.lessonSpeakers.some((x) => x.lesson_id === l.id && x.speaker_id === s.id));
    for (const g of closed.length ? closed.map((l) => groupOf(week, a, s, l)) : [groupOf(week, a, s)]) out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
};

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : `raw:${String(e)}`;
  }
};

describe("the demo's speaker pool", () => {
  it("starts with a speaker in every group, a hand-over for the demo user and a queue to approve", async () => {
    const port = new DemoPort();
    const week = await port.loadWeek(1);
    const g = groupsOf(week, 1);
    // every group but the two a visitor reaches by acting: «מחכים לתשובה» (after a call) and «סירבו» — and «הוצעו לי»,
    // an offer to the demo user (src/domain/myDay.ts offeredTo lists it)
    for (const { group } of MINE_GROUPS) if (group !== "awaiting" && group !== "declined" && group !== "offered") expect(g.get(group) ?? 0, group).toBeGreaterThan(0);
    expect(week.approaches.some((a) => a.offered_to === 1 && a.owner_member_id !== 1)).toBe(true);
    expect(pendingSpeakers(week).length).toBe(5);
    // v14: the badge counts who agreed and waits for the instructor (speaker 56) and the one payment request
    expect(approvalsBadge(week, { global: true, isAdmin: true, role: "admin", editionRole: null })).toBe(2);
    expect(JSON.stringify(week)).not.toMatch(/טלפון לדוגמה|example\.org/); // contacts never travel with a week
  });

  it("searches first, then creates; the new speaker reaches every edition", async () => {
    const port = new DemoPort();
    const s = port.speakers;
    expect((await s.matches("מרצה 007")).map((m) => `${m.name}:${m.match}`)).toEqual(["מרצה 07:similar"]);
    expect(await s.matches("מרצה 7")).toEqual([]); // 0.5: not alike enough
    expect(await code(s.create(1, { name: "מרצה 07" }))).toBe("speaker_exists");
    expect(await code(s.create(1, { name: "מרצה 007" }))).toBe("speaker_similar");
    const second = await port.settings.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: null });
    const made = await s.create(second, { name: "מרצה 007", gender: "f" }, { confirmed: true, claim: true, approve: true });
    expect(made.approach_id).not.toBeNull();
    for (const ed of [1, second]) expect((await port.loadWeek(ed)).speakers.find((x) => x.id === made.speaker_id)).toMatchObject({ vetted: "approved" });
    // the demo user is the global admin: their new speaker is approved at once only when asked
    const other = await s.create(1, { name: "מרצה חדשה לגמרי" });
    expect((await port.loadWeek(second)).speakers.find((x) => x.id === other.speaker_id)?.vetted).toBe("pending");
    await s.vet([other.speaker_id], "approved", "נבדק");
    expect((await port.loadWeek(second)).speakers.find((x) => x.id === other.speaker_id)).toMatchObject({ vetted: "approved", vetted_by: 1, vetted_note: "נבדק" });
    expect((await port.speakers.activity(other.speaker_id)).map((r) => r.kind)).toEqual(["vet", "insert"]);
  });

  it("shows synthetic contacts, takes them in, and logs which fields changed — never the values", async () => {
    const port = new DemoPort();
    const s = port.speakers;
    expect(await s.contacts(4)).toMatchObject({ phone: "טלפון לדוגמה", email: "speaker04@example.org" });
    expect(await s.contacts(5)).toEqual({ phone: null, email: null, secretary_note: null, notes: null });
    expect(await code(s.setContacts(5, { phone: "12", email: null, secretary_note: null, notes: null }))).toBe("bad_phone");
    await s.setContacts(5, { phone: "555 0100 99", email: null, secretary_note: null, notes: null });
    expect((await s.contacts(5))?.phone).toBe("555 0100 99");
    const log = await s.activity(5);
    expect(log[0]).toMatchObject({ entity: "speakers", kind: "contacts", detail: { fields: ["phone"] } });
    expect(JSON.stringify(log)).not.toContain("0100");
  });

  it("answers the hand-over waiting for the demo user, with its timeline", async () => {
    const port = new DemoPort();
    const s = port.speakers;
    const a = (await port.loadWeek(1)).approaches.find((x) => x.speaker_id === 13)!;
    expect(a).toMatchObject({ owner_member_id: 2, offered_to: 1 });
    expect((await s.activity(13)).map((r) => r.detail.note)).toContain("פנייה ראשונה (נתון לדוגמה)");
    await s.answerHandOver(1, a.id, true, "לקחתי");
    expect((await port.loadWeek(1)).approaches.find((x) => x.id === a.id)).toMatchObject({ owner_member_id: 1, offered_to: null });
    expect((await s.activity(13))[0].detail).toMatchObject({ owner: 1, note: "לקחתי" });
    const after = await port.loadWeek(1);
    const a13 = after.approaches.find((a) => a.speaker_id === 13 && a.owner_member_id === 1)!;
    expect(groupOf(after, a13, after.speakers.find((s) => s.id === 13)!)).toBe("awaiting");
  });

  it("hands over only to an active content member of the edition — the team follows «הגדרות»", async () => {
    const port = new DemoPort();
    const s = port.speakers;
    const a = (await port.loadWeek(1)).approaches.find((x) => x.speaker_id === 32)!; // the demo user's
    expect(await code(s.handOver(1, a.id, 5))).toBe("bad_member"); // logistics
    await port.settings.updateMember(3, { active: false });
    expect(await code(s.handOver(1, a.id, 3))).toBe("bad_member");
    const added = await port.settings.addMember({ email: "new.content@example.org", display_name: "חבר/ת צוות לדוגמה", gender: null, role: "content", edition_id: 1 });
    expect(await code(s.handOver(1, a.id, added.id))).toBe("ok"); // an admin reassigns at once
    expect((await port.loadWeek(1)).approaches.find((x) => x.id === a.id)?.owner_member_id).toBe(added.id);
    // and that member now has history: deactivate, never delete
    expect(await code(port.settings.deleteMember(added.id))).toBe("member_has_history");
  });

  it("keeps a refused command from changing anything, the pool's store included", async () => {
    const port = new DemoPort();
    const before = JSON.stringify([await port.loadWeek(1), port.shared]);
    expect(await code(port.speakers.vet([1, 9999], "rejected"))).toBe("stale"); // speaker 1 changes first, then 9999 is missing
    expect(await code(port.speakers.setSlotAvailability(1, 9, 0, 4, "can", "x".repeat(121)))).toBe("bad_value");
    expect(JSON.stringify([await port.loadWeek(1), port.shared])).toBe(before);
  });

  it("marks a slot — any content member, the speaker's timeline says so — and shows a past edition's lessons", async () => {
    const port = new DemoPort();
    expect((await port.loadWeek(1)).slotAvailability.filter((v) => v.speaker_id === 9).map((v) => [v.day, v.row_id, v.kind])).toEqual([[0, 4, "cannot"], [0, 5, "cannot"], [0, 6, "cannot"]]);
    await port.speakers.setSlotAvailability(1, 32, 3, 14, "cannot", "דוגמה");
    expect((await port.loadWeek(1)).slotAvailability.filter((v) => v.day === 3)).toMatchObject([{ speaker_id: 32, row_id: 14, kind: "cannot", note: "דוגמה", updated_by: 1 }]);
    expect((await port.speakers.activity(32))[0]).toMatchObject({ kind: "availability", detail: { speaker: 32, day: 3, start: 1200, end: 1290, kind: "cannot" } }); // never the note
    // not the speaker's handler (32 is the demo user's): a content member marks it all the same
    const other = new DemoPort({ memberId: 2, role: "content" });
    await other.speakers.setSlotAvailability(1, 32, 3, 14, "can");
    expect((await other.loadWeek(1)).slotAvailability.filter((v) => v.day === 3)).toMatchObject([{ kind: "can", note: null, updated_by: 2 }]);
    expect(await code(other.speakers.setSlotAvailability(1, 32, 3, 13, "can"))).toBe("outside_grid"); // dinner
    expect((await port.speakers.history(1)).map((h) => h.edition_label)).toEqual(["מחזור קודם (לדוגמה)"]);
    expect(await port.speakers.history(2)).toEqual([]);
  });

  it("availability by ranges (v18): replaces the day's slots, says how many it marked, and the timeline has ONE line for it", async () => {
    const port = new DemoPort();
    const day0 = async () => (await port.loadWeek(1)).slotAvailability.filter((v) => v.speaker_id === 9 && v.day === 0).map((v) => [v.row_id, v.kind, v.note]);
    expect(await day0()).toHaveLength(3); // the demo's three «לא» on Sunday morning
    const before = (await port.speakers.activity(9)).length;
    expect(await port.speakers.setAvailabilityRanges(1, 9, [0], [{ day: 0, start: 510, end: 780, kind: "can" }, { day: 0, start: 1200, end: 1260, kind: "cannot" }])).toBe(4);
    expect(await day0()).toEqual([[4, "can", null], [5, "can", null], [6, "can", null], [14, "cannot", null]]);
    const log = await port.speakers.activity(9);
    expect(log).toHaveLength(before + 1);
    expect(log[0]).toMatchObject({ entity: "approaches", kind: "availability", actor: 1, detail: { speaker: 9, days: [0], ranges: 2, marked: 4, rest: null } });
    expect(timeline(log, { name: () => "חבר/ת צוות לדוגמה", gender: null })[0].text).toBe("עודכנה הזמינות — 4 משבצות");
    // any content member, as a single slot; a refusal changes nothing
    const other = new DemoPort({ memberId: 2, role: "content" });
    expect(await other.speakers.setAvailabilityRanges(1, 32, [2, 1], [], "cannot")).toBe(24);
    expect(await code(port.speakers.setAvailabilityRanges(1, 9, [0], [{ day: 1, start: 510, end: 600, kind: "can" }]))).toBe("bad_value");
    expect(await code(port.speakers.setAvailabilityRanges(1, 9, [], []))).toBe("bad_value");
    expect(await code(new DemoPort({ memberId: 5, role: "logistics" }).speakers.setAvailabilityRanges(1, 9, [0], []))).toBe("forbidden");
    expect(await day0()).toHaveLength(4);
    // no ranges and no rest: the day is cleared — still one line
    expect(await port.speakers.setAvailabilityRanges(1, 9, [0], [])).toBe(0);
    expect(await day0()).toEqual([]);
    expect((await port.speakers.activity(9))[0].detail).toMatchObject({ marked: 0, ranges: 0 });
  });

  it("a sandbox's closed lesson pins nothing; a live real edition's does — and shows in the history only to whoever sees that edition", async () => {
    const port = new DemoPort();
    // the demo week is a demo edition: speaker 1 teaches a closed lesson there, and may still be rejected
    expect(await code(port.speakers.vet([1], "rejected", "דוגמה"))).toBe("ok");
    await port.speakers.vet([1], "approved");
    const real = await port.settings.startEdition({ label: "מחזור לדוגמה", start_date: null, first_day_from: 510 });
    const { pitch_id } = await port.commands(real).propose(1, { day: 1, start_min: 510, end_min: 600, room_id: null });
    await port.commands(real).closeLesson(pitch_id);
    expect(await code(port.speakers.vet([1], "rejected"))).toBe("lesson_closed");
    expect((await port.speakers.history(1)).map((h) => h.edition_id)).toContain(real);
    // a member of the demo edition only (not of every edition) does not see this year's lesson
    port.members[0].edition_id = 1;
    expect((await port.speakers.history(1)).map((h) => h.edition_id)).not.toContain(real);
  });
});
