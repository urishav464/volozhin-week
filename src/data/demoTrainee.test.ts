// `?as=trainee` (the reset, phase 2): the demo acts as a trainee — content, not an admin, in a `real` edition — and the
// default demo stays the global admin's. «הבית לפי מרצים»: the trainee has a speaker in every part of «המרצים שלי»; the
// week still carries its day owners (v18), which no screen reads.
import { describe, expect, it } from "vitest";
import { CommandError } from "./commands";
import { DEMO_TRAINEE, DemoPort } from "./demoPort";
import { buildModel } from "../grid/model";
import { teamBoard } from "../domain/mine";
import { myDay } from "../domain/myDay";
import { traineeHome } from "../domain/pipeline";
import { demoDayOwners } from "./demoWeek";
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

  it("the week is a real edition with its day owners, nobody having looked yet", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const week = await port.loadWeek(1);
    expect(week.edition.kind).toBe("real");
    expect(week.dayOwners).toEqual(demoDayOwners());
    const byDay = (d: number) => week.dayOwners.filter((o) => o.day === d).map((o) => o.member_id);
    expect(byDay(0)).toEqual([2, 3]);
    expect(byDay(1)).toEqual([3, 4]);
    expect(byDay(3)).toEqual([2, 4]);
    expect(byDay(2)).toEqual([]);
    expect(week.dayOwners.every((o) => o.seen_at === null)).toBe(true);
    // every owner is on the team and handles speakers
    for (const o of week.dayOwners) expect(week.team.find((t) => t.id === o.member_id)?.role).toBe("content");
  });

  it("«המרצים שלי» has something in every part: each step of the queue, each party we wait for, closed, declined", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const week = await port.loadWeek(1);
    const rows = teamBoard(week).owners.find((o) => o.id === 2)!.rows;
    const home = traineeHome(week, rows);
    const names = (list: { speaker: { name: string } }[]) => list.map((r) => r.speaker.name);
    expect(Object.fromEntries(home.queue.map((q) => [q.step, names(q.rows)]))).toEqual({
      call: ["מרצה 37"],
      retry: ["מרצה 45"],
      availability: ["מרצה 13"], // we talked, and nobody wrote a word of availability
      schedule: ["מרצה 49"],
      pay_refused: ["מרצה 25"],
      pay_ask: ["מרצה 05"],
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

  it("marks only its own days seen, and may not set owners (an admin's)", async () => {
    const port = new DemoPort(DEMO_TRAINEE, { trainee: true });
    const cmds = port.commands(1);
    await cmds.markDaySeen(0);
    const week = await port.loadWeek(1);
    expect(week.dayOwners.find((o) => o.day === 0 && o.member_id === 2)?.seen_at).not.toBeNull();
    expect(week.dayOwners.find((o) => o.day === 0 && o.member_id === 3)?.seen_at).toBeNull();
    expect(await code(cmds.markDaySeen(1))).toBe("forbidden");
    expect(await code(cmds.setDayOwners(2, [2]))).toBe("forbidden");
  });
});

describe("the default demo", () => {
  it("is unchanged: the global admin, a demo edition, no day owners", async () => {
    const port = new DemoPort();
    const w = await port.whoami();
    if (w.status !== "ok") throw new Error(w.status);
    expect(w.global_admin).toBe(true);
    expect(w.memberships).toEqual([{ edition_id: null, role: "admin", member_id: 1 }]);
    expect(personaOf(w, 1)).toBe("staff");
    const week = await port.loadWeek(1);
    expect(week.edition.kind).toBe("demo");
    expect(week.dayOwners).toEqual([]);
    expect(port.members.find((m) => m.id === 2)?.email).toBe("team.a@example.org");
  });

  it("an admin sets a day's owners there", async () => {
    const port = new DemoPort();
    await port.commands(1).setDayOwners(2, [3, 2]);
    expect((await port.loadWeek(1)).dayOwners).toEqual([
      { day: 2, member_id: 2, seen_at: null },
      { day: 2, member_id: 3, seen_at: null },
    ]);
  });
});
