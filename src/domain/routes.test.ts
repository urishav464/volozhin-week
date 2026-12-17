import { describe, expect, it } from "vitest";
import {
  afterPath, dayPath, guestsPath, type GuestsQuery, lessonPath, newSpeakerPath, pageStepOf, parseAfterQuery, parseDay, parseGuestsQuery, parseLessonSection, parsePageStep,
  parseSlot, parseSpeakerSection, parseSpeakersQuery, presentationsPath, recommendedPath, speakerPath, speakersPath, type SpeakersQuery, OVERVIEW_PATH, teamAnchor, teamPath } from "./routes";

describe("the trainee's pages' addresses", () => {
  it("a lesson, at a step or not", () => {
    expect(lessonPath(7)).toBe("/lesson/7");
    expect(lessonPath(7, null)).toBe("/lesson/7");
    expect(lessonPath(7, "pay")).toBe("/lesson/7?step=pay");
  });

  it("a speaker, at a section or not; a new one with the name to check", () => {
    expect(speakerPath(7)).toBe("/speakers/7");
    expect(speakerPath(7, "call")).toBe("/speakers/7#call");
    expect(newSpeakerPath()).toBe("/speakers/new");
    expect(newSpeakerPath("  ")).toBe("/speakers/new");
    expect(newSpeakerPath(" מרצה לדוגמה ")).toBe(`/speakers/new?name=${encodeURIComponent("מרצה לדוגמה")}`);
  });

  it("the list's filters, only what is set, in one order", () => {
    expect(speakersPath()).toBe("/speakers");
    expect(speakersPath({})).toBe("/speakers");
    expect(speakersPath({ slot: { day: 0, start: 960, end: 1050 } })).toBe("/speakers?slot=0:960-1050");
    expect(speakersPath({ slot: { day: 0, start: 960, end: 1050, lesson: 34 }, day: 0 })).toBe("/speakers?slot=0:960-1050&lesson=34&day=0");
    expect(speakersPath({ sort: "name", s: "mine", g: "f", cat: 3, q: "תנ\"ך", day: 0, slot: { day: 0, start: 960, end: 1050 } })).toBe(
      `/speakers?slot=0:960-1050&day=0&q=${encodeURIComponent("תנ\"ך")}&cat=3&g=f&s=mine&sort=name`,
    );
    expect(speakersPath({ q: "   " })).toBe("/speakers");
    expect(speakersPath({ view: "team", s: "mine" })).toBe("/speakers?s=mine&view=team"); // the view written last
  });

  it("reads back what it wrote", () => {
    const cases: SpeakersQuery[] = [
      {},
      { q: "מרצה 07" },
      { slot: { day: 4, start: 1470, end: 1560 }, day: 4 },
      { slot: { day: 0, start: 1050, end: 1140, lesson: 34 } },
      { cat: 3, g: "m", s: "declined", sort: "status" },
      { q: "a&b=c#d", day: 2 },
      { view: "team" },
      { s: "mine", view: "team" },
      { view: "team", stage: "send" },
      { q: "מכון", view: "team", stage: "call" },
    ];
    for (const q of cases) expect(parseSpeakersQuery(speakersPath(q).replace(/^\/speakers/, ""))).toEqual(q);
  });

  it("drops what is not a value of its filter", () => {
    expect(parseSpeakersQuery("?cat=0&g=x&s=everyone&day=5&sort=age&slot=0:960&q=&view=all")).toEqual({});
    expect(parseSpeakersQuery("cat=-1&day=1.5&slot=7:960-1050")).toEqual({});
    expect(parseSpeakersQuery("?cat=abc&day=")).toEqual({});
    expect(parseSpeakersQuery("?slot=0%3A960-1050")).toEqual({ slot: { day: 0, start: 960, end: 1050 } }); // URLSearchParams' own spelling
    // a draft's id: only with its slot, and only a whole number
    expect(parseSpeakersQuery("?lesson=34")).toEqual({});
    expect(parseSpeakersQuery("?slot=0:960-1050&lesson=0")).toEqual({ slot: { day: 0, start: 960, end: 1050 } });
    expect(parseSpeakersQuery("?slot=0:960-1050&lesson=3x")).toEqual({ slot: { day: 0, start: 960, end: 1050 } });
  });

  it("«כל הצוות» by stage (the homes' links): `stage=` is the team board's alone, a group or a coarse stage; a handler's block is the address's `#…`", () => {
    expect(speakersPath({ view: "team", stage: "to_call" })).toBe("/speakers?view=team&stage=to_call");
    expect(speakersPath({ stage: "to_call" })).toBe("/speakers"); // not the list's filter
    expect(parseSpeakersQuery("?view=team&stage=after")).toEqual({ view: "team", stage: "after" });
    expect(parseSpeakersQuery("?stage=after")).toEqual({});
    expect(parseSpeakersQuery("?view=team&stage=offered")).toEqual({ view: "team" }); // «הוצעו לי» is nobody's row
    expect(parseSpeakersQuery("?view=team&stage=everything")).toEqual({ view: "team" });
    expect(teamPath()).toBe("/speakers?view=team");
    expect(teamPath({ stage: "closed" })).toBe("/speakers?view=team&stage=closed");
    expect(teamPath({ handler: 3 })).toBe("/speakers?view=team#team-3");
    expect(teamPath({ stage: "call", handler: 3 })).toBe("/speakers?view=team&stage=call#team-3");
    expect(teamPath({ handler: "none" })).toBe("/speakers?view=team#team-none");
    expect([teamAnchor(3), teamAnchor("none")]).toEqual(["team-3", "team-none"]);
    expect(OVERVIEW_PATH).toBe("/overview");
  });

  it("a slot is a day, then a start before its end inside the day's clock", () => {
    expect(parseSlot("0:960-1050")).toEqual({ day: 0, start: 960, end: 1050 });
    expect(parseSlot("1:1740-1830")).toEqual({ day: 1, start: 1740, end: 1830 });
    expect(parseSlot("1:1050-960")).toBeNull();
    expect(parseSlot("1:960-960")).toBeNull();
    expect(parseSlot("1:1800-1900")).toBeNull();
    expect(parseSlot("5:960-1050")).toBeNull();
    expect(parseSlot(null)).toBeNull();
  });

  it("the lesson page's step and the speaker page's section", () => {
    expect(parsePageStep("?step=msg")).toBe("msg");
    expect(parsePageStep("step=escort&x=1")).toBe("escort");
    expect(parsePageStep("?step=review")).toBeNull();
    expect(parsePageStep("")).toBeNull();
    expect(parseSpeakerSection("#placement")).toBe("placement");
    expect(parseSpeakerSection("availability")).toBe("availability");
    expect(parseSpeakerSection("#history")).toBeNull();
    expect(parseSpeakerSection("")).toBeNull();
  });

  it("the guests' part of both pages (the reset, phase 5): `#guest`, and the lesson page's «מצגות»", () => {
    expect(speakerPath(7, "guest")).toBe("/speakers/7#guest");
    expect(parseSpeakerSection("#guest")).toBe("guest");
    expect(lessonPath(7, null, "guest")).toBe("/lesson/7#guest");
    expect(lessonPath(7, "sources", "presentations")).toBe("/lesson/7?step=sources#presentations");
    expect(lessonPath(7, "pay", null)).toBe("/lesson/7?step=pay");
    expect(parseLessonSection("#guest")).toBe("guest");
    expect(parseLessonSection("presentations")).toBe("presentations");
    expect(parseLessonSection("#call")).toBeNull();
    expect(parseLessonSection("")).toBeNull();
  });

  it("a next step or a card's stage is a step of the lesson page", () => {
    expect(pageStepOf("payment")).toBe("pay");
    expect(pageStepOf("pay")).toBe("pay");
    expect(pageStepOf("reconfirm")).toBe("msg");
    expect(pageStepOf("send")).toBe("msg");
    expect(pageStepOf("msg")).toBe("msg");
    expect(pageStepOf("reader")).toBe("sources");
    expect(pageStepOf("sources")).toBe("sources");
    expect(pageStepOf("escort")).toBe("escort");
  });
});

