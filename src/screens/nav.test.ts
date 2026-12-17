import { describe, expect, it } from "vitest";
import { personaOf } from "../data/gate";
import type { Me } from "../data/types";
import { addApproach, addLesson, addSpeaker, closeWith, emptyWeek } from "../testing/week";
import { afterRedirect, approvalsRedirect, dayRedirect, gridRedirect, homeRedirect, LOGISTICS_HOME, LOGISTICS_REQUESTS, mineRedirect, MORE_LABEL, moreLabel, navBreak, navFor, PRESENTATIONS, splitNav } from "./nav";
import { backLink } from "./ReadOnlyWeek";
import { sectionActive } from "./Shell";

const base: Me = { status: "ok", schema_version: 18, email: "a@example.org", display_name: "א", global_admin: false, memberships: [] };
const me = (patch: Partial<Me>): Me => ({ ...base, ...patch });
const paths = (m: Me, editionId: number | null = 1, week = null as ReturnType<typeof emptyWeek> | null, now?: string) =>
  navFor(m, personaOf(m, editionId), week, now).map((i) => i.to);

const globalAdmin = me({ global_admin: true, memberships: [{ edition_id: null, role: "admin", member_id: 1 }] });
const editionAdmin = me({ memberships: [{ edition_id: 1, role: "admin", member_id: 3 }] });
const logistics = me({ memberships: [{ edition_id: 1, role: "logistics", member_id: 5 }] });
/** v22: «צוות לוגיסטיקה» — the logistics persona's header, and the requests' badge. */
const staffOfLogistics = me({ memberships: [{ edition_id: 1, role: "logistics_staff", member_id: 6 }] });
const trainee = me({ memberships: [{ edition_id: 1, role: "content", member_id: 2 }] });

/** A week (edition 1, starting 14.2.2027) with one request waiting and one speaker who agreed and waits for the vetting. */
function waiting(kind: "real" | "demo" = "real") {
  const w = emptyWeek();
  w.edition.kind = kind;
  const s = addSpeaker(w, "f");
  addApproach(w, s, "positive");
  closeWith(w, addLesson(w, 0, 870, 960, { pay_amount: 300, approval: "pending" }), s);
  const agreed = addSpeaker(w, "m");
  agreed.vetted = "pending";
  addApproach(w, agreed, "positive");
  return w;
}

const badgeOf = (m: Me, w: ReturnType<typeof emptyWeek>) => navFor(m, personaOf(m, w.edition.id), w).find((i) => i.label === "אישורים");

