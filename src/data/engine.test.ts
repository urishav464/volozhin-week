// docs/CONTRACT.md, clause by clause, against the in-memory engine.
import { beforeEach, describe, expect, it } from "vitest";
import { LESSON_STAGE_DEFAULTS, type Week } from "../domain/types";
import { addApproach, addLesson, addSpeaker, addTrainee, closeWith, emptyWeek } from "../testing/week";
import { CommandError } from "./commands";
import { type Actor, Engine } from "./engine";

const ME: Actor = { memberId: 1, role: "content" };
const OTHER: Actor = { memberId: 2, role: "content" };
const ADMIN: Actor = { memberId: 9, role: "admin" };
const LOGISTICS: Actor = { memberId: 5, role: "logistics" };
/** v22: «צוות לוגיסטיקה» — logistics in everything, and the payments' decision. */
const STAFF: Actor = { memberId: 6, role: "logistics_staff" };

function code(fn: () => unknown): string {
  try {
    fn();
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : String(e);
  }
}

let w: Week;
beforeEach(() => {
  w = emptyWeek();
});

const cell = (day: 0 | 1 | 2 | 3 | 4, start: number, end: number, room_id: number | null = null) => ({ day, start_min: start, end_min: end, room_id });

describe("propose", () => {
  it("creates the draft, claims the speaker «לפני שיחה» and records the approach — placing is not calling (v14)", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    const r = e.propose(s.id, cell(1, 510, 600));
    const l = e.week.lessons.find((x) => x.id === r.lesson_id)!;
    expect([l.state, l.room_id, l.day, l.start_min, l.end_min]).toEqual(["draft", 1, 1, 510, 600]);
    expect(e.week.approaches).toMatchObject([{ speaker_id: s.id, owner_member_id: 1, status: "claimed", version: 1 }]);
    expect(e.week.pitches).toMatchObject([{ id: r.pitch_id, state: "candidate", proposed_by: 1 }]);
    expect(e.shared.log).toMatchObject([{ entity: "approaches", kind: "insert", detail: { status: "claimed", owner: 1, speaker: s.id } }]);
  });

  it("reuses a draft that matches the cell exactly, never duplicates a pitch, and writes nothing to an approach already mine", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    const a = e.propose(s.id, cell(1, 510, 600));
    e.setApproachStatus(e.week.approaches[0].id, 1, "approached");
    const b = e.propose(s.id, cell(1, 510, 600));
    e.propose(s.id, cell(2, 510, 600));
    expect(b).toEqual(a);
    expect(e.week.lessons).toHaveLength(2);
    expect(e.week.pitches.map((p) => p.state)).toEqual(["candidate", "candidate"]);
    expect(e.week.approaches).toMatchObject([{ status: "approached", version: 2 }]);
    expect(e.shared.log.map((x) => x.kind)).toEqual(["insert", "update"]);
  });

  it("refuses a speaker someone else handles — and leaves no draft behind", () => {
    const s = addSpeaker(w, "m");
    new Engine(w, OTHER).propose(s.id, cell(1, 510, 600));
    const e = new Engine(w, ME);
    expect(code(() => e.propose(s.id, cell(2, 510, 600)))).toBe("approach_owned");
    expect(e.week.lessons.filter((l) => l.day === 2)).toEqual([]);
  });

  it("lets a member offer someone else's speaker: a candidate under the owner's approach", () => {
    const s = addSpeaker(w, "m");
    new Engine(w, OTHER).propose(s.id, cell(1, 510, 600));
    const e = new Engine(w, ME);
    const r = e.propose(s.id, cell(2, 510, 600), "offer");
    const p = e.week.pitches.find((x) => x.id === r.pitch_id)!;
    expect(p.state).toBe("candidate");
    expect(p.proposed_by).toBe(ME.memberId);
    expect(e.week.approaches).toHaveLength(1);
    expect(e.week.approaches[0].owner_member_id).toBe(OTHER.memberId);
  });

  it("places and calls an unvetted speaker like any other — the instructor's approval is close_lesson's alone (v14)", () => {
    const s = addSpeaker(w, "f");
    s.vetted = "pending";
    const e = new Engine(w, ME);
    const r = e.propose(s.id, cell(1, 510, 600));
    const a = () => e.week.approaches[0];
    for (const status of ["no_answer", "approached", "positive"] as const) expect(code(() => e.setApproachStatus(a().id, a().version, status, "נתון לדוגמה"))).toBe("ok");
    expect(code(() => e.setPitch(r.pitch_id, "approached"))).toBe("ok");
    expect(code(() => e.closeLesson(r.pitch_id))).toBe("not_vetted");
    new Engine(e.week, { memberId: 9, role: "admin", global: true }, undefined, e.shared).vetSpeakers([s.id], "approved");
    e.closeLesson(r.pitch_id);
    expect(e.week.lessons[0].state).toBe("closed");
  });

  it("takes an approach nobody holds: owner, no offer, one version more — as claim_speaker does", () => {
    const s = addSpeaker(w, "m");
    Object.assign(addApproach(w, s, "no_answer"), { owner_member_id: null, offered_to: 2 });
    const e = new Engine(w, ME);
    e.propose(s.id, cell(1, 510, 600), "offer");
    expect(e.week.approaches[0]).toMatchObject({ owner_member_id: ME.memberId, offered_to: null, status: "no_answer", version: 2 });
    expect(e.shared.log).toMatchObject([{ kind: "update", detail: { owner: ME.memberId, status: "no_answer" } }]);
  });

  it("revives a withdrawn pitch instead of adding another", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    const target = addLesson(e.week, 1, 510, 600, { title: "מעוצב" }); // shaped: survives unpropose
    const r = e.propose(s.id, { lesson_id: target.id });
    e.unpropose(r.pitch_id);
    expect(e.week.pitches[0].state).toBe("withdrawn");
    const again = e.propose(s.id, { lesson_id: target.id });
    expect(again.pitch_id).toBe(r.pitch_id);
    expect(e.week.pitches[0].state).toBe("candidate");
  });

  it("refuses a cell outside the lesson rows, a closed lesson, a retired speaker, and logistics", () => {
    const s = addSpeaker(w, "f");
    const closed = closeWith(w, addLesson(w, 2, 510, 600), addSpeaker(w, "m"));
    const e = new Engine(w, ME);
    expect(code(() => e.propose(s.id, cell(1, 1140, 1200)))).toBe("outside_grid"); // dinner
    expect(code(() => e.propose(s.id, cell(4, 1200, 1290)))).toBe("outside_grid"); // Thursday after 19:00
    expect(code(() => e.propose(s.id, cell(1, 512, 600)))).toBe("bad_shape");
    expect(code(() => e.propose(s.id, { lesson_id: closed.id }))).toBe("cell_closed");
    const live = e.week.speakers.find((x) => x.id === s.id)!; // rows are fresh copies after a refused command
    live.retired = true;
    expect(code(() => e.propose(s.id, cell(1, 510, 600)))).toBe("speaker_retired");
    live.retired = false;
    expect(code(() => new Engine(w, LOGISTICS).propose(s.id, cell(1, 510, 600)))).toBe("forbidden");
  });

  it("refuses a room already taken at that time", () => {
    addLesson(w, 1, 510, 600, { state: "closed" });
    expect(code(() => new Engine(w, ME).propose(addSpeaker(w, "f").id, cell(1, 510, 600)))).toBe("room_taken");
  });
});

describe("unpropose", () => {
  it("withdraws and gives a plain cell back", () => {
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.unpropose(r.pitch_id);
    expect(e.week.lessons).toEqual([]);
  });

  it("keeps a draft that still has another live pitch", () => {
    const e = new Engine(w, ME);
    const a = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.propose(addSpeaker(w, "m").id, { lesson_id: a.lesson_id });
    e.unpropose(a.pitch_id);
    expect(e.week.lessons).toHaveLength(1);
  });

  it("is for the owner, the proposer or an admin", () => {
    const r = new Engine(w, ME).propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    expect(code(() => new Engine(w, OTHER).unpropose(r.pitch_id))).toBe("forbidden");
    expect(code(() => new Engine(w, ADMIN).unpropose(r.pitch_id))).toBe("ok");
  });
});

