// «תמונת מצב» — the staff's overview («הבית לפי מרצים — שלב א»; `/overview`, the first section of the staff's header —
// the writing grid stays «השבוע» at `/`). Where the whole team stands, speaker-first: «מחכה לי» (what waits for THIS
// viewer — the vetting, the payment requests, speakers nobody handles; each only where it is theirs, none at 0), the
// funnel (how many speakers are in each stage; each number opens «מרצים ← כל הצוות» at that stage), the week by days
// (lesson slots closed, with a candidate, open, and the closed lessons' balance; a day opens «ימים»), and each handler's
// speakers in four coarse stages (a table from a tablet up, cards on a phone; a name opens their block). It edits
// nothing and reads only the loaded Week: no contact, no transport's details, no call of its own. Staff only — a
// trainee or a logistics member who opens the address is sent home. The logic is src/domain/pipeline.ts.
// v26: «המלצות שעוד לא נלקחו» (src/domain/recommend.ts — a link to «מרצים ← המלצות»), and per trainee, beside the
// stages, the recommendations suggested to them and not taken, the speakers whose «לחזור ב-» passed and those «תקוע» —
// each number a link.
import { useId, useMemo } from "react";
import { Link, Navigate } from "react-router";
import { personaOf } from "../../data/gate";
import type { Me } from "../../data/types";
import { teamBoard } from "../../domain/mine";
import { COARSE, type DayCoverage, dayCoverage, funnel, type FunnelStage, type HandlerCount, handlerCounts, STALE_DAYS, waitingForMe, type WaitingItem, weekCoverage } from "../../domain/pipeline";
import { openRecommendations } from "../../domain/recommend";
import { recommendedPath, speakerPath } from "../../domain/routes";
import { PRIORITY_LABEL } from "../../data/recommendations";
import { displayName } from "../../domain/names";
import { DAY_NAMES } from "../../domain/time";
import type { Week } from "../../domain/types";
import { buildModel } from "../../grid/model";
import { useMedia } from "../../lib/useMedia";
import { men, women } from "../myday/parts";
import { TABLE_HEAD, TABLE_ROW, TABLE_TH } from "../settings/kit";
import { EditionSelect } from "../speakers/parts";
import { type Actor, actorIn, useWeekStore } from "../weekStore";
import { CARD, LINK } from "./parts";

export function StaffOverview({ me }: { me: Me }) {
  const store = useWeekStore();
  const { week } = store;
  if (store.problem === "none") {
    return (
      <div className="mx-auto mt-8 max-w-lg rounded-xl border border-line bg-card p-5 shadow-sm">
        <h2 className="mb-2 font-display text-xl font-extrabold text-navy">עוד לא נפתח מחזור</h2>
        <p className="text-ink-soft">אפשר לפתוח מחזור ב«הגדרות ← מחזור».</p>
      </div>
    );
  }
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון את השבוע. כדאי לרענן את הדף.</p>;
  if (!week) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;
  // the overview is the staff's: anyone else goes home (a trainee's `/`; logistics' is sent on from there)
  if (personaOf(me, week.edition.id) !== "staff") return <Navigate replace to="/" />;
  return <Body week={week} actor={actorIn(me, week.edition)} />;
}

function Body({ week, actor }: { week: Week; actor: Actor }) {
  const wide = useMedia("(min-width: 768px)");
  const model = useMemo(() => buildModel(week), [week]);
  const board = useMemo(() => teamBoard(week), [week]);
  const days = useMemo(() => dayCoverage(model), [model]);
  const all = weekCoverage(days);
  // one clock for the page: «באיחור» and «תקוע» as of the load
  const now = useMemo(() => (week ? new Date().toISOString() : ""), [week]);
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-20" data-overview>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="font-display text-2xl font-extrabold text-navy">תמונת מצב</h2>
        <EditionSelect />
      </div>
      <WaitingForMe items={waitingForMe(week, board, actor)} />
      <OpenRecommendations week={week} />
      <Funnel stages={funnel(board)} />
      <Days days={days} closed={all.closed} total={all.total} />
      <Handlers
        rows={handlerCounts(board, week, now)}
        wide={wide}
        staleNote={week.edition.settings.stale_days != null ? `${week.edition.settings.stale_days} ימים בלי תזוזה` : `${STALE_DAYS} ימים בלי תזוזה (הצעה)`}
      />
    </div>
  );
}