describe("navFor (the reset, phases 2–3)", () => {
  it("a trainee: «המרצים שלי» (the home), «מרצים», «השבוע», «עזרה» — nothing else before the reviews open, and no «היום שלי»", () => {
    expect(navFor(trainee, "trainee", null)).toEqual([
      { to: "/", label: "המרצים שלי" },
      { to: "/speakers", label: "מרצים" },
      { to: "/week", label: "השבוע" },
      { to: "/help", label: "עזרה" },
    ]);
    expect(paths(trainee)).toEqual(["/", "/speakers", "/week", "/help"]);
  });

  it("a trainee gets «אחרי השבוע» from the day after the week's first day (Israel time) — never while the date is TBD", () => {
    const w = emptyWeek(); // starts 2027-02-14
    expect(paths(trainee, 1, w, "2027-02-14T21:59:00Z")).toEqual(["/", "/speakers", "/week", "/help"]);
    expect(paths(trainee, 1, w, "2027-02-14T22:00:00Z")).toEqual(["/", "/speakers", "/week", "/after", "/help"]);
    expect(navFor(trainee, "trainee", w, "2027-02-20T10:00:00Z")[3]).toEqual({ to: "/after", label: "אחרי השבוע" });
    w.edition.start_date = null;
    expect(paths(trainee, 1, w, "2030-01-01T10:00:00Z")).not.toContain("/after");
  });

  it("a global admin: «תמונת מצב» first, the grid «השבוע» at `/`, «מרצים», «אישורים», then «ימים» and the sections they had — no `/mine`, no «מצגות» (a page of «תוצרים» since the logistics areas)", () => {
    expect(paths(globalAdmin)).toEqual(["/overview", "/", "/speakers", "/approvals", "/day", "/logistics", "/tracking", "/memorial", "/kk", "/knowledge", "/settings", "/help"]);
    const items = navFor(globalAdmin, "staff", null);
    expect(items[0]).toEqual({ to: "/overview", label: "תמונת מצב" });
    expect(items[1]).toEqual({ to: "/", label: "השבוע" });
    expect(items.map((i) => i.label)).toEqual(["תמונת מצב", "השבוע", "מרצים", "אישורים", "ימים", "לוגיסטיקה", "תוצרים", "זמני זיכרון", "מכריכה לכריכה", "ידע", "הגדרות", "עזרה"]);
    expect(items.map((i) => i.to)).not.toContain("/mine");
    // each lights on its own address alone: the overview is not the grid, nor the grid the overview
    expect(items.filter((i) => sectionActive(i, "/overview")).map((i) => i.label)).toEqual(["תמונת מצב"]);
    expect(items.filter((i) => sectionActive(i, "/")).map((i) => i.label)).toEqual(["השבוע"]);
    // the overview is the staff's alone
    for (const m of [trainee, logistics]) expect(paths(m)).not.toContain("/overview");
  });

  it("v27: «זמני זיכרון» only where the edition's grid has a memorial row (תשפ״ז has none); the week unknown keeps it", () => {
    const w = emptyWeek();
    expect(paths(editionAdmin, 1, w)).toContain("/memorial");
    w.rows = w.rows.filter((r) => r.kind !== "memorial");
    expect(paths(editionAdmin, 1, w)).not.toContain("/memorial");
    expect(paths(globalAdmin, 1, w)).not.toContain("/memorial");
    expect(paths(editionAdmin, 1, null)).toContain("/memorial");
  });

  it("an edition's admin: the same staff sections; logistics: no «ימים», «מרצים» or «הגדרות», but «אישורים»", () => {
    expect(paths(editionAdmin)).toEqual(["/overview", "/", "/speakers", "/approvals", "/day", "/logistics", "/tracking", "/memorial", "/kk", "/knowledge", "/settings", "/help"]);
    expect(paths(logistics)).toEqual(["/logistics", "/logistics/speakers/requests", "/week", "/tracking", "/knowledge", "/help"]);
    // «אחרי השבוע» is never logistics'
    expect(paths(logistics, 1, waiting(), "2030-01-01T10:00:00Z")).not.toContain("/after");
  });

  it("logistics (the logistics areas): «בית», «אישורים» (the requests' page), «השבוע», «תוצרים», «ידע», «עזרה» — no grid, «לוגיסטיקה», «מצגות», «זמני זיכרון» or «מכריכה לכריכה»", () => {
    const items = navFor(logistics, "logistics", null);
    expect(items.map((i) => [i.to, i.label])).toEqual([
      ["/logistics", "בית"],
      ["/logistics/speakers/requests", "אישורים"],
      ["/week", "השבוע"],
      ["/tracking", "תוצרים"],
      ["/knowledge", "ידע"],
      ["/help", "עזרה"],
    ]);
    expect(LOGISTICS_REQUESTS).toBe("/logistics/speakers/requests");
    expect(items.map((i) => i.to)).not.toContain("/");
    for (const gone of ["לוגיסטיקה", "מצגות", "זמני זיכרון", "מכריכה לכריכה"]) expect(items.map((i) => i.label)).not.toContain(gone);
    expect(items.map((i) => i.to)).not.toContain("/settings");
    // «בית» stays lit on every page of «לוגיסטיקה» but the requests' — «אישורים» is lit there (and at /approvals, which sends them on)
    const [home, approvals] = items;
    for (const p of ["/logistics", "/logistics/speakers/transports", "/logistics/rota/prep", "/logistics/trainees/kk", "/logistics/staff", "/logistics/prints/reader"]) {
      expect(sectionActive(home, p), p).toBe(true);
      expect(sectionActive(approvals, p), p).toBe(false);
    }
    for (const p of ["/", "/week", "/approvals", "/logisticsx", "/reader", "/logistics/speakers/requests"]) expect(sectionActive(home, p), p).toBe(false);
    for (const p of ["/logistics/speakers/requests", "/approvals"]) expect(sectionActive(approvals, p), p).toBe(true);
    // the badge counts what the viewer may decide here: v22 — «צוות לוגיסטיקה» the request, a logistics trainee nothing
    expect(navFor(logistics, "logistics", waiting())[1]).toMatchObject({ to: "/logistics/speakers/requests", badge: 0 });
    expect(navFor(staffOfLogistics, "logistics", waiting())[1]).toMatchObject({ to: "/logistics/speakers/requests", badge: 1, badgeLabel: "ממתין" });
  });

  it("v22: «צוות לוגיסטיקה» get the logistics header — the same items as a logistics trainee", () => {
    expect(personaOf(staffOfLogistics, 1)).toBe("logistics");
    expect(paths(staffOfLogistics)).toEqual(paths(logistics));
  });

  it("staff keep phase 3's header, «לוגיסטיקה» leading to the same home", () => {
    const items = navFor(editionAdmin, "staff", null);
    expect(items.find((i) => i.label === "לוגיסטיקה")).toMatchObject({ to: LOGISTICS_HOME });
    expect(items.map((i) => i.label)).not.toContain("בית");
    expect(LOGISTICS_HOME).toBe("/logistics");
  });

  it("the badge per viewer: a global admin the vetting and the requests; «צוות לוגיסטיקה» the requests of a live real edition; an edition's admin and logistics nothing (v22)", () => {
    expect(badgeOf(globalAdmin, waiting())).toMatchObject({ badge: 2, badgeLabel: "ממתינים" });
    expect(badgeOf(staffOfLogistics, waiting())).toMatchObject({ badge: 1, badgeLabel: "ממתין" });
    // v18–v21 these two counted the request; they see it still, and decide it no more
    expect(badgeOf(editionAdmin, waiting())).toMatchObject({ badge: 0 });
    expect(badgeOf(logistics, waiting())).toMatchObject({ badge: 0 });
    // a demo or practice week: nobody but a global admin decides there
    expect(badgeOf(staffOfLogistics, waiting("demo"))).toMatchObject({ badge: 0 });
    expect(badgeOf(editionAdmin, waiting("demo"))).toMatchObject({ badge: 0 });
    expect(badgeOf(logistics, waiting("demo"))).toMatchObject({ badge: 0 });
    expect(badgeOf(globalAdmin, waiting("demo"))).toMatchObject({ badge: 2 });
    expect(navFor(globalAdmin, "staff", null).find((i) => i.to === "/approvals")).toMatchObject({ badge: 0 });
  });

  it("the persona follows the edition on screen: an admin elsewhere is a trainee here", () => {
    const two = me({ memberships: [{ edition_id: 1, role: "content", member_id: 2 }, { edition_id: 2, role: "admin", member_id: 6 }] });
    expect(paths(two, 1)).toEqual(["/", "/speakers", "/week", "/help"]);
    expect(paths(two, 2).slice(0, 4)).toEqual(["/overview", "/", "/speakers", "/approvals"]);
  });
});