describe("close_lesson and reopen_lesson", () => {
  it("closes: lead speaker, accepted, rivals superseded, the speaker's other pitches withdrawn", () => {
    const e = new Engine(w, ME);
    const s = addSpeaker(w, "f");
    const rival = addSpeaker(w, "m");
    const a = e.propose(s.id, cell(1, 510, 600));
    const b = e.propose(rival.id, { lesson_id: a.lesson_id });
    const elsewhere = e.propose(s.id, cell(2, 510, 600));
    e.closeLesson(a.pitch_id);
    const state = (id: number) => e.week.pitches.find((p) => p.id === id)!.state;
    expect(e.week.lessons.find((l) => l.id === a.lesson_id)!.state).toBe("closed");
    expect(e.week.lessonSpeakers).toEqual([{ lesson_id: a.lesson_id, speaker_id: s.id, role: "lead" }]);
    expect([state(a.pitch_id), state(b.pitch_id), state(elsewhere.pitch_id)]).toEqual(["accepted", "superseded", "withdrawn"]);
    expect(e.week.approaches.find((x) => x.speaker_id === s.id)!.status).toBe("positive");
  });

  it("refuses an unvetted speaker, an unknown gender, and a speaker busy at that time", () => {
    const e = new Engine(w, ME);
    const unvetted = addSpeaker(w, "f");
    unvetted.vetted = "pending";
    const r1 = e.propose(unvetted.id, cell(1, 510, 600));
    expect(code(() => e.closeLesson(r1.pitch_id))).toBe("not_vetted");

    const nobody = addSpeaker(w, null);
    const r2 = e.propose(nobody.id, cell(1, 600, 690));
    expect(code(() => e.closeLesson(r2.pitch_id))).toBe("gender_unknown");

    const busy = addSpeaker(w, "m");
    const first = e.propose(busy.id, cell(2, 510, 600));
    e.closeLesson(first.pitch_id);
    const parallel = e.propose(busy.id, cell(2, 510, 600, 2));
    expect(code(() => e.closeLesson(parallel.pitch_id))).toBe("speaker_busy");
    expect(e.week.lessons.find((l) => l.id === parallel.lesson_id)!.state).toBe("draft"); // nothing changed
  });

  it("is for the approach's owner or an admin", () => {
    const r = new Engine(w, ME).propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    expect(code(() => new Engine(w, OTHER).closeLesson(r.pitch_id))).toBe("forbidden");
  });

  it("reopens to a draft; an approved payment locks it for non-admins", () => {
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.closeLesson(r.pitch_id);
    const l = e.week.lessons[0];
    l.approval = "approved";
    expect(code(() => e.reopenLesson(l.id))).toBe("approved_locked");
    const admin = new Engine(e.week, ADMIN);
    admin.reopenLesson(l.id);
    expect(admin.week.lessons[0].state).toBe("draft");
    expect(admin.week.lessonSpeakers).toEqual([]);
    expect(admin.week.pitches[0].state).toBe("approached");
  });
});

describe("move_lesson", () => {
  it("moves a closed lesson and asks to reconfirm once the speaker was told", () => {
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.closeLesson(r.pitch_id);
    e.week.lessons[0].confirm_sent_at = "2026-11-10T10:00:00Z";
    e.moveLesson(r.lesson_id, { day: 3, start_min: 870, end_min: 960, room_id: 1 });
    expect(e.week.lessons[0]).toMatchObject({ day: 3, start_min: 870, needs_reconfirm: true });
  });

  it("refuses a taken room, a busy speaker, and a range off the lesson rows", () => {
    const e = new Engine(w, ME);
    const s = addSpeaker(w, "f");
    const a = e.propose(s.id, cell(1, 510, 600));
    e.closeLesson(a.pitch_id);
    addLesson(e.week, 1, 600, 690, { state: "closed" });
    expect(code(() => e.moveLesson(a.lesson_id, { day: 1, start_min: 600, end_min: 690, room_id: 1 }))).toBe("room_taken");
    expect(code(() => e.moveLesson(a.lesson_id, { day: 1, start_min: 1140, end_min: 1200, room_id: 1 }))).toBe("outside_grid");
    const second = closeWith(e.week, addLesson(e.week, 2, 510, 600, { room_id: 2 }), s);
    expect(code(() => e.moveLesson(a.lesson_id, { day: 2, start_min: 510, end_min: 600, room_id: 1 }))).toBe("speaker_busy");
    expect(second.state).toBe("closed");
  });

  it("moves a merged lesson whole across night rows", () => {
    const e = new Engine(w, ME);
    const l = addLesson(e.week, 1, 1470, 1740);
    e.moveLesson(l.id, { day: 2, start_min: 1470, end_min: 1740, room_id: 1 });
    expect(e.week.lessons[0].day).toBe(2);
  });
});

describe("reshape", () => {
  it("split_parallel adds drafts in the next free rooms, with the reason", () => {
    const e = new Engine(w, ME);
    e.reshape(2, 960, { op: "split_parallel", count: 2, reason: "שני מסלולים" });
    expect(e.week.lessons.map((l) => [l.room_id, l.parallel_reason])).toEqual([[1, "שני מסלולים"], [2, "שני מסלולים"]]);
    expect(code(() => e.reshape(2, 960, { op: "split_parallel", count: 3, reason: "x" }))).toBe("room_taken");
    expect(code(() => e.reshape(2, 1050, { op: "split_parallel", count: 2, reason: " " }))).toBe("bad_shape");
  });

  it("split_parallel keeps an existing closed lesson as one of the lanes", () => {
    closeWith(w, addLesson(w, 2, 960, 1050), addSpeaker(w, "m"));
    const e = new Engine(w, ME);
    e.reshape(2, 960, { op: "split_parallel", count: 2, reason: "x" });
    expect(e.week.lessons.map((l) => [l.state, l.room_id])).toEqual([["closed", 1], ["draft", 2]]);
  });

  it("split_time makes back-to-back drafts and carries the pitches to the first", () => {
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 870, 960));
    e.reshape(1, 870, { op: "split_time", parts: [60, 30] });
    const ls = e.week.lessons.sort((a, b) => a.start_min - b.start_min);
    expect(ls.map((l) => [l.start_min, l.end_min])).toEqual([[870, 930], [930, 960]]);
    expect(e.week.pitches).toMatchObject([{ id: r.pitch_id, lesson_id: ls[0].id, state: "candidate" }]);
    expect(code(() => e.reshape(1, 510, { op: "split_time", parts: [60, 20] }))).toBe("bad_shape");
    expect(code(() => e.reshape(1, 510, { op: "split_time", parts: [80, 10] }))).toBe("bad_shape");
  });

  it("split_parallel on a merged cell adds lanes of its whole length, from either of its rows (v13)", () => {
    const e = new Engine(w, ME);
    e.reshape(2, 510, { op: "merge_next" });
    e.reshape(2, 510, { op: "split_parallel", count: 2, reason: "x" });
    expect(e.week.lessons.map((l) => [l.start_min, l.end_min, l.room_id])).toEqual([[510, 690, 1], [510, 690, 2]]);
    e.reshape(2, 600, { op: "split_parallel", count: 2, reason: "x" }); // already two lanes of the cell
    expect(e.week.lessons).toHaveLength(2);
  });

  it("split_time on a merged cell divides its whole length; each part starts and ends in a lesson row (v13)", () => {
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.reshape(1, 510, { op: "merge_next" });
    expect(code(() => e.reshape(1, 510, { op: "split_time", parts: [90, 60] }))).toBe("bad_shape");
    e.reshape(1, 600, { op: "split_time", parts: [60, 120] });
    const ls = e.week.lessons.sort((a, b) => a.start_min - b.start_min);
    expect(ls.map((l) => [l.start_min, l.end_min])).toEqual([[510, 570], [570, 690]]);
    expect(e.week.pitches).toMatchObject([{ id: r.pitch_id, lesson_id: ls[0].id }]);
    e.reshape(3, 1200, { op: "merge_next" }); // 20:00–00:00, over מכריכה לכריכה
    expect(code(() => e.reshape(3, 1200, { op: "split_time", parts: [90, 150] }))).toBe("bad_shape");
  });

  it("split_time refuses a cell with a lesson that sticks out of it — never deletes it whole (v13 review)", () => {
    const e = new Engine(w, ME);
    e.reshape(1, 510, { op: "merge_next" }); // 08:30–11:30 in room 1
    addLesson(e.week, 1, 600, 780, { room_id: 2, title: "מקביל שזז" }); // 10:00–13:00 in room 2
    expect(code(() => e.reshape(1, 510, { op: "split_time", parts: [90, 90] }))).toBe("bad_shape");
    expect(e.week.lessons.map((l) => [l.start_min, l.end_min, l.room_id])).toEqual([[510, 690, 1], [600, 780, 2]]);
  });

  it("split_time refuses a row with a closed lesson", () => {
    closeWith(w, addLesson(w, 1, 870, 960), addSpeaker(w, "m"));
    expect(code(() => new Engine(w, ME).reshape(1, 870, { op: "split_time", parts: [45, 45] }))).toBe("cell_closed");
  });

  it("merge_next builds the all-night lesson row by row, absorbing drafts' pitches", () => {
    const e = new Engine(w, ME);
    const p = e.propose(addSpeaker(w, "m").id, cell(1, 1560, 1650));
    e.reshape(1, 1470, { op: "merge_next" });
    e.reshape(1, 1470, { op: "merge_next" });
    expect(e.week.lessons.map((l) => [l.start_min, l.end_min])).toEqual([[1470, 1740]]);
    expect(e.week.pitches.find((x) => x.id === p.pitch_id)!.lesson_id).toBe(e.week.lessons[0].id);
  });

  it("merge_next refuses to swallow a closed lesson", () => {
    closeWith(w, addLesson(w, 1, 1560, 1650), addSpeaker(w, "m"));
    expect(code(() => new Engine(w, ME).reshape(1, 1470, { op: "merge_next" }))).toBe("merge_blocked");
  });

  it("reset clears a shaped row but keeps its live pitches on one plain draft", () => {
    const e = new Engine(w, ME);
    e.reshape(1, 870, { op: "split_time", parts: [60, 30] });
    const second = e.week.lessons.find((l) => l.start_min === 930)!;
    const r = e.propose(addSpeaker(w, "f").id, { lesson_id: second.id });
    e.reshape(1, 870, { op: "reset" });
    expect(e.week.lessons.map((l) => [l.start_min, l.end_min])).toEqual([[870, 960]]);
    expect(e.week.pitches.find((p) => p.id === r.pitch_id)!.lesson_id).toBe(e.week.lessons[0].id);
  });
});

describe("update_lesson", () => {
  it("writes the patch and bumps the version; a stale version is refused", () => {
    const l = addLesson(w, 1, 510, 600);
    const e = new Engine(w, ME);
    e.updateLesson(l.id, 1, { title: "כותרת", category_id: 2, teach_min: 75 });
    expect(e.week.lessons[0]).toMatchObject({ title: "כותרת", category_id: 2, teach_min: 75, version: 2 });
    expect(code(() => e.updateLesson(l.id, 1, { title: "שוב" }))).toBe("stale");
    expect(code(() => e.updateLesson(l.id, 2, { teach_min: 120 }))).toBe("bad_shape");
  });
});

