// «המרצים שלי» — a trainee's home («הבית לפי מרצים — שלב א»; `/` for a trainee, in place of «היום שלי»). The work follows
// the speakers, not a day: «התור שלי» — every speaker of mine whose next step is mine, in working order — then «מחכה
// לאחרים», grouped by whom we wait for, and «נסגר» and «סירבו» folded. It edits nothing: each row has ONE button, to the
// speaker's page or the lesson's, at the right step. Above them, where I stand (my speakers per stage, the week's slots
// closed — both links) and the hand-overs offered to me. The logic is src/domain/pipeline.ts (pure, tested) over the
// loaded Week alone: no contact, no transport's details, no call of its own.
// v26: «הצוות ממליץ» above «התור שלי» — the staff's recommendations suggested to me that nobody took, then those suggested
// to nobody, «בעדיפות» first (src/domain/recommend.ts), each to the speaker's page where «לקחת» is; hidden when empty.
// «התור שלי» opens with «להיום» and «באיחור» («לחזור ב-»); a row nothing was done to for N days says «תקוע».
import { type ReactNode, useId, useMemo } from "react";
import { Link } from "react-router";
import type { Me } from "../../data/types";
import { handlersOf } from "../../domain/handler";
import { teamBoard } from "../../domain/mine";
import { offeredTo } from "../../domain/myDay";
import { displayName } from "../../domain/names";
import { COARSE, coarseCounts, dayCoverage, followUpText, PAY_ASK_NOTE, type PipeRow, staleText, TARGET_LABEL, traineeHome, weekCoverage } from "../../domain/pipeline";
import { type RecRow, recommendedFor } from "../../domain/recommend";
import { PRIORITY_LABEL } from "../../data/recommendations";
import { Chip } from "../../grid/bits";
import { speakerPath, speakersPath, teamPath } from "../../domain/routes";
import { TRANSPORT_WAIT } from "../../domain/stages";
import { DAY_NAMES, fmtRange } from "../../domain/time";
import type { Approach, Week } from "../../domain/types";
import { GenderDot } from "../../grid/bits";
import { buildModel } from "../../grid/model";
import { OffersLine, PillLink } from "../myday/parts";
import { Fold } from "../settings/kit";
import { EditionSelect } from "../speakers/parts";
import { actorIn, useWeekStore } from "../weekStore";
import { GroupSlots } from "./GroupSlots";
import { CARD, LINK, StageStrip } from "./parts";

export const TAKE_SPEAKER = "לקחת מרצה";

export function TraineeHome({ me }: { me: Me }) {
  const store = useWeekStore();
  const { week } = store;

  // a home: the week screen's own notice (a trainee is never the one who opens an edition)
  if (store.problem === "none") {
    return (
      <div className="mx-auto mt-8 max-w-lg rounded-xl border border-line bg-card p-5 shadow-sm">
        <h2 className="mb-2 font-display text-xl font-extrabold text-navy">עוד לא נפתח מחזור</h2>
        <p className="text-ink-soft">המדריך/ה עוד לא פתח/ה את המחזור של השנה.</p>
      </div>
    );
  }
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון את השבוע. כדאי לרענן את הדף.</p>;
  if (!week) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;
  return <Body week={week} memberId={actorIn(me, week.edition).memberId} />;
}

