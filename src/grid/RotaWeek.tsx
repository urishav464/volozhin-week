// The week's «תורנויות» lens (8.11) and, since 13.12, the frame of logistics' three views on «השבוע» (src/grid/weekViews.ts):
// a wide screen has the five days across and the three shifts down (the grid's own columns); a phone one day at a time,
// with the week's day chips; a shift the week does not have (Thursday's night) hatched. What a shift holds is the
// cells' kind: the duties with their groups' codes (and, in the lens, its staff), the staff with their hours, or the
// transports with their states. In the lens every shift is a link to the rota's board (logistics and admins) or its
// printout (everyone else); in logistics' views a shift opens its details (`onShift`) — nothing is edited here.
import type { ReactNode } from "react";
import { Link } from "react-router";
import type { ShiftIndex } from "../data/rota";
import { rotaShiftsOf, shiftBounds } from "../domain/rota";
import { DAYS, DAY_NAMES, type Day, dateOf, fmt, fmtRange, hebrewDate, shortDate } from "../domain/time";
import type { Edition } from "../domain/types";
import { ShiftLabel } from "../screens/rota/shared";
import { Chip as StateChip } from "./bits";
import type { LensShift } from "./rotaLens";
import { countAt, type ShiftCells, type ShiftKind, type StaffCell, TRANSPORT_STATE_LABEL, type TransportCell, type TransportOnShift, shiftText } from "./weekViews";

type LensEdition = Pick<Edition, "first_day_from" | "last_day_until" | "settings" | "start_date">;

interface Props {
  edition: LensEdition;
  cells: ShiftCells;
  wide: boolean;
  day: Day;
  onDay: (d: Day) => void;
  /** The lens on «/»: where every shift leads — «לוגיסטיקה ← תורנויות» or «תוצרים ← תורנויות». */
  href?: string;
  /** Logistics' views on «השבוע»: a shift opens its details instead of leading away. */
  onShift?: (day: Day, shift: ShiftIndex) => void;
}

const COLS = "6.5rem repeat(5, minmax(0, 1fr))";
const HATCH = "bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgb(35_67_119/0.07)_6px_8px)]";

/** The frame's names for a screen reader, by kind: the table, and one day's list on a phone. */
const NAMES: Record<ShiftKind, { week: string; day: string }> = {
  duties: { week: "התורנויות בשבוע", day: "התורנויות ביום" },
  staff: { week: "משמרות הצוות בשבוע", day: "משמרות הצוות ביום" },
  transports: { week: "ההסעות בשבוע", day: "ההסעות ביום" },
};

/** What an empty shift says, by kind. */
export const EMPTY_SHIFT: Record<ShiftKind, string> = { duties: "אין שיבוצים", staff: "אין משמרות צוות", transports: "אין הסעות" };

/** A transport's state as a chip: waits (amber), approved (blue), arranged (green). */
export const STATE_TONE: Record<TransportOnShift["state"], "warn" | "info" | "ok"> = { pending: "warn", approved: "info", arranged: "ok" };

export function dateText(edition: Pick<Edition, "start_date">, day: Day): string {
  const date = dateOf(edition.start_date, day);
  return date ? `${shortDate(date)} · ${hebrewDate(date)}` : "תאריך TBD";
}

/** A group's code; a dashed edge when «הצעה הוגנת» put it there and no hand has touched it since. */
export function GroupChip({ code, suggested }: { code: string; suggested: boolean }) {
  return (
    <span
      data-lens-chip={code}
      data-suggested={suggested || undefined}
      className={`inline-flex rounded-full border px-1.5 text-sm leading-5 font-bold whitespace-nowrap text-navy ${suggested ? "border-dashed border-navy/60 bg-card" : "border-navy/30 bg-accent-soft"}`}
    >
      <bdi>{code}</bdi>
    </span>
  );
}