describe("transactions and archives", () => {
  it("leaves the state untouched when a command refuses half-way", () => {
    const e = new Engine(w, ME);
    e.propose(addSpeaker(w, "f").id, cell(1, 870, 960));
    const snapshot = JSON.stringify(e.week);
    // split_time deletes the row's drafts first, then builds the parts: make the
    // building fail, after the deletion, and the deletion must be undone.
    (e as unknown as { defaultRoom: () => number }).defaultRoom = () => {
      throw new CommandError("bad_shape");
    };
    expect(code(() => e.reshape(1, 870, { op: "split_time", parts: [45, 45] }))).toBe("bad_shape");
    expect(JSON.stringify(e.week)).toBe(snapshot);
  });

  it("an archived edition is read-only except for admins", () => {
    w.edition.status = "archived";
    const s = addSpeaker(w, "f");
    expect(code(() => new Engine(w, ME).propose(s.id, cell(1, 510, 600)))).toBe("archived");
    expect(code(() => new Engine(w, ADMIN).propose(s.id, cell(1, 510, 600)))).toBe("ok");
  });

  it("an approach owned by nobody is taken by the first proposer, its status as it was", () => {
    const s = addSpeaker(w, "f");
    addApproach(w, s, "claimed").owner_member_id = null;
    const e = new Engine(w, ME);
    e.propose(s.id, cell(1, 510, 600));
    expect(e.week.approaches[0]).toMatchObject({ owner_member_id: ME.memberId, status: "claimed", version: 2 });
  });
});

describe("the call's result and «החזרה לתהליך» (v14)", () => {
  it("«סירב/ה» declines every live pitch; bringing one back puts the approach «לפני שיחה» again, one version more", () => {
    const s = addSpeaker(w, "m");
    const e = new Engine(w, ME);
    const first = e.propose(s.id, cell(1, 510, 600));
    const second = e.propose(s.id, cell(2, 510, 600));
    const a = () => e.week.approaches[0];
    e.setApproachStatus(a().id, a().version, "declined", "לא השנה (נתון לדוגמה)");
    expect(e.week.pitches.map((p) => p.state)).toEqual(["declined", "declined"]);
    e.setPitch(first.pitch_id, "candidate");
    expect(a()).toMatchObject({ status: "claimed", version: 3 });
    expect(e.week.pitches.map((p) => p.state)).toEqual(["candidate", "declined"]);
    expect(e.shared.log.at(-1)).toMatchObject({ kind: "update", detail: { status: "claimed" } });
    // the approach is live again: the other declined pitch comes back on its own, the approach untouched
    e.setPitch(second.pitch_id, "candidate");
    expect(a()).toMatchObject({ status: "claimed", version: 3 });
  });

  it("a declined pitch under a live approach comes back alone; declining one pitch leaves the approach", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    const r = e.propose(s.id, cell(1, 510, 600));
    e.setPitch(r.pitch_id, "declined");
    expect(e.week.approaches[0]).toMatchObject({ status: "claimed", version: 1 });
    e.setPitch(r.pitch_id, "approached");
    expect(e.week.approaches[0]).toMatchObject({ status: "claimed", version: 1 });
    expect(e.week.pitches[0].state).toBe("approached");
    expect(code(() => new Engine(w, OTHER).setPitch(r.pitch_id, "declined"))).toBe("forbidden");
  });

  it("refuses logistics, another member's approach, a stale version, a closed lesson's speaker", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    const r = e.propose(s.id, cell(1, 510, 600));
    const id = e.week.approaches[0].id;
    expect(code(() => new Engine(w, LOGISTICS).setApproachStatus(id, 1, "no_answer"))).toBe("forbidden");
    expect(code(() => new Engine(w, OTHER).setApproachStatus(id, 1, "no_answer"))).toBe("not_handler");
    expect(code(() => e.setApproachStatus(id, 0, "no_answer"))).toBe("stale");
    e.closeLesson(r.pitch_id);
    expect(code(() => e.setApproachStatus(id, e.week.approaches[0].version, "declined"))).toBe("lesson_closed");
  });
});

describe("availability per slot (v14)", () => {
  const GLOBAL: Actor = { memberId: 7, role: "admin", global: true };
  // TEMPLATE_2026's rows by id: 1 = 06:30, 4 = 08:30, 13 = dinner (fixed), 14 = 20:00
  it("any editor marks a slot — no approach needed; a note is cleaned; the same again is nothing; null deletes", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, OTHER);
    e.setSlotAvailability(s.id, 1, 4, "can", "  רק עד   09:30  ");
    expect(e.week.slotAvailability).toEqual([{ id: 1, speaker_id: s.id, day: 1, row_id: 4, kind: "can", note: "רק עד 09:30", updated_by: OTHER.memberId }]);
    expect(e.week.approaches).toEqual([]);
    expect(e.shared.log).toMatchObject([{ edition_id: 1, entity: "approaches", entity_id: null, kind: "availability", detail: { speaker: s.id, day: 1, start: 510, end: 600, kind: "can" } }]);
    expect(e.shared.log[0].detail).not.toHaveProperty("note"); // the fact, never the note
    e.setSlotAvailability(s.id, 1, 4, "can", "רק עד 09:30");
    expect(e.shared.log).toHaveLength(1); // nothing changed: nothing logged
    new Engine(e.week, ME, undefined, e.shared).setSlotAvailability(s.id, 1, 4, "cannot");
    expect(e.week.slotAvailability).toMatchObject([{ id: 1, kind: "cannot", note: null, updated_by: ME.memberId }]);
    e.setSlotAvailability(s.id, 1, 4, null, "נשכח");
    expect(e.week.slotAvailability).toEqual([]);
    expect(e.shared.log.at(-1)!.detail).toEqual({ speaker: s.id, day: 1, start: 510, end: 600, kind: null });
    e.setSlotAvailability(s.id, 1, 4, null);
    expect(e.shared.log).toHaveLength(3);
  });

  it("logs under the speaker's approach when there is one; an admin and a global admin write too", () => {
    const s = addSpeaker(w, "m");
    const a = addApproach(w, s, "claimed");
    const admin = new Engine(w, ADMIN);
    admin.setSlotAvailability(s.id, 2, 14, "can");
    new Engine(w, GLOBAL, undefined, admin.shared).setSlotAvailability(s.id, 2, 14, "cannot");
    expect(admin.week.slotAvailability).toMatchObject([{ day: 2, row_id: 14, kind: "cannot", updated_by: GLOBAL.memberId }]);
    expect(admin.shared.log).toMatchObject([
      { actor: ADMIN.memberId, entity_id: a.id, detail: { start: 1200, end: 1290, kind: "can" } },
      { actor: GLOBAL.memberId, entity_id: a.id, detail: { kind: "cannot" } },
    ]);
  });

  it("refuses logistics, an archive (but its admin), a speaker missing or retired, a day, a row not in play, a kind, a long note", () => {
    const s = addSpeaker(w, "f");
    const retired = addSpeaker(w, "m");
    retired.retired = true;
    const e = new Engine(w, ME);
    const at = (...args: Parameters<Engine["setSlotAvailability"]>) => code(() => e.setSlotAvailability(...args));
    expect(code(() => new Engine(w, LOGISTICS).setSlotAvailability(s.id, 1, 4, "can"))).toBe("forbidden");
    expect(at(9999, 1, 4, "can")).toBe("speaker_retired");
    expect(at(retired.id, 1, 4, "can")).toBe("speaker_retired");
    expect(at(s.id, 5, 4, "can")).toBe("bad_value");
    expect(at(s.id, 1.5, 4, "can")).toBe("bad_value");
    expect(at(s.id, 1, 13, "can")).toBe("outside_grid"); // dinner: no lesson row
    expect(at(s.id, 0, 1, "can")).toBe("outside_grid"); // Sunday before the opening
    expect(at(s.id, 4, 14, "can")).toBe("outside_grid"); // Thursday after the close
    expect(at(s.id, 1, 999, "can")).toBe("outside_grid"); // no such row here
    expect(at(s.id, 1, 4, "maybe" as never)).toBe("bad_value");
    expect(at(s.id, 1, 4, "can", "א".repeat(121))).toBe("bad_value");
    expect(at(s.id, 1, 4, null, "א".repeat(121))).toBe("bad_value"); // checked before the kind says «delete»
    expect(e.week.slotAvailability).toEqual([]);
    expect(e.shared.log).toEqual([]);
    w.edition.status = "archived";
    expect(code(() => new Engine(w, ME).setSlotAvailability(s.id, 1, 4, "can"))).toBe("archived");
    expect(code(() => new Engine(w, ADMIN).setSlotAvailability(s.id, 1, 4, "can"))).toBe("ok");
  });
});

