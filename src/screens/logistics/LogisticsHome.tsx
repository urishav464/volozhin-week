// «לוגיסטיקה ← בית» (the reset, phase 4; the logistics areas; שלב ו — rebuilt as a dashboard, the mockup the instructor
// approved): the logistics team's home answers three questions — where are we, what is next, what is happening today.
// It edits nothing: every number and line is a link to the page that holds the work (the pure model: dashboard.ts, over
// tasks.ts). Two modes, the week's own while it is on (homeWhen — today one of its days) and a switch for the other
// (`?mode=before|week`, `?day=` for the day shown):
//   before the week  «איפה אנחנו» (eight stages, each its % from its tasks, «כאן היום»), «הדבר הבא», the navy card of
//                    the payments waiting for THIS viewer's decision (mayDecide), the five areas' cards, and every task
//                    by stage behind a fold;
//   the week itself  the day chips; the caterer's numbers with «העתקה להודעה»; the day's transports by lesson time; the
//                    shopping run that goes out; who is on campus now; what is still open that day.
// It reads ONCE each, on opening (and again only for a read that failed, when «לנסות שוב» is pressed): the Week it is
// handed (weekStore), the rota (useRota → public.load_rota) and מכריכה לכריכה (port.kk.load → public.load_kk). No
// personal-data function (שלב ו): no transport's details, no contact, no cohort's or head's phone — a transport's state is
// the lesson's own, in the Week. A failed read turns only its own parts «לא נטען».
// v26: «שלי» — the areas I answer for (logistics_area_owners, in the Week) come first: their cards, and their items in
// «הדבר הבא»; each card names its owner, and «מי אחראי/ת על מה» (a fold at the foot, the rota's writers — the one
// thing the home writes) sets them. «חדש מאז הביקור הקודם»: what the handlers asked since my last visit (counts, each a
// link) — my visit is read on opening, and recorded right after (port.logisticsHome: my own row, the database's clock).
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { KkData } from "../../data/kk";
import type { DataPort } from "../../data/port";
import { maySeeTransports } from "../../domain/approvals";
import { israelMoment } from "../../domain/israelTime";
import { TRANSPORT_LABEL, TRANSPORT_STATE_LABEL } from "../../domain/stages";
import { DAY_NAMES, DAYS, type Day, fmt, fmtRange } from "../../domain/time";
import type { AreaOwner, Week } from "../../domain/types";
import { mayOwnArea } from "../../data/recommendations";
import { mayWriteRota } from "./rota/RotaTab";
import { Chip } from "../../grid/bits";
import { Section } from "../../grid/Panels";
import { useRota } from "../rota/shared";
import { Button, Fold, useFocusRescue } from "../settings/kit";
import { errorMessage } from "../../errors";
import type { Notify } from "../speakers/parts";
import type { Actor } from "../weekStore";
import { AREA_CARDS } from "./dashboard";
import { areaPath, type LogisticsArea, logisticsPath, pageLabel } from "./areas";
import {
  activeAreaOwner, type AreaCard, areaCards, areaOwnerOf, type CateringMeal, type DayView, dayView, type HomeMode, homeModeParam, homeStages, homeWhen, mineFirst, myAreas, newSince, type NewSince, ownerLabel,
  newSinceText, nextItems, type NextNote, nextNote, paymentsCard, type Stage, taskArea, waitingItems, shownDay,
} from "./dashboard";
import { Shown, useCopy } from "./rota/parts";
import { homeLine, homeTasks, NOT_HERE, NOT_LOADED, type Task, TASK_STATE_LABEL, type TaskState, waitingText } from "./tasks";

/** A read of the home: under way, its answer, or failed. */
type Read<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "failed" };

const TONE: Record<TaskState, "ok" | "warn" | "plain"> = { done: "ok", open: "warn", empty: "plain", unknown: "plain" };

/** A card of the home: the brand's white card. */
const CARD = "min-w-0 rounded-xl bg-card p-4 shadow-sm sm:p-5";
/** A navy card (the payments waiting, the caterer): white text, the gold focus ring (index.css «on-navy»). */
const NAVY = "on-navy min-w-0 rounded-xl bg-navy-900 p-4 text-white shadow-md sm:p-5";
/** A line that is a link: a 44px target, the brand's navy. */
const LINE = "inline-flex min-h-11 min-w-11 items-center font-semibold break-words text-navy underline-offset-4 hover:underline";

const tbd = (n: number | null) => (n == null ? "TBD" : String(n));

/**
 * One read on opening (and again when `again` is called), its answer kept only while the component is the same edition's.
 * Asked again, the last outcome stays on screen (`asking` meanwhile) until the new answer comes — the home is never
 * swapped for «טוען…» under the focused «לנסות שוב».
 */
