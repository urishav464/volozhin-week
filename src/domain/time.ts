// The week's clock. A day column runs from 06:15 to 06:30 the next morning,
// stored as minutes since that day's midnight: 375 … 1830. A lesson at 00:30
// on the night after Sunday is (day 0, 1470) — the night belongs to the day
// before it by construction, the way the poster draws it. v27: the day opens at
// 06:15 (the owner's 06:15 lesson in תשפ"ז); it still closes at 06:30, so last
// year's night (05:00–06:30) keeps its shape — a grid never holds both ends of
// that quarter of an hour (תשפ"ז's night ends at 06:15, the archive's day opens
// at 06:30), and `span` (the week's absolute minutes) still sees a real clash.

export const DAY_START = 375; // 06:15
export const DAY_END = 1830; // 06:30 next morning
/**
 * The staff's clock (the rota, the staff shifts, the logistics board and schedule) stays 06:30 → 06:30 (390–1830): v27
 * moved the grid's opening only. A lesson before 06:30 sits, on the staff's clock, in the night of the day before
 * (onStaffClock, src/exports/staffSchedule.ts).
 */
export const STAFF_DAY_START = 390; // 06:30

/**
 * A clock minute (0–1439) on the day's clock: before the opening (06:15) it is the night after the day; as an END, up
 * to 06:30 is the next morning too («05:00–06:15», «05:00–06:30» end the night, never open the day).
 */
export function onDayClock(v: number, asEnd: boolean): number {
  return v < DAY_START || (asEnd && v <= DAY_END - 1440) ? v + 1440 : v;
}
export const DAYS = [0, 1, 2, 3, 4] as const;
export type Day = (typeof DAYS)[number];

export const DAY_NAMES: Record<Day, string> = {
  0: "ראשון",
  1: "שני",
  2: "שלישי",
  3: "רביעי",
  4: "חמישי",
};

/** A day's letter, for a column too narrow for its name (the topics table); its full name stays for a screen reader. */
export const DAY_LETTERS: Record<Day, string> = { 0: "א׳", 1: "ב׳", 2: "ג׳", 3: "ד׳", 4: "ה׳" };

/**
 * «ליל ראשון–שני» for an item after midnight (its minute 1440 or later) — the night belongs to the day before it, and a
 * list that shows the hour alone (00:30) would read as that day's early morning; null for any other. Thursday's night is
 * the week's end, written as the day itself (the tracking table's rule).
 */
export function nightLabel(day: Day, startMin: number): string | null {
  return startMin >= 1440 && day < 4 ? `ליל ${DAY_NAMES[day]}–${DAY_NAMES[(day + 1) as Day]}` : null;
}

/** 1470 → "00:30", 510 → "08:30". */
export function fmt(min: number): string {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** "14:30–16:00" (start first; the caller wraps it in <bdi> for RTL, or puts LRM before it in a plain string). */
export function fmtRange(start: number, end: number): string {
  return `${fmt(start)}–${fmt(end)}`;
}

/**
 * LEFT-TO-RIGHT MARK before a time range inside a Hebrew string (a cell, an <option>, a warning): a right-to-left
 * run would otherwise lay «08:30–09:45» out as «09:45–08:30» (the dash between two numbers takes the text's
 * direction). Invisible. In JSX the range goes in its own <bdi> instead.
 */
export const LRM = "\u200E";

/** «ראשון 13:00–13:15» — a day and a range inside a Hebrew string, an LRM before the range (left to right). */
export function dayRange(day: number, start: number, end: number): string {
  return `${DAY_NAMES[day as Day]} ${LRM}${fmtRange(start, end)}`;
}

/**
 * "00:30" → 1470: anything before 06:15 is the night after the day (a start; an end goes through onDayClock).
 * Returns null for anything that is not HH:MM.
 */
export function parseClock(s: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  const v = h * 60 + mm;
  return v < DAY_START ? v + 1440 : v;
}

/** Absolute minute of the week: day*1440 + minute — what the database's `span` uses. */
export function weekMinute(day: Day, min: number): number {
  return day * 1440 + min;
}

/** Half-open overlap: a lesson ending at 15:30 does not clash with one starting at 15:30. */
export function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** The calendar date of a day column (night hours still belong to the column's date). */
export function dateOf(startDate: string | null, day: Day): Date | null {
  if (!startDate) return null;
  const [y, m, d] = startDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + day));
}

/** "15.2" — the poster's short date. */
export function shortDate(date: Date): string {
  return `${date.getUTCDate()}.${date.getUTCMonth() + 1}`;
}

/** "כ״ח בשבט" — Hebrew calendar date, without the year. */
export function hebrewDate(date: Date): string {
  return new Intl.DateTimeFormat("he-IL-u-ca-hebrew", { day: "numeric", month: "long", timeZone: "UTC" }).format(date);
}