describe("availability by ranges (v18)", () => {
  // TEMPLATE_2026's lesson rows by id: 1 = 06:30, 4 = 08:30, 5 = 10:00, 6 = 11:30, 10 = 14:30, 11 = 16:00, 12 = 17:30, 14 = 20:00, 16 = 22:30, 18/19/20 = the night
  const can = (day: 0 | 1 | 2 | 3 | 4, start: number, end: number) => ({ day, start, end, kind: "can" as const });
  const cannot = (day: 0 | 1 | 2 | 3 | 4, start: number, end: number) => ({ day, start, end, kind: "cannot" as const });
  const marks = (e: Engine, speakerId: number) =>
    e.week.slotAvailability.filter((v) => v.speaker_id === speakerId).map((v) => `${v.day}:${v.row_id}:${v.kind}`).sort();

  it("replaces the listed days' slots — their notes with them — by what the ranges say; other days and other speakers stay", () => {
    const s = addSpeaker(w, "f");
    const other = addSpeaker(w, "m");
    const e = new Engine(w, ME);
    e.setSlotAvailability(s.id, 1, 14, "can", "רק עד 21:00"); // goes: day 1 is replaced
    e.setSlotAvailability(s.id, 1, 4, "cannot");
    e.setSlotAvailability(s.id, 2, 4, "can", "הערה לדוגמה"); // stays: day 2 is not listed
    e.setSlotAvailability(other.id, 1, 4, "can");
    const logged = e.shared.log.length;
    const n = new Engine(e.week, OTHER, undefined, e.shared).setAvailabilityRanges(s.id, [1], [can(1, 510, 780), cannot(1, 650, 700)]);
    expect(n).toBe(3);
    expect(marks(e, s.id)).toEqual(["1:4:can", "1:5:cannot", "1:6:cannot", "2:4:can"]);
    expect(e.week.slotAvailability.filter((v) => v.speaker_id === s.id && v.day === 1).every((v) => v.note === null && v.updated_by === OTHER.memberId)).toBe(true);
    expect(e.week.slotAvailability.find((v) => v.speaker_id === s.id && v.day === 2)).toMatchObject({ note: "הערה לדוגמה", updated_by: ME.memberId });
    expect(marks(e, other.id)).toEqual(["1:4:can"]);
    expect(new Set(e.week.slotAvailability.map((v) => v.id)).size).toBe(e.week.slotAvailability.length);
    // ONE event, counts only — never a note, never one per slot
    expect(e.shared.log.slice(logged)).toMatchObject([{ actor: OTHER.memberId, edition_id: 1, entity: "approaches", entity_id: null, kind: "availability" }]);
    expect(e.shared.log.at(-1)!.detail).toEqual({ speaker: s.id, days: [1], ranges: 2, marked: 3, rest: null });
  });

  it("a partly covered row and two adjacent can-ranges mark nothing; the rest fills what no range decides; several days at once", () => {
    const s = addSpeaker(w, "f");
    const a = addApproach(w, s, "claimed");
    const e = new Engine(w, ME);
    expect(e.setAvailabilityRanges(s.id, [1], [can(1, 540, 690), can(1, 690, 735), can(1, 735, 780)])).toBe(1);
    expect(marks(e, s.id)).toEqual(["1:5:can"]);
    expect(e.shared.log.at(-1)).toMatchObject({ entity_id: a.id, detail: { speaker: s.id, days: [1], ranges: 3, marked: 1, rest: null } }); // under the approach
    // the same day again, with a rest: every lesson row of the day is decided; day 3 too (given out of order)
    expect(e.setAvailabilityRanges(s.id, [3, 1], [cannot(1, 1200, 1830)], "can")).toBe(24);
    expect(marks(e, s.id).filter((m) => m.startsWith("1:")).sort()).toEqual(
      ["1:1:can", "1:4:can", "1:5:can", "1:6:can", "1:10:can", "1:11:can", "1:12:can", "1:14:cannot", "1:16:cannot", "1:18:cannot", "1:19:cannot", "1:20:cannot"].sort(),
    );
    expect(marks(e, s.id).filter((m) => m.startsWith("3:")).every((m) => m.endsWith(":can"))).toBe(true);
    expect(e.shared.log.at(-1)!.detail).toEqual({ speaker: s.id, days: [1, 3], ranges: 1, marked: 24, rest: "can" });
  });

  it("the cut days: Sunday before the opening and Thursday after the close are never marked", () => {
    const s = addSpeaker(w, "m");
    const e = new Engine(w, ME);
    expect(e.setAvailabilityRanges(s.id, [0, 4], [can(0, 390, 600)], "cannot")).toBe(11 + 7);
    const sunday = marks(e, s.id).filter((m) => m.startsWith("0:"));
    expect(sunday).toContain("0:4:can");
    expect(sunday.some((m) => m.startsWith("0:1:"))).toBe(false); // 06:30 on Sunday: not in play
    expect(marks(e, s.id).filter((m) => m.startsWith("4:")).map((m) => Number(m.split(":")[1])).sort((x, y) => x - y)).toEqual([1, 4, 5, 6, 10, 11, 12]);
  });

  it("is always logged, once — also when it marks nothing; no ranges and no rest clear the days", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME);
    e.setAvailabilityRanges(s.id, [2], [], "can");
    expect(marks(e, s.id)).toHaveLength(12);
    expect(e.setAvailabilityRanges(s.id, [2], null)).toBe(0);
    expect(marks(e, s.id)).toEqual([]);
    expect(e.shared.log.map((x) => [x.kind, x.detail.marked, x.detail.ranges])).toEqual([["availability", 12, 0], ["availability", 0, 0]]);
    expect(e.setAvailabilityRanges(s.id, [2], [can(2, 520, 590)])).toBe(0); // inside one row: nothing covered
    expect(e.shared.log).toHaveLength(3);
  });

  it("refuses in order: who (logistics, an archive but its admin), the speaker, then the input — and changes nothing", () => {
    const s = addSpeaker(w, "f");
    const retired = addSpeaker(w, "m");
    retired.retired = true;
    const e = new Engine(w, ME);
    e.setSlotAvailability(s.id, 1, 4, "can", "הערה לדוגמה");
    const before = JSON.stringify(e.week.slotAvailability);
    const at = (...args: Parameters<Engine["setAvailabilityRanges"]>) => code(() => e.setAvailabilityRanges(...args));
    expect(code(() => new Engine(w, LOGISTICS).setAvailabilityRanges(retired.id, [9], "x"))).toBe("forbidden"); // who comes first
    expect(at(9999, [1], [])).toBe("speaker_retired");
    expect(at(retired.id, [9], "x")).toBe("speaker_retired"); // the speaker before the input
    expect(at(s.id, [], [])).toBe("bad_value");
    expect(at(s.id, [1, 1], [])).toBe("bad_value");
    expect(at(s.id, [5], [])).toBe("bad_value");
    expect(at(s.id, [1], [can(2, 510, 600)])).toBe("bad_value"); // a day this call does not replace
    expect(at(s.id, [1], [can(1, 600, 510)])).toBe("bad_value");
    expect(at(s.id, [1], [can(1, 510, 1835)])).toBe("bad_value");
    expect(at(s.id, [1], [{ ...can(1, 510, 600), note: "הערה לדוגמה" }])).toBe("bad_value");
    expect(at(s.id, [1], [{ day: 1, start: 510, end: 600, kind: "maybe" }])).toBe("bad_value");
    expect(at(s.id, [1], Array.from({ length: 41 }, () => can(1, 510, 600)))).toBe("bad_value");
    expect(at(s.id, [1], [], "maybe" as never)).toBe("bad_value");
    expect(JSON.stringify(e.week.slotAvailability)).toBe(before); // the day's slots and its note are still there
    expect(e.shared.log).toHaveLength(1);
    w.edition.status = "archived";
    expect(code(() => new Engine(w, ME).setAvailabilityRanges(s.id, [1], []))).toBe("archived");
    expect(code(() => new Engine(w, ADMIN).setAvailabilityRanges(s.id, [1], []))).toBe("ok");
  });
});

describe("the call template (v14)", () => {
  it("is the edition admin's: cleaned, a limit, empty removes it", () => {
    for (const actor of [ME, LOGISTICS]) expect(code(() => new Engine(w, actor).setCallTemplate("נוסח לדוגמה {{שמי}}"))).toBe("forbidden");
    const e = new Engine(w, ADMIN);
    e.setCallTemplate("  נוסח לדוגמה {{שמי}}\r\nשורה שנייה  ");
    expect(e.week.edition.settings.call_template).toBe("נוסח לדוגמה {{שמי}}\nשורה שנייה");
    expect(code(() => e.setCallTemplate("א".repeat(4001)))).toBe("bad_value");
    expect(e.week.edition.settings.call_template).toBe("נוסח לדוגמה {{שמי}}\nשורה שנייה");
    e.setCallTemplate("   ");
    expect("call_template" in e.week.edition.settings).toBe(false);
    e.setCallTemplate(null);
    expect(e.week.edition.settings).toEqual({});
  });
});