function useRead<T>(read: (() => Promise<T>) | null): { state: Read<T>; asking: boolean; again: () => void } {
  const [state, setState] = useState<Read<T>>({ kind: "loading" });
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(0);
  const lastRead = useRef(read);
  useEffect(() => {
    if (lastRead.current !== read) {
      lastRead.current = read;
      setState({ kind: "loading" });
    }
    if (!read) return;
    let live = true;
    setAsking(true);
    read().then(
      (data) => {
        if (!live) return;
        setState({ kind: "ok", data });
        setAsking(false);
      },
      () => {
        if (!live) return;
        setState({ kind: "failed" });
        setAsking(false);
      },
    );
    return () => {
      live = false;
    };
  }, [read, asked]);
  const again = useCallback(() => setAsked((n) => n + 1), []);
  return { state, asking, again };
}

/** Now, again every minute — who is on campus and today's day follow the clock while the home stays open. */
function useNow(): string {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date().toISOString()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/**
 * v26 «חדש מאז הביקור הקודם»: my last visit, read once on opening (null: the first), then this visit recorded — the
 * numbers are counted from the one read, so a reload of the Week never wipes them while the home is open. A failed read
 * or write says nothing (the line is not shown).
 */
function useLastVisit(port: DataPort, editionId: number): string | null {
  const [since, setSince] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSince(null);
    void (async () => {
      try {
        const last = await port.logisticsHome.lastVisit(editionId);
        if (live) setSince(last);
      } catch {
        return;
      }
      try {
        await port.logisticsHome.markVisit(editionId);
      } catch {
        // not recorded: the next visit compares with the one before
      }
    })();
    return () => {
      live = false;
    };
  }, [port, editionId]);
  return since;
}

export function LogisticsHome({ port, week, actor, notify, reload = async () => {} }: { port: DataPort; week: Week; actor: Actor; notify: Notify; reload?: () => Promise<void> }) {
  const editionId = week.edition.id;
  const since = useLastVisit(port, editionId);
  const sees = maySeeTransports(actor, week.edition);
  const rota = useRota(port, editionId);
  const readKk = useCallback(() => port.kk.load(editionId), [port, editionId]);
  const kk = useRead<KkData>(readKk);
  const [rotaAsking, setRotaAsking] = useState(false);
  const [params, setParams] = useSearchParams();
  const now = useNow();
  const root = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue();
  // a read asked again ends: once all have answered, a focus that fell to the page (the alert and its button left with
  // the failure) goes to the home; a read that failed again keeps the same button, focused
  const retrying = rotaAsking || (kk.asking && kk.state.kind === "failed");
  const wasRetrying = useRef(false);
  useEffect(() => {
    if (wasRetrying.current && !retrying) rescue(() => root.current);
    wasRetrying.current = retrying;
  }, [retrying, rescue]);

  const rotaSettled = rota.data != null || rota.failed != null;
  if (!rotaSettled || kk.state.kind === "loading") return <p className="mt-6 text-center text-ink-soft">טוען…</p>;

  const kkData = kk.state.kind === "ok" ? kk.state.data : null;
  const tasks = homeTasks({ week, rota: rota.data, kk: kkData, seesTransports: sees }, now);
  const when = homeWhen(week.edition.start_date, now);
  const mode: HomeMode = homeModeParam(params.get("mode")) ?? when.auto;
  const failed = rota.data == null || kk.state.kind === "failed";
  const retry = () => {
    if (rota.data == null) {
      setRotaAsking(true);
      void rota.reload().finally(() => setRotaAsking(false));
    }
    if (kk.state.kind === "failed") kk.again();
  };
  const setParam = (key: string, value: string | null) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (value == null) next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true },
    );

  return (
    <div ref={root} tabIndex={-1} role="group" aria-label="הבית של הלוגיסטיקה" data-logistics-home data-mode={mode} className="space-y-4 outline-none">
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm">
          <p className="min-w-0 flex-1">לא הצלחנו לטעון חלק מהנתונים.</p>
          <Button busy={retrying} busyLabel="טוען…" onClick={retry}>
            לנסות שוב
          </Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-1 basis-56 font-semibold text-ink-soft">
          שבוע וולוז'ין · <span data-week-line className="text-ink">{homeLine(week, now)}</span>
        </p>
        {/* the other mode stays one press away (the mode the date gives is the default: no `?mode=` then) */}
        <ModeSwitch mode={mode} onChange={(m) => setParam("mode", m === when.auto ? null : m)} />
      </div>
      <NewSinceLine n={newSince(week, since)} />
      {mode === "before" ? (
        <BeforeWeek port={port} week={week} actor={actor} tasks={tasks} phase={when.phase} notify={notify} reload={reload} />
      ) : (
        <TheWeek
          view={dayView({ week, rota: rota.data, seesTransports: sees }, shownDay(params.get("day"), when.today), now)}
          today={when.today}
          rotaFailed={rota.data == null}
          notify={notify}
          onDay={(d) => setParam("day", d === when.today ? null : String(d))}
        />
      )}
    </div>
  );
}

