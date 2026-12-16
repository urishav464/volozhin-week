// «השבוע» of logistics (13.12.2026, the owner's: «מבט של תורנויות למסך של השבוע, מחולק ל-3 סוגי תורנות: תורנויות
// חניכים, משמרות צוות, והסעות») — pure. Beside the lessons, three views on the frame of the week's «תורנויות» lens
// (RotaWeek.tsx: five days of three shifts), each its own contents per shift:
//   duties      the trainees' duties with their groups' codes — the lens's own cells (rotaLens), the staff line left to
//               the next view;
//   staff       who is on in the shift (staffOfShift: staffOn, then a shift that overlaps none of the day's in the one
//               it starts in — never lost), each with their own hours (staffWho);
//   transports  the transports of the board (transportLanes: closed lessons that asked for one, pending or approved), the
//               way there at the pickup (boardPickupMin; a pickup before 06:30 in the night of the day before — the trip's
//               first piece, tripPieces — and on Sunday Sunday's morning; no pickup time: at the lesson's start) and, for
//               «הלוך ושוב», the way back at the teaching's end (teachEndOf, the lane's returnAt), each with its state.
// The cells carry names, times and states only: no address, no phone of a driver, a group head or a cohort's contact —
// not a field for one (weekViews.test.ts walks every key). The driver's name and «סודרה» may show. Nothing is edited
// here: each view leads to the page where it is (editHref).
import type { LessonTransport } from "../data/commands";
import type { RotaData, ShiftIndex } from "../data/rota";
import { ROTA_DAYS, rotaShiftRange, SHIFTS } from "../domain/rota";
import { DAY_END, type Day, fmt, fmtRange, LRM } from "../domain/time";
import type { Week } from "../domain/types";
import { type RotaEdition, shiftOfStart, staffOfShift, staffWho } from "../exports/rota";
import { onStaffClock } from "../exports/staffSchedule";
import { logisticsPath } from "../screens/logistics/areas";
import { type BoardState, boardPickupMin, transportLanes, tripPieces } from "../screens/logistics/lanes";
import { type LensShift, lensShiftText, rotaLens } from "./rotaLens";

/** What «השבוע» of logistics shows: the lessons (the grid), or one of the three kinds of shift. */
export type WeekView = "lessons" | ShiftKind;
export type ShiftKind = "duties" | "staff" | "transports";

/** The switcher, in its order; the address keeps the view (`?view=`, none = the lessons). */
export const WEEK_VIEWS: readonly { key: WeekView; label: string }[] = [
  { key: "lessons", label: "שיעורים" },
  { key: "duties", label: "תורנויות חניכים" },
  { key: "staff", label: "משמרות צוות" },
  { key: "transports", label: "הסעות" },
];

export const VIEW_LABEL: Record<WeekView, string> = Object.fromEntries(WEEK_VIEWS.map((v) => [v.key, v.label])) as Record<WeekView, string>;

/** `?view=` as a view: one of the three kinds, else the lessons. */
export function weekViewParam(v: string | null | undefined): WeekView {
  return v === "duties" || v === "staff" || v === "transports" ? v : "lessons";
}

/** A shift of the frame: [day][shift], as the week has it that day (null: not part of the week — Thursday's night). */
export interface ShiftPlace {
  day: Day;
  shift: ShiftIndex;
  range: { start: number; end: number } | null;
}

/** One staff shift in a rota shift: who, and their own hours (390–1830 of its day). */
export interface StaffOnShift {
  id: number;
  who: string;
  start: number;
  end: number;
}

export interface StaffCell extends ShiftPlace {
  /** In their order (start, id); a person twice when two of their shifts meet it. */
  staff: StaffOnShift[];
}

