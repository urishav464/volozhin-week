// «לוגיסטיקה»'s tree (areas.ts): five areas, every page with its own address that opens it; the old flat strip's
// addresses each land on a page that exists, in one step; an area alone opens its first page; anything else goes home.
import { describe, expect, it } from "vitest";
import { areaPath, LOGISTICS_AREAS, LOGISTICS_PAGES, logisticsPath, OLD_LOGISTICS_ADDRESSES, type PageKey, pageLabel, resolveLogistics } from "./areas";

/** An address under /logistics, as the route's two segments. */
const at = (path: string) => {
  const [area, page, extra] = path.replace(/^\/logistics\/?/, "").split("/").filter(Boolean);
  expect(extra, path).toBeUndefined();
  return resolveLogistics(area, page);
};

describe("the tree", () => {
  it("five areas in order, each with its pages", () => {
    expect(LOGISTICS_AREAS.map((a) => [a.key, a.label, a.pages.map((p) => p.label)])).toEqual([
      ["speakers", "מרצים", ["בקשות", "הסעות", "תשלומים"]],
      ["rota", "מכינות ותורנויות", ["מכינות", "קבוצות", "תורנויות", "לוח השיבוץ", "מוצ״ש", "אוכל וקניות", "לינה"]], // v24: «אוכל וקניות»
      ["staff", "צוות", ["משמרות הצוות"]],
      ["trainees", "חניכים", ["מלווים", "מכריכה לכריכה"]],
      ["prints", "הדפסות", ["הדפסות", "מקראה"]],
    ]);
    // «דפים להדפסה» stays on the rota's pages
    expect(LOGISTICS_AREAS.find((a) => a.key === "rota")).toMatchObject({ aside: { to: "/print/rota", label: "דפים להדפסה" } });
  });

  it("every page has a path, and its path opens it — /logistics/<area>/<page>, an area of one page /logistics/<area>", () => {
    expect(LOGISTICS_PAGES.map((k) => [k, logisticsPath(k)])).toEqual([
      ["speakers/requests", "/logistics/speakers/requests"],
      ["speakers/transports", "/logistics/speakers/transports"],
      ["speakers/payments", "/logistics/speakers/payments"],
      ["rota/cohorts", "/logistics/rota/cohorts"],
      ["rota/groups", "/logistics/rota/groups"],
      ["rota/duties", "/logistics/rota/duties"],
      ["rota/board", "/logistics/rota/board"],
      ["rota/prep", "/logistics/rota/prep"],
      ["rota/food", "/logistics/rota/food"],
      ["rota/lodging", "/logistics/rota/lodging"],
      ["staff/shifts", "/logistics/staff"],
      ["trainees/escorts", "/logistics/trainees/escorts"],
      ["trainees/kk", "/logistics/trainees/kk"],
      ["prints/day", "/logistics/prints/day"],
      ["prints/reader", "/logistics/prints/reader"],
    ]);
    for (const k of LOGISTICS_PAGES) expect(at(logisticsPath(k)), k).toEqual({ kind: "page", key: k });
    expect(new Set(LOGISTICS_PAGES.map(logisticsPath)).size).toBe(LOGISTICS_PAGES.length);
    expect(pageLabel("staff/shifts")).toBe("משמרות הצוות");
  });

  it("an area's pill leads to its first page; an area alone opens it (one page: the area is the page)", () => {
    expect(LOGISTICS_AREAS.map((a) => areaPath(a.key))).toEqual(["/logistics/speakers/requests", "/logistics/rota/cohorts", "/logistics/staff", "/logistics/trainees/escorts", "/logistics/prints/day"]);
    expect(at("/logistics/speakers")).toEqual({ kind: "redirect", to: "/logistics/speakers/requests" });
    expect(at("/logistics/trainees")).toEqual({ kind: "redirect", to: "/logistics/trainees/escorts" });
    expect(at("/logistics/prints")).toEqual({ kind: "redirect", to: "/logistics/prints/day" });
    expect(at("/logistics/staff")).toEqual({ kind: "page", key: "staff/shifts" });
    // the one page's own name is another spelling of its address
    expect(at("/logistics/staff/shifts")).toEqual({ kind: "redirect", to: "/logistics/staff" });
  });

  it("no area: the home", () => {
    expect(resolveLogistics(undefined, undefined)).toEqual({ kind: "home" });
  });
});

describe("the old addresses (the flat strip, phase 4 – v20)", () => {
  /** Follows one redirect: where an address lands, and that it is a page. */
  const lands = (path: string): PageKey => {
    const first = at(path);
    if (first.kind === "page") return first.key;
    expect(first.kind, path).toBe("redirect");
    const second = at((first as { to: string }).to);
    expect(second.kind, `${path} → ${(first as { to: string }).to}`).toBe("page");
    return (second as { key: PageKey }).key;
  };

  it("each lands on the page it was, in one step", () => {
    expect(
      Object.fromEntries(
        ["/logistics/transports", "/logistics/payments", "/logistics/books", "/logistics/prints", "/logistics/rota", "/logistics/rota/board", "/logistics/rota/setup", "/logistics/rota/staff", "/logistics/rota/prep"].map((p) => [
          p,
          logisticsPath(lands(p)),
        ]),
      ),
    ).toEqual({
      "/logistics/transports": "/logistics/speakers/transports",
      "/logistics/payments": "/logistics/speakers/payments",
      "/logistics/books": "/logistics/trainees/kk",
      "/logistics/prints": "/logistics/prints/day",
      "/logistics/rota": "/logistics/rota/board", // the old «תורנויות» opened on its board
      "/logistics/rota/board": "/logistics/rota/board",
      "/logistics/rota/setup": "/logistics/rota/cohorts",
      "/logistics/rota/staff": "/logistics/staff",
      "/logistics/rota/prep": "/logistics/rota/prep",
    });
  });

  it("every old address in the map leads to a page of the tree", () => {
    for (const [old, key] of Object.entries(OLD_LOGISTICS_ADDRESSES)) {
      expect(LOGISTICS_PAGES, old).toContain(key);
      expect(lands(`/logistics/${old}`), old).toBe(key);
    }
  });

  it("anything unknown goes home — never a page it is not", () => {
    for (const p of ["/logistics/nothing", "/logistics/home", "/logistics/Transports", "/logistics/speakers/nothing", "/logistics/rota/setup2", "/logistics/staff/board", "/logistics/transports/x", "/logistics/toString", "/logistics/constructor"]) {
      expect(at(p), p).toEqual({ kind: "redirect", to: "/logistics" });
    }
    expect(resolveLogistics(undefined, "x")).toEqual({ kind: "redirect", to: "/logistics" });
  });
});
