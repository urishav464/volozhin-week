// Where everything sits on the grid — pure, so every shape is testable without
// a browser.
//
// The idea: every row of the grid is a horizontal BAND with a fixed pixel
// height by kind (a 90-minute lesson row is tall, a meal is a thin strip).
// Time maps to height piecewise-linearly band by band (`yOf`), so a lesson of
// any shape is just a box from yOf(start) to yOf(end):
//   single      one band
//   time split  two boxes in one band (14:30–15:30 + 15:30–16:00)
//   merged      one box across several bands (00:30–05:00)
//   parallel    boxes that overlap in time share the width in lanes
// All days share the same bands, so a row lines up across the week even where
// it does not apply to a day (it is drawn inactive there). A day's lessons map
// through that day's own rows (`dayY`). A row that lies inside an earlier row of
// other days (v32: תשפ"ז's Sunday 09:30–10:30, inside Monday–Thursday's «סדר בוקר»
// 08:00–10:30) takes no height of its own: it is drawn inside that row's band, in
// proportion (`within`), so the week below it does not move. On its day the rest of
// the host band is drawn inactive (`inactiveSpans`), on the other days the host alone.
import type { Edition, GridRow, Lesson, RowKind } from "../domain/types";
import { type Day, overlaps } from "../domain/time";

export const BAND_HEIGHT: Record<RowKind, number> = { lesson: 104, memorial: 40, kk: 34, fixed: 30 };

export interface Band {
  row: GridRow;
  top: number;
  height: number;
  /** The time range this band maps (rows that overlap the previous one are clipped). */
  t0: number;
  t1: number;
  /** A row inside an earlier row of other days: the band it is drawn in (no height of its own). */
  within?: Band;
}

export interface Layout {
  bands: Band[];
  height: number;
  yOf(t: number): number;
  /** One day's mapping, through the bands of the rows that day has: a box's top (`start`) and bottom (`end`). */
  dayY(day: Day): DayY;
}

export interface DayY {
  start(t: number): number;
  end(t: number): number;
}

export function buildLayout(rows: GridRow[], heights: Record<RowKind, number> = BAND_HEIGHT): Layout {
  const sorted = [...rows].sort((a, b) => a.start_min - b.start_min || a.end_min - b.end_min);
  const bands: Band[] = [];
  let top = 0;
  let prevEnd = -Infinity;
  for (const row of sorted) {
    const host = bands.find((b) => !b.within && b.t0 <= row.start_min && row.end_min <= b.t1 && row.start_min < row.end_min && !b.row.days.some((d) => row.days.includes(d)));
    if (host) {
      const at = (t: number) => host.top + ((t - host.t0) / (host.t1 - host.t0)) * host.height;
      bands.push({ row, top: at(row.start_min), height: at(row.end_min) - at(row.start_min), t0: row.start_min, t1: row.end_min, within: host });
      continue;
    }
    // The 2026 poster itself overlaps two rows (פתיחת יום 06:30–07:15, breakfast
    // 07:00–08:00); the second one maps from where the first ends.
    const t0 = Math.max(row.start_min, prevEnd);
    const t1 = Math.max(row.end_min, t0);
    const height = heights[row.kind];
    bands.push({ row, top, height, t0, t1 });
    top += height;
    prevEnd = Math.max(prevEnd, t1);
  }
  const yOf = (t: number): number => {
    if (bands.length === 0) return 0;
    if (t <= bands[0].t0) return 0;
    for (const b of bands) {
      if (b.within) continue; // the week's mapping is the host's
      if (t <= b.t1) {
        if (t < b.t0) return b.top; // a gap between rows snaps to the next row's edge
        return b.t1 === b.t0 ? b.top : b.top + ((t - b.t0) / (b.t1 - b.t0)) * b.height;
      }
    }
    return top;
  };
  const dayY = (day: Day): DayY => {
    // the day's bands, each clipped by the day's previous one (as the week's are by theirs)
    const own: Band[] = [];
    let end = -Infinity;
    for (const b of bands) {
      if (!b.row.days.includes(day)) continue;
      const t0 = Math.max(b.row.start_min, end);
      const t1 = Math.max(b.row.end_min, t0);
      own.push({ ...b, t0, t1 });
      end = Math.max(end, t1);
    }
    const at = (b: Band, t: number) => (b.t1 === b.t0 ? b.top : b.top + ((t - b.t0) / (b.t1 - b.t0)) * b.height);
    return {
      // a top: the first band still running at t (a band that ends at t is the one before it)
      start(t) {
        for (const b of own) if (t < b.t1) return t < b.t0 ? b.top : at(b, t);
        return own.length > 0 ? own[own.length - 1].top + own[own.length - 1].height : 0;
      },
      // a bottom: the first band that reaches t
      end(t) {
        for (const b of own) if (t <= b.t1) return t < b.t0 ? b.top : at(b, t);
        return own.length > 0 ? own[own.length - 1].top + own[own.length - 1].height : 0;
      },
    };
  };
  return { bands, height: top, yOf, dayY };
}

