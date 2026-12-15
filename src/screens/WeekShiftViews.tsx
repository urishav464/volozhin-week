// Logistics' three views on «השבוע» (13.12; `?view=duties|staff|transports`, ReadOnlyWeek.tsx): the week's «תורנויות»
// frame (src/grid/RotaWeek.tsx) with the trainees' duties, the staff's shifts or the transports per shift — the cells
// from the pure src/grid/weekViews.ts, a shift's details in src/grid/ShiftPanel.tsx. What each reads, only while it is
// open: the duties and the staff the rota (useRota → public.load_rota: no phone), read again each time one of them is
// opened; the transports ONE transports read (useTransports → public.get_transports_for), and that only for whom the
// read answers the edition's transports (maySeeTransports — the staff of a real live edition; v22: no longer the same
// people as who decides) — elsewhere it answers nothing by rule, and the view says «לא זמין במחזור הזה» as the logistics
// home does. Nothing is written here.
import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router";
import type { ShiftIndex } from "../data/rota";
import type { DataPort } from "../data/port";
import { maySeeTransports } from "../domain/approvals";
import type { Day } from "../domain/time";
import type { Week } from "../domain/types";
import { RotaWeek } from "../grid/RotaWeek";
import { ShiftPanel } from "../grid/ShiftPanel";
import { dutyCells, EDIT_LABEL, editHref, type ShiftCells, type ShiftKind, staffCells, transportCells } from "../grid/weekViews";
import { NOT_HERE } from "./logistics/tasks";
import { useTransports } from "./logistics/useTransports";
import { RotaLoadFailed, useRota } from "./rota/shared";
import { Button } from "./settings/kit";
import type { Actor } from "./weekStore";

interface FrameProps {
  week: Week;
  wide: boolean;
  day: Day;
  onDay: (d: Day) => void;
}

/** A line over the frame: what the view has not got yet, and where it is done. */
function Note({ children }: { children: ReactNode }) {
  return <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">{children}</p>;
}

const NOTE_LINK = "inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-2 lg:min-h-7";

/** The frame and the open shift's details — reset when the kind changes (keyed by it). */
function Frame({ cells, week, wide, day, onDay, note }: FrameProps & { cells: ShiftCells; note?: ReactNode }) {
  const [open, setOpen] = useState<{ day: Day; shift: ShiftIndex } | null>(null);
  const frame = <RotaWeek edition={week.edition} cells={cells} wide={wide} day={day} onDay={onDay} onShift={(d, shift) => setOpen({ day: d, shift })} />;
  return (
    <>
      {note}
      {wide ? (
        <div className="min-w-0 overflow-auto rounded-lg" style={{ height: note ? "calc(100dvh - 11.5rem)" : "calc(100dvh - 9.5rem)" }} data-week-view={cells.kind}>
          {frame}
        </div>
      ) : (
        <div className="mx-auto w-full max-w-3xl pb-6" data-week-view={cells.kind}>
          {frame}
        </div>
      )}
      {open && <ShiftPanel cells={cells} day={open.day} shift={open.shift} edition={week.edition} wide={wide} onClose={() => setOpen(null)} />}
    </>
  );
}

/** «תורנויות חניכים» and «משמרות צוות»: the rota, read while either is open. */
function RotaViews({ port, kind, ...frame }: FrameProps & { port: DataPort; kind: "duties" | "staff" }) {
  const { week } = frame;
  const rota = useRota(port, week.edition.id);
  const cells = useMemo<ShiftCells | null>(() => {
    if (!rota.data) return null;
    return kind === "duties" ? { kind, shifts: dutyCells(week.edition, rota.data) } : { kind, shifts: staffCells(week.edition, rota.data) };
  }, [kind, rota.data, week.edition]);
  if (!cells || !rota.data) {
    return rota.failed ? <RotaLoadFailed code={rota.failed} onRetry={() => void rota.reload()} /> : <p className="mt-6 text-center text-ink-soft">טוען את התורנויות…</p>;
  }
  const d = rota.data;
  const href = editHref(kind, { day: 0 });
  let note: ReactNode = null;
  if (kind === "duties" && d.assignments.length === 0) {
    note = (
      <Note>
        <span>עוד לא שובצו תורנויות במחזור הזה.</span>
        <Link to={href} className={NOTE_LINK}>
          {EDIT_LABEL.duties}
        </Link>
      </Note>
    );
  } else if (kind === "duties" && d.assignments.some((a) => a.source === "suggested")) {
    note = (
      <Note>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden className="inline-block h-3 w-5 rounded-full border border-dashed border-navy/60 bg-card" />
          שובצה מ«הצעה הוגנת» ועוד לא נגעו בה
        </span>
      </Note>
    );
  } else if (kind === "staff" && d.staff.length === 0) {
    note = (
      <Note>
        <span>עוד אין משמרות צוות במחזור הזה.</span>
        <Link to={href} className={NOTE_LINK}>
          {EDIT_LABEL.staff}
        </Link>
      </Note>
    );
  }
  return <Frame key={kind} cells={cells} note={note} {...frame} />;
}

/** «הסעות»: ONE transports read while the view is open — mounted only for whom may decide here. */
function TransportsView({ port, ...frame }: FrameProps & { port: DataPort }) {
  const { week } = frame;
  const { rows, failed, load } = useTransports(port, week);
  const shifts = useMemo(() => (rows ? transportCells(week, rows) : null), [rows, week]);
  if (!shifts) {
    return failed ? (
      <div role="alert" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm">
        <p className="mb-2">לא הצלחנו לטעון את פרטי ההסעות.</p>
        <Button onClick={() => void load()}>לנסות שוב</Button>
      </div>
    ) : (
      <p className="mt-6 text-center text-ink-soft">טוען את ההסעות…</p>
    );
  }
  const none = shifts.every((d) => d.every((c) => c.transports.length === 0));
  const note = <Note>{none ? <span>אין הסעות שהתבקשו.</span> : <span>הסעה לפני 06:30 מופיעה בלילה שלפניה. «חזרה»: בסוף זמן הלימוד.</span>}</Note>;
  return <Frame key="transports" cells={{ kind: "transports", shifts }} note={note} {...frame} />;
}

export function WeekShiftViews({ port, week, kind, actor, wide, day, onDay }: FrameProps & { port: DataPort; kind: ShiftKind; actor: Actor }) {
  const frame = { week, wide, day, onDay };
  if (kind === "transports") {
    if (!maySeeTransports(actor, week.edition)) {
      return (
        <p className="rounded-xl border border-line bg-card p-4 text-sm text-ink-soft shadow-sm" data-week-view-unavailable>
          הסעות: {NOT_HERE}.
        </p>
      );
    }
    return <TransportsView port={port} {...frame} />;
  }
  return <RotaViews port={port} kind={kind} {...frame} />;
}