function Body({ week, memberId }: { week: Week; memberId: number }) {
  const model = useMemo(() => buildModel(week), [week]);
  // one clock for the page: «להיום» and «תקוע» as of the load
  const now = useMemo(() => (week ? new Date().toISOString() : ""), [week]);
  const home = useMemo(() => traineeHome(week, teamBoard(week).owners.find((o) => o.id === memberId)?.rows ?? [], now), [week, memberId, now]);
  const recs = useMemo(() => recommendedFor(week, memberId), [week, memberId]);
  const recommends = <Recommends rows={recs} me={memberId} />;
  const slots = <GroupSlots week={week} memberId={memberId} />;
  const partnerOf: PartnerOf = (a) => {
    const id = handlersOf(a).find((m) => m !== memberId);
    return id == null ? null : (model.memberName.get(id) ?? "חבר/ת צוות");
  };
  const coverage = useMemo(() => weekCoverage(dayCoverage(model)), [model]);
  const offers = <OffersLine model={model} offers={offeredTo(week, memberId)} />;
  const title = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="font-display text-2xl font-extrabold text-navy">המרצים שלי</h2>
      <EditionSelect />
    </div>
  );

  if (home.rows.length === 0) {
    return (
      <div className="mx-auto max-w-5xl space-y-4" data-trainee-home>
        {title}
        {offers}
        {slots}
        {recommends}
        <section data-home-empty className={`${CARD} sm:p-8`}>
          <p className="text-lg text-ink">עוד אין מרצים בטיפולך — בוחרים מרצה מהמאגר, ומתחילים בשיחה.</p>
          <div className="mt-4">
            <PillLink to={speakersPath()} kind="primary">
              {TAKE_SPEAKER}
            </PillLink>
          </div>
        </section>
      </div>
    );
  }

  const counts = coarseCounts(home.rows);
  const mine = home.queue.reduce((n, q) => n + q.rows.length, 0) + home.due.reduce((n, d) => n + d.rows.length, 0);
  const waiting = home.waiting.reduce((n, w) => n + w.rows.length, 0);
  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-20" data-trainee-home>
      {title}

      <section aria-label="איפה אני" data-home-status className={`${CARD} space-y-1`}>
        <p className="flex flex-wrap items-center gap-x-1 gap-y-0.5">
          <span className="pe-1 font-bold text-ink">המרצים שלי לפי שלב:</span>
          {COARSE.map((c, i) => (
            <span key={c.key} className="inline-flex items-center">
              {i > 0 && <span aria-hidden className="px-1 text-ink-faint">·</span>}
              <Link to={teamPath({ stage: c.key, handler: memberId })} data-status-stage={c.key} className={LINK}>
                {c.label} <span className="ps-1 tabular-nums">{counts[c.key]}</span>
              </Link>
            </span>
          ))}
        </p>
        <p>
          <Link to="/week" data-status-week className={LINK}>
            בשבוע כולו נסגרו {coverage.closed} מתוך {coverage.total} משבצות שיעור
          </Link>
        </p>
      </section>

      {offers}

      {slots}

      {recommends}

      <Part id="home-queue" hook="queue" title="התור שלי" count={mine} none="אין כרגע צעד שמחכה לך.">
        {home.due.map((d) => (
          // v26 «לחזור ב-»: today's, then the late — each row says its own step
          <Group key={d.key} hook={d.key} title={d.label} rows={d.rows} kind="primary" reason partnerOf={partnerOf} now={now} />
        ))}
        {home.queue.map((q) => (
          <Group key={q.step} hook={q.step} title={q.label} note={q.step === "pay_ask" ? PAY_ASK_NOTE : undefined} rows={q.rows} kind="primary" partnerOf={partnerOf} now={now} />
        ))}
      </Part>

      <Part id="home-waiting" hook="waiting" title="מחכה לאחרים" count={waiting} none="אין כרגע מרצה שמחכה למישהו אחר.">
        {home.waiting.map((w) => (
          <Group key={w.on} hook={w.on} title={w.label} rows={w.rows} kind="secondary" reason partnerOf={partnerOf} now={now} />
        ))}
      </Part>

      {home.closed.length > 0 && (
        <div data-home-part="closed" className={`${CARD} py-1 sm:py-1`}>
          <Fold title="נסגר" hint={home.closed.length}>
            <Rows rows={home.closed} kind="quiet" partnerOf={partnerOf} />
          </Fold>
        </div>
      )}
      {home.declined.length > 0 && (
        <div data-home-part="declined" className={`${CARD} py-1 sm:py-1`}>
          <Fold title="סירבו" hint={home.declined.length}>
            <Rows rows={home.declined} kind="quiet" partnerOf={partnerOf} />
          </Fold>
        </div>
      )}

      <p>
        <PillLink to={speakersPath()} kind="secondary">
          {TAKE_SPEAKER}
        </PillLink>
      </p>
    </div>
  );
}

/** One of the home's two open parts: its heading and count, its groups — or, with none, one line. */
function Part({ id, hook, title, count, none, children }: { id: string; hook: string; title: string; count: number; none: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} data-home-part={hook} className="space-y-3">
      <h3 id={id} className="font-display text-xl font-bold text-navy">
        {title} <span className="text-base font-normal tabular-nums text-ink-soft">{count}</span>
      </h3>
      {count === 0 ? <p className="text-ink-soft">{none}</p> : children}
    </section>
  );
}

type Kind = "primary" | "secondary" | "quiet";
/** v29: the name of who handles the speaker with me, if anyone. */
type PartnerOf = (a: Approach) => string | null;

/** A step of the queue, or whom we wait for: its words, its rows. */
function Group({ hook, title, note, rows, kind, partnerOf, reason = false, now }: { hook: string; title: string; note?: string; rows: PipeRow[]; kind: Kind; partnerOf: PartnerOf; reason?: boolean; now?: string }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-home-group={hook} className="space-y-1.5">
      <h4 id={id} className="font-bold text-ink">
        {title} <span className="font-normal tabular-nums text-ink-soft">{rows.length}</span>
      </h4>
      {note && <p className="text-sm text-ink-soft">{note}</p>}
      <Rows rows={rows} kind={kind} partnerOf={partnerOf} reason={reason} now={now} />
    </section>
  );
}