/** «מחכה לי»: each item a link; nothing waiting — no card at all. */
export function WaitingForMe({ items }: { items: readonly WaitingItem[] }) {
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id} data-overview-waiting className="rounded-2xl border border-gold bg-gold-soft/50 p-4 shadow-sm sm:p-5">
      <h3 id={id} className="font-display text-xl font-bold text-navy">
        מחכה לי
      </h3>
      <ul>
        {items.map((i) => (
          <li key={i.key} data-waiting={i.key} data-count={i.count}>
            <Link to={i.to} className={LINK}>
              {i.label}
              <span aria-hidden className="ms-1">‹</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * v26 «המלצות שעוד לא נלקחו»: how many, the first few by name («בעדיפות» first), each to its speaker; the count to «מרצים ←
 * המלצות» with only those. None recommended at all: no card.
 */
export function OpenRecommendations({ week }: { week: Week }) {
  const id = useId();
  if (week.recommendations.length === 0) return null;
  const open = openRecommendations(week);
  const FIRST = 5;
  return (
    <section aria-labelledby={id} data-overview-recommended data-count={open.length} className={`${CARD} space-y-2`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          המלצות שעוד לא נלקחו
        </h3>
        <Link to={recommendedPath({ open: true })} data-rec-open-link className={LINK}>
          {open.length === 0 ? "כל ההמלצות נלקחו" : open.length === 1 ? "המלצה אחת" : `${open.length} המלצות`}
          <span aria-hidden className="ms-1">‹</span>
        </Link>
      </div>
      {open.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
          {open.slice(0, FIRST).map((r) => (
            <li key={r.rec.id}>
              <Link to={speakerPath(r.speaker.id)} className={LINK}>
                {displayName(r.speaker)}
              </Link>{" "}
              <span className="text-ink-soft">({PRIORITY_LABEL[r.rec.priority]})</span>
            </li>
          ))}
          {open.length > FIRST && <li className="text-ink-soft">ועוד {open.length - FIRST}</li>}
        </ul>
      )}
    </section>
  );
}

/** The funnel: every stage of the work with how many of the team's speakers are in it — the number is the link. */
export function Funnel({ stages }: { stages: readonly FunnelStage[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-overview-funnel className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          המרצים לפי שלב
        </h3>
        <p className="text-sm text-ink-soft">כל הצוות. מרצה עם כמה שיעורים סגורים נספר/ת פעם לכל שיעור. לחיצה פותחת את הרשימה.</p>
      </div>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {stages.map((s) => (
          <li key={s.group} data-funnel={s.group} data-count={s.count} className="min-w-0">
            <Link to={s.to} className="flex h-full min-h-11 items-center gap-3 rounded-lg border border-line bg-paper-light px-3 py-2 text-ink hover:border-navy/50">
              <span className="font-display text-2xl font-extrabold tabular-nums text-navy">{s.count}</span>
              <span className="min-w-0 text-sm leading-tight font-bold break-words">{s.label}</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** «השבוע לפי ימים»: a day's card is the link to «ימים». */
export function Days({ days, closed, total }: { days: readonly DayCoverage[]; closed: number; total: number }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-overview-days className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          השבוע לפי ימים
        </h3>
        <p className="text-sm text-ink-soft">
          בשבוע כולו נסגרו {closed} מתוך {total} משבצות שיעור.
        </p>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {days.map((d) => (
          <li key={d.day} data-overview-day={d.day} data-closed={d.closed} data-candidate={d.candidate} data-open={d.open} data-balance={d.closed === 0 ? "none" : d.unbalanced ? "off" : "even"} className="min-w-0">
            <Link to={d.to} className="flex h-full flex-col gap-1 rounded-lg border border-line bg-paper-light px-3 py-2.5 text-ink hover:border-navy/50">
              <span className="font-display text-lg font-extrabold text-navy">
                יום {DAY_NAMES[d.day]}
                <span aria-hidden className="ms-1 text-navy/60">‹</span>
              </span>
              <span className="font-bold tabular-nums">
                נסגרו {d.closed} מתוך {d.total}
              </span>
              <span className="text-sm tabular-nums text-ink-soft">
                {d.candidate} עם מועמד/ת · {d.open} פנויות
              </span>
              <span className={`text-sm tabular-nums ${d.unbalanced ? "font-bold text-bad" : "text-ink-soft"}`}>
                {d.closed === 0 ? "עוד אין שיעורים סגורים" : `${women(d.women)} · ${men(d.men)} · ${d.unbalanced ? "לא מאוזן" : "מאוזן"}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** «לפי חניך/ה»: a table from a tablet up, cards on a phone — the name opens the handler's block in «מרצים ← כל הצוות». */
/** v26: the three flags beside the stages — each a number that is its list's link (0: no link). */
const FLAGS: readonly { key: "suggested" | "late" | "stale"; label: string }[] = [
  { key: "suggested", label: "הוצעו ולא נלקחו" },
  { key: "late", label: "«לחזור ב-» באיחור" },
  { key: "stale", label: "תקועים" },
];

function FlagCount({ r, k }: { r: HandlerCount; k: (typeof FLAGS)[number]["key"] }) {
  const f = r[k];
  if (f.count === 0) return <span className="tabular-nums text-ink-faint">0</span>;
  return (
    <Link to={f.to} data-flag-link={k} className={`${LINK} font-bold tabular-nums`}>
      {f.count}
    </Link>
  );
}

export function Handlers({ rows, wide, staleNote = "כמה ימים בלי תזוזה, לפי הכללים" }: { rows: readonly HandlerCount[]; wide: boolean; staleNote?: string }) {
  const id = useId();
  const name = (r: HandlerCount) => (
    <Link to={r.to} data-handler-link className={`${LINK} gap-2`}>
      {/* the colour of the grid's «אחריות» lens, beside the name: never the only sign */}
      <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: r.color }} />
      {r.name}
    </Link>
  );
  return (
    <section aria-labelledby={id} data-overview-handlers className={`${CARD} space-y-3`}>
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h3 id={id} className="font-display text-xl font-bold text-navy">
          לפי חניך/ה
        </h3>
        <p className="text-sm text-ink-soft">כמה מרצים יש לכל אחד/ת בכל שלב. מי שסירבו לא נספרים. «תקוע»: {staleNote}.</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-ink-soft">עוד אין בצוות מי שמטפל/ת במרצים.</p>
      ) : wide ? (
        <div className="relative overflow-x-auto rounded-xl border border-line">
          <table aria-labelledby={id} className="w-full border-collapse text-start text-sm">
            <thead>
              <tr className={TABLE_HEAD}>
                <th scope="col" className={`${TABLE_TH} px-3 py-2`}>
                  חניך/ה
                </th>
                {COARSE.map((c) => (
                  <th key={c.key} scope="col" className={`${TABLE_TH} px-3 py-2`}>
                    {c.label}
                  </th>
                ))}
                <th scope="col" className={`${TABLE_TH} px-3 py-2`}>
                  סה״כ
                </th>
                {FLAGS.map((f) => (
                  <th key={f.key} scope="col" className={`${TABLE_TH} px-3 py-2`}>
                    {f.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} data-handler={r.id} className={TABLE_ROW}>
                  <th scope="row" className="px-3 text-start">
                    {name(r)}
                  </th>
                  {COARSE.map((c) => (
                    <td key={c.key} data-coarse={c.key} className="px-3 tabular-nums">
                      {r.counts[c.key]}
                    </td>
                  ))}
                  <td data-coarse="total" className="px-3 font-bold tabular-nums">
                    {r.total}
                  </td>
                  {FLAGS.map((f) => (
                    <td key={f.key} data-flag={f.key} data-count={r[f.key].count} className="px-3">
                      <FlagCount r={r} k={f.key} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} data-handler={r.id} className="rounded-xl border border-line bg-paper-light px-3 py-1.5">
              {name(r)}
              <dl className="grid grid-cols-2 gap-x-4 text-sm">
                {COARSE.map((c) => (
                  <div key={c.key} className="flex justify-between gap-2 py-0.5">
                    <dt className="text-ink-soft">{c.label}</dt>
                    <dd data-coarse={c.key} className="font-bold tabular-nums">
                      {r.counts[c.key]}
                    </dd>
                  </div>
                ))}
                {FLAGS.map((f) => (
                  <div key={f.key} className="flex justify-between gap-2 py-0.5">
                    <dt className="text-ink-soft">{f.label}</dt>
                    <dd data-flag={f.key} data-count={r[f.key].count}>
                      <FlagCount r={r} k={f.key} />
                    </dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
