// The full week on a wide screen: the hours down the right edge, the five days
// flowing right-to-left, every row a band, every lesson a box (layout.ts).
// The reset, phase 2: a free cell says «פנוי» — never what the day is short of; that is the day header's one line.
// `readOnly` («השבוע» of a trainee, src/screens/ReadOnlyWeek.tsx): a free cell is a label, no memorial «+» — a card
// still opens. Phase 3: no placing mode — a free cell opens its panel (its chooser), a lesson card is dragged to move.
import { groupAt } from "../domain/contentGroups";
import { DAYS, type Day, dayRange, fmt, overlaps } from "../domain/time";
import type { GridRow } from "../domain/types";
import { DayHeader } from "./DayHeader";
import { freeCellOwner, FreeLabel, MINE_CELL } from "./FreeLabel";
import { type CardOwners, type Lens, LessonCard } from "./LessonCard";
import { freeCells, inactiveSpans, placeDay, rowActive } from "./layout";
import { type GridModel, lessonsOfDay, memorialRowFree } from "./model";

interface Props {
  model: GridModel;
  lens: Lens;
  overKey: string | null;
  onCell: (day: Day, row: GridRow) => void;
  onLesson: (lessonId: number) => void;
  /** An edition admin's: a memorial row with no slot yet makes one (v13 — both rows alike). */
  onMemorial?: (day: Day, row: GridRow) => void;
  /** The «אחריות» lens's colours and filter (LessonCard). */
  owners?: CardOwners;
  /** v13: the day header opens the day's panel. */
  onDayPanel?: (day: Day) => void;
  /** Nothing to place, shape or add: a free cell is only a label; a card still opens. */
  readOnly?: boolean;
  /** The viewer (members.id): their own group's free slots are marked (contentGroups.ts). */
  me?: number | null;
}

const COLS = "3.25rem repeat(5, minmax(0, 1fr))";