describe("the header on a phone (the reset, phase 5): one row, the rest behind «עוד»", () => {
  const split = (m: Me, editionId: number | null = 1, week = null as ReturnType<typeof emptyWeek> | null) => {
    const { inline, more } = splitNav(navFor(m, personaOf(m, editionId), week, "2030-01-01T10:00:00Z"));
    return { inline: inline.map((i) => i.label), more: more.map((i) => i.label) };
  };

  it("staff: «תמונת מצב · השבוע · מרצים · אישורים» in the row; «עוד» holds the rest, «ימים» first, in the header's order", () => {
    for (const m of [globalAdmin, editionAdmin]) {
      expect(split(m)).toEqual({
        inline: ["תמונת מצב", "השבוע", "מרצים", "אישורים"],
        more: ["ימים", "לוגיסטיקה", "תוצרים", "זמני זיכרון", "מכריכה לכריכה", "ידע", "הגדרות", "עזרה"],
      });
    }
  });

  it("the review (L3): the staff's twelve take the row only from 1280px — «עוד» stays until then; logistics' six and a trainee's few from 1024px", () => {
    expect(navBreak("staff")).toBe("xl");
    expect(navBreak("logistics")).toBe("lg");
    expect(navBreak("trainee")).toBe("lg");
    expect(navBreak(null)).toBe("lg");
    expect(navFor(globalAdmin, "staff", null)).toHaveLength(12);
  });

  it("logistics: «בית · אישורים · השבוע · תוצרים» in the row; «ידע» and «עזרה» behind «עוד»", () => {
    expect(split(logistics)).toEqual({ inline: ["בית", "אישורים", "השבוע", "תוצרים"], more: ["ידע", "עזרה"] });
  });

  it("a trainee: everything in the row, nothing behind «עוד» — «אחרי השבוע» included, and never «מצגות»", () => {
    const w = emptyWeek();
    expect(split(trainee, 1, w)).toEqual({ inline: ["המרצים שלי", "מרצים", "השבוע", "אחרי השבוע", "עזרה"], more: [] });
    expect(paths(trainee, 1, w, "2027-02-16T10:00:00Z")).not.toContain(PRESENTATIONS);
  });

  it("no section with a badge is ever behind «עוד»; «מצגות» is `/presentations`, a page of «תוצרים» — which lights there and for /export/guests", () => {
    for (const m of [globalAdmin, editionAdmin, logistics]) {
      const { more } = splitNav(navFor(m, personaOf(m, 1), waiting()));
      expect(more.filter((i) => i.badge != null)).toEqual([]);
    }
    expect(PRESENTATIONS).toBe("/presentations");
    const outputs = navFor(globalAdmin, "staff", null).find((i) => i.label === "תוצרים")!;
    expect(sectionActive(outputs, "/export/guests")).toBe(true);
    expect(sectionActive(outputs, "/presentations")).toBe(true);
    expect(navFor(globalAdmin, "staff", null).filter((i) => sectionActive(i, "/presentations")).map((i) => i.label)).toEqual(["תוצרים"]);
    expect(navFor(logistics, "logistics", null).filter((i) => sectionActive(i, "/presentations")).map((i) => i.label)).toEqual(["תוצרים"]);
  });

  it("what «עוד» holds is always the header's tail — Shell draws its list once, the row's end from 1024px, so the order never changes", () => {
    const w = emptyWeek();
    for (const m of [globalAdmin, editionAdmin, logistics, trainee]) {
      for (const week of [null, w, waiting()]) {
        const items = navFor(m, personaOf(m, 1), week, "2030-01-01T10:00:00Z");
        const { inline, more } = splitNav(items);
        expect([...inline, ...more]).toEqual(items);
        const first = items.findIndex((i) => i.more);
        if (first >= 0) expect(items.slice(first).every((i) => i.more)).toBe(true);
      }
    }
  });

  it("«עוד»'s name says where the page is when it is under a section behind it: «עוד, כאן: ידע»", () => {
    expect(MORE_LABEL).toBe("עוד");
    expect(moreLabel(null)).toBe("עוד");
    const { more } = splitNav(navFor(globalAdmin, "staff", null));
    const here = more.find((i) => sectionActive(i, "/knowledge/summary")) ?? null;
    expect(moreLabel(here)).toBe("עוד, כאן: ידע");
    // the outputs' many paths are one section, and the logistics tabs are «לוגיסטיקה»'s
    expect(moreLabel(more.find((i) => sectionActive(i, "/print/escorts")) ?? null)).toBe("עוד, כאן: תוצרים");
    expect(moreLabel(more.find((i) => sectionActive(i, "/logistics/speakers/transports")) ?? null)).toBe("עוד, כאן: לוגיסטיקה");
    // a page in the row itself: «עוד» is not «here»
    expect(more.find((i) => sectionActive(i, "/speakers/7"))).toBeUndefined();
  });
});