/** A leg's line: «הסעה 07:15 · מרצה» (the time left to right) and its state. */
export function TransportLine({ t }: { t: TransportOnShift }) {
  return (
    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-sm" data-lens-transport={`${t.lessonId}:${t.leg}`} data-state={t.state}>
      <span className="min-w-0 text-ink">
        <span className="font-semibold">{t.leg === "return" ? "חזרה" : "הסעה"}</span>{" "}
        {t.min == null ? "TBD" : <bdi dir="ltr" className="tabular-nums">{fmt(t.min)}</bdi>} · {t.speaker || "TBD"}
      </span>
      <StateChip tone={STATE_TONE[t.state]}>{TRANSPORT_STATE_LABEL[t.state]}</StateChip>
    </span>
  );
}

/** One staff shift: the name and its own hours. */
export function StaffLine({ s }: { s: StaffCell["staff"][number] }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 text-sm" data-lens-staff={s.who}>
      <span className="font-semibold text-ink">{s.who}</span>
      <bdi dir="ltr" className="text-xs whitespace-nowrap text-ink-soft tabular-nums">
        {fmtRange(s.start, s.end)}
      </bdi>
    </span>
  );
}

function DutiesBody({ cell }: { cell: LensShift }) {
  return (
    <>
      {cell.duties.length ? (
        <span className="block space-y-1">
          {cell.duties.map((d) => (
            <span key={d.id} className="flex flex-wrap items-center gap-1 text-sm" data-lens-duty={d.name}>
              <span className="font-semibold text-ink">{d.name}:</span>
              {d.groups.map((g) => (
                <GroupChip key={g.id} code={g.code} suggested={g.suggested} />
              ))}
            </span>
          ))}
        </span>
      ) : (
        <span className="block text-xs text-ink-faint">{EMPTY_SHIFT.duties}</span>
      )}
      {cell.staff.length > 0 && <span className="mt-1.5 block text-xs text-ink-soft">צוות: {cell.staff.join(", ")}</span>}
    </>
  );
}

function StaffBody({ cell }: { cell: StaffCell }) {
  if (!cell.staff.length) return <span className="block text-xs text-ink-faint">{EMPTY_SHIFT.staff}</span>;
  return (
    <span className="block space-y-1">
      {cell.staff.map((s) => (
        <StaffLine key={s.id} s={s} />
      ))}
    </span>
  );
}

function TransportsBody({ cell }: { cell: TransportCell }) {
  if (!cell.transports.length) return <span className="block text-xs text-ink-faint">{EMPTY_SHIFT.transports}</span>;
  return (
    <span className="block space-y-1">
      {cell.transports.map((t) => (
        <TransportLine key={`${t.lessonId}:${t.leg}`} t={t} />
      ))}
    </span>
  );
}

/** One shift's contents; the range when the week cuts it (Sunday's opening, Thursday's close). */
function ShiftBody({ cells, day, shift, edition, showRange }: { cells: ShiftCells; day: Day; shift: ShiftIndex; edition: LensEdition; showRange: boolean }) {
  const range = cells.shifts[day][shift].range;
  const base = shiftBounds(rotaShiftsOf(edition), shift);
  const cut = range && (range.start !== base.from || range.end !== base.to);
  let body: ReactNode;
  if (cells.kind === "duties") body = <DutiesBody cell={cells.shifts[day][shift]} />;
  else if (cells.kind === "staff") body = <StaffBody cell={cells.shifts[day][shift]} />;
  else body = <TransportsBody cell={cells.shifts[day][shift]} />;
  return (
    <>
      {showRange && cut && range && (
        <bdi dir="ltr" className="mb-1 block text-end text-[11px] text-ink-faint tabular-nums">
          {fmtRange(range.start, range.end)}
        </bdi>
      )}
      {body}
    </>
  );
}

