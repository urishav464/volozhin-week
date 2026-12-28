// `?as=trainee` (the reset, phase 2): the demo acts as a trainee — content, not an admin, in a `real` edition — and the
// default demo stays the global admin's. «הבית לפי מרצים»: the trainee has a speaker in every part of «המרצים שלי» —
// v26: one to call back today, one late, one stale — and two of the staff's recommendations are suggested to them.
import { describe, expect, it } from "vitest";
import { CommandError } from "./commands";
import { DEMO_TRAINEE, DemoPort } from "./demoPort";
import { buildModel } from "../grid/model";
import { teamBoard } from "../domain/mine";
import { myDay } from "../domain/myDay";
import { traineeHome } from "../domain/pipeline";
import { recommendedFor } from "../domain/recommend";
import { personaOf } from "./gate";

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : `raw:${String(e)}`;
  }
};

describe("the trainee's demo", () => {
  it("signs in as «חניך/ה א׳»: content, member 2, of edition 1 — a trainee", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const w = await port.whoami();
    if (w.status !== "ok") throw new Error(w.status);
    expect(w).toMatchObject({ email: "demo@example.org", display_name: "חניך/ה א׳", global_admin: false });
    expect(w.memberships).toEqual([{ edition_id: 1, role: "content", member_id: 2 }]);
    expect(personaOf(w, 1)).toBe("trainee");
    // the instructor kept their place in the team, with the address the trainee had
    expect(port.members.find((m) => m.id === 1)).toMatchObject({ email: "team.a@example.org", role: "admin", edition_id: null });
    expect(new Set(port.members.map((m) => m.email)).size).toBe(port.members.length);
  });

  it("the week is a real edition; v26: the staff's recommendations for the trainee — suggested to them first, then to nobody, «בעדיפות» first; the taken never", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const week = await port.loadWeek(1);
    expect(week.edition.kind).toBe("real");
    expect(Object.keys(week)).not.toContain("dayOwners");
    expect(recommendedFor(week, 2).map((r) => [r.speaker.name, r.rec.priority, r.rec.suggested_to])).toEqual([
      ["מרצה 33", "high", 2],
      ["מרצה 41", "normal", 2],
      ["מרצה 14", "high", null],
      ["מרצה 22", "normal", null],
    ]);
    // «מרצה 30» is suggested to the trainee but «חניך/ה ב׳» took them; «מרצה 38» is another trainee's to see
    expect(recommendedFor(week, 3).map((r) => r.speaker.name)).toEqual(["מרצה 38", "מרצה 14", "מרצה 22"]);
    // the home writes nothing: a trainee may not write a recommendation
    expect(await code(port.recommendations.set(1, 33, { priority: "normal", note: null, suggested_to: null }, week.team))).toBe("forbidden");
  });

  it("«המרצים שלי» has something in every part: each step of the queue, each party we wait for, closed, declined", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const week = await port.loadWeek(1);
    const rows = teamBoard(week).owners.find((o) => o.id === 2)!.rows;
    const home = traineeHome(week, rows);
    const names = (list: { speaker: { name: string } }[]) => list.map((r) => r.speaker.name);
    // v26: «לחזור ב-» today and yesterday — at the top of the queue, out of their own steps (to call, to try again)
    expect(Object.fromEntries(home.due.map((d) => [d.key, names(d.rows)]))).toEqual({ today: ["מרצה 45"], late: ["מרצה 37"] });
    expect(home.rows.filter((r) => r.stale != null).map((r) => [r.speaker.name, r.stale])).toEqual([["מרצה 30", 12], ["מרצה 49", 10]]);
    expect(Object.fromEntries(home.queue.map((q) => [q.step, names(q.rows)]))).toEqual({
      call: ["מרצה 30"], // v29: a groupmate's («חניך/ה ב׳») — the whole group handles them
      availability: ["מרצה 13"], // we talked, and nobody wrote a word of availability
      schedule: ["מרצה 49"],
      pay_refused: ["מרצה 25"],
      pay_ask: ["מרצה 02", "מרצה 05"],
      send: ["מרצה 21"],
      escort: ["מרצה 29"],
    });
    expect(Object.fromEntries(home.waiting.map((x) => [x.on, names(x.rows)]))).toEqual({
      speaker: ["מרצה 09"],
      staff: ["מרצה 57"],
      logistics: ["מרצה 17"],
    });
    expect(names(home.closed)).toEqual(["מרצה 01"]);
    expect(names(home.declined)).toEqual(["מרצה 53"]);
    // a transport asked and not arranged holds no step of the trainee's: said beside the summary message
    expect(home.rows.find((r) => r.speaker.name === "מרצה 21")).toMatchObject({ step: "send", transportWait: true });
    // the default demo has none of it
    const plain = await new DemoPort().loadWeek(1);
    expect(plain.approaches.some((a) => [37, 45, 49, 53, 57].includes(a.speaker_id))).toBe(false);
    expect(plain.slotAvailability.some((v) => v.speaker_id === 33)).toBe(false);
  });

  it("«ימים» on the trainee's week (the staff's page): the speakers who can come to a free slot", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const m = buildModel(await port.loadWeek(1));
    expect(myDay(m, 0, 2).speakers.map((s) => s.speakerId)).toEqual([33]);
    expect(myDay(m, 3, 2).speakers.map((s) => [s.speakerId, s.mine])).toEqual([
      [9, true],
      [41, false],
    ]);
  });
});

describe("the default demo", () => {
  it("is unchanged: the global admin, a demo edition — and (v26) the staff's recommendations, every demo's", async () => {
    const port = new DemoPort();
    const w = await port.whoami();
    if (w.status !== "ok") throw new Error(w.status);
    expect(w.global_admin).toBe(true);
    expect(w.memberships).toEqual([{ edition_id: null, role: "admin", member_id: 1 }]);
    expect(personaOf(w, 1)).toBe("staff");
    const week = await port.loadWeek(1);
    expect(week.edition.kind).toBe("demo");
    expect(week.recommendations.map((r) => r.speaker_id)).toEqual([33, 41, 14, 22, 38, 30, 24]);
    expect(week.areaOwners).toEqual([]);
    expect(port.members.find((m) => m.id === 2)?.email).toBe("team.a@example.org");
  });

  it("v26: the instructor recommends and clears there; the cleaner refuses as the guard does", async () => {
    const port = new DemoPort();
    const team = (await port.loadWeek(1)).team;
    await port.recommendations.set(1, 15, { priority: "high", note: "  נושא   לדוגמה ", suggested_to: 2 }, team);
    expect((await port.loadWeek(1)).recommendations.find((r) => r.speaker_id === 15)).toMatchObject({ priority: "high", note: "נושא לדוגמה", suggested_to: 2, created_by: 1 });
    expect(await code(port.recommendations.set(1, 15, { priority: "normal", note: null, suggested_to: 5 }, team))).toBe("bad_suggested_to");
    await port.recommendations.clear(1, 15);
    expect((await port.loadWeek(1)).recommendations.some((r) => r.speaker_id === 15)).toBe(false);
  });
});
