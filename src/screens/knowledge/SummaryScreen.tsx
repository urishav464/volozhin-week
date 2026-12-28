// «סיכום המחזור» (/knowledge/summary, the edition's admins and content members —
// it lists «איך עבר», opinions about people): the year in numbers from the
// loaded Week, the edition's reviews and the returning speakers
// (src/exports/summary.ts) — lessons held, each day's speakers by gender
// (memorial times never count), the categories, new and returning speakers,
// reviews written and missing, «להזמין שוב» / «לא להזמין» / «אולי». Counts only:
// no threshold says «too few» (none was decided). Print (A4) and xlsx, made in
// this browser through the one writer (guardCell on every cell).
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";
import type { DataPort } from "../../data/port";
import type { LessonReview, ReturningSpeaker } from "../../data/reviews";
import { isLogisticsRole, type Me } from "../../data/types";
import { download, fileName, israelDay } from "../../exports/download";
import { editionSummary, INVITE_TITLE, NO_CATEGORY, type SummaryLesson, summaryTables, tally } from "../../exports/summary";
import { israelDate } from "../../exports/tracking";
import { toXlsx, XLSX_MIME } from "../../exports/xlsx";
import { answersFor } from "../../domain/handler";
import { type InviteAgain, reviewsOpen } from "../../domain/reviews";
import { afterPath, lessonPath } from "../../domain/routes";
import type { Category } from "../../domain/types";
import { DAY_NAMES } from "../../domain/time";
import { NO_TOPIC_COLOR } from "../../grid/bits";
import { PrintSetup } from "../outputs/parts";
import { Button, Panel, TABLE_HEAD, TABLE_KEY, TABLE_ROW, TABLE_TH } from "../settings/kit";
import { EditionSelect, useToast } from "../speakers/parts";
import { actorIn, useWeekStore } from "../weekStore";
import { KnowledgeTabs } from "./tabs";

