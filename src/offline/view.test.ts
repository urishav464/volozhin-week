// The offline banner's day and time, and the day the view opens on — in Israel, whatever the device's clock zone.
import { describe, expect, it } from "vitest";
import { offlineDayOf, savedAtText, sectionNeedingConnection, todayColumn } from "./view";

describe("savedAtText", () => {
  it("the day and the time in Israel (summer time, winter time, across midnight UTC)", () => {
    expect(savedAtText("2026-10-20T11:05:00.000Z")).toBe("יום שלישי 20.10 בשעה 14:05"); // UTC+3
    expect(savedAtText("2027-02-15T07:30:00.000Z")).toBe("יום שני 15.2 בשעה 09:30"); // UTC+2
    expect(savedAtText("2027-02-14T22:10:00.000Z")).toBe("יום שני 15.2 בשעה 00:10"); // already Monday in Israel
  });
});

describe("todayColumn", () => {
  const start = "2027-02-14"; // a Sunday
  it("the column of today, during the week", () => {
    expect(todayColumn(start, "2027-02-14T08:00:00Z")).toBe(0);
    expect(todayColumn(start, "2027-02-18T15:00:00Z")).toBe(4);
  });
  it("the small hours (before 06:15 in Israel) are still the day before's column, as the grid draws them", () => {
    expect(todayColumn(start, "2027-02-16T03:00:00Z")).toBe(1); // 05:00 Tuesday → Monday's night
    expect(todayColumn(start, "2027-02-16T04:45:00Z")).toBe(2); // 06:45 Tuesday
    expect(todayColumn(start, "2027-02-16T04:14:00Z")).toBe(1); // 06:14 Tuesday → still Monday's night
    expect(todayColumn(start, "2027-02-16T04:15:00Z")).toBe(2); // 06:15 Tuesday (v27: the day opens at 06:15)
    expect(todayColumn(start, "2027-02-19T02:00:00Z")).toBe(4); // Thursday's night
  });
  it("before the week, after it, or while its date is TBD: none", () => {
    expect(todayColumn(start, "2027-02-13T12:00:00Z")).toBeNull();
    expect(todayColumn(start, "2027-02-14T03:00:00Z")).toBeNull(); // 05:00 Sunday: Saturday night
    expect(todayColumn(start, "2027-02-19T12:00:00Z")).toBeNull();
    expect(todayColumn(null, "2027-02-15T12:00:00Z")).toBeNull();
  });
});

describe("sectionNeedingConnection", () => {
  it("the week itself needs nothing; every other section is named as the header names it", () => {
    expect(sectionNeedingConnection("/")).toBeNull();
    expect(sectionNeedingConnection("")).toBeNull();
    expect(sectionNeedingConnection("/memorial")).toBe("זמני זיכרון");
    expect(sectionNeedingConnection("/logistics/transports")).toBe("לוגיסטיקה");
    expect(sectionNeedingConnection("/logistics")).toBe("לוגיסטיקה"); // the logistics home (phase 4)
    expect(sectionNeedingConnection("/logistics/rota/prep")).toBe("לוגיסטיקה");
    expect(sectionNeedingConnection("/logistics/")).toBe("לוגיסטיקה");
    expect(sectionNeedingConnection("/print/escorts")).toBe("תוצרים");
    expect(sectionNeedingConnection("/settings/team")).toBe("הגדרות");
    expect(sectionNeedingConnection("/nowhere")).toBe("המסך הזה");
    // the reset, phase 2: «השבוע» (/week) and the old grid (/grid) are the week; the trainee's pages need a connection
    expect(sectionNeedingConnection("/week")).toBeNull();
    expect(sectionNeedingConnection("/grid")).toBeNull();
    // «הבית לפי מרצים»: /myday only redirects home (the week, offline); «תמונת מצב» needs a connection
    expect(sectionNeedingConnection("/myday")).toBeNull();
    expect(sectionNeedingConnection("/overview")).toBe("תמונת מצב");
    expect(sectionNeedingConnection("/speakers/7")).toBe("מרצים");
    expect(sectionNeedingConnection("/lesson/7")).toBe("עמוד השיעור");
    // the reset, phase 3: the staff's «ימים» is the week; «אחרי השבוע» and «אישורים» need a connection
    expect(sectionNeedingConnection("/day")).toBeNull();
    expect(sectionNeedingConnection("/day/3")).toBeNull();
    expect(sectionNeedingConnection("/after")).toBe("אחרי השבוע");
    expect(sectionNeedingConnection("/approvals")).toBe("אישורים");
    // the reset, phase 5: «אתר האורחים» under «תוצרים»; the logistics areas: «מצגות» too, and «מלווים» its own page
    expect(sectionNeedingConnection("/presentations")).toBe("תוצרים");
    expect(sectionNeedingConnection("/escorts")).toBe("מלווים");
    expect(sectionNeedingConnection("/logistics/speakers/transports")).toBe("לוגיסטיקה");
    expect(sectionNeedingConnection("/export/guests")).toBe("תוצרים");
    expect(sectionNeedingConnection("/mine/team")).toBe("המסך הזה"); // gone: its address only redirects
  });
});

describe("offlineDayOf", () => {
  it("the day of a «ימים» address; nothing for any other", () => {
    expect(offlineDayOf("/day/3")).toBe(3);
    expect(offlineDayOf("/day/0")).toBe(0);
    expect(offlineDayOf("/day")).toBeNull();
    expect(offlineDayOf("/day/7")).toBeNull();
    expect(offlineDayOf("/speakers/2")).toBeNull();
    expect(offlineDayOf("/")).toBeNull();
  });
});