describe("from placement to arrival (CONTRACT.md, milestone 3)", () => {
  const GLOBAL: Actor = { memberId: 9, role: "admin", global: true };
  /** A real edition, a lesson ME closed. */
  function closedByMe() {
    w.edition.kind = "real";
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.closeLesson(r.pitch_id);
    return { e, id: r.lesson_id, l: () => e.week.lessons.find((x) => x.id === r.lesson_id)! };
  }

  it("flags «לעדכן את המרצה» for what the message says — and only after it was sent", () => {
    const { e, id, l } = closedByMe();
    e.updateLesson(id, l().version, { title: "כותרת לדוגמה" });
    expect(l().needs_reconfirm).toBe(false); // nothing sent yet
    e.markConfirmSent(id, l().version);
    expect(l()).toMatchObject({ confirm_sent_by: ME.memberId, needs_reconfirm: false });
    e.updateLesson(id, l().version, { category_id: 2, audience: "שיעור להורים" });
    expect(l().needs_reconfirm).toBe(false); // not in the message
    for (const change of [
      () => e.updateLesson(id, l().version, { title: "כותרת אחרת" }),
      () => e.updateLesson(id, l().version, { teach_min: 60 }),
      () => e.setPayment(id, l().version, 300),
      () => e.moveLesson(id, { day: 1, start_min: 510, end_min: 600, room_id: 2 }),
    ]) {
      if (l().approval === "pending") new Engine(e.week, GLOBAL).decidePayments([{ lesson_id: id, version: l().version }], "approved");
      e.markConfirmSent(id, l().version);
      change();
      expect(l().needs_reconfirm).toBe(true);
    }
  });

  it("a reopen starts the stages over — they were the speaker's: closing again is a first message, not a reconfirm", () => {
    const { e, id, l } = closedByMe();
    const t = addTrainee(w, "חניכה לדוגמה", "f");
    e.setPayment(id, l().version, 700);
    e.setTransportRequest(id, { transport: "round_trip", pickup_address: "כתובת לדוגמה", pickup_time: "07:15" });
    e.setEscort(id, l().version, { roster_id: t.id, self_intro: true, escort_note: "הערה לדוגמה" });
    e.setSources(id, l().version, { sources_kind: "presentation", print_when: "none", sources_note: null, presentation_url: "https://example.org/deck", in_reader: false });
    new Engine(e.week, GLOBAL, undefined, e.shared).decidePayments([{ lesson_id: id, version: l().version }], "approved");
    e.markConfirmSent(id, l().version);
    expect(code(() => e.reopenLesson(id))).toBe("approved_locked");
    const admin = new Engine(e.week, ADMIN, undefined, e.shared);
    admin.reopenLesson(id);
    expect(l()).toMatchObject({ state: "draft", ...LESSON_STAGE_DEFAULTS });
    expect(e.shared.transport).toEqual({});
    e.moveLesson(id, { day: 3, start_min: 870, end_min: 960, room_id: 1 });
    expect(l()).toMatchObject({ state: "draft", needs_reconfirm: false });
    // another member places another speaker: nothing of the first one's reaches them
    const other = new Engine(e.week, OTHER, undefined, e.shared);
    const s2 = addSpeaker(w, "m");
    const p2 = other.propose(s2.id, { lesson_id: id });
    other.closeLesson(p2.pitch_id);
    expect(l()).toMatchObject({ state: "closed", ...LESSON_STAGE_DEFAULTS });
    expect(other.transportOf(id)).toEqual({ pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null, arranged: false });
    expect(code(() => new Engine(e.week, LOGISTICS, undefined, e.shared).setPaid(id, true))).toBe("payment_not_approved");
  });

  it("money paid is never erased: no reopen, no new amount, until «שולם» is undone", () => {
    const { e, id, l } = closedByMe();
    e.setPayment(id, l().version, 500);
    const g = new Engine(e.week, GLOBAL, undefined, e.shared);
    g.decidePayments([{ lesson_id: id, version: l().version }], "approved");
    new Engine(e.week, LOGISTICS, undefined, e.shared).setPaid(id, true);
    expect(code(() => e.setPayment(id, l().version, 800))).toBe("paid_locked");
    expect(code(() => e.setPayment(id, l().version, null))).toBe("paid_locked");
    e.setTransportRequest(id, { transport: "one_way" }); // v25: the transport may change — the payment stays approved and paid
    expect(l()).toMatchObject({ pay_amount: 500, approval: "approved", transport: "one_way", paid_at: expect.any(String) });
    expect(code(() => new Engine(e.week, ADMIN, undefined, e.shared).reopenLesson(id))).toBe("paid_locked");
    new Engine(e.week, ADMIN, undefined, e.shared).setPaid(id, false);
    e.setPayment(id, l().version, 800);
    expect(l()).toMatchObject({ pay_amount: 800, approval: "pending", paid_at: null });
  });

  it("a request on a lesson that is not closed is no one's to decide", () => {
    const { e, id, l } = closedByMe();
    e.setPayment(id, l().version, 300);
    Object.assign(l(), { state: "draft" }); // as only a hand edit could leave it
    expect(code(() => new Engine(e.week, GLOBAL).decidePayments([{ lesson_id: id, version: l().version }], "approved"))).toBe("stale");
  });

  it("a batch decision is all or nothing", () => {
    const { e, id, l } = closedByMe();
    e.setPayment(id, l().version, 100);
    const r2 = e.propose(addSpeaker(w, "m").id, cell(2, 510, 600));
    e.closeLesson(r2.pitch_id);
    const before = JSON.stringify(e.week.lessons);
    const g = new Engine(e.week, GLOBAL);
    expect(code(() => g.decidePayments([{ lesson_id: id, version: l().version }, { lesson_id: r2.lesson_id, version: 1 }], "approved"))).toBe("stale");
    expect(JSON.stringify(g.week.lessons)).toBe(before);
  });

  it("transport details: kept apart from the Week, gone with the transport, never seen by the team", () => {
    const { e, id, l } = closedByMe();
    e.setTransportRequest(id, { transport: "round_trip", pickup_address: "כתובת לדוגמה" });
    expect(JSON.stringify(e.week)).not.toContain("כתובת לדוגמה");
    expect(l()).toMatchObject({ transport: "round_trip", transport_arranged: false, approval: "none" }); // v25: no approval
    expect(e.transportOf(id)?.pickup_address).toBe("כתובת לדוגמה");
    expect(new Engine(e.week, OTHER, undefined, e.shared).transportOf(id)).toBeNull();
    expect(new Engine(e.week, LOGISTICS, undefined, e.shared).transportOf(id)?.pickup_address).toBe("כתובת לדוגמה"); // from the request on
    e.setTransportRequest(id, { transport: "none" });
    expect(Object.keys(e.shared.transport)).toEqual([]);
    expect(l()).toMatchObject({ transport: "none", transport_arranged: false, approval: "none", approval_note: null, approved_by: null });
  });

  it("v25: logistics arrange a transport — then the handler's change is refused until they un-arrange it", () => {
    const { e, id, l } = closedByMe();
    e.setTransportRequest(id, { transport: "one_way", pickup_time: "07:15", pickup_min: 435 });
    const lg = new Engine(e.week, LOGISTICS, undefined, e.shared);
    expect(code(() => new Engine(e.week, ADMIN, undefined, e.shared).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true }))).toBe("forbidden");
    expect(code(() => lg.setTransportDriver(id, { arranged: true }))).toBe("bad_value"); // a driver first
    lg.setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true });
    expect(l()).toMatchObject({ transport_arranged: true });
    expect(e.transportOf(id)).toMatchObject({ driver_name: "נהג/ת לדוגמה", arranged: true });
    expect(code(() => e.setTransportRequest(id, { pickup_min: 400 }))).toBe("transport_arranged");
    expect(code(() => e.reopenLesson(id))).toBe("transport_arranged");
    lg.setTransportDriver(id, { arranged: false });
    expect(e.transportOf(id)).toMatchObject({ driver_name: null, arranged: false, pickup_time: "07:15" });
    e.setTransportRequest(id, { transport: "round_trip" });
    lg.setTransportDriver(id, { cancel: true });
    expect(l()).toMatchObject({ transport: "none", transport_arranged: false });
    expect(Object.keys(e.shared.transport)).toEqual([]);
  });

  it("escorts come from this edition's roster", () => {
    const { e, id, l } = closedByMe();
    const t = addTrainee(w, "חניכה לדוגמה", "f");
    expect(code(() => e.setEscort(id, l().version, { roster_id: t.id + 1, self_intro: false, escort_note: null }))).toBe("bad_escort");
    e.setEscort(id, l().version, { roster_id: t.id, self_intro: false, escort_note: "  הערה לדוגמה " });
    expect(l()).toMatchObject({ escort_roster_id: t.id, escort_note: "הערה לדוגמה", version: 3 });
  });
});

