// The content team's groups (תשפ"ז, the owner's 27.12): which group answers for each slot of the grid, and the topic it
// brings there — settings.content_groups, written by the owner in the SQL Editor; no screen edits it. A free cell names
// its group (GridDesktop, DayView), and «המשבצות שלנו» on a trainee's home lists their own (TraineeHome). A plan only:
// it assigns nobody and changes no permission. Whatever is not of the expected shape is dropped, never thrown on.
import { type Day, overlaps } from "./time";
import type { ContentGroup, ContentGroupSlot, EditionSettings, GridRow, Lesson, Week } from "./types";

const line = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const isDay = (v: unknown): v is Day => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 4;

function cleanSlot(v: unknown): ContentGroupSlot[] {
  const s = (v ?? {}) as Partial<ContentGroupSlot>;
  if (!isDay(s.day) || typeof s.start !== "number" || !Number.isInteger(s.start)) return [];
  return [{ day: s.day, start: s.start, topic: line(s.topic, 80) || null }];
}

/** The edition's groups, cleaned; none when it has none. A group with no name is dropped. */
export function contentGroups(settings: EditionSettings | null | undefined): ContentGroup[] {
  return list(settings?.content_groups).flatMap((v) => {
    const g = (v ?? {}) as Partial<ContentGroup>;
    const name = line(g.name, 40);
    if (!name) return [];
    return [
      {
        name,
        topics: list(g.topics).map((t) => line(t, 80)).filter(Boolean),
        members: list(g.members).filter((m): m is number => typeof m === "number"),
        slots: list(g.slots).flatMap(cleanSlot),
      },
    ];
  });
}

export interface CellGroup {
  name: string;
  topic: string | null;
  /** The viewer is in the group. */
  mine: boolean;
}

/** Whose the slot that starts at `start` is, and its topic; null: no group's. */
export function groupAt(settings: EditionSettings | null | undefined, day: Day, start: number, me: number | null = null): CellGroup | null {
  for (const g of contentGroups(settings)) {
    const s = g.slots.find((x) => x.day === day && x.start === start);
    if (s) return { name: g.name, topic: s.topic, mine: me != null && g.members.includes(me) };
  }
  return null;
}

export interface GroupSlotRow {
  day: Day;
  row: GridRow;
  topic: string | null;
  /** The lessons there now (a cancelled one never): none — the slot is free. */
  lessons: Lesson[];
}

/** The viewer's group with its slots in the week's order; a slot that is not a lesson row of the grid is left out. Null: in no group. */
export function myGroup(week: Week, me: number): { group: ContentGroup; slots: GroupSlotRow[] } | null {
  const group = contentGroups(week.edition.settings).find((g) => g.members.includes(me));
  if (!group) return null;
  const slots = group.slots
    .flatMap((s): GroupSlotRow[] => {
      const row = week.rows.find((r) => r.kind === "lesson" && r.start_min === s.start && r.days.includes(s.day));
      if (!row) return [];
      const lessons = week.lessons.filter((l) => l.day === s.day && l.kind === "lesson" && l.state !== "cancelled" && overlaps(l.start_min, l.end_min, row.start_min, row.end_min));
      return [{ day: s.day, row, topic: s.topic, lessons }];
    })
    .sort((a, b) => a.day - b.day || a.row.start_min - b.row.start_min);
  return { group, slots };
}