describe("the staff's pages' addresses (the reset, phase 3)", () => {
  it("a day: «/day» for the default one, else its number — and back", () => {
    expect(dayPath()).toBe("/day");
    expect(dayPath(null)).toBe("/day");
    expect(dayPath(0)).toBe("/day/0");
    expect(dayPath(4)).toBe("/day/4");
    for (const d of [0, 1, 2, 3, 4] as const) expect(parseDay(dayPath(d).split("/")[2])).toBe(d);
  });

  it("a day is one of the five, never guessed", () => {
    for (const v of ["5", "-1", "01", "1.0", " 1", "x", "", null, undefined]) expect(parseDay(v), String(v)).toBeNull();
  });

  it("«אחרי השבוע»: every lesson, one lesson — only what is set", () => {
    expect(afterPath()).toBe("/after");
    expect(afterPath({ all: false })).toBe("/after");
    expect(afterPath({ all: true })).toBe("/after?all=1");
    expect(afterPath({ all: true, lesson: 7 })).toBe("/after?all=1&lesson=7");
    expect(afterPath({ lesson: 7 })).toBe("/after?lesson=7");
    for (const q of [{ all: true, lesson: 7 }, { all: false, lesson: 12 }, { all: true }]) {
      expect(parseAfterQuery(afterPath(q).replace(/^\/after/, ""))).toEqual({ all: !!q.all, lesson: q.lesson ?? null });
    }
    expect(parseAfterQuery("")).toEqual({ all: false, lesson: null });
    expect(parseAfterQuery("?all=yes&lesson=0")).toEqual({ all: false, lesson: null });
    expect(parseAfterQuery("all=1&lesson=7x")).toEqual({ all: true, lesson: null });
  });
});