function ShiftCell({ cells, day, shift, edition, href, onShift, label, tall }: {
  cells: ShiftCells;
  day: Day;
  shift: ShiftIndex;
  edition: LensEdition;
  href?: string;
  onShift?: (day: Day, shift: ShiftIndex) => void;
  label: string;
  tall: boolean;
}) {
  const min = tall ? "min-h-28" : "min-h-16";
  const range = cells.shifts[day][shift].range;
  const place = `${day}:${shift}`;
  // not part of the week (Thursday's night): hatched like the grid's closed bands — unless something is still on it
  if (!range && countAt(cells, day, shift) === 0) {
    return (
      <div className={`h-full ${min} rounded-lg border border-line/70 ${HATCH}`} title="מחוץ לשעות השבוע" data-lens-shift={place}>
        <span className="sr-only">
          {DAY_NAMES[day]}, {label}: מחוץ לשבוע
        </span>
      </div>
    );
  }
  const name = `${DAY_NAMES[day]}, ${label}: ${range ? "" : "מחוץ לשבוע — "}${shiftText(cells, day, shift)}`;
  const className = `block h-full w-full ${min} rounded-lg border bg-card p-2 text-start shadow-sm transition-shadow hover:border-navy/40 hover:shadow-md ${range ? "border-line" : "border-amber-400"}`;
  const body = <ShiftBody cells={cells} day={day} shift={shift} edition={edition} showRange={tall} />;
  if (onShift) {
    return (
      <button type="button" aria-label={name} aria-haspopup="dialog" onClick={() => onShift(day, shift)} className={className} data-lens-shift={place} data-lens-kind={cells.kind}>
        {body}
      </button>
    );
  }
  return (
    <Link to={href ?? "/"} aria-label={name} className={className} data-lens-shift={place} data-lens-kind={cells.kind}>
      {body}
    </Link>
  );
}

export function RotaWeek({ edition, cells, wide, day, onDay, href, onShift }: Props) {
  const labels = rotaShiftsOf(edition).labels;
  const names = NAMES[cells.kind];

  if (wide) {
    return (
      <div role="table" aria-label={names.week} className="min-w-[46rem]" data-rota-week={cells.kind}>
        <div role="rowgroup" className="sticky top-0 z-20 bg-paper pb-1">
          <div role="row" className="grid gap-1" style={{ gridTemplateColumns: COLS }}>
            {/* the corner holds its column (an sr-only cell alone is taken out of the grid) */}
            <div role="columnheader">
              <span className="sr-only">משמרת</span>
            </div>
            {DAYS.map((d) => (
              <div key={d} role="columnheader" className="rounded-xl border border-line bg-card px-2.5 py-1.5 shadow-sm">
                <span className="flex items-baseline gap-1.5">
                  <span className="font-display text-[15px] font-extrabold text-navy">{DAY_NAMES[d]}</span>
                  <span className="min-w-0 truncate text-[11px] text-ink-faint">{dateText(edition, d)}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div role="rowgroup" className="space-y-1">
          {([0, 1, 2] as const).map((shift) => (
            <div key={shift} role="row" className="grid gap-1" style={{ gridTemplateColumns: COLS }}>
              <div role="rowheader" className="pe-1 pt-1 text-end text-xs font-bold text-navy">
                <ShiftLabel edition={edition} shift={shift} />
              </div>
              {DAYS.map((d) => (
                <div key={d} role="cell">
                  <ShiftCell cells={cells} day={d} shift={shift} edition={edition} href={href} onShift={onShift} label={labels[shift]} tall />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2" data-rota-week={cells.kind}>
      <div role="tablist" aria-label="ימים" className="sticky top-0 z-20 -mx-3 flex gap-1 overflow-x-auto bg-paper px-3 py-2">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === day}
            onClick={() => onDay(d)}
            className={`flex min-h-11 shrink-0 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors ${d === day ? "border-navy bg-navy text-white shadow-sm" : "border-line bg-card text-ink hover:border-navy/40 hover:bg-accent-soft"}`}
          >
            {DAY_NAMES[d]}
          </button>
        ))}
      </div>
      <p className="text-sm">
        <span className="font-display font-extrabold text-navy">{DAY_NAMES[day]}</span> <span className="text-ink-faint">{dateText(edition, day)}</span>
      </p>
      <ul className="space-y-2" aria-label={`${names.day} ${DAY_NAMES[day]}`}>
        {([0, 1, 2] as const).map((shift) => (
          <li key={shift}>
            <h3 className="mb-1 text-sm font-bold text-navy">
              <ShiftLabel edition={edition} shift={shift} day={day} />
            </h3>
            <ShiftCell cells={cells} day={day} shift={shift} edition={edition} href={href} onShift={onShift} label={labels[shift]} tall={false} />
          </li>
        ))}
      </ul>
    </div>
  );
}