/** One leg of a transport in a shift. */
export interface TransportOnShift {
  lessonId: number;
  /** The way there (at the pickup) or, for «הלוך ושוב», the way back (at the teaching's end). */
  leg: "pickup" | "return";
  /** The leg's minute on the lesson's day (0–1830); null: no pickup time — placed at the lesson's start, said TBD. */
  min: number | null;
  /** Where it is placed on the staff's clock: the minute of the cell's day (390–1830). */
  at: number;
  /** The lesson's day column (a pickup before 06:30 sits in the night of the day before it). */
  lessonDay: Day;
  /** The lesson's start. */
  start: number;
  /** The lesson's speakers, lead first («» when none is named). */
  speaker: string;
  title: string;
  state: BoardState;
  /** The driver's name, once one is set; never their phone. */
  driver: string | null;
  /** «הסעה ‎07:15 · <מרצה>», «חזרה ‎09:45 · <מרצה>», «הסעה TBD · <מרצה>». */
  text: string;
}

export interface TransportCell extends ShiftPlace {
  /** In time order on the staff's clock, then by lesson, the way there first. */
  transports: TransportOnShift[];
}

/** The frame's cells, by kind — what RotaWeek draws and the details panel lists. */
export type ShiftCells = { kind: "duties"; shifts: LensShift[][] } | { kind: "staff"; shifts: StaffCell[][] } | { kind: "transports"; shifts: TransportCell[][] };

/** A transport's state in a word (הסעה: feminine) — the board's BoardState (v25: no approval step). */
export const TRANSPORT_STATE_LABEL: Record<BoardState, string> = { requested: "התבקשה", arranged: "סודרה" };

/** «תורנויות חניכים»: the lens's cells, the duties alone — the shift's staff are the next view's. */
export function dutyCells(edition: RotaEdition, data: RotaData): LensShift[][] {
  return rotaLens(edition, data).map((day) => day.map((c) => ({ ...c, staff: [] })));
}

/** «משמרות צוות»: each shift's staff with their own hours. */
export function staffCells(edition: RotaEdition, data: Pick<RotaData, "staff" | "cohorts">): StaffCell[][] {
  return ROTA_DAYS.map((day) =>
    SHIFTS.map((shift) => ({
      day,
      shift,
      range: rotaShiftRange(edition, day, shift),
      staff: staffOfShift(data, edition, day, shift).map((s) => ({ id: s.id, who: staffWho(data, s), start: s.start_min, end: s.end_min })),
    })),
  );
}

/** A leg in a cell's words: «הסעה ‎HH:MM · <מרצה>» / «חזרה ‎HH:MM · <מרצה>» (no pickup time: TBD). */
export function transportText(t: Pick<TransportOnShift, "leg" | "min" | "speaker">): string {
  return `${t.leg === "return" ? "חזרה" : "הסעה"} ${t.min == null ? "TBD" : `${LRM}${fmt(t.min)}`} · ${t.speaker || "TBD"}`;
}

type TransportWeek = Pick<Week, "lessons" | "lessonSpeakers" | "speakers" | "approaches" | "team" | "edition">;

/**
 * «הסעות»: the board's transports (transportLanes, from ONE transports read — what app.may_see_transport let this viewer
 * read) placed in the shifts on the staff's clock: the way there at the pickup — before 06:30 in the night of the day
 * before (tripPieces' first piece; on Sunday, Sunday's morning), no pickup time at the lesson's start — and the way back
 * of «הלוך ושוב» at the teaching's end. The shift is the one the minute falls in (shiftOfStart: on Sunday from the
 * opening). A leg in a shift the week does not have (after Thursday's close) stays, in that shift — never lost.
 */
