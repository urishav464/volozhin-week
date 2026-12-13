// «השבוע» for a trainee (the reset, phase 2; `/week`): the week to read — the full grid on a wide screen, the day
// view on a phone or a tablet (as the week screen chooses) — with nothing to place, shape or drag; a lesson card opens
// its page (`/lesson/:id`), a memorial slot «זמני זיכרון». The days I own are marked («היום שלי»). The grid that
// writes is the staff's, at `/` only — since phase 5 `/grid` sends a trainee and logistics here (nav.ts gridRedirect);
// logistics read the week here too (phase 4: «השבוע» in their header, the link back «לבית»); OfflineWeek.tsx stays the
// copy without internet. No warnings' counts:
// they are the staff's to act on, and nothing a trainee can open here explains them (no day panel, no warnings list).
// 13.12 (the owner's): logistics get a switcher in the header row, kept in the address (`?view=`, weekViewParam) —
// «שיעורים» (the grid, as everyone sees it) · «תורנויות חניכים» · «משמרות צוות» · «הסעות» (WeekShiftViews.tsx: the
// week's «תורנויות» frame, a shift's details, one link to where it is edited). Trainees and staff see /week as before.
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { type Persona, personaOf } from "../data/gate";
import type { DataPort } from "../data/port";
import type { Me } from "../data/types";
import { ownedDays } from "../domain/myDay";
import { lessonPath } from "../domain/routes";
import type { Day } from "../domain/time";
import { DayView } from "../grid/DayView";
import { GridDesktop } from "../grid/GridDesktop";
import { buildModel, type GridModel } from "../grid/model";
import { WEEK_VIEWS, type WeekView, weekViewParam } from "../grid/weekViews";
import { useMedia } from "../lib/useMedia";
import { todayColumn } from "../offline/view";
import { LOGISTICS_HOME } from "./nav";
import { EditionSelect } from "./speakers/parts";
import { WeekShiftViews } from "./WeekShiftViews";
import { actorIn, useWeekStore } from "./weekStore";

/** The link back from «השבוע»: a trainee to «היום שלי», logistics to their home (phase 4), staff to the grid that writes. */
export function backLink(persona: Persona): { to: string; label: string } {
  if (persona === "trainee") return { to: "/", label: "להיום שלי" };
  if (persona === "logistics") return { to: LOGISTICS_HOME, label: "לבית" };
  return { to: "/", label: "לרשת השבוע" };
}

/** The model without its warnings: the cards' and the day headers' amber counts are left out (the day's balance stays). */
export function withoutWarnings(m: GridModel): GridModel {
  return { ...m, warnings: [], warningCount: new Map(), days: m.days.map((d) => ({ ...d, warnings: [] })) };
}

/** Logistics' views of the week: a pill each, the one on screen pressed; 44px below 1024px. */
function ViewSwitch({ view, onView, wide }: { view: WeekView; onView: (v: WeekView) => void; wide: boolean }) {
  return (
    <div role="radiogroup" aria-label="תצוגה" className="flex flex-wrap gap-1" data-week-views>
      {WEEK_VIEWS.map(({ key, label }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={view === key}
          onClick={() => onView(key)}
          className={`rounded-full border px-3.5 text-sm font-semibold transition-colors ${wide ? "min-h-9" : "min-h-11"} ${view === key ? "border-navy bg-navy text-white shadow-sm" : "border-line bg-card text-ink-soft hover:border-navy/40 hover:bg-accent-soft hover:text-navy"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function ReadOnlyWeek({ port, me }: { port: DataPort; me: Me }) {
  const store = useWeekStore();
  const { week } = store;
  const wide = useMedia("(min-width: 1024px)");
  const navigate = useNavigate();
  const model = useMemo(() => (week ? withoutWarnings(buildModel(week)) : null), [week]);
  const actor = actorIn(me, week?.edition);
  const mineDays = useMemo(() => (week ? ownedDays(week, actor.memberId) : []), [week, actor.memberId]);
  const mine = useMemo(() => new Set<Day>(mineDays), [mineDays]);
  const [picked, setPicked] = useState<Day | null>(null);
  const persona = personaOf(me, store.editionId);
  const [params, setParams] = useSearchParams();
  // the view lives in the address; only logistics have the others — anyone else is shown the lessons whatever it says
  const view: WeekView = persona === "logistics" ? weekViewParam(params.get("view")) : "lessons";
  const setView = (v: WeekView) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (v === "lessons") next.delete("view");
        else next.set("view", v);
        return next;
      },
      { replace: true },
    );

  if (store.problem === "none") return <p className="mt-10 text-center text-ink-soft">עוד לא נפתח מחזור.</p>;
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון. כדאי לרענן את הדף.</p>;
  if (!week || !model) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;

  // the phone opens on today's column while the week runs, else on my first day
  const day: Day = picked ?? todayColumn(week.edition.start_date, new Date().toISOString()) ?? mineDays[0] ?? 0;
  const onLesson = (id: number) => {
    const l = week.lessons.find((x) => x.id === id);
    navigate(l?.kind === "memorial" ? "/memorial" : lessonPath(id));
  };
  const nothing = () => undefined;
  const back = backLink(persona);

  return (
    <div className="flex flex-col gap-2" data-readonly-week>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="font-display text-xl font-extrabold text-navy">השבוע — לצפייה בלבד</h2>
        <EditionSelect />
        {persona === "logistics" && <ViewSwitch view={view} onView={setView} wide={wide} />}
        {/* staff preview this page by its address: their «/» is the week that writes; logistics read it from their header */}
        <Link to={back.to} className="ms-auto inline-flex min-h-11 min-w-11 items-center justify-center text-sm font-bold text-navy underline-offset-4 hover:underline">
          {back.label}
        </Link>
      </div>
      {view !== "lessons" ? (
        <WeekShiftViews port={port} week={week} kind={view} actor={actor} wide={wide} day={day} onDay={setPicked} />
      ) : wide ? (
        <div className="min-w-0 overflow-auto rounded-lg" style={{ height: "calc(100dvh - 9.5rem)" }}>
          <GridDesktop model={model} lens="diversity" overKey={null} onCell={nothing} onLesson={onLesson} readOnly mine={mine} />
        </div>
      ) : (
        <div className="mx-auto w-full max-w-3xl pb-6">
          <DayView model={model} lens="diversity" day={day} onDay={setPicked} onCell={nothing} onLesson={onLesson} readOnly mine={mine} />
        </div>
      )}
    </div>
  );
}
