// Schema v21 in the demo (DemoSettings, the engine behind DemoPort): the same permissions as tests/sql/v21.test.ts, with
// the same codes — escorts by the edition's admins, content and logistics; the roster written by them (deleted by the
// admins and logistics, «הצעה»); מכריכה לכריכה's registration and its sign-up link by the admins and logistics, the
// other links and building the groups still the admins'. An archived edition: its admins' alone. Synthetic only.
import { describe, expect, it } from "vitest";
import { escortable } from "../domain/escorts";
import { CommandError } from "./commands";
import { DEMO_LOGISTICS, DEMO_TRAINEE, DemoPort } from "./demoPort";

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return "ok";
  } catch (e) {
    return e instanceof CommandError ? e.code : `raw:${String(e)}`;
  }
};

const logistics = () => new DemoPort(DEMO_LOGISTICS, { logistics: true });
const trainee = () => new DemoPort(DEMO_TRAINEE, { trainee: true });
const archive = (port: DemoPort) => void (port.engine(1).week.edition.status = "archived");

/** A closed lesson the demo escorts, and a trainee who escorts nothing. */
async function lessonAndTrainee(port: DemoPort) {
  const week = await port.loadWeek(1);
  const lesson = week.lessons.find((l) => escortable(l) && l.kind === "lesson")!;
  const free = week.roster.find((r) => !week.lessons.some((l) => l.escort_roster_id === r.id))!;
  return { lesson, free };
}

describe("v21 in the demo", () => {
  it("set_escort: logistics and content assign; an archived edition's own admins only", async () => {
    for (const port of [logistics(), trainee(), new DemoPort()]) {
      const { lesson, free } = await lessonAndTrainee(port);
      expect(await code(port.commands(1).setEscort(lesson.id, lesson.version, { roster_id: free.id, self_intro: false, escort_note: null }))).toBe("ok");
      expect((await port.loadWeek(1)).lessons.find((l) => l.id === lesson.id)?.escort_roster_id).toBe(free.id);
    }
    for (const port of [logistics(), trainee()]) {
      archive(port);
      const { lesson, free } = await lessonAndTrainee(port);
      expect(await code(port.commands(1).setEscort(lesson.id, lesson.version, { roster_id: free.id, self_intro: false, escort_note: null }))).toBe("archived");
    }
  });

  it("the roster: content adds and renames but never deletes; logistics adds, renames and deletes; an archived edition neither", async () => {
    const c = trainee().settings;
    expect(await c.addRoster(1, [{ full_name: "חניך/ה לדוגמה 31", gender: null }])).toBe(1);
    const mine = (await c.roster(1)).find((r) => r.full_name === "חניך/ה לדוגמה 31")!;
    expect(await code(c.updateRoster(mine.id, { full_name: "חניך/ה לדוגמה 32" }))).toBe("ok");
    expect(await code(c.deleteRoster(mine.id))).toBe("forbidden");

    const l = logistics().settings;
    expect(await l.addRoster(1, [{ full_name: "חניך/ה לדוגמה 33", gender: "f" }])).toBe(1);
    const row = (await l.roster(1)).find((r) => r.full_name === "חניך/ה לדוגמה 33")!;
    expect(await code(l.updateRoster(row.id, { gender: "m" }))).toBe("ok");
    expect(await code(l.deleteRoster(row.id))).toBe("ok");
    expect((await l.roster(1)).some((r) => r.id === row.id)).toBe(false);

    for (const port of [logistics(), trainee()]) {
      archive(port);
      const s = port.settings;
      const any = (await s.roster(1))[0];
      expect(await code(s.addRoster(1, [{ full_name: "חניך/ה לדוגמה 34", gender: null }]))).toBe("forbidden");
      expect(await code(s.updateRoster(any.id, { gender: "f" }))).toBe("forbidden");
      expect(await code(s.deleteRoster(any.id))).toBe("forbidden");
    }
  });

  it("מכריכה לכריכה: logistics set the window, place and unplace — never build a group; content none of it; an archived edition neither", async () => {
    const port = logistics();
    const kk = await port.kk.load(1);
    const roster = (await port.loadWeek(1)).roster;
    const leading = new Set(kk.leaders.map((x) => x.roster_id));
    const free = roster.find((r) => !leading.has(r.id) && !kk.signups.some((s) => s.roster_id === r.id))!;
    const group = kk.groups.find((g) => g.title != null)!;
    expect(await code(port.kk.setWindow(1, new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() + 3 * 86_400_000).toISOString()))).toBe("ok");
    expect(await code(port.kk.place(group.id, free.id))).toBe("ok");
    expect((await port.kk.load(1)).signups.find((s) => s.roster_id === free.id)).toMatchObject({ group_id: group.id, via: "staff" });
    expect(await code(port.kk.unplace(1, free.id))).toBe("ok");
    expect(await code(port.kk.addGroup(1, { title: "ספר אחר" }))).toBe("forbidden");
    expect(await code(port.kk.updateGroup(group.id, { capacity: 9 }))).toBe("forbidden");
    expect(await code(port.kk.deleteGroup(group.id))).toBe("forbidden");

    const t = trainee();
    expect(await code(t.kk.setWindow(1, null, null))).toBe("forbidden");
    expect(await code(t.kk.place(group.id, free.id))).toBe("forbidden");
    expect(await code(t.kk.unplace(1, free.id))).toBe("forbidden");

    const old = logistics();
    archive(old);
    expect(await code(old.kk.setWindow(1, null, null))).toBe("archived");
    expect(await code(old.kk.place(group.id, free.id))).toBe("archived");
    expect(await code(old.kk.unplace(1, free.id))).toBe("archived");
  });

  it("the sign-up link: logistics list, issue (replacing) and revoke it — never an escort's or the schedule's; content none", async () => {
    const port = logistics();
    expect((await port.links.list(1)).map((l) => l.scope)).toEqual(["kk_signup"]);
    const issued = await port.links.issue(1, "kk_signup");
    expect(issued.token.length).toBeGreaterThanOrEqual(16);
    const list = await port.links.list(1);
    expect(list.map((l) => [l.scope, l.revoked_at == null])).toEqual([["kk_signup", true], ["kk_signup", false]]);
    expect(list[0].created_by).toBe(DEMO_LOGISTICS.memberId);
    expect(await code(port.links.revoke(issued.link_id))).toBe("ok");
    expect(await code(port.links.issue(1, "schedule"))).toBe("forbidden");
    const roster = (await port.loadWeek(1)).roster;
    expect(await code(port.links.issue(1, "escort", roster[0].id))).toBe("forbidden");
    // the admins' links (as the demo seeded them): logistics may not revoke them
    for (const scope of ["schedule", "escort"] as const) {
      const l = port.shared.links.find((x) => x.scope === scope && x.revoked_at == null)!;
      expect(await code(port.links.revoke(l.id)), scope).toBe("forbidden");
    }

    const t = trainee();
    expect(await t.links.list(1)).toEqual([]);
    expect(await code(t.links.issue(1, "kk_signup"))).toBe("forbidden");

    const old = logistics();
    archive(old);
    expect(await code(old.links.issue(1, "kk_signup"))).toBe("archived");
    const kkLink = (await old.links.list(1)).find((l) => l.scope === "kk_signup")!;
    expect(await code(old.links.revoke(kkLink.id))).toBe("archived");
  });
});