describe("the addresses that are another persona's (App.tsx's routes)", () => {
  it("logistics' `/` is their home; a trainee's and staff's `/` their own page", () => {
    expect(homeRedirect("logistics")).toBe("/logistics");
    expect(homeRedirect("trainee")).toBeNull();
    expect(homeRedirect("staff")).toBeNull();
    expect(homeRedirect(null)).toBeNull();
  });

  it("the day pages (/day/:d) are staff's: logistics home (a trainee is sent by the page itself)", () => {
    expect(dayRedirect("logistics")).toBe("/logistics");
    expect(dayRedirect("staff")).toBeNull();
    expect(dayRedirect("trainee")).toBeNull();
  });

  it("«אחרי השבוע» is content's and admins', never logistics' — home", () => {
    expect(afterRedirect("trainee")).toBeNull();
    expect(afterRedirect("staff")).toBeNull();
    expect(afterRedirect("logistics")).toBe("/logistics");
  });

  it("«השבוע» (/week) links back: a trainee «למרצים שלי», logistics «לבית» (their home), staff «לרשת השבוע»", () => {
    expect(backLink("trainee")).toEqual({ to: "/", label: "למרצים שלי" });
    expect(backLink("logistics")).toEqual({ to: "/logistics", label: "לבית" });
    expect(backLink("staff")).toEqual({ to: "/", label: "לרשת השבוע" });
  });

  it("every redirect lands logistics on an address of their own header: `/logistics` itself, never `/`", () => {
    const ours = navFor(logistics, "logistics", null);
    for (const to of [homeRedirect("logistics"), dayRedirect("logistics"), afterRedirect("logistics")]) {
      expect(to).toBe("/logistics");
      expect(ours.some((i) => sectionActive(i, to!))).toBe(true);
    }
  });

  it("/grid (phase 5): staff's writing grid is `/`; a trainee and logistics read «השבוע»", () => {
    expect(gridRedirect("staff")).toBe("/");
    expect(gridRedirect("trainee")).toBe("/week");
    expect(gridRedirect("logistics")).toBe("/week");
    expect(gridRedirect(null)).toBe("/week");
  });

  it("the old «המרצים שלי» (/mine, before the reset) only redirects: to «מרצים» at «שלי», /mine/team at «כל הצוות»", () => {
    expect(mineRedirect(undefined)).toBe("/speakers?s=mine");
    expect(mineRedirect("speakers")).toBe("/speakers?s=mine");
    expect(mineRedirect("team")).toBe("/speakers?view=team");
  });

  it("«אישורים» is listed exactly for whom its route opens (handlesLogistics): never a trainee", () => {
    for (const m of [globalAdmin, editionAdmin]) expect(paths(m)).toContain("/approvals");
    expect(paths(logistics)).toContain(LOGISTICS_REQUESTS);
    expect(paths(trainee)).not.toContain("/approvals");
  });

  it("/approvals (the logistics areas): logistics go to «לוגיסטיקה ← מרצים ← בקשות»; staff keep the page", () => {
    expect(approvalsRedirect("logistics")).toBe("/logistics/speakers/requests");
    expect(approvalsRedirect("staff")).toBeNull();
    expect(approvalsRedirect("trainee")).toBeNull();
    expect(approvalsRedirect(null)).toBeNull();
  });
});