export function SummaryScreen({ port, me }: { port: DataPort; me: Me }) {
  const store = useWeekStore();
  const { week } = store;
  const navigate = useNavigate();
  const { notify, node } = useToast();
  const actor = actorIn(me, week?.edition);
  const editionId = week?.edition.id ?? null;
  const [data, setData] = useState<{ edition: number; reviews: LessonReview[]; returning: ReturningSpeaker[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    if (editionId == null || isLogisticsRole(actor.role)) return;
    setFailed(false);
    try {
      const [reviews, returning] = await Promise.all([port.reviews.ofEdition(editionId), port.reviews.returning(editionId)]);
      setData({ edition: editionId, reviews, returning });
    } catch {
      setFailed(true);
    }
  }, [port, editionId, actor.role]);
  useEffect(() => void load(), [load]);
  const summary = useMemo(() => (week && data?.edition === week.edition.id ? editionSummary(week, data.reviews, data.returning) : null), [week, data]);

  if (store.problem === "none") return <p className="mt-10 text-center text-ink-soft">עוד לא נפתח מחזור.</p>;
  if (store.problem === "error" || failed) return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון. כדאי לרענן את הדף.</p>;
  if (!week) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;
  if (isLogisticsRole(actor.role)) {
    return (
      <div className="mx-auto max-w-3xl space-y-4 pb-20">
        <h2 className="font-display text-2xl font-extrabold text-navy">סיכום המחזור</h2>
        <p className="text-ink-soft">הסיכום כולל «איך עבר» — דעות על מרצים — ולכן הוא לצוות התוכן ולמדריך/ה.</p>
      </div>
    );
  }
  if (!summary) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;

  const s = summary;
  const save = () => {
    download(fileName("summary", week.edition, israelDay(), "xlsx"), toXlsx(summaryTables(s)), XLSX_MIME);
    notify("ok", "הקובץ ירד. יש בו «איך עבר» — דעות על מרצים: לא לשתף מחוץ לצוות.");
  };
  // a lesson opens at its «איך עבר» on «אחרי השבוע» (the reset, phase 3: never the old grid's panel) — where that page
  // lists it: an admin's «כל השיעורים», a trainee's own lessons once a review can open; any other lesson opens its
  // lesson page (a trainee's «אחרי השבוע» holds their own lessons only — AfterScreen drops `all` for them)
  const open = (id: number) =>
    navigate(
      actor.isAdmin
        ? afterPath({ all: true, lesson: id })
        : week.lessons.some((l) => l.id === id && answersFor(week, l, actor.memberId)) && reviewsOpen(week.edition, new Date().toISOString())
          ? afterPath({ lesson: id })
          : lessonPath(id),
    );

  return (
    <div className="mx-auto max-w-4xl space-y-4 pb-20">
      <PrintSetup landscape={false} title={`סיכום המחזור · שבוע וולוז'ין ${week.edition.label}`}>
        <p className="text-sm">הודפס ב-{israelDate(new Date().toISOString())} · יש כאן «איך עבר»: לצוות בלבד</p>
      </PrintSetup>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 print:hidden">
        <h2 className="font-display text-2xl font-extrabold text-navy">סיכום המחזור</h2>
        <EditionSelect />
        <KnowledgeTabs actor={actor} />
      </div>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button onClick={() => window.print()}>הדפסה</Button>
        <Button onClick={save}>הורדה כ-xlsx</Button>
      </div>
      <p className="text-sm text-ink-soft print:hidden">
        המספרים מהשבוע כפי שהוא עכשיו. אין כאן ספים או ציונים של «טוב» ו«לא טוב»: רק מה שקרה. «איך עבר» הוא דעה על מרצים — לצוות התוכן ולמדריך/ה בלבד, ולא לשתף את הקובץ מחוץ לצוות.
      </p>

      <Panel title="במספרים">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
          <dt className="text-ink-soft">שיעורים שהתקיימו</dt>
          <dd data-summary="held" className="font-bold text-navy">{s.held}</dd>
          <dt className="text-ink-soft">זמני זיכרון (עם תוכנית)</dt>
          <dd className="font-bold text-navy">{s.memorial}</dd>
          <dt className="text-ink-soft">מרצים</dt>
          <dd className="font-bold text-navy">{s.speakers.total}</dd>
          <dt className="text-ink-soft">«איך עבר» נכתב</dt>
          <dd data-summary="reviews" className="font-bold text-navy">
            {s.reviews.done} מתוך {s.reviews.total}
          </dd>
        </dl>
      </Panel>

      <Panel title="מגדר לפי יום" aside="שיעורים סגורים, בלי זמני זיכרון">
        <table className="w-full table-fixed text-sm">
          <thead>
            <tr className={TABLE_HEAD}>
              <th className={`${TABLE_TH} px-2 py-1.5`}>יום</th>
              <th className={`${TABLE_TH} px-2 py-1.5`}>שיעורים</th>
              <th className={`${TABLE_TH} px-2 py-1.5`}>נשים</th>
              <th className={`${TABLE_TH} px-2 py-1.5`}>גברים</th>
              <th className={`${TABLE_TH} px-2 py-1.5`}>לא ידוע</th>
            </tr>
          </thead>
          <tbody>
            {s.days.map((d) => (
              <tr key={d.day} data-day={d.day} className={TABLE_ROW}>
                <td className={`px-2 py-1 ${TABLE_KEY}`}>{DAY_NAMES[d.day]}</td>
                <td className="px-2">{d.lessons}</td>
                <td className="px-2">{tally(d.f)}</td>
                <td className="px-2">{tally(d.m)}</td>
                <td className="px-2">{tally(d.unknown)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-ink-soft">שיעור עם שני מרצים נספר חצי לכל אחד/ת.</p>
      </Panel>

      <Panel title="קטגוריות">
        {s.categories.length === 0 ? (
          <p className="text-sm text-ink-soft">אין שיעורים סגורים.</p>
        ) : (
          <CategorySpread categories={s.categories} colors={week.categories} />
        )}
      </Panel>

      <Panel title="מרצים" aside={`${s.speakers.fresh.length} חדשים · ${s.speakers.returning.length} לימדו בשנים קודמות`}>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <h4 className="font-bold text-navy">לימדו בשנים קודמות</h4>
            {s.speakers.returning.length === 0 ? (
              <p className="text-ink-soft">אין.</p>
            ) : (
              <ul aria-label="לימדו בשנים קודמות">
                {s.speakers.returning.map((x) => (
                  <li key={x.id}>
                    {x.name} <span className="text-ink-soft">({x.editions.join(", ")})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <h4 className="font-bold text-navy">חדשים</h4>
            {s.speakers.fresh.length === 0 ? (
              <p className="text-ink-soft">אין.</p>
            ) : (
              <ul aria-label="מרצים חדשים">
                {s.speakers.fresh.map((x) => (
                  <li key={x.id}>{x.name}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Panel>

      <Panel title="איך עבר" aside={`${s.reviews.done} מתוך ${s.reviews.total} נכתבו`}>
        <div className="space-y-3 text-sm">
          <Link to={afterPath({ all: actor.isAdmin })} className="inline-flex min-h-11 items-center font-semibold text-navy underline underline-offset-2 hover:bg-accent-soft print:hidden">
            לכתיבת "איך עבר"
          </Link>
          {(["yes", "no", "maybe"] as InviteAgain[]).map((k) => (
            <div key={k}>
              <h4 className="font-bold text-navy">
                {INVITE_TITLE[k]} ({s.invite[k].length})
              </h4>
              {s.invite[k].length === 0 ? (
                <p className="text-ink-soft">אין.</p>
              ) : (
                <ul aria-label={INVITE_TITLE[k]} className="space-y-1">
                  {s.invite[k].map((l) => (
                    <li key={l.lesson_id} className="rounded-lg bg-sand-soft px-2 py-1">
                      {/* the rating inside the lesson's button: at 390 it never wraps away from its lesson */}
                      <LessonLink l={l} open={open} rating={l.rating} />
                      {(l.went_well || l.issues) && <span className="block whitespace-pre-line break-words text-ink-soft">{[l.went_well, l.issues].filter(Boolean).join(" · ")}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          <div>
            <h4 className="font-bold text-navy">עוד לא נכתב ({s.reviews.missing.length})</h4>
            {s.reviews.missing.length === 0 ? (
              <p className="text-ink-soft">נכתב «איך עבר» לכל השיעורים.</p>
            ) : (
              <ul aria-label="עוד לא נכתב" className="space-y-1">
                {s.reviews.missing.map((l) => (
                  <li key={l.lesson_id}>
                    <LessonLink l={l} open={open} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Panel>
      {node}
    </div>
  );
}

/** «בלי קטגוריה»: the neutral the grid draws where a lesson has no topic. */

/**
 * The season's spread across the topics, in the grid's colours: one bar of the closed lessons (each topic's share, in the
 * categories' order, «בלי קטגוריה» grey) over the counts. Counts only — no line says «too few». Printed in colour.
 */
function CategorySpread({ categories, colors }: { categories: { name: string; count: number }[]; colors: Category[] }) {
  // by name: the summary counts by the categories' names, which are unique
  const colorOf = (name: string) => (name === NO_CATEGORY ? NO_TOPIC_COLOR : (colors.find((c) => c.name === name)?.color ?? NO_TOPIC_COLOR));
  return (
    <div style={{ printColorAdjust: "exact", WebkitPrintColorAdjust: "exact" }}>
      <div aria-hidden className="mb-3 flex h-3 gap-0.5 overflow-hidden rounded-full">
        {categories.map((c) => (
          <span key={c.name} title={`${c.name} · ${c.count}`} className="min-w-1" style={{ flex: `${c.count} 1 0`, backgroundColor: colorOf(c.name) }} />
        ))}
      </div>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {categories.map((c) => (
          <li key={c.name} className="flex items-center gap-2 rounded-lg bg-sand-soft px-2 py-1">
            <span aria-hidden className="h-3 w-1.5 shrink-0 rounded-sm" style={{ backgroundColor: colorOf(c.name) }} />
            <span className="min-w-0 flex-1 break-words">{c.name}</span>
            <span className="font-bold text-navy tabular-nums">{c.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LessonLink({ l, open, rating = null }: { l: SummaryLesson; open: (id: number) => void; rating?: number | null }) {
  return (
    <button type="button" onClick={() => open(l.lesson_id)} className="min-h-11 text-start underline-offset-2 hover:underline print:min-h-0">
      <b className="text-navy">{l.speaker}</b> · <bdi>{l.when}</bdi> · {l.title ?? "TBD"}
      {rating != null && <span className="whitespace-nowrap font-normal text-ink-soft"> · ציון {rating}/5</span>}
    </button>
  );
}
