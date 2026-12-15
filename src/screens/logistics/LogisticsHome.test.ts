// The logistics home as markup (no browser): the week's line, the five areas' cards with every page of each — its name
// the link to it, its tasks under it with their hooks (state, line; a page of two tasks says whose each line is), a page
// with no task its link alone; the transport board's cohorts that can drive (names only, those on campus first). The
// tree's addresses: areas.test.ts.
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { EMPTY_ROTA } from "../../data/rota";
import { emptyWeek } from "../../testing/week";
import { driveCohorts } from "./lanes";
import { TaskAreas } from "./LogisticsHome";
import { logisticsTasks } from "./tasks";
import { DriveCohorts } from "./TransportBoard";

function html<P extends object>(el: FunctionComponent<P>, props: P): string {
  return renderToStaticMarkup(createElement(MemoryRouter, null, createElement(el, props)));
}

describe("the home's markup", () => {
  it("five areas, every page of each its link, each task with its state and line under its page", () => {
    const { line, areas } = logisticsTasks({ week: emptyWeek(), rota: null, kk: { groups: [], leaders: [], signups: [], orders: [] }, transports: null, seesTransports: false }, "2027-01-24T10:00:00Z");
    expect(line).toBe("בעוד 21 ימים");
    const out = html(TaskAreas, { areas });
    expect([...out.matchAll(/data-home-area="(\w+)"/g)].map((m) => m[1])).toEqual(["speakers", "rota", "staff", "trainees", "prints"]);
    expect([...out.matchAll(/data-home-page="([\w/]+)"/g)].map((m) => m[1])).toEqual([
      "speakers/requests", "speakers/transports", "speakers/payments",
      "rota/cohorts", "rota/groups", "rota/duties", "rota/board", "rota/prep", "rota/food",
      "staff/shifts",
      "trainees/escorts", "trainees/kk",
      "prints/day", "prints/reader",
    ]);
    expect([...out.matchAll(/data-task="(\w+)" data-state="(\w+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["requests", "unknown"],
      ["drivers", "unknown"],
      ["payments", "empty"],
      ["presence", "unknown"],
      ["assign", "unknown"],
      ["prep", "unknown"],
      ["shopping", "unknown"], // v24
      ["catering", "unknown"],
      ["escorts", "empty"],
      ["signups", "empty"],
      ["books", "empty"],
      ["prints", "empty"],
      ["reader", "empty"],
    ]);
    // every page's name is a 44px link to its page; a page with no task is its link alone
    expect(out).toMatch(/<a[^>]*class="[^"]*min-h-11[^"]*"[^>]*href="\/logistics\/rota\/cohorts"[^>]*>מכינות<\/a>/);
    expect(out).toContain('href="/logistics/speakers/requests"');
    expect(out).toContain('href="/logistics/prints/reader"');
    expect(out).toMatch(/data-home-page="staff\/shifts"[^>]*><a class="[^"]*" href="\/logistics\/staff"[^>]*>משמרות הצוות<\/a><\/li>/);
    expect(out).toMatch(/data-home-page="rota\/groups"[^>]*><a class="[^"]*" href="\/logistics\/rota\/groups"[^>]*>קבוצות<\/a><\/li>/);
    expect(out).toContain("לא נטען");
    expect(out).toContain("לא זמין במחזור הזה");
    expect(out).toContain("לא ידוע");
    // the link reads its tasks' states and lines after its name
    const link = /<a[^>]*aria-describedby="([^"]+)"[^>]*>מכינות<\/a>/.exec(out);
    expect(link).not.toBeNull();
    expect(link![1].split(" ")).toHaveLength(2);
    for (const id of link![1].split(" ")) expect(out).toContain(`id="${id}"`);
    // «מכריכה לכריכה» has two tasks: each line says whose it is, and the link reads all six parts
    const kk = /<a[^>]*aria-describedby="([^"]+)"[^>]*>מכריכה לכריכה<\/a>/.exec(out);
    expect(kk![1].split(" ")).toHaveLength(6);
    for (const id of kk![1].split(" ")) expect(out).toContain(`id="${id}"`);
    expect(out).toContain("ההרשמה:</span>");
    expect(out).toContain("ספרים:</span>");
    expect(out).not.toContain("נוכחות המכינות:"); // one task: the page's name is enough
  });
});

describe("the board's cohorts that can drive", () => {
  const rota = {
    ...EMPTY_ROTA,
    cohorts: [
      { id: 1, edition_id: 1, letter: "א", name: "מכינה לדוגמה א", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 1, can_drive: true },
      { id: 2, edition_id: 1, letter: "ב", name: "מכינה לדוגמה ב", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 2, can_drive: true },
      { id: 3, edition_id: 1, letter: "ג", name: "מכינה לדוגמה ג", trainees: null, diet_veg: null, diet_gf: null, diet_both: null, contact_name: null, sort: 3 },
    ],
    presence: [{ cohort_id: 2, day: 0 as const, shift: 1 as const }],
  };

  it("names only, on campus that day first, each with its chip", () => {
    const out = html(DriveCohorts, { drivers: driveCohorts(rota, 0), loading: false, failed: false });
    expect(out).toContain("data-drive-cohorts");
    expect([...out.matchAll(/data-drive-cohort="(\d+)" data-present="([y-])"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["2", "y"],
      ["1", "-"],
    ]);
    expect(out).toContain("בקמפוס ביום הזה");
    expect(out).toContain("לא בקמפוס ביום הזה");
    expect(out).not.toContain("מכינה לדוגמה ג");
  });

  it("none marked: says so; loading: «טוען…»; a failed rota read: nothing (the shifts beside it say it)", () => {
    expect(html(DriveCohorts, { drivers: [], loading: false, failed: false })).toContain("אין מכינות שהצוות שלהן מסומן כיכול להסיע.");
    expect(html(DriveCohorts, { drivers: [], loading: true, failed: false })).toContain("טוען…");
    expect(html(DriveCohorts, { drivers: [], loading: false, failed: true })).toBe("");
  });
});
