import { describe, expect, it } from "vitest";
import { DEMO_TRAINEE, DemoPort } from "../data/demoPort";
import { assertWeekOnly } from "../offline/snapshot";
import { contentGroups, groupAt, myGroup } from "./contentGroups";
import type { EditionSettings } from "./types";

const settings: EditionSettings = {
  content_groups: [
    { name: " קבוצה 1 ", topics: ["נושא א", " "], members: [2, 3], slots: [{ day: 1, start: 480, topic: "נושא א" }, { day: 0, start: 720, topic: null }] },
    { name: "קבוצה 2", topics: [], members: [4], slots: [{ day: 1, start: 630, topic: " " }] },
  ],
};

describe("contentGroups", () => {
  it("whose a slot is, its topic, and whether it is the viewer's", () => {
    expect(groupAt(settings, 1, 480, 2)).toEqual({ name: "קבוצה 1", topic: "נושא א", mine: true });
    expect(groupAt(settings, 1, 480, 4)).toMatchObject({ mine: false });
    expect(groupAt(settings, 1, 480)).toMatchObject({ mine: false });
    expect(groupAt(settings, 1, 630, 4)).toEqual({ name: "קבוצה 2", topic: null, mine: true });
    expect(groupAt(settings, 2, 480, 2)).toBeNull();
  });

  it("no groups, or a value of another shape: none, and nothing throws", () => {
    expect(contentGroups({})).toEqual([]);
    expect(contentGroups(undefined)).toEqual([]);
    for (const bad of ["x", 5, {}, [null], [{ topics: [] }]]) expect(contentGroups({ content_groups: bad } as unknown as EditionSettings)).toEqual([]);
    const partial = { content_groups: [{ name: "קבוצה 1", slots: [null, { day: 7, start: 480 }, { day: 1, start: "480" }, { day: 1, start: 480 }] }] } as unknown as EditionSettings;
    expect(contentGroups(partial)).toEqual([{ name: "קבוצה 1", topics: [], members: [], slots: [{ day: 1, start: 480, topic: null }] }]);
  });

  it("the trainee's group in the week's order, each slot with what is there; not a lesson row — left out; in no group — null", async () => {
    const week = await new DemoPort(DEMO_TRAINEE, { trainee: true }).loadWeek(1);
    const mine = myGroup(week, 2)!;
    const keys = mine.slots.map((s) => s.day * 10000 + s.row.start_min);
    expect(keys).toEqual([...keys].sort((a, b) => a - b));
    expect(mine.slots).toHaveLength(mine.group.slots.length);
    expect(myGroup(week, 99)).toBeNull();
    week.edition.settings.content_groups![0].slots.push({ day: 1, start: 1140, topic: null }); // dinner
    expect(myGroup(week, 2)!.slots).toHaveLength(mine.slots.length);
    // the offline copy takes it: member ids and topics, no personal key
    expect(() => assertWeekOnly(week)).not.toThrow();
  });
});