/** «לפני השבוע» · «השבוע עצמו»: two pressed-or-not buttons (the mockup's switch). */
function ModeSwitch({ mode, onChange }: { mode: HomeMode; onChange: (m: HomeMode) => void }) {
  const modes: [HomeMode, string][] = [
    ["before", "לפני השבוע"],
    ["week", "השבוע עצמו"],
  ];
  return (
    <div role="group" aria-label="מצב הבית" data-home-mode-switch className="flex gap-1 rounded-full bg-sand-soft p-1">
      {modes.map(([m, label]) => (
        <button
          key={m}
          type="button"
          aria-pressed={mode === m}
          onClick={() => onChange(m)}
          className={`inline-flex min-h-11 items-center rounded-full px-4 font-bold transition-colors duration-150 ${mode === m ? "bg-navy text-white" : "text-navy hover:bg-accent-soft"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A progress bar (decoration: its numbers are said in words beside it) — sage when done, navy while open, a bare track with nothing counted. */
function Meter({ pct }: { pct: number | null }) {
  return (
    <span aria-hidden className="block h-1.5 overflow-hidden rounded-full bg-sand-soft">
      {pct != null && <span className={`block h-full ${pct >= 100 ? "bg-sage" : "bg-navy"}`} style={{ width: `${pct}%` }} />}
    </span>
  );
}

// ------------------------------------------------------------------ before the week

function BeforeWeek({ port, week, actor, tasks, phase, notify, reload }: {
  port: DataPort; week: Week; actor: Actor; tasks: Task[]; phase: ReturnType<typeof homeWhen>["phase"]; notify: Notify; reload: () => Promise<void>;
}) {
  const stages = homeStages(tasks, phase);
  // v26 «שלי»: my areas' items first in «הדבר הבא», my areas' cards first
  const mine = myAreas(week, actor.memberId);
  const next = mineFirst(nextItems(stages, Number.MAX_SAFE_INTEGER), taskArea, mine).slice(0, 5);
  const pay = paymentsCard(week, actor);
  const open = tasks.filter((t) => t.state === "open").length;
  return (
    <div className="space-y-4" data-home-before>
      <Timeline stages={stages} />
      <div className="grid items-start gap-4 lg:grid-cols-3">
        <div className={pay ? "lg:col-span-2" : "lg:col-span-3"}>
          <NextItems items={next} note={nextNote(stages)} waiting={waitingItems(stages)} />
        </div>
        {pay && <PaymentsCard n={pay.n} to={pay.to} />}
      </div>
      <AreaCards cards={mineFirst(areaCards(tasks), (c) => c.key, mine)} week={week} mine={mine} />
      <Fold title="כל המשימות, לפי שלב" hint={open === 0 ? "אין משימות לטיפול" : open === 1 ? "משימה אחת לטיפול" : `${open} משימות לטיפול`} className={`${CARD} py-1 sm:py-1`}>
        <AllTasks stages={stages} />
      </Fold>
      <AreaOwners port={port} week={week} actor={actor} notify={notify} reload={reload} />
    </div>
  );
}

/** «איפה אנחנו»: the eight stages across the page — two a row on a phone, four on a tablet, all eight from a laptop up. */
export function Timeline({ stages }: { stages: readonly Stage[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-home-stages className={`${CARD} space-y-3 shadow-md`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          איפה אנחנו
        </h3>
        <p className="text-sm text-ink-soft">כל שלב מחושב מהמשימות שלו. לחיצה פותחת את הדף.</p>
      </div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {stages.map((s) => (
          <li
            key={s.key}
            data-stage={s.key}
            data-state={s.state}
            data-pct={s.pct ?? ""}
            aria-current={s.today ? "step" : undefined}
            className={`min-w-0 rounded-lg ${s.today ? "border-2 border-navy bg-paper-light" : "border border-line bg-card"}`}
          >
            <Link to={s.to} data-home-link className="flex h-full min-h-11 flex-col gap-1.5 p-2.5 text-ink hover:bg-accent-soft/60">
              <span className="text-xs font-bold text-ink-soft">
                {s.n}
                {s.today && <span data-today> · כאן היום</span>}
              </span>
              <span className="leading-tight font-bold break-words text-navy">{s.name}</span>
              <Meter pct={s.pct} />
              <span data-stage-line className="text-sm break-words text-ink-soft">
                {s.line}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * «הדבר הבא» — «התור שלנו»: the first open tasks that are logistics' own, in the stages' order — each its page's link.
 * None: what is left out of it (a payment request waiting) named and linked — never «nothing is open» while one is (the
 * review, L2). Below it «מחכה לאחרים» (`waiting`): the open tasks that wait for someone else, each saying for whom.
 */
export function NextItems({ items, note, waiting = [] }: { items: readonly Task[]; note: NextNote; waiting?: readonly Task[] }) {
  const id = useId();
  const waitId = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} space-y-3`} data-home-next>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          הדבר הבא
        </h3>
        <p className="text-sm text-ink-soft">התור שלנו</p>
      </div>
      {items.length === 0 ? (
          <div data-next-none className="space-y-1">
            <p className="text-sm text-ink-soft">{note.text}</p>
            {note.leftOut.length > 0 && (
              <ul>
                {note.leftOut.map((t) => (
                  <li key={t.key} data-next-left={t.key}>
                    <Link to={t.to} data-home-link className={`${LINE} text-[15px]`}>
                      {t.title}: {t.line}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <ul className="space-y-2">
            {items.map((t) => (
              <li key={t.key} data-next={t.key}>
                <Link to={t.to} data-home-link className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-line bg-paper-light px-3.5 py-2 hover:border-navy/50">
                  <span className="min-w-0 flex-1 basis-40 font-bold break-words text-navy">{t.title}</span>
                  <span className="min-w-0 text-sm break-words text-ink-soft">{t.line}</span>
                  <span className="text-sm font-bold text-navy">
                    {pageLabel(t.page)}<span aria-hidden className="ms-1">‹</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      {waiting.length > 0 && (
        <div data-home-waiting className="space-y-2 border-t border-line/70 pt-3">
          <h4 id={waitId} className="font-bold text-ink">
            מחכה לאחרים
          </h4>
          <ul aria-labelledby={waitId} className="space-y-2">
            {waiting.map((t) => (
              <li key={t.key} data-waiting={t.key}>
                <Link to={t.to} data-home-link className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-dashed border-line bg-card px-3.5 py-2 hover:border-navy/50">
                  <span className="min-w-0 flex-1 basis-40 font-bold break-words text-navy">{t.title}</span>
                  <span className="min-w-0 text-sm break-words text-ink-soft">{t.line}</span>
                  <span data-waiting-on className="text-sm font-bold text-ink">
                    {waitingText(t)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** «ממתין לאישור שלך»: a navy card — only for whom decides the payments, only while some wait. */
export function PaymentsCard({ n, to }: { n: number; to: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-payments-card className={NAVY}>
      <h3 id={id} className="text-lg font-bold text-sky-soft">
        ממתין לאישור שלך
      </h3>
      <Link to={to} data-home-link className="mt-2 flex min-h-11 flex-wrap items-baseline gap-x-3 gap-y-1 text-white">
        <span data-payments-count className="font-display text-5xl leading-none font-extrabold text-gold">
          {n}
        </span>
        <span className="text-lg">{n === 1 ? "תשלום לאישור" : "תשלומים לאישור"}</span>
        <span className="basis-full text-sm font-bold underline underline-offset-4">
          לבקשות<span aria-hidden className="ms-1">‹</span>
        </span>
      </Link>
    </section>
  );
}

/** The five areas' cards: one under the other on a phone, two on a tablet, all five side by side on a wide screen. */
export function AreaCards({ cards, week, mine = new Set() }: { cards: readonly AreaCard[]; week?: Week; mine?: ReadonlySet<LogisticsArea> }) {
  const id = useId();
  const nameOf = (mid: number | null) => (mid == null || !week ? null : (week.team.find((t) => t.id === mid)?.display_name ?? "חבר/ת צוות"));
  return (
    <section aria-labelledby={id} data-home-areas className="space-y-3">
      <h3 id={id} className="font-display text-xl font-bold text-navy">
        הנושאים
      </h3>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((c) => (
          <AreaCardView key={c.key} card={c} owner={week ? nameOf(activeAreaOwner(week, c.key)) : null} mine={mine.has(c.key)} />
        ))}
      </div>
    </section>
  );
}

function AreaCardView({ card: c, owner = null, mine = false }: { card: AreaCard; owner?: string | null; mine?: boolean }) {
  const id = useId();
  return (
    <article aria-labelledby={id} data-home-area={c.key} data-state={c.state} data-mine={mine || undefined} className={`${CARD} flex flex-col gap-2 ${mine ? "ring-2 ring-navy/40" : ""}`}>
      <h4 id={id} className="flex flex-wrap items-center gap-2 font-display text-lg font-bold text-navy">
        {c.title}
        {mine && <Chip tone="info">שלי</Chip>}
      </h4>
      {/* v26: who answers for it */}
      <p data-area-owner className="text-sm text-ink-soft">
        {owner ? `אחראי/ת: ${owner}` : "עוד אין אחראי/ת"}
      </p>
      <Link to={c.big.to} data-home-link data-big={c.big.key} className="flex min-h-11 flex-wrap items-baseline gap-x-2 text-ink">
        <span data-big-value className="font-display text-4xl leading-none font-extrabold text-navy">
          {c.big.value}
        </span>
        <span data-big-label className="min-w-0 break-words">
          {c.big.label}
        </span>
      </Link>
      {/* the area's progress — its bar and its words — a link too (the review, L4): to the area's first page */}
      <Link to={areaPath(c.key)} data-home-link data-area-progress={c.key} className="flex min-h-11 flex-col justify-center gap-1.5 text-ink-soft hover:text-navy">
        <Meter pct={c.pct} />
        <span data-area-line className="text-sm">
          {c.line}
        </span>
      </Link>
      {c.lines.length > 0 && (
        <ul>
          {c.lines.map((l) => (
            <li key={l.key}>
              <Link to={l.to} data-home-link data-card-line={l.key} className="inline-block min-h-11 min-w-11 py-2.5 text-[15px] leading-snug break-words text-navy underline-offset-4 hover:underline">
                {l.label && <strong>{l.label}: </strong>}
                {l.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

/** Every task, by its stage: its name the link to its page, its state and its line (the old home's list, folded). */
export function AllTasks({ stages }: { stages: readonly Stage[] }) {
  return (
    <div className="space-y-3 pb-2">
      {stages.map((s) => (
        <section key={s.key} aria-label={s.name} data-fold-stage={s.key}>
          <h4 className="text-sm font-bold text-ink-soft">
            {s.n}. {s.name}
          </h4>
          <ul className="divide-y divide-line/60">
            {s.tasks.map((t) => (
              <TaskRow key={t.key} task={t} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function TaskRow({ task: t }: { task: Task }) {
  const id = useId();
  return (
    <li data-task={t.key} data-state={t.state} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 py-1">
      <Link to={t.to} data-home-link aria-describedby={`${id}-state ${id}-line`} className={LINE}>
        {t.title}
      </Link>
      <span id={`${id}-state`}>
        <Chip tone={TONE[t.state]}>{TASK_STATE_LABEL[t.state]}</Chip>
      </span>
      <p id={`${id}-line`} className="min-w-0 flex-1 basis-40 text-sm break-words text-ink-soft">
        {t.line}
      </p>
    </li>
  );
}

// ------------------------------------------------------------------ the week itself

/** The week mode: the day chips, then the day's five cards. */
export function TheWeek({ view, today, rotaFailed, notify, onDay }: { view: DayView; today: Day | null; rotaFailed: boolean; notify: Notify; onDay: (d: Day) => void }) {
  const dayWord = view.today ? "היום" : `ביום ${DAY_NAMES[view.day]}`;
  return (
    <div className="space-y-4" data-home-week data-day={view.day}>
      <div role="group" aria-label="ימי השבוע" className="flex flex-wrap gap-1.5">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === view.day}
            data-day-chip={d}
            onClick={() => onDay(d)}
            className={`inline-flex min-h-11 items-center rounded-full px-4 font-bold transition-colors duration-150 ${d === view.day ? "bg-navy text-white" : "bg-sand-soft text-navy hover:bg-accent-soft"}`}
          >
            {DAY_NAMES[d]}
            {d === today && <span className="ms-1 text-sm font-normal">(היום)</span>}
          </button>
        ))}
      </div>
      <h3 data-day-title className="font-display text-xl font-bold text-navy">
        {view.today ? `היום · ${view.title}` : view.title}
      </h3>
      {today == null && (
        <p data-week-preview className="text-sm text-ink-soft">
          השבוע לא מתקיים עכשיו: כך נראה היום הזה לפי מה שידוע עכשיו. מי בקמפוס עכשיו — רק בזמן השבוע.
        </p>
      )}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Catering view={view} dayWord={dayWord} notify={notify} />
        <Transports view={view} dayWord={dayWord} />
        <Shopping view={view} dayWord={dayWord} />
        <Campus view={view} />
        <OpenToday view={view} rotaFailed={rotaFailed} />
      </div>
    </div>
  );
}

/** A white card of the week mode: the kit's Section (its title; every number in it is a link — none beside the title). */
function DayCard({ title, hook, children }: { title: string; hook: string; children: ReactNode }) {
  return (
    <div className={CARD} {...{ [`data-home-${hook}`]: "" }}>
      <Section title={title}>
        <div className="space-y-2">{children}</div>
      </Section>
    </div>
  );
}

function Catering({ view, dayWord, notify }: { view: DayView; dayWord: string; notify: Notify }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-home-catering className={NAVY}>
      <h3 id={id} className="text-lg font-bold text-sky-soft">
        קייטרינג · {dayWord}
      </h3>
      {view.catering == null ? (
        <p className="mt-2">{NOT_LOADED}</p>
      ) : view.catering.length === 0 ? (
        <Link to={logisticsPath("rota/food")} data-home-link className="mt-2 inline-flex min-h-11 items-center text-white underline underline-offset-4">
          אין ארוחה בקייטרינג ביום הזה
        </Link>
      ) : (
        <div className="mt-2 space-y-4">
          {view.catering.map((m) => (
            <CateringMealCard key={m.key} meal={m} notify={notify} />
          ))}
        </div>
      )}
    </section>
  );
}

/** A caterer's meal: who eats and by diet — the food page's numbers, a link there (where «נשלח» is marked) — and the message to copy. */
function CateringMealCard({ meal: m, notify }: { meal: CateringMeal; notify: Notify }) {
  const { shown, copy } = useCopy(notify);
  const t = m.total;
  return (
    <div data-catering-meal={m.key} className="space-y-2">
      <Link to={logisticsPath("rota/food")} data-home-link className="block min-h-11 space-y-1 text-white">
        <p className="font-bold">
          {m.title} <bdi dir="ltr" className="font-normal text-sky-soft">{fmtRange(m.start, m.end)}</bdi>
        </p>
        <p className="flex flex-wrap items-baseline gap-x-2.5">
          <span data-diners className="font-display text-5xl leading-none font-extrabold text-gold">
            {tbd(t.trainees)}
          </span>
          <span className="text-lg">סועדים</span>
        </p>
        <p className="text-[15px]">
          חניכים {tbd(m.trainees)} · צוות מכינות {tbd(m.cohortStaff)} · צוות עין פרת (הצעה) {m.einPrat}
        </p>
        <p data-diets className="text-[15px]">
          צמחוני/טבעוני {tbd(t.veg_only)} · ללא גלוטן {tbd(t.gf_only)} · גם וגם {tbd(t.both)} · רגיל {tbd(t.regular)}
        </p>
        <p data-sent={m.sentAt ? "y" : "-"} className="text-sm text-sky-soft underline underline-offset-4">
          {m.sentAt ? (
            <>
              נשלח · <bdi dir="ltr">{israelMoment(m.sentAt)}</bdi>
            </>
          ) : (
            "עוד לא סומן «נשלח»"
          )}
        </p>
      </Link>
      <Button kind="secondary" onClick={() => void copy(m.text, "ההודעה הועתקה")} aria-label={`העתקה להודעה: ${m.title}`}>
        העתקה להודעה
      </Button>
      {/* the copy that failed, to select by hand: on a light surface — the label reads on the navy card too (the review, L1) */}
      {shown != null && (
        <div data-copy-fallback className="rounded-lg bg-card p-2 text-ink">
          <Shown text={shown} label={`ההודעה: ${m.title}`} />
        </div>
      )}
    </div>
  );
}

function Transports({ view, dayWord }: { view: DayView; dayWord: string }) {
  const t = view.transports;
  return (
    <DayCard title={`הסעות ${dayWord}`} hook="transports">
      {t == null ? (
        <p className="text-sm text-ink-soft">{NOT_HERE}</p>
      ) : (
        <>
          <Link to={t.to} data-home-link data-transport-counts className={`${LINE} text-[15px]`}>
            התבקשו ועוד לא סודרו {t.requested} · סודרו {t.arranged}
          </Link>
          {t.rows.length === 0 ? (
            <p className="text-sm text-ink-soft">אין הסעות ביום הזה.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {t.rows.map((r) => (
                <li key={r.lessonId} data-day-transport={r.lessonId} data-state={r.state}>
                  <Link to={t.to} data-home-link className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-1 py-1 text-ink hover:text-navy">
                    <bdi dir="ltr" className="font-bold">
                      {fmt(r.start)}
                    </bdi>
                    <span className="min-w-0 flex-1 basis-32 break-words">{r.speaker}</span>
                    <span className="text-sm text-ink-soft">{TRANSPORT_LABEL[r.roundTrip ? "round_trip" : "one_way"]}</span>
                    <Chip tone={r.state === "arranged" ? "ok" : "warn"}>{TRANSPORT_STATE_LABEL[r.state]}</Chip>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link to={t.to} data-home-link className={`${LINE} text-sm`}>
            ללוח ההסעות של היום הזה<span aria-hidden className="ms-1">‹</span>
          </Link>
        </>
      )}
    </DayCard>
  );
}

function Shopping({ view, dayWord }: { view: DayView; dayWord: string }) {
  const r = view.runs;
  return (
    <DayCard title={`קניות ${dayWord}`} hook="shopping">
      {r == null ? (
        <p className="text-sm text-ink-soft">{NOT_LOADED}</p>
      ) : (
        <>
          {r.today.length === 0 ? (
            <Link to={logisticsPath("rota/food")} data-home-link className={`${LINE} text-[15px]`}>
              אין יציאת קניות ביום הזה
            </Link>
          ) : (
            r.today.map((run) => (
              <Link key={run.id} to={run.to} data-home-link data-day-run={run.id} className="block min-h-11 space-y-1 rounded-lg border border-line bg-paper-light px-3 py-2 text-ink hover:border-navy/50">
                <p>
                  <strong className="text-navy">יוצאת: «{run.name}»</strong> · <bdi dir="ltr">{fmt(run.time)}</bdi>
                </p>
                <p data-run-counts className="text-sm text-ink-soft">
                  {run.lines === 1 ? "פריט אחד" : `${run.lines} פריטים`} · נקנו {run.bought}
                  {run.tbd > 0 && ` · ${run.tbd} TBD`}
                </p>
                {run.covers.length > 0 && (
                  <p className="text-sm text-ink-soft">
                    {run.covers.length <= 2 ? `מכסה: ${run.covers.join(" · ")}` : `מכסה ${run.covers.length} ארוחות: ${run.covers[0]} עד ${run.covers.at(-1)}`}
                  </p>
                )}
                <span className="text-sm font-bold text-navy underline underline-offset-4">
                  לרשימה<span aria-hidden className="ms-1">‹</span>
                </span>
              </Link>
            ))
          )}
          {r.next && (
            <Link to={logisticsPath("rota/food")} data-home-link data-next-run className={`${LINE} text-sm`}>
              היציאה הבאה: «{r.next.name}» · {r.next.when}
            </Link>
          )}
        </>
      )}
    </DayCard>
  );
}

function Campus({ view }: { view: DayView }) {
  const c = view.onCampus;
  if (!view.today) {
    return (
      <DayCard title="בקמפוס עכשיו" hook="campus">
        <p className="text-sm text-ink-soft">מי בקמפוס עכשיו — ביום של היום, בזמן השבוע.</p>
        <Link to={logisticsPath("staff/shifts")} data-home-link className={`${LINE} text-[15px]`}>
          משמרות הצוות<span aria-hidden className="ms-1">‹</span>
        </Link>
      </DayCard>
    );
  }
  return (
    <DayCard title={c ? `בקמפוס עכשיו · משמרת ${c.shiftLabel}` : "בקמפוס עכשיו"} hook="campus">
      {c == null ? (
        <p className="text-sm text-ink-soft">{NOT_LOADED}</p>
      ) : (
        <>
          <Link to={logisticsPath("staff/shifts")} data-home-link data-campus-staff className="block min-h-11 py-1 text-ink hover:text-navy">
            <strong className="text-navy">צוות במשמרת:</strong>{" "}
            {c.staff.length === 0
              ? "אף אחד/ת"
              : c.staff.map((s, i) => (
                  <span key={s.id}>
                    {i > 0 && " · "}
                    {s.who} <bdi dir="ltr">{fmtRange(s.start, s.end)}</bdi>
                  </span>
                ))}
          </Link>
          <Link to={logisticsPath("rota/board")} data-home-link data-campus-duties className="block min-h-11 py-1 text-sm text-ink-soft hover:text-navy">
            {c.duties.length === 0 ? "אין שיבוצים במשמרת" : c.duties.map((d) => `${d.name}: ${d.codes.join(" ")}`).join(" · ")}
          </Link>
          <Link to={logisticsPath("rota/cohorts")} data-home-link data-campus-cohorts className="block min-h-11 py-1 text-sm text-ink-soft hover:text-navy">
            המכינות בקמפוס: {c.cohorts.length} מתוך {c.cohortsOf}
            {c.cohorts.length > 0 && ` (${c.cohorts.join(", ")})`}
          </Link>
        </>
      )}
    </DayCard>
  );
}

function OpenToday({ view, rotaFailed }: { view: DayView; rotaFailed: boolean }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-home-open className="min-w-0 rounded-xl border border-line bg-paper-light p-4 sm:p-5">
      <h3 id={id} className="mb-2 text-[15px] font-bold text-navy">
        {view.today ? "עוד פתוח להיום" : `עוד פתוח ליום ${DAY_NAMES[view.day]}`}
      </h3>
      {view.open.length === 0 ? (
        <p className="text-sm text-ink-soft">אין משימות פתוחות ליום הזה.</p>
      ) : (
        <ul className="space-y-0.5">
          {view.open.map((o, i) => (
            <li key={`${o.key}:${i}`} data-open={o.key}>
              <Link to={o.to} data-home-link className={`${LINE} text-[15px]`}>
                {o.text}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {rotaFailed && <p className="mt-1 text-sm text-ink-soft">הקייטרינג והקניות לא נטענו.</p>}
    </section>
  );
}

// ------------------------------------------------------------------ v26: what is new, and who answers for what

/** «חדש מאז הביקור הקודם: N בקשות הסעה, M תשלומים» — counts only, each a link; the first visit: nothing. */
function NewSinceLine({ n }: { n: NewSince | null }) {
  if (!n) return null;
  const t = newSinceText(n);
  return (
    <p data-home-new data-transports={n.transports} data-payments={n.payments} className="rounded-lg border border-line bg-card px-4 py-2 text-[15px]">
      {n.transports + n.payments === 0 ? (
        <span className="text-ink-soft">אין בקשות חדשות מאז הביקור הקודם.</span>
      ) : (
        <>
          <span className="font-bold text-ink">חדש מאז הביקור הקודם: </span>
          <Link to={n.transportsTo} data-home-link data-new="transports" className={LINE}>
            {t.transports}
          </Link>
          <span>, </span>
          <Link to={n.paymentsTo} data-home-link data-new="payments" className={LINE}>
            {t.payments}
          </Link>
        </>
      )}
    </p>
  );
}

/**
 * «מי אחראי/ת על מה»: an owner for each of the five areas, from the edition's logistics team — for the rota's writers
 * (app.may_write_rota: the edition's admins, its logistics roles while live) the selects, saved one by one; for everyone
 * else, read on the cards. The one thing the home writes (DECISIONS «גרסה 26»).
 */
function AreaOwners({ port, week, actor, notify, reload }: { port: DataPort; week: Week; actor: Actor; notify: Notify; reload: () => Promise<void> }) {
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  if (!mayWriteRota(actor, week)) return null;
  const team = week.team.filter((t) => mayOwnArea(t.id, week.team));
  const set = async (area: AreaOwner["area"], value: string) => {
    setBusy(area);
    try {
      await port.logisticsHome.setAreaOwner(week.edition.id, area, value === "" ? null : Number(value), week.team);
      await reload();
      notify("ok", "האחראי/ת נשמר/ה");
    } catch (e) {
      notify("error", errorMessage((e as { code?: string }).code ?? null));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Fold title="מי אחראי/ת על מה" hint={`${AREA_CARDS.filter((a) => activeAreaOwner(week, a.key) != null).length} מתוך ${AREA_CARDS.length} תחומים`} className={`${CARD} py-1 sm:py-1`}>
      <div data-area-owners className="grid gap-3 pb-3 sm:grid-cols-2 lg:grid-cols-5">
        {AREA_CARDS.map((a) => {
          // as stored: an owner who has since left the logistics team is a choice of its own, so «אין» really clears it
          const stored = areaOwnerOf(week, a.key);
          const former = stored != null && !team.some((t) => t.id === stored) ? stored : null;
          return (
            <label key={a.key} className="flex min-w-0 flex-col gap-1 text-sm">
              <span className="font-bold text-ink">{a.title}</span>
              <select
                id={`${id}-${a.key}`}
                data-area-owner-select={a.key}
                disabled={busy != null}
                value={String(stored ?? "")}
                onChange={(e) => void set(a.key as AreaOwner["area"], e.target.value)}
                className="block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-base text-ink"
              >
                <option value="">אין</option>
                {team.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.display_name}
                  </option>
                ))}
                {former != null && (
                  <option value={former} data-former>
                    {ownerLabel(week.team, former)}
                  </option>
                )}
              </select>
            </label>
          );
        })}
      </div>
      {team.length === 0 && <p className="pb-3 text-sm text-ink-soft">אין עוד בצוות של המחזור מי שבצוות הלוגיסטי.</p>}
    </Fold>
  );
}
