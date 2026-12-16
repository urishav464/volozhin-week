// «ימים» — the staff's day page (the reset, phase 3; `/day/:d`). Any of the five days as a wide page: a tab each, the
// closed lessons' balance, the slots in time order each with its next step — staff may act on every lesson (myDay; the
// RPCs decide) — and the speakers who can come; for an admin, the way to that day in «אתר האורחים» (the reset, phase
// 5). «הבית לפי מרצים»: a day with no owners — no pair named, no «חריגים», no «ראיתי». A trainee is sent home
// (`/`), logistics to theirs (`/logistics`, nav.ts dayRedirect).
import { type KeyboardEvent, useMemo, useRef } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { personaOf } from "../../data/gate";
import type { Me } from "../../data/types";
import { myDay, staffDay } from "../../domain/myDay";
import { dayPath, guestsPath, parseDay } from "../../domain/routes";
import { DAYS, DAY_NAMES, type Day } from "../../domain/time";
import { buildModel } from "../../grid/model";
import { dayRedirect } from "../nav";
import { EditionSelect } from "../speakers/parts";
import { actorIn, useWeekStore } from "../weekStore";
import { DayHead, DaySpeakers, SlotRow } from "./parts";

export function DayScreen({ me }: { me: Me }) {
  const store = useWeekStore();
  const { week } = store;
  const params = useParams();
  const navigate = useNavigate();
  const tabRefs = useRef(new Map<Day, HTMLButtonElement>());
  const actor = actorIn(me, week?.edition);
  const model = useMemo(() => (week ? buildModel(week) : null), [week]);

  if (store.problem === "none") {
    return (
      <div className="mx-auto mt-8 max-w-lg rounded-xl border border-line bg-card p-5 shadow-sm">
        <h2 className="mb-2 font-display text-xl font-extrabold text-navy">עוד לא נפתח מחזור</h2>
        <p className="text-ink-soft">אפשר לפתוח מחזור ב«הגדרות ← מחזור».</p>
      </div>
    );
  }
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון את השבוע. כדאי לרענן את הדף.</p>;
  if (!week || !model) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;

  const asked = params.d === undefined ? null : parseDay(params.d);
  // the day pages are the staff's: a trainee goes home, logistics too
  const persona = personaOf(me, week.edition.id);
  const elsewhere = dayRedirect(persona);
  if (elsewhere) return <Navigate replace to={elsewhere} />;
  if (persona === "trainee") return <Navigate replace to="/" />;
  // a day that is not one of the five: the page's own default
  if (params.d !== undefined && asked == null) return <Navigate replace to={dayPath()} />;

  const day: Day = asked ?? staffDay(week, new Date().toISOString());
  const viewer = actor.memberId;
  const d = myDay(model, day, viewer);
  const nameOf = (id: number) => model.memberName.get(id) ?? "חבר/ת צוות";

  const choose = (to: Day) => {
    navigate(dayPath(to), { replace: true });
    tabRefs.current.get(to)?.focus();
  };
  // arrow keys move between the tabs (right to left: ← is the next one), Home/End to the ends
  const onKey = (e: KeyboardEvent) => {
    const i = DAYS.indexOf(day);
    const next = { ArrowLeft: i + 1, ArrowRight: i - 1, Home: 0, End: DAYS.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    choose(DAYS[(next + DAYS.length) % DAYS.length]);
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-20">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-display text-2xl font-extrabold text-navy">ימים</h2>
        <EditionSelect />
      </div>

      <div role="tablist" aria-label="ימי השבוע" onKeyDown={onKey} className="flex gap-1 overflow-x-auto border-b border-line">
        {DAYS.map((x) => {
          const selected = x === day;
          return (
            <button
              key={x}
              ref={(el) => {
                if (el) tabRefs.current.set(x, el);
              }}
              type="button"
              role="tab"
              id={`day-tab-${x}`}
              aria-selected={selected}
              aria-controls="day-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => choose(x)}
              data-day-tab={x}
              className={`-mb-px min-h-11 shrink-0 rounded-t-lg border-b-[3px] px-4 font-bold transition-colors ${selected ? "border-navy text-navy" : "border-transparent text-ink-soft hover:bg-accent-soft hover:text-navy"}`}
            >
              {DAY_NAMES[x]}
            </button>
          );
        })}
      </div>

      <div role="tabpanel" id="day-panel" aria-labelledby={`day-tab-${day}`} className="space-y-6" data-day-page={day}>
        <DayHead model={model} d={d} weekTo="/" />

        <section aria-labelledby="day-slots" className="space-y-2">
          <h3 id="day-slots" className="font-display text-lg font-bold text-navy">
            המשבצות של היום
          </h3>
          <ol className="space-y-2">
            {d.slots.map((c) => (
              <SlotRow key={c.key} model={model} card={c} viewer={viewer} nameOf={nameOf} />
            ))}
          </ol>
          {actor.isAdmin && (
            <Link to={guestsPath({ day })} className="inline-flex min-h-11 items-center font-bold text-navy underline underline-offset-4 hover:text-navy-800" data-day-guests>
              אתר האורחים ליום הזה ‹
            </Link>
          )}
        </section>

        <DaySpeakers model={model} d={d} title="מרצים שיכולים ביום" />
      </div>
    </div>
  );
}
