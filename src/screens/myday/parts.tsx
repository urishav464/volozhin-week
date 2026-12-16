// The pieces of a day's page («ימים», the staff's — the reset, phase 3) and of the homes: a day's header, a slot's row
// with its one next step, the speakers who can come, the hand-overs offered to me, and the pill a step's link is drawn
// as. The logic is src/domain/myDay.ts (pure, tested); the steps link to the pages that do the work
// (src/domain/routes.ts). «הבית לפי מרצים»: no pair, no «חריג», no «חדש» — a day has no owners on screen.
import type { ReactNode } from "react";
import { Link } from "react-router";
import { MINE_GROUPS } from "../../domain/mine";
import type { MyDay, SlotCard } from "../../domain/myDay";
import { byGender, displayName } from "../../domain/names";
import { speakerPath, speakersPath } from "../../domain/routes";
import { nextLessonStep, readerFilesOf, TRANSPORT_WAIT, transportState } from "../../domain/stages";
import { DAY_NAMES, dateOf, fmtRange, hebrewDate, shortDate } from "../../domain/time";
import type { Approach, Lesson } from "../../domain/types";
import { needText } from "../../grid/DayHeader";
import { GenderDot, ReconfirmDot, StageDots, TopicChip, topicsOf } from "../../grid/bits";
import type { GridModel } from "../../grid/model";
import { statusLabel } from "../../lib/labels";
import { DEFAULT_GENDER_TOLERANCE, unbalanced } from "../../rules/balance";

/** A link drawn as Ein Prat's pill (kit.tsx Button's look): the slot's one next step goes to another page. */
const PILL = "inline-flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-full px-4 font-bold transition duration-150 ease-out";
const PILL_KIND = {
  primary: `${PILL} bg-navy text-white hover:bg-navy-800`,
  secondary: `${PILL} border border-navy bg-card text-navy hover:bg-accent-soft`,
  quiet: `${PILL} text-navy hover:bg-accent-soft`,
};
export function PillLink({ to, kind = "secondary", children, label }: { to: string; kind?: keyof typeof PILL_KIND; children: ReactNode; label?: string }) {
  return (
    <Link to={to} aria-label={label} className={PILL_KIND[kind]}>
      {children}
    </Link>
  );
}

/** A closed lesson's next step, in the speakers' groups' words (src/domain/mine.ts). */
const stepWords = (l: Lesson, week: GridModel["week"]): string | null => {
  const next = nextLessonStep(l, readerFilesOf(week, l.id));
  return next ? (MINE_GROUPS.find((g) => g.group === next)?.label ?? null) : null;
};

const n = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
/** «מרצה אחת» · «3 מרצות», «מרצה אחד» · «4 מרצים» (a co-speaker counts a half: «1.5 מרצות»). */
export const women = (x: number) => (x === 1 ? "מרצה אחת" : `${n(x)} מרצות`);
export const men = (x: number) => (x === 1 ? "מרצה אחד" : `${n(x)} מרצים`);

/** The day: its name and date, and its closed lessons' balance (the grid header's one line, DayHeader.tsx); `weekTo` the whole week. */
export function DayHead({ model, d, weekTo }: { model: GridModel; d: MyDay; weekTo: string }) {
  const date = dateOf(model.week.edition.start_date, d.day);
  const b = model.days[d.day].balance;
  const off = unbalanced(b.closed, model.week.edition.settings.gender_tolerance ?? DEFAULT_GENDER_TOLERANCE);
  const tone = off || b.unreachable ? "bg-bad/10 text-bad" : b.need === "f" ? "bg-need-f text-pink-900" : b.need === "m" ? "bg-need-m text-sky-900" : "bg-ok/10 text-ok";
  return (
    <header className="rounded-2xl border border-line bg-card px-4 py-4 shadow-sm sm:px-6">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <p className="font-display text-xl font-extrabold text-navy">יום {DAY_NAMES[d.day]}</p>
        <p className="text-ink-soft">{date ? `${shortDate(date)} · ${hebrewDate(date)}` : "תאריך TBD"}</p>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
        <span data-day-balance={off ? "off" : (b.need ?? "even")} className={`inline-flex flex-wrap items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${tone}`}>
          <span>
            {women(b.closed.f)} · {men(b.closed.m)}
          </span>
          <span aria-hidden>·</span>
          <span>
            {off ? "לא מאוזן · " : ""}
            {needText(b.need, b.deficit)}
          </span>
        </span>
        <span className="text-ink-soft">בשיעורים שנסגרו</span>
        <Link to={weekTo} className="ms-auto inline-flex min-h-11 items-center font-bold text-navy underline-offset-4 hover:underline">
          לכל השבוע
        </Link>
      </div>
    </header>
  );
}