describe("v26 — «לחזור ב-», «תקוע», stale_days (CONTRACT.md «v26»)", () => {
  /** A clock that moves a minute every call — so each touch is later than the one before. */
  function clock() {
    let t = Date.parse("2026-12-01T08:00:00.000Z");
    return () => new Date((t += 60_000)).toISOString();
  }

  it("the follow-up date: with the call's result, on its own, cleared — each one version and one log line; undefined keeps it; the same date is nothing", () => {
    const s = addSpeaker(w, "f");
    const e = new Engine(w, ME, clock());
    e.claim(s.id);
    const a = () => e.week.approaches[0];
    e.setApproachStatus(a().id, a().version, "no_answer", null, "2027-01-10");
    expect(a()).toMatchObject({ status: "no_answer", follow_up_on: "2027-01-10", version: 2 });
    e.setApproachStatus(a().id, a().version, "no_answer", null, "2027-01-12"); // on its own
    expect(a()).toMatchObject({ follow_up_on: "2027-01-12", version: 3 });
    e.setApproachStatus(a().id, a().version, "no_answer", null, "2027-01-12"); // the same: nothing
    expect(a().version).toBe(3);
    e.setApproachStatus(a().id, a().version, "approached"); // undefined: kept
    expect(a()).toMatchObject({ status: "approached", follow_up_on: "2027-01-12", version: 4 });
    e.setApproachStatus(a().id, a().version, "approached", null, null); // cleared
    expect(a()).toMatchObject({ follow_up_on: null, version: 5 });
    expect(e.shared.log.filter((x) => "follow_up_on" in x.detail).map((x) => x.detail.follow_up_on)).toEqual(["2027-01-10", "2027-01-12", null]);
    expect(code(() => e.setApproachStatus(a().id, a().version, "approached", null, "2027-02-30"))).toBe("bad_value");
    expect(code(() => e.setApproachStatus(a().id, a().version, "approached", null, "10.1.2027"))).toBe("bad_value");
    expect(code(() => new Engine(w, OTHER).setApproachStatus(a().id, a().version, "approached", null, "2027-01-01"))).toBe("not_handler");
    expect(code(() => new Engine(w, LOGISTICS).setApproachStatus(a().id, a().version, "approached", null, "2027-01-01"))).toBe("forbidden");
    expect(code(() => new Engine(w, ADMIN).setApproachStatus(a().id, a().version, "approached", null, "2027-01-01"))).toBe("ok");
  });

  it("touched_at: a new approach starts touched; the call's result, availability, a proposal, a pitch, closing, the stage writes and the reopen touch the lead's approach — never logged on its own", () => {
    w.edition.kind = "real";
    const s = addSpeaker(w, "f");
    const now = clock();
    const e = new Engine(w, ME, now);
    const r = e.propose(s.id, cell(1, 510, 600));
    const a = () => e.week.approaches[0];
    const l = () => e.week.lessons.find((x) => x.id === r.lesson_id)!;
    let last = a().touched_at!;
    expect(last).toBeDefined();
    const moved = (act: () => void) => {
      const logged = e.shared.log.length;
      act();
      const t = a().touched_at!;
      const ok = t > last;
      last = t;
      return { ok, logged: e.shared.log.length - logged };
    };
    expect(moved(() => e.setApproachStatus(a().id, a().version, "positive")).ok).toBe(true);
    expect(moved(() => e.setSlotAvailability(s.id, 1, w.rows.find((x) => x.start_min === 600 && x.kind === "lesson")!.id, "can")).ok).toBe(true);
    expect(moved(() => e.setAvailabilityRanges(s.id, [2], [], "can")).ok).toBe(true);
    expect(moved(() => e.setPitch(r.pitch_id, "approached")).ok).toBe(true);
    expect(moved(() => e.closeLesson(r.pitch_id)).ok).toBe(true);
    expect(moved(() => e.setPayment(r.lesson_id, l().version, 200)).ok).toBe(true);
    expect(l().pay_asked_at).toBeTruthy();
    expect(moved(() => e.setSources(r.lesson_id, l().version, { sources_kind: "sheet", print_when: "before", sources_note: null, presentation_url: null, in_reader: true })).ok).toBe(true);
    expect(moved(() => e.setEscort(r.lesson_id, l().version, { roster_id: null, self_intro: true, escort_note: null })).ok).toBe(true);
    const ask = moved(() => e.setTransportRequest(r.lesson_id, { transport: "one_way" }));
    expect(ask.ok).toBe(true);
    expect(l().transport_asked_at).toBeTruthy();
    // nothing changed: no touch
    expect(moved(() => e.setEscort(r.lesson_id, l().version, { roster_id: null, self_intro: true, escort_note: null })).ok).toBe(false);
    // logistics' arranging touches the speaker, never «asks»: transport_asked_at stays
    const asked = l().transport_asked_at;
    expect(moved(() => new Engine(e.week, LOGISTICS, now, e.shared).setTransportDriver(r.lesson_id, { driver_name: "נהג/ת לדוגמה", pickup_min: 430, arranged: true })).ok).toBe(true);
    expect(l().transport_asked_at).toBe(asked);
    // the reopen clears the asked-at times with the other stages (an admin: the transport is arranged)
    expect(moved(() => new Engine(e.week, ADMIN, now, e.shared).reopenLesson(r.lesson_id)).ok).toBe(true);
    expect(l()).toMatchObject({ transport_asked_at: null, pay_asked_at: null, state: "draft" });
  });

  it("stale_days through setGridRules: 1–60, null removes it; an edition admin only; the three are written together", () => {
    const e = new Engine(w, ADMIN);
    e.setGridRules({ gender_tolerance: 2, max_category_per_day: null, stale_days: 10 });
    expect(e.week.edition.settings).toMatchObject({ gender_tolerance: 2, stale_days: 10 });
    expect(code(() => e.setGridRules({ gender_tolerance: null, max_category_per_day: null, stale_days: 0 }))).toBe("bad_value");
    expect(code(() => e.setGridRules({ gender_tolerance: null, max_category_per_day: null, stale_days: 61 }))).toBe("bad_value");
    expect(code(() => new Engine(w, ME).setGridRules({ gender_tolerance: null, max_category_per_day: null, stale_days: 5 }))).toBe("forbidden");
    e.setGridRules({ gender_tolerance: 2, max_category_per_day: null, stale_days: null });
    expect(e.week.edition.settings.stale_days).toBeUndefined();
  });
});

