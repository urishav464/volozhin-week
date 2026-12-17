import { describe, expect, it } from "vitest";
import { dateOf, fmt, fmtRange, hebrewDate, nightLabel, onDayClock, overlaps, parseClock, shortDate, STAFF_DAY_START, weekMinute } from "./time";

describe("the week's clock", () => {
  it("formats minutes past midnight, wrapping the night", () => {
    expect(fmt(390)).toBe("06:30");
    expect(fmt(510)).toBe("08:30");
    expect(fmt(1440)).toBe("00:00");
    expect(fmt(1470)).toBe("00:30");
    expect(fmt(1830)).toBe("06:30");
    expect(fmtRange(1470, 1740)).toBe("00:30–05:00");
  });

  it("reads anything before 06:30 as the night after", () => {
    expect(parseClock("08:30")).toBe(510);
    expect(parseClock("00:30")).toBe(1470);
    expect(parseClock("05:00")).toBe(1740);
    expect(parseClock("6:30")).toBe(390);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("noon")).toBeNull();
  });

  it("treats ranges as half-open", () => {
    expect(overlaps(870, 930, 930, 960)).toBe(false); // 14:30–15:30 then 15:30–16:00
    expect(overlaps(870, 960, 900, 930)).toBe(true);
  });

  it("puts the night after Sunday on Sunday's column", () => {
    expect(weekMinute(0, 1470)).toBe(1470);
    expect(weekMinute(1, 510)).toBe(1440 + 510);
    expect(weekMinute(0, 1470)).toBeLessThan(weekMinute(1, 510));
  });

  it("dates a column, Gregorian and Hebrew", () => {
    expect(dateOf(null, 2)).toBeNull();
    const d = dateOf("2026-02-15", 0)!;
    expect(shortDate(d)).toBe("15.2");
    expect(shortDate(dateOf("2026-02-15", 4)!)).toBe("19.2");
    expect(hebrewDate(d)).toMatch(/שבט/);
  });
});

describe("v27: the day opens at 06:15, the staff's clock at 06:30", () => {
  it("a start before 06:15 is the night after the day; 06:15 and 06:30 are the day's", () => {
    expect(parseClock("06:15")).toBe(375);
    expect(parseClock("06:14")).toBe(1814);
    expect(onDayClock(375, false)).toBe(375);
    expect(onDayClock(390, false)).toBe(390);
    expect(onDayClock(374, false)).toBe(1814);
  });

  it("an end up to 06:30 is the next morning's: תשפ״ז's night ends 06:15, last year's 06:30", () => {
    expect(onDayClock(375, true)).toBe(1815);
    expect(onDayClock(390, true)).toBe(1830);
    expect(onDayClock(420, true)).toBe(420);
    expect(STAFF_DAY_START).toBe(390);
  });
});

describe("the night's name", () => {
  it("an item after midnight belongs to the night after its day; Thursday's is the week's end", () => {
    expect(nightLabel(0, 1470)).toBe("ליל ראשון–שני");
    expect(nightLabel(3, 1440)).toBe("ליל רביעי–חמישי");
    expect(nightLabel(0, 1439)).toBeNull();
    expect(nightLabel(0, 510)).toBeNull();
    expect(nightLabel(4, 1470)).toBeNull();
  });
});