describe("the pages of the reset, phase 5", () => {
  it("«אתר האורחים»: a day, a handler, «רק מה שחסר» — only what is set, and back", () => {
    expect(guestsPath()).toBe("/export/guests");
    expect(guestsPath({ missing: false })).toBe("/export/guests");
    expect(guestsPath({ missing: true, h: 3, day: 2 })).toBe("/export/guests?day=2&h=3&missing=1");
    const cases: GuestsQuery[] = [{}, { day: 0 }, { h: 4 }, { missing: true }, { day: 4, h: 2, missing: true }];
    for (const q of cases) expect(parseGuestsQuery(guestsPath(q).replace(/^\/export\/guests/, ""))).toEqual(q);
    expect(parseGuestsQuery("?day=5&h=0&missing=yes")).toEqual({});
    expect(parseGuestsQuery("day=1.0&h=x")).toEqual({});
  });

  it("«מצגות» (v20): the week's page — no day, no room in its address", () => {
    expect(presentationsPath()).toBe("/presentations");
  });
});

describe("v26 — «המלצות», «מומלצים», and «כל הצוות»'s flags", () => {
  it("prints and reads them back; each only where it belongs", () => {
    expect(recommendedPath()).toBe("/speakers?view=recommended");
    expect(recommendedPath({ to: 3, open: true })).toBe("/speakers?view=recommended&to=3&open=1");
    expect(recommendedPath({ to: "none" })).toBe("/speakers?view=recommended&to=none");
    expect(teamPath({ flag: "late", handler: 2 })).toBe("/speakers?view=team&flag=late#team-2");
    expect(speakersPath({ rec: true, g: "f" })).toBe("/speakers?g=f&rec=1");
    expect(parseSpeakersQuery("?view=recommended&to=3&open=1")).toEqual({ view: "recommended", to: 3, open: true });
    expect(parseSpeakersQuery("?view=recommended&to=none")).toEqual({ view: "recommended", to: "none" });
    expect(parseSpeakersQuery("?view=team&flag=stale&stage=call")).toEqual({ view: "team", stage: "call", flag: "stale" });
    expect(parseSpeakersQuery("?rec=1")).toEqual({ rec: true });
    // out of place, or not a value: dropped
    expect(parseSpeakersQuery("?view=team&to=3&open=1&rec=1")).toEqual({ view: "team" });
    expect(parseSpeakersQuery("?view=recommended&flag=late&stage=call&to=x")).toEqual({ view: "recommended" });
    expect(parseSpeakersQuery("?flag=late")).toEqual({});
  });
});