/**
 * The parts of a band drawn inactive on a day: none when its row is in play; else the whole band, less the rows
 * inside it that are in play that day (Sunday's 09:30–10:30 inside «סדר בוקר» leaves 08:00–09:30). A band inside
 * another is drawn only where it is in play — elsewhere its host is.
 */
export function inactiveSpans(layout: Layout, band: Band, day: Day, edition: Pick<Edition, "first_day_from" | "last_day_until">): { top: number; height: number }[] {
  if (band.within || rowActive(band.row, day, edition)) return [];
  const inside = layout.bands.filter((b) => b.within === band && rowActive(b.row, day, edition)).sort((a, b) => a.top - b.top);
  const out: { top: number; height: number }[] = [];
  let top = band.top;
  for (const b of inside) {
    if (b.top > top) out.push({ top, height: b.top - top });
    top = Math.max(top, b.top + b.height);
  }
  if (band.top + band.height > top) out.push({ top, height: band.top + band.height - top });
  return out;
}

/** Is a row in play on this day of this edition (its days, Sunday's opening, Thursday's close)? */
export function rowActive(row: GridRow, day: Day, edition: Pick<Edition, "first_day_from" | "last_day_until">): boolean {
  if (!row.days.includes(day)) return false;
  if (day === 0 && edition.first_day_from != null && row.end_min <= edition.first_day_from) return false;
  if (day === 4 && row.start_min >= edition.last_day_until) return false;
  return true;
}

export interface Placed {
  lesson: Lesson;
  top: number;
  height: number;
  /** 0-based lane among the lessons it overlaps; lanes = how many share the width. */
  lane: number;
  lanes: number;
}

/** Position one day's lessons: boxes by time (through the day's own rows when `day` is given), lanes where they overlap. */
export function placeDay(layout: Layout, lessons: Lesson[], day?: Day): Placed[] {
  const y: DayY = day == null ? { start: layout.yOf, end: layout.yOf } : layout.dayY(day);
  const live = lessons.filter((l) => l.state !== "cancelled").sort((a, b) => a.start_min - b.start_min || a.end_min - b.end_min || a.room_id - b.room_id || a.id - b.id);
  const out: Placed[] = [];
  let i = 0;
  while (i < live.length) {
    // A cluster: lessons chained by overlap. Lanes are counted per cluster, so a
    // parallel pair at 16:00 does not narrow a single lesson at 17:30.
    let clusterEnd = live[i].end_min;
    let j = i + 1;
    while (j < live.length && live[j].start_min < clusterEnd) {
      clusterEnd = Math.max(clusterEnd, live[j].end_min);
      j++;
    }
    const laneEnds: number[] = [];
    const lanesOf: number[] = [];
    for (let k = i; k < j; k++) {
      const l = live[k];
      let lane = laneEnds.findIndex((end) => end <= l.start_min);
      if (lane === -1) {
        lane = laneEnds.length;
        laneEnds.push(l.end_min);
      } else laneEnds[lane] = l.end_min;
      lanesOf.push(lane);
    }
    for (let k = i; k < j; k++) {
      const l = live[k];
      const top = y.start(l.start_min);
      out.push({ lesson: l, top, height: y.end(l.end_min) - top, lane: lanesOf[k - i], lanes: laneEnds.length });
    }
    i = j;
  }
  return out;
}

export interface FreeCell {
  day: Day;
  row: GridRow;
  top: number;
  height: number;
}

/**
 * The empty lesson cells of a day: an active lesson row that no lesson (of any
 * state but cancelled) touches. These are the drop targets, and the cells the
 * gender lens tints.
 */
export function freeCells(layout: Layout, day: Day, lessons: Lesson[], edition: Pick<Edition, "first_day_from" | "last_day_until">, kind: RowKind = "lesson"): FreeCell[] {
  const live = lessons.filter((l) => l.day === day && l.state !== "cancelled");
  return layout.bands
    .filter((b) => b.row.kind === kind && rowActive(b.row, day, edition))
    .filter((b) => !live.some((l) => overlaps(l.start_min, l.end_min, b.row.start_min, b.row.end_min)))
    .map((b) => ({ day, row: b.row, top: b.top, height: b.height }));
}
