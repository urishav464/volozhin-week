// A shift's details in logistics' views on «השבוע» (13.12): what a shift cell opens — the day and the shift, the whole
// list of its kind (the duties and their groups, the staff and their hours, the transports with their lessons, states
// and drivers' names), and ONE link to where it is edited today (weekViews.ts editHref). Nothing is edited here, and no
// address or phone is here to show: the cells carry none (weekViews.ts). The grid's Sheet: the focus goes back to the
// cell that opened it when it closes.
import { Link } from "react-router";
import type { ShiftIndex } from "../data/rota";
import { rotaShiftsOf } from "../domain/rota";
import { DAY_NAMES, type Day, fmt } from "../domain/time";
import type { Edition } from "../domain/types";
import { ShiftLabel } from "../screens/rota/shared";
import { Meta, Section, Sheet } from "./Panels";
import { dateText, EMPTY_SHIFT, GroupChip, StaffLine, TransportLine } from "./RotaWeek";
import { countAt, EDIT_LABEL, editHref, type ShiftCells, VIEW_LABEL } from "./weekViews";

type PanelEdition = Pick<Edition, "first_day_from" | "last_day_until" | "settings" | "start_date">;

export function ShiftPanel({ cells, day, shift, edition, wide, onClose }: {
  cells: ShiftCells;
  day: Day;
  shift: ShiftIndex;
  edition: PanelEdition;
  wide: boolean;
  onClose: () => void;
}) {
  const kind = cells.kind;
  const label = rotaShiftsOf(edition).labels[shift];
  const cell = cells.shifts[day][shift];
  const count = countAt(cells, day, shift);
  const title = `${DAY_NAMES[day]} · ${label}`;

  let list;
  if (cells.kind === "duties") {
    const c = cells.shifts[day][shift];
    list = (
      <ul className="space-y-2">
        {c.duties.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center gap-1.5 text-sm" data-panel-duty={d.name}>
            <span className="font-semibold text-ink">{d.name}:</span>
            {d.groups.map((g) => (
              <GroupChip key={g.id} code={g.code} suggested={g.suggested} />
            ))}
          </li>
        ))}
      </ul>
    );
  } else if (cells.kind === "staff") {
    const c = cells.shifts[day][shift];
    list = (
      <ul className="space-y-1.5">
        {c.staff.map((s) => (
          <li key={s.id}>
            <StaffLine s={s} />
          </li>
        ))}
      </ul>
    );
  } else {
    const c = cells.shifts[day][shift];
    list = (
      <ul className="space-y-3">
        {c.transports.map((t) => (
          <li key={`${t.lessonId}:${t.leg}`} className="space-y-0.5">
            <TransportLine t={t} />
            <p className="text-[13px] text-ink-soft">
              {t.leg === "return" ? "מהשיעור של" : "לשיעור של"} <bdi dir="ltr">{fmt(t.start)}</bdi>
              {t.lessonDay !== day && ` (${DAY_NAMES[t.lessonDay]})`} · {t.title}
            </p>
            {t.driver && <p className="text-[13px] text-ink-soft">נהג/ת: {t.driver}</p>}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Sheet
      wide={wide}
      title={title}
      label={`${VIEW_LABEL[kind]}: ${DAY_NAMES[day]}, ${label}`}
      subtitle={
        <>
          <Meta>
            <ShiftLabel edition={edition} shift={shift} day={day} />
          </Meta>
          <Meta>{dateText(edition, day)}</Meta>
        </>
      }
      onClose={onClose}
    >
      <Section title={VIEW_LABEL[kind]} count={count > 0 ? count : undefined}>
        <div data-shift-panel={`${kind}:${day}:${shift}`}>{count > 0 ? list : <p className="text-sm text-ink-soft">{EMPTY_SHIFT[kind]} במשמרת הזו.</p>}</div>
      </Section>
      <div className="text-sm">
        <p className="mb-1 text-ink-soft">כאן רק קוראים. העריכה נעשית בדף עצמו:</p>
        <Link to={editHref(kind, cell)} className="inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-2" data-shift-edit>
          {EDIT_LABEL[kind]}
        </Link>
      </div>
    </Sheet>
  );
}