function Rows({ rows, kind, partnerOf, reason = false, now }: { rows: PipeRow[]; kind: Kind; partnerOf: PartnerOf; reason?: boolean; now?: string }) {
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <Row key={r.key} row={r} kind={kind} partner={partnerOf(r.approach)} reason={reason} now={now} />
      ))}
    </ul>
  );
}

/**
 * One speaker (one closed lesson of theirs): the name — a link to their page —, what the row waits for (`reason`: a
 * waiting row's; a queue row's step is its group's heading), a closed lesson's day and time, the stage strip, and the
 * one button.
 */
function Row({ row: r, kind, partner, reason, now }: { row: PipeRow; kind: Kind; partner: string | null; reason: boolean; now?: string }) {
  const s = r.speaker;
  // what the row waits for (a waiting row's), what its own state adds to the step (the reader's verdict, when it is
  // printed), and a transport logistics have not arranged yet; v26: «לחזור ב-» when one is set
  const follow = r.followUp && now ? followUpText(r.approach, now) : null;
  const notes = [partner && `יחד עם ${partner}`, reason ? r.reason : null, r.detail, r.transportWait ? TRANSPORT_WAIT : null, follow].filter(Boolean);
  return (
    <li
      data-pipe-row={s.id}
      data-lesson={r.lesson?.id}
      data-side={r.side}
      data-follow-up={r.followUp ?? undefined}
      data-stale={r.stale ?? undefined}
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-line bg-card px-4 py-3 shadow-sm"
    >
      <div className="min-w-0 flex-1 basis-56 space-y-1">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <GenderDot gender={s.gender} />
          <Link to={speakerPath(s.id)} data-row-name className="inline-flex min-h-11 items-center font-bold text-navy underline decoration-navy/30 underline-offset-4 hover:decoration-navy">
            {displayName(s)}
          </Link>
          {r.lesson && (
            <span data-row-when className="text-sm text-ink-soft">
              יום {DAY_NAMES[r.lesson.day]}{" "}
              <bdi dir="ltr" className="tabular-nums">
                {fmtRange(r.lesson.start_min, r.lesson.end_min)}
              </bdi>
            </span>
          )}
          {r.stale != null && (
            <span data-row-stale>
              <Chip tone="warn">{staleText(r.stale)}</Chip>
            </span>
          )}
        </p>
        {notes.length > 0 && (
          <p data-row-note className="min-w-0 text-sm break-words text-ink-soft">
            {notes.join(" · ")}
          </p>
        )}
        <StageStrip items={r.strip} />
      </div>
      <PillLink to={r.to} kind={kind}>
        {TARGET_LABEL[r.target]}
      </PillLink>
    </li>
  );
}

/**
 * v26 «הצוות ממליץ»: the staff's recommendations for me — suggested to me first, then to nobody («בעדיפות» first) — each
 * its priority, the note, and one button to the speaker's page, where «לקחת» is. Hidden when there are none.
 */
function Recommends({ rows, me }: { rows: readonly RecRow[]; me: number }) {
  const id = useId();
  if (rows.length === 0) return null;
  return (
    <section aria-labelledby={id} data-home-part="recommended" className="space-y-2">
      <h3 id={id} className="font-display text-xl font-bold text-navy">
        הצוות ממליץ <span className="text-base font-normal tabular-nums text-ink-soft">{rows.length}</span>
      </h3>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li
            key={r.rec.id}
            data-rec-row={r.speaker.id}
            data-suggested={r.to === me ? "me" : "none"}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-gold bg-gold-soft/40 px-4 py-3 shadow-sm"
          >
            <div className="min-w-0 flex-1 basis-56 space-y-1">
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <GenderDot gender={r.speaker.gender} />
                <Link to={speakerPath(r.speaker.id)} className="inline-flex min-h-11 items-center font-bold text-navy underline decoration-navy/30 underline-offset-4 hover:decoration-navy">
                  {displayName(r.speaker)}
                </Link>
                <Chip tone={r.rec.priority === "high" ? "warn" : "info"}>{PRIORITY_LABEL[r.rec.priority]}</Chip>
                {r.to === me && <Chip tone="ok">מוצע לך</Chip>}
              </p>
              {r.rec.note && <p className="min-w-0 text-sm break-words text-ink-soft">{r.rec.note}</p>}
            </div>
            <PillLink to={speakerPath(r.speaker.id)} kind="secondary">
              לדף המרצה
            </PillLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