/** One slot: its time, what is there — a lesson's handler named when it is not me — and its one next step. */
export function SlotRow({ model, card: c, viewer, nameOf }: { model: GridModel; card: SlotCard; viewer: number; nameOf: (id: number) => string }) {
  const { week } = model;
  const lesson = c.lessonId != null ? week.lessons.find((l) => l.id === c.lessonId) : undefined;
  const lead = c.leadId != null ? model.speakerById.get(c.leadId) : undefined;
  const closedHandler = c.state === "closed" ? (c.handlers[0] ?? null) : null;

  let body: ReactNode;
  if (c.state === "closed" && lesson) {
    body = (
      <>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <GenderDot gender={lead?.gender ?? null} />
          <span className="font-bold text-ink">{lead ? displayName(lead) : "שיעור"}</span>
          <StageDots lesson={lesson} week={week} />
          {lesson.needs_reconfirm && <ReconfirmDot />}
        </span>
        <span className="block truncate text-sm text-ink-soft">{lesson.title ?? "כותרת: TBD"}</span>
        {closedHandler !== viewer && (
          <span data-slot-handler className="block text-sm text-ink-faint">
            {closedHandler != null ? `בטיפול ${nameOf(closedHandler)}` : "בלי אחראי/ת"}
          </span>
        )}
      </>
    );
  } else if (c.candidates.length > 0) {
    body = (
      <>
        <ul className="space-y-0.5" aria-label="מועמדים">
          {c.candidates.map((x) => {
            const s = model.speakerById.get(x.speakerId);
            return (
              <li key={x.pitchId} className="flex flex-wrap items-center gap-x-2 text-sm">
                <GenderDot gender={s?.gender ?? null} />
                <span className="font-bold text-ink">{s ? displayName(s) : "מרצה"}</span>
                <span className="text-ink-soft">{statusLabel(x.status, s?.gender ?? null)}</span>
                {x.handler !== viewer && <span className="text-ink-faint">· {x.handler != null ? `בטיפול ${nameOf(x.handler)}` : "בלי אחראי/ת"}</span>}
              </li>
            );
          })}
        </ul>
      </>
    );
  } else {
    body = (
      <span className="text-ink-soft">
        פנוי
        {c.label && <span className="text-ink-faint"> · {c.label}</span>}
      </span>
    );
  }

  let action: ReactNode;
  let hint: ReactNode = null;
  switch (c.step.kind) {
    case "choose":
      action = (
        <PillLink to={c.step.to} kind="primary">
          לבחור מרצה
        </PillLink>
      );
      break;
    case "speaker":
      action = (
        <PillLink to={c.step.to} kind="primary">
          {c.step.group === "to_call" || c.step.group === "retry" || c.step.group === "awaiting" ? "לשיחה" : "לכרטיס המרצה"}
        </PillLink>
      );
      // the speaker's vetting is the instructor's (the payment and the transport are not)
      if (c.step.group === "agreed") hint = `${byGender(model.speakerById.get(c.step.speakerId)?.gender ?? null, "ממתין", "ממתינה")} לאישור המדריך/ה`;
      break;
    case "lesson":
      if (c.step.step === "close") {
        action = (
          <PillLink to={c.step.to} kind="primary">
            לסגירה
          </PillLink>
        );
      } else if (c.step.step) {
        // the review (M3): the handler's own step first; a transport logistics have not arranged yet, said beside it
        hint = lesson ? [stepWords(lesson, week), transportState(lesson) === "requested" ? TRANSPORT_WAIT : null].filter(Boolean).join(" · ") || null : null;
        action = (
          <PillLink to={c.step.to} kind="primary">
            לשיעור
          </PillLink>
        );
      } else if (lesson && transportState(lesson) === "requested") {
        // nothing left for the handler — the transport is logistics' to arrange
        hint = TRANSPORT_WAIT;
        action = (
          <PillLink to={c.step.to} kind="quiet">
            לשיעור
          </PillLink>
        );
      } else {
        hint = <span className="font-semibold text-ok">הכול מוכן</span>;
        action = (
          <PillLink to={c.step.to} kind="quiet">
            לשיעור
          </PillLink>
        );
      }
      break;
  }

  return (
    <li
      data-slot-card={c.key}
      data-state={c.state}
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border px-4 py-3 shadow-sm sm:flex-nowrap ${c.state === "free" ? "border-dashed border-ink-faint/50 bg-card/60" : "border-line bg-card"}`}
    >
      <bdi dir="ltr" className="w-24 shrink-0 font-bold tabular-nums text-navy">
        {fmtRange(c.start, c.end)}
      </bdi>
      <div className="min-w-0 flex-1 basis-48">{body}</div>
      {/* a phone: the hint wraps on its own line (a step and the transport's wait together are long) */}
      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-x-3 gap-y-1 sm:shrink-0">
        {hint && <span className="min-w-0 break-words text-sm text-ink-soft">{hint}</span>}
        {action}
      </div>
    </li>
  );
}

/** «מרצים שיכולים ביום»: mine first, then nobody's — each to its page, at «איפה אפשר לשבץ». */
export function DaySpeakers({ model, d, title }: { model: GridModel; d: MyDay; title: string }) {
  return (
    <section aria-labelledby="myday-speakers" className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3">
        <h3 id="myday-speakers" className="font-display text-lg font-bold text-navy">
          {title}
        </h3>
        <Link to={speakersPath({ day: d.day })} className="ms-auto inline-flex min-h-11 items-center text-sm font-bold text-navy underline-offset-4 hover:underline">
          כל המרצים שמתאימים ליום
        </Link>
      </div>
      {d.speakers.length === 0 ? (
        <p className="text-ink-soft">עוד אין מרצה שאמר/ה שיכול/ה במשבצת פנויה ביום הזה.</p>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {d.speakers.map((x) => {
            const s = model.speakerById.get(x.speakerId);
            if (!s) return null;
            return (
              <li key={x.speakerId} data-day-speaker={x.speakerId}>
                <Link to={speakerPath(s.id, "placement")} className="block h-full rounded-xl border border-line bg-card px-4 py-3 shadow-sm transition-shadow hover:border-navy/40 hover:shadow-md">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <GenderDot gender={s.gender} />
                    <span className="font-bold text-navy">{displayName(s)}</span>
                    {x.mine && <span className="rounded-full bg-accent-soft px-2 text-xs font-bold leading-5 text-navy">שלי</span>}
                  </span>
                  {s.topics.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-1">
                      {topicsOf(s.topics, model.week.categories).map((t) => (
                        <TopicChip key={t.name} name={t.name} category={t.category} />
                      ))}
                    </span>
                  )}
                  <span className="mt-1 block text-sm text-ink-soft">
                    {byGender(s.gender, "יכול", "יכולה")}:{" "}
                    {x.fits.map((f, i) => (
                      <span key={f.start}>
                        {i > 0 && " · "}
                        <bdi dir="ltr" className="tabular-nums">
                          {fmtRange(f.start, f.end)}
                        </bdi>
                      </span>
                    ))}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** «הוצעו לך N מרצים:» — the hand-overs waiting for my answer, each to its page (where «לקבל / לסרב» lives). */
export function OffersLine({ model, offers }: { model: Pick<GridModel, "speakerById">; offers: readonly Approach[] }) {
  if (offers.length === 0) return null;
  return (
    <section data-offers aria-label="הוצעו לך" className="rounded-xl border border-gold bg-gold-soft/50 px-4 py-2 text-ink">
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-bold">{offers.length === 1 ? "הוצע/ה לך מרצה אחד/ת:" : `הוצעו לך ${offers.length} מרצים:`}</span>
        {offers.map((a, i) => {
          const s = model.speakerById.get(a.speaker_id);
          return (
            <span key={a.id} className="inline-flex items-center">
              {i > 0 && <span aria-hidden className="pe-2">·</span>}
              <Link data-offer={a.speaker_id} to={speakerPath(a.speaker_id)} className="inline-flex min-h-11 items-center font-bold text-navy underline underline-offset-4 hover:text-navy-800">
                {s ? displayName(s) : "מרצה"}
              </Link>
            </span>
          );
        })}
      </p>
    </section>
  );
}