describe("transport in two parts (v18; v25 the transport's two sides, no approval), approvals (v22: the payment alone)", () => {
  const GLOBAL: Actor = { memberId: 7, role: "admin", global: true };
  /** get_transport_details' five fields, empty; a stored row has four (v25: `arranged` is the lesson's). */
  const FIVE_EMPTY = { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null, arranged: false };
  const ROW_EMPTY = { pickup_address: null, pickup_time: null, driver_name: null, driver_phone: null };
  /** A real edition, a lesson ME closed; `ask` asks a payment (approval pending) and a round trip («התבקשה»). */
  function closedByMe(ask = true) {
    w.edition.kind = "real";
    const e = new Engine(w, ME);
    const r = e.propose(addSpeaker(w, "f").id, cell(1, 510, 600));
    e.closeLesson(r.pitch_id);
    const l = () => e.week.lessons.find((x) => x.id === r.lesson_id)!;
    if (ask) {
      e.setPayment(r.lesson_id, l().version, 300);
      e.setTransportRequest(r.lesson_id, { transport: "round_trip" });
    }
    const as = (actor: Actor) => new Engine(e.week, actor, undefined, e.shared);
    const decide = (decision: "approved" | "rejected" = "approved", actor: Actor = GLOBAL) => as(actor).decidePayments([{ lesson_id: r.lesson_id, version: l().version }], decision);
    return { e, id: r.lesson_id, l, as, decide };
  }

  it("the request: the handler fills it — only the keys present, the fields logged, the lesson's version as it was (the kind's change raises it)", () => {
    const { e, id, l, as } = closedByMe();
    const version = l().version;
    e.setTransportRequest(id, { pickup_address: "  כתובת   לדוגמה ", pickup_min: 435 });
    expect(l()).toMatchObject({ approval: "pending", transport: "round_trip", transport_arranged: false, version });
    expect(e.shared.transport[`1:${id}`]).toEqual({ ...ROW_EMPTY, pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    expect(e.shared.log.at(-1)).toMatchObject({ actor: ME.memberId, edition_id: 1, entity: "lessons", entity_id: id, kind: "transport", detail: { fields: ["pickup_address", "pickup_min"] } });
    expect(JSON.stringify(e.shared.log)).not.toContain("כתובת לדוגמה"); // the names, never the values
    expect(JSON.stringify(e.week)).not.toMatch(/כתובת לדוגמה|pickup_min/); // never in the Week
    // a key left out stays; null clears; the same again is nothing
    as(ADMIN).setTransportRequest(id, { pickup_time: "07:15" });
    expect(e.shared.transport[`1:${id}`]).toEqual({ ...ROW_EMPTY, pickup_address: "כתובת לדוגמה", pickup_time: "07:15", pickup_min: 435 });
    expect(e.shared.log.at(-1)).toMatchObject({ actor: ADMIN.memberId, detail: { fields: ["pickup_time"] } });
    const logged = e.shared.log.length;
    e.setTransportRequest(id, { transport: "round_trip", pickup_time: "07:15", pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    e.setTransportRequest(id, {});
    expect(e.shared.log).toHaveLength(logged);
    e.setTransportRequest(id, { pickup_min: null, pickup_address: "", pickup_time: "07:30" });
    expect(e.shared.transport[`1:${id}`]).toEqual({ ...ROW_EMPTY, pickup_time: "07:30" });
    expect(e.shared.log.at(-1)!.detail).toEqual({ fields: ["pickup_address", "pickup_time", "pickup_min"] }); // in the function's order
    // the kind changed: the version once, `transport` first
    e.setTransportRequest(id, { transport: "one_way", pickup_min: 440 });
    expect(l()).toMatchObject({ transport: "one_way", version: version + 1 });
    expect(e.shared.log.at(-1)!.detail).toEqual({ fields: ["transport", "pickup_min"] });
    // get_transport_details shows the five fields; the minute and the state come with the transports read alone
    expect(e.transportOf(id)).toEqual({ ...FIVE_EMPTY, pickup_time: "07:30" });
    expect(e.transportsOf()).toEqual([{ lesson_id: id, ...FIVE_EMPTY, pickup_time: "07:30", state: "requested", pickup_min: 440 }]);
  });

  it("the request refuses in order: the lesson, an editor, a closed lesson, its handler, arranged, the patch, then a transport asked for", () => {
    const { e, id, l, as } = closedByMe(false);
    const draft = addLesson(e.week, 2, 510, 600);
    expect(code(() => as(LOGISTICS).setTransportRequest(9999, { nope: 1 } as never))).toBe("stale"); // the lesson first
    expect(code(() => as(LOGISTICS).setTransportRequest(draft.id, {}))).toBe("forbidden"); // then who
    expect(code(() => e.setTransportRequest(draft.id, { nope: 1 } as never))).toBe("not_closed");
    expect(code(() => as(OTHER).setTransportRequest(id, { nope: 1 } as never))).toBe("not_handler"); // before the patch
    expect(code(() => e.setTransportRequest(id, { nope: 1 } as never))).toBe("bad_value"); // v25: the patch before the transport
    expect(code(() => e.setTransportRequest(id, { pickup_min: 400 }))).toBe("no_transport"); // nothing asked for
    expect(code(() => e.setTransportRequest(id, { transport: "none" }))).toBe("ok"); // nothing to withdraw: nothing
    e.setTransportRequest(id, { transport: "one_way" });
    expect(code(() => e.setTransportRequest(id, { driver_name: "נהג/ת לדוגמה" } as never))).toBe("bad_value"); // the other side's key
    expect(code(() => e.setTransportRequest(id, { transport: "bus" as never }))).toBe("bad_value");
    expect(code(() => e.setTransportRequest(id, { transport: "none", pickup_min: 400 }))).toBe("bad_value"); // a withdrawal goes alone
    expect(code(() => e.setTransportRequest(id, { pickup_min: 1831 }))).toBe("bad_value");
    expect(code(() => e.setTransportRequest(id, { pickup_min: 7.5 }))).toBe("bad_value");
    expect(code(() => e.setTransportRequest(id, { pickup_address: "א".repeat(201) }))).toBe("bad_value");
    expect(code(() => e.setTransportRequest(id, null as never))).toBe("bad_value");
    expect(e.shared.transport).toEqual({}); // the kind alone makes no row
    expect(e.shared.log.filter((x) => x.kind === "transport").map((x) => x.detail)).toEqual([{ fields: ["transport"] }]);
    Object.assign(l(), { transport_arranged: true });
    expect(code(() => e.setTransportRequest(id, { nope: 1 } as never))).toBe("transport_arranged"); // arranged, before the patch
    Object.assign(l(), { state: "cancelled" });
    expect(code(() => e.setTransportRequest(id, {}))).toBe("stale");
  });

  it("the request is filled whatever the payment's decision — a pickup only by who may read it back: never a practice, demo or archived edition's own team", () => {
    const { e, id, as, decide } = closedByMe();
    decide("rejected");
    expect(code(() => e.setTransportRequest(id, { pickup_time: "07:15" }))).toBe("ok"); // the payment refused: the transport the handler's still
    for (const kind of ["practice", "demo"] as const) {
      e.week.edition.kind = kind;
      // a sandbox shows transport details to the global admin alone — so its handler and its admin write no pickup either
      expect(e.transportOf(id)).toBeNull();
      expect(code(() => e.setTransportRequest(id, { pickup_time: "07:20" })), kind).toBe("transport_hidden");
      expect(code(() => as(ADMIN).setTransportRequest(id, { pickup_time: "07:20" })), kind).toBe("transport_hidden");
      expect(code(() => e.setTransportRequest(id, { nope: 1 } as never)), kind).toBe("bad_value"); // v25: the patch before who reads
      expect(code(() => e.setTransportRequest(id, { transport: "one_way" })), kind).toBe("ok"); // the kind alone is no personal data
      e.setTransportRequest(id, { transport: "round_trip" });
    }
    expect(as(GLOBAL).transportOf(id)).toEqual({ ...FIVE_EMPTY, pickup_time: "07:15" }); // no pickup was written
    expect(code(() => as(GLOBAL).setTransportRequest(id, { pickup_time: "07:20" }))).toBe("ok"); // the global admin reads, so writes
    e.week.edition.kind = "real";
    e.week.edition.status = "archived";
    expect(code(() => e.setTransportRequest(id, { pickup_time: "07:25" }))).toBe("archived");
    expect(code(() => as(ADMIN).setTransportRequest(id, { pickup_time: "07:25" }))).toBe("transport_hidden"); // its own admin reads nothing there
    expect(code(() => as(GLOBAL).setTransportRequest(id, { pickup_time: "07:25" }))).toBe("ok");
    expect(as(GLOBAL).transportOf(id)).toEqual({ ...FIVE_EMPTY, pickup_time: "07:25" });
  });

  it("the arrangement: logistics (both roles) or a global admin, whatever the payment — a driver and a time make it «סודרה»; un-arranged, the driver goes", () => {
    const { e, id, l, as } = closedByMe();
    e.setTransportRequest(id, { pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    for (const actor of [ME, ADMIN]) expect(code(() => as(actor).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true })), actor.role).toBe("forbidden");
    const version = l().version;
    as(LOGISTICS).setTransportDriver(id, { driver_name: " נהג/ת   לדוגמה ", driver_phone: "555 0100", arranged: true });
    expect(l()).toMatchObject({ transport_arranged: true, version: version + 1, approval: "pending" }); // the payment untouched
    expect(e.shared.transport[`1:${id}`]).toEqual({ pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: "נהג/ת לדוגמה", driver_phone: "555 0100", pickup_min: 435 });
    expect(e.shared.log.at(-1)).toMatchObject({ actor: LOGISTICS.memberId, entity: "lessons", entity_id: id, kind: "transport", detail: { fields: ["driver_name", "driver_phone", "arranged"] } });
    expect(JSON.stringify(e.shared.log)).not.toMatch(/נהג\/ת לדוגמה|555 0100/);
    const logged = e.shared.log.length;
    as(STAFF).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true }); // the same: nothing
    as(STAFF).setTransportDriver(id, {});
    expect(e.shared.log).toHaveLength(logged);
    expect(code(() => as(STAFF).setTransportDriver(id, { pickup_min: null }))).toBe("bad_value"); // never arranged with no time
    as(STAFF).setTransportDriver(id, { driver_phone: null }); // edited while arranged
    as(LOGISTICS).setTransportDriver(id, { arranged: false });
    expect(l().transport_arranged).toBe(false);
    expect(e.shared.transport[`1:${id}`]).toEqual({ pickup_address: "כתובת לדוגמה", pickup_time: null, driver_name: null, driver_phone: null, pickup_min: 435 });
    expect(e.shared.log.at(-1)!.detail).toEqual({ fields: ["driver_name", "arranged"] });
    expect(as(LOGISTICS).transportsOf()).toEqual([{ lesson_id: id, ...FIVE_EMPTY, pickup_address: "כתובת לדוגמה", state: "requested", pickup_min: 435 }]);
    // cancelled: the kind 'none', the row gone, the payment as it was
    as(GLOBAL).setTransportDriver(id, { cancel: true });
    expect(l()).toMatchObject({ transport: "none", transport_arranged: false, approval: "pending" });
    expect(e.shared.transport).toEqual({});
  });

  it("the arrangement refuses in order: the lesson, who, a transport, who reads, the shape, the values, then the row", () => {
    const { e, id, as } = closedByMe(false);
    expect(code(() => e.setTransportDriver(9999, {}))).toBe("stale"); // the lesson before who
    expect(code(() => e.setTransportDriver(id, { nope: 1 } as never))).toBe("forbidden"); // a content member, the handler included
    expect(code(() => as(ADMIN).setTransportDriver(id, { nope: 1 } as never))).toBe("forbidden"); // v25: an edition's admin too
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { nope: 1 } as never))).toBe("no_transport");
    e.setTransportRequest(id, { transport: "one_way" });
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { nope: 1 } as never))).toBe("bad_value");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { transport: "none" } as never))).toBe("bad_value"); // cancel's word (the review, L3)
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { arranged: null as never }))).toBe("bad_value");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { cancel: true, arranged: false } as never))).toBe("bad_value");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_phone: "12-34" }))).toBe("bad_phone");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_phone: "12-34", arranged: "yes" as never }))).toBe("bad_value");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה" }))).toBe("bad_value"); // a driver is set by arranging
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true }))).toBe("bad_value"); // … with a time
    expect(e.shared.transport).toEqual({});
    // a practice or demo week: its logistics read no driver, so they arrange none
    for (const kind of ["practice", "demo"] as const) {
      e.week.edition.kind = kind;
      expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", pickup_min: 420, arranged: true })), kind).toBe("transport_hidden");
      expect(code(() => as(ADMIN).setTransportDriver(id, { cancel: true })), kind).toBe("forbidden");
    }
    e.week.edition.kind = "real";
    e.week.edition.status = "archived";
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { cancel: true }))).toBe("archived");
    expect(code(() => as(ME).setTransportDriver(id, { cancel: true }))).toBe("forbidden");
    expect(code(() => as(ADMIN).setTransportDriver(id, { cancel: true }))).toBe("forbidden");
    expect(e.shared.transport).toEqual({});
    expect(code(() => as(GLOBAL).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", pickup_min: 420, arranged: true }))).toBe("ok");
  });

  it("the details go with the transport and with the speaker: withdrawn, cancelled, or a reopen, and the minute is gone too", () => {
    const { e, id, as } = closedByMe();
    e.setTransportRequest(id, { pickup_min: 435 });
    e.setTransportRequest(id, { transport: "none" });
    expect(e.shared.transport).toEqual({});
    e.setTransportRequest(id, { transport: "one_way", pickup_min: 440 });
    as(LOGISTICS).setTransportDriver(id, { cancel: true });
    expect(e.shared.transport).toEqual({});
    e.setTransportRequest(id, { transport: "one_way", pickup_min: 440 });
    as(ADMIN).reopenLesson(id);
    expect(e.shared.transport).toEqual({});
  });

  it("who sees a transport's pickup (may_see_transport): the handler and the edition's admins always; logistics from the moment it is asked, whatever the payment (v25); nobody else", () => {
    const { e, id, l, as, decide } = closedByMe(false);
    const sees = () => [ME, OTHER, ADMIN, LOGISTICS, GLOBAL].map((actor) => as(actor).transportOf(id) != null);
    const lists = () => [ME, OTHER, ADMIN, LOGISTICS, GLOBAL].map((actor) => as(actor).transportsOf().map((t) => t.state));
    //                        handler, another trainee, edition admin, logistics, global admin
    expect(sees()).toEqual([true, false, true, false, true]); // nothing asked
    expect(lists()).toEqual([[], [], [], [], []]);
    e.setTransportRequest(id, { transport: "one_way", pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    expect(sees()).toEqual([true, false, true, true, true]); // asked: logistics from the request on
    expect(lists()).toEqual([["requested"], [], ["requested"], ["requested"], ["requested"]]);
    expect(as(LOGISTICS).transportsOf()[0]).toMatchObject({ pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    e.setPayment(id, l().version, 300);
    decide("rejected");
    expect(sees()).toEqual([true, false, true, true, true]); // a payment refused: logistics' sight as it was
    as(LOGISTICS).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true });
    expect(lists()).toEqual([["arranged"], [], ["arranged"], ["arranged"], ["arranged"]]);
    // the handler changes: the new one sees, the old one no more
    e.week.approaches[0].owner_member_id = OTHER.memberId;
    expect(sees()).toEqual([false, true, true, true, true]);
    // a sandbox, and an archived edition: the global admin alone — the edition's admin and logistics included
    for (const change of [{ kind: "practice" as const }, { kind: "demo" as const }, { kind: "real" as const, status: "archived" as const }]) {
      Object.assign(e.week.edition, { kind: "real", status: "planning" }, change);
      expect(sees()).toEqual([false, false, false, false, true]);
      expect(lists()).toEqual([[], [], [], [], ["arranged"]]);
    }
  });

  it("an imported archive's note keeps its rule (the same predicate): the global admin alone, as before v18", () => {
    w.edition.kind = "archive";
    w.edition.status = "archived";
    const s = addSpeaker(w, "f");
    addApproach(w, s, "positive");
    const lesson = closeWith(w, addLesson(w, 1, 510, 600, { transport: "one_way", approval: "approved" }), s);
    const e = new Engine(w, GLOBAL);
    e.shared.importNotes[`1:${lesson.id}`] = "הערה מהגיליון לדוגמה";
    const as = (actor: Actor) => new Engine(w, actor, undefined, e.shared);
    expect(as(GLOBAL).importNoteOf(lesson.id)).toBe("הערה מהגיליון לדוגמה");
    for (const actor of [ME, OTHER, ADMIN, LOGISTICS]) {
      expect(as(actor).importNoteOf(lesson.id)).toBeNull();
      expect(as(actor).transportOf(lesson.id)).toBeNull();
    }
  });

  it("approvals (v22): a global admin, or «צוות לוגיסטיקה» of the lesson's real, live edition — one is enough; approved_by is whoever gave it", () => {
    const { e, id, l, as, decide } = closedByMe();
    expect(code(() => decide("approved", ME))).toBe("forbidden"); // a trainee, the handler included
    expect(code(() => decide("approved", OTHER))).toBe("forbidden");
    // v18–v21 the edition's admin and logistics decided; v22: never
    expect(code(() => decide("approved", LOGISTICS))).toBe("forbidden");
    expect(code(() => decide("rejected", ADMIN))).toBe("forbidden");
    decide("approved", STAFF);
    expect(l()).toMatchObject({ approval: "approved", approved_by: STAFF.memberId, updated_by: STAFF.memberId, approval_note: null });
    expect(code(() => decide("approved", GLOBAL))).toBe("stale"); // already decided: one approval is enough
    e.setPayment(id, l().version, 350);
    as(STAFF).decidePayments([{ lesson_id: id, version: l().version }], "rejected", "  נימוק   לדוגמה ");
    expect(l()).toMatchObject({ approval: "rejected", approved_by: STAFF.memberId, approval_note: "נימוק לדוגמה" });
    e.setPayment(id, l().version, 350); // asked again
    decide("approved", GLOBAL);
    expect(l()).toMatchObject({ approval: "approved", approved_by: GLOBAL.memberId });
  });

  it("v22: «צוות לוגיסטיקה» answers as logistics everywhere but the decision — the pickup, the list, the driver, «שולם», the grid, the reviews, the sources, the links", () => {
    const { e, id, l, as } = closedByMe();
    e.setTransportRequest(id, { pickup_address: "כתובת לדוגמה", pickup_min: 435 });
    const same = (label: string, f: (x: Engine) => unknown) => {
      const run = (actor: Actor) => {
        try {
          return JSON.stringify(f(as(actor)) ?? null);
        } catch (err) {
          return err instanceof CommandError ? `refused:${err.code}` : `raw:${String(err)}`;
        }
      };
      expect(run(STAFF), label).toBe(run(LOGISTICS));
    };
    const transports = () => same("transportsOf", (x) => x.transportsOf().map((t) => t.lesson_id));
    transports();
    same("transportOf", (x) => x.transportOf(id)?.pickup_address);
    same("setTransportDriver with no driver", (x) => x.setTransportDriver(id, { arranged: true }));
    same("setPaid before the approval", (x) => x.setPaid(id, true));
    same("setPayment", (x) => x.setPayment(id, l().version, 100));
    same("propose", (x) => x.propose(addSpeaker(w, "m").id, cell(2, 510, 600)));
    same("reviewsOf", (x) => x.reviewsOf());
    same("returning", (x) => x.returning());
    same("links", (x) => x.links());
    same("sourceRefusal", (x) => x.sourceRefusal(`${w.edition.id}/${id}/00000000-0000-4000-8000-000000000000-a.pdf`));
    as(STAFF).decidePayments([{ lesson_id: id, version: l().version }], "approved");
    transports();
    expect(as(STAFF).transportsOf().map((t) => t.lesson_id)).toEqual([id]);
    expect(code(() => as(STAFF).setTransportDriver(id, { driver_name: "נהג/ת לדוגמה", arranged: true }))).toBe("ok");
    expect(code(() => as(LOGISTICS).setTransportDriver(id, { driver_phone: "555 0100 99" }))).toBe("ok");
    expect(code(() => as(STAFF).setPayment(id, l().version, 100))).toBe("forbidden");
    expect(as(STAFF).sourceRefusal(`${w.edition.id}/${id}/00000000-0000-4000-8000-000000000000-a.pdf`)).toBe("forbidden");
  });

  it("the review: the decision asks the member's row OF the edition (editionRole) — an all-editions staff row decides nothing; the edition's staff row decides, whatever app.my_role says", () => {
    const { l, as, decide } = closedByMe();
    // an all-editions «צוות לוגיסטיקה» row only: app.my_role says logistics_staff, the edition has no row of theirs
    const everywhere: Actor = { memberId: 11, role: "logistics_staff", editionRole: null };
    expect(code(() => decide("approved", everywhere))).toBe("forbidden");
    expect(code(() => as(everywhere).decidePayments([], "approved"))).toBe("ok");
    // the other way round — a staff row everywhere, a content row here: not theirs to decide here
    expect(code(() => decide("rejected", { memberId: 13, role: "logistics_staff", editionRole: "content" }))).toBe("forbidden");
    // an all-editions content row (app.my_role's answer) and this edition's staff row: decides here, as that row
    const mixed: Actor = { memberId: 12, role: "content", editionRole: "logistics_staff" };
    decide("approved", mixed);
    expect(l()).toMatchObject({ approval: "approved", approved_by: 12 });
  });

  it("approvals refuse in order (the review: no gate before the lessons): a bad decision or note; then, lesson by lesson, a missing one, who and the edition, the version", () => {
    const { e, id, l, as } = closedByMe();
    const item = () => [{ lesson_id: id, version: l().version }];
    for (const actor of [ME, LOGISTICS, ADMIN, STAFF]) {
      expect(code(() => as(actor).decidePayments(item(), "maybe" as never)), actor.role).toBe("bad_value"); // the word first
      expect(code(() => as(actor).decidePayments([], "approved")), actor.role).toBe("ok"); // nothing to decide: nothing
      expect(code(() => as(actor).decidePayments([{ lesson_id: 9999, version: 1 }], "approved")), actor.role).toBe("stale");
    }
    for (const actor of [ME, LOGISTICS, ADMIN]) expect(code(() => as(actor).decidePayments([{ lesson_id: id, version: l().version - 1 }], "approved")), actor.role).toBe("forbidden"); // who, before the version
    expect(code(() => as(STAFF).decidePayments(item(), "maybe" as never))).toBe("bad_value");
    expect(code(() => as(STAFF).decidePayments(item(), "approved", "א".repeat(301)))).toBe("bad_value");
    expect(code(() => as(STAFF).decidePayments([{ lesson_id: 9999, version: 1 }], "approved"))).toBe("stale");
    expect(code(() => as(STAFF).decidePayments([{ lesson_id: id, version: l().version - 1 }], "approved"))).toBe("stale");
    // outside a real, live edition only a global admin decides — said before the version is looked at, after a missing lesson
    for (const change of [{ kind: "practice" as const }, { kind: "demo" as const }, { kind: "real" as const, status: "archived" as const }]) {
      Object.assign(e.week.edition, { kind: "real", status: "planning" }, change);
      for (const actor of [STAFF]) {
        expect(code(() => as(actor).decidePayments([{ lesson_id: id, version: l().version - 1 }], "approved"))).toBe("forbidden");
        expect(code(() => as(actor).decidePayments([{ lesson_id: 9999, version: 1 }], "approved"))).toBe("stale");
        expect(code(() => as(actor).decidePayments([], "approved"))).toBe("ok"); // nothing to decide: nothing refused
      }
      expect(l().approval).toBe("pending");
    }
    expect(code(() => as(GLOBAL).decidePayments(item(), "approved"))).toBe("ok"); // the archived edition's, by the global admin
    expect(l()).toMatchObject({ approval: "approved", approved_by: GLOBAL.memberId });
  });
});