export function GridDesktop({ model, lens, overKey, onCell, onLesson, onMemorial, owners, onDayPanel, readOnly = false, me = null }: Props) {
  const { layout } = model;
  const { edition } = model.week;

  return (
    <div role="grid" aria-label="רשת השבוע" className="min-w-[46rem]">
      <div className="sticky top-0 z-20 grid gap-1 bg-paper pb-1" style={{ gridTemplateColumns: COLS }}>
        <div />
        {model.days.map((dm) => (
          <DayHeader
            key={dm.day}
            model={model}
            dm={dm}
            onOpen={onDayPanel && !readOnly ? () => onDayPanel(dm.day) : undefined}
          />
        ))}
      </div>

      <div className="grid gap-1" style={{ gridTemplateColumns: COLS }}>
        {/* the hours */}
        <div className="relative" style={{ height: layout.height }} aria-hidden>
          {layout.bands.filter((b) => !b.within).map((b) => (
            <div key={b.row.id} className="absolute inset-x-0 border-t border-line/70 pe-1 text-end" style={{ top: b.top, height: b.height }}>
              <bdi className={`tabular-nums ${b.row.kind === "lesson" ? "text-xs font-bold text-navy" : "text-[10px] text-ink-faint"}`}>{fmt(b.row.start_min)}</bdi>
            </div>
          ))}
        </div>

        {DAYS.map((day) => {
          const lessons = lessonsOfDay(model, day);
          const placed = placeDay(layout, lessons, day);
          const free = freeCells(layout, day, model.week.lessons, edition);
          return (
            <div key={day} className="relative rounded-lg bg-card/40" style={{ height: layout.height }} data-day={day}>
              {/* bands */}
              {layout.bands.map((b) => {
                const active = rowActive(b.row, day, edition);
                const base = "absolute inset-x-0 border-t border-line/70";
                if (!active) {
                  // a row inside another days' row (v32's Sunday 09:30): the host is drawn on the other days, and on
                  // its own day the host's band is inactive only around it
                  return inactiveSpans(layout, b, day, edition).map((s) => (
                    <div key={`${b.row.id}:${s.top}`} className={`${base} bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(35_67_119/0.07)_6px_8px)]`} style={{ top: s.top, height: s.height }} title="מחוץ לשעות השבוע" />
                  ));
                }
                if (b.row.kind === "lesson") return <div key={b.row.id} className={base} style={{ top: b.top, height: b.height }} />;
                const tone = b.row.kind === "kk" ? "bg-accent-soft text-navy" : b.row.kind === "memorial" ? "bg-amber-50 text-amber-800" : "bg-sand-soft text-ink-soft";
                if (b.row.kind === "memorial" && onMemorial && !readOnly && !lessons.some((l) => l.kind === "memorial" && overlaps(l.start_min, l.end_min, b.row.start_min, b.row.end_min)) && memorialRowFree(model, day, b.row)) {
                  // dashed, like an empty cell: one click makes a slot (not a label like the rows around it)
                  return (
                    <button
                      key={b.row.id}
                      type="button"
                      onClick={() => onMemorial(day, b.row)}
                      className={`absolute inset-x-0 m-0.5 grid place-items-center rounded-lg border border-dashed border-amber-300 ${tone} px-1 text-center text-[11px] font-semibold leading-tight hover:bg-amber-100`}
                      style={{ top: b.top, height: b.height }}
                      aria-label={`הוספת זמן זיכרון: ${dayRange(day, b.row.start_min, b.row.end_min)}`}
                    >
                      <span className="truncate max-w-full">+ {b.row.label || "זמן זיכרון"}</span>
                    </button>
                  );
                }
                return (
                  <div key={b.row.id} className={`${base} ${tone} grid place-items-center px-1 text-center text-[10px] leading-tight`} style={{ top: b.top, height: b.height }}>
                    <span className="truncate max-w-full">{b.row.label}</span>
                  </div>
                );
              })}

              {/* empty lesson cells — a lesson's drop targets; what the day is short of is its header's */}
              {free.map((c) => {
                const key = `cell:${day}:${c.row.start_min}:${c.row.end_min}`;
                const group = groupAt(edition.settings, day, c.row.start_min, me);
                const own = freeCellOwner(model, lens, owners, day, c.row.start_min);
                if (readOnly) {
                  return (
                    <div
                      key={key}
                      data-free-cell={key}
                      style={{ top: c.top, height: c.height }}
                      className={`absolute inset-x-0 m-0.5 grid place-items-center overflow-hidden rounded-lg text-center text-[11px] text-ink-faint ${group?.mine ? MINE_CELL : "border border-line bg-card/70"}`}
                    >
                      <FreeLabel rowLabel={c.row.label} group={group} />
                    </div>
                  );
                }
                return (
                  <button
                    key={key}
                    type="button"
                    data-drop={key}
                    data-slot-owner={own.key}
                    onClick={() => onCell(day, c.row)}
                    style={{ top: c.top, height: c.height, ...own.style }}
                    className={`${own.fade} absolute inset-x-0 m-0.5 overflow-hidden rounded-lg border border-line bg-card/70 text-center text-[11px] text-ink-faint transition-colors hover:border-navy/40 ${overKey === key ? "ring-2 ring-accent" : ""}`}
                    aria-label={`${fmt(c.row.start_min)} — פנוי${group ? `, ${group.name}${group.topic ? `: ${group.topic}` : ""}` : ""}`}
                  >
                    <FreeLabel rowLabel={c.row.label} group={group} who={own.who} />
                  </button>
                );
              })}

              {/* lessons */}
              {placed.map((p) => {
                return (
                  <div
                    key={p.lesson.id}
                    className="absolute"
                    style={{ top: p.top, height: p.height, insetInlineStart: `${(p.lane / p.lanes) * 100}%`, width: `${100 / p.lanes}%` }}
                  >
                    <LessonCard model={model} lesson={p.lesson} lens={lens} owners={owners} height={p.height} onOpen={() => onLesson(p.lesson.id)} />
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