export function transportCells(week: TransportWeek, details: readonly LessonTransport[] | null): TransportCell[][] {
  const edition = week.edition;
  const cells: TransportCell[][] = ROTA_DAYS.map((day) => SHIFTS.map((shift) => ({ day, shift, range: rotaShiftRange(edition, day, shift), transports: [] })));
  const put = (day: Day, at: number, t: Omit<TransportOnShift, "at" | "text">) => {
    cells[day][shiftOfStart(edition, day, at)].transports.push({ ...t, at, text: transportText(t) });
  };
  for (const day of ROTA_DAYS) {
    for (const lane of transportLanes(week, details, null, day).transports) {
      const l = lane.lesson;
      const base = {
        lessonId: l.id,
        lessonDay: day,
        start: l.start_min,
        speaker: lane.speaker,
        title: lane.title,
        state: lane.state,
        // the driver once arranged (v25: a requested row has none — a name left from v24 is not one)
        driver: lane.state === "arranged" ? lane.details?.driver_name?.trim() || null : null,
      };
      const pickup = boardPickupMin(l.start_min, lane.details);
      const there = pickup == null ? { day, from: l.start_min } : tripPieces(day, pickup, l.start_min)[0];
      put(there.day, Math.min(there.from, DAY_END), { ...base, leg: "pickup", min: pickup });
      if (lane.returnAt != null) {
        const back = onStaffClock(day, lane.returnAt) ?? { day, min: lane.returnAt };
        put(back.day, back.min, { ...base, leg: "return", min: lane.returnAt });
      }
    }
  }
  for (const d of cells) for (const c of d) c.transports.sort((a, b) => a.at - b.at || a.lessonId - b.lessonId || (a.leg === "pickup" ? -1 : 1));
  return cells;
}

/** How many things a shift holds (none, and not part of the week: hatched). */
export function countAt(cells: ShiftCells, day: Day, shift: ShiftIndex): number {
  if (cells.kind === "duties") return cells.shifts[day][shift].duties.length;
  if (cells.kind === "staff") return cells.shifts[day][shift].staff.length;
  return cells.shifts[day][shift].transports.length;
}

/** One staff cell in words — its accessible name: «שם ‎08:30–14:30, …» or «אין משמרות צוות». */
export function staffShiftText(c: Pick<StaffCell, "staff">): string {
  return c.staff.map((s) => `${s.who} ${LRM}${fmtRange(s.start, s.end)}`).join(", ") || "אין משמרות צוות";
}

/** One transport cell in words: «הסעה ‎07:15 · <מרצה> (סודרה) · …» or «אין הסעות». */
export function transportShiftText(c: Pick<TransportCell, "transports">): string {
  return c.transports.map((t) => `${t.text} (${TRANSPORT_STATE_LABEL[t.state]})`).join(" · ") || "אין הסעות";
}

/** A cell of the given cells in words (the lens's own words for the duties). */
export function shiftText(cells: ShiftCells, day: Day, shift: ShiftIndex): string {
  if (cells.kind === "duties") return lensShiftText(cells.shifts[day][shift]);
  if (cells.kind === "staff") return staffShiftText(cells.shifts[day][shift]);
  return transportShiftText(cells.shifts[day][shift]);
}

/**
 * The board's day for a transports cell: the lessons' own day when every leg in it is one day's (a pickup before 06:30
 * sits in the night before, but the board lists it under its lesson's day); else the cell's day.
 */
export function transportsBoardDay(c: { day: Day; transports: readonly Pick<TransportOnShift, "lessonDay">[] }): Day {
  const days = new Set(c.transports.map((t) => t.lessonDay));
  return days.size === 1 ? [...days][0] : c.day;
}

/** Where a kind is edited — the one link of a shift's details: the duties' board, the staff's shifts, the transport board's day. */
export function editHref(kind: ShiftKind, cell: { day: Day; transports?: readonly Pick<TransportOnShift, "lessonDay">[] }): string {
  if (kind === "duties") return logisticsPath("rota/board");
  if (kind === "staff") return logisticsPath("staff/shifts");
  return `${logisticsPath("speakers/transports")}?day=${transportsBoardDay({ day: cell.day, transports: cell.transports ?? [] })}`;
}

/** The link's words, by kind. */
export const EDIT_LABEL: Record<ShiftKind, string> = {
  duties: "לעריכה בלוח השיבוץ",
  staff: "לעריכה במשמרות הצוות",
  transports: "לעריכה בלוח ההסעות",
};
