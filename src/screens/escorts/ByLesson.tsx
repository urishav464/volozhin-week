// «שיבוץ לפי שיעור» on the escorts' page: by day, each speaker's closed lesson — its time, speaker and room — and its
// escort from the trainees' list (each with how many lessons they escort), «הצגה עצמית» and a note for the escort:
// the lesson page's escort form, moved here (the lesson page now only reads it). set_escort decides who may write — the
// edition's admins, content and logistics (v21, app.require_escort_writer; an archive the admins'). A choice that
// clashes with the trainee's other lessons (escortClashes, the warning's rule) is said beside it before it is saved.
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import type { WeekCommands } from "../../data/commands";
import { STAGE_LIMITS } from "../../data/stageRules";
import { escortLoadText, SELF_INTRO_FROM, suggestSelfIntro } from "../../domain/escorts";
import { byGender } from "../../domain/names";
import { DAY_NAMES, DAYS, fmt, fmtRange } from "../../domain/time";
import type { RosterMember, Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { SeverityMark } from "../../grid/bits";
import { ESCORT_MIN_GAP, escortClashes } from "../../rules/warnings";
import { Button, Field, INPUT } from "../settings/kit";
import { type Act, Problem } from "../stages/parts";
import { type EscortLessonView, gapText, lessonLine } from "./parts";

export function ByLesson({ week, lessons, roster, load, canEdit, cmds, busy, act }: { week: Week; lessons: EscortLessonView[]; roster: RosterMember[]; load: ReadonlyMap<number, number>; canEdit: boolean; cmds: WeekCommands; busy: string | null; act: Act }) {
  const days = DAYS.filter((d) => lessons.some((v) => v.lesson.day === d));
  return (
    <section aria-labelledby="escorts-by-lesson" className="space-y-3 rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5">
      <h3 id="escorts-by-lesson" className="font-display text-lg font-bold text-navy">
        שיבוץ לפי שיעור
      </h3>
      {lessons.length === 0 ? (
        <p className="text-sm text-ink-soft">עוד אין שיעורים סגורים. משבצים מלווה אחרי שהשיעור נסגר.</p>
      ) : (
        <p className="text-sm text-ink-soft">{canEdit ? "בוחרים מלווה מהרשימה ושומרים בכל שיעור בנפרד." : "המחזור בארכיון: רק המדריכים משבצים בו."}</p>
      )}
      {canEdit && lessons.length > 0 && roster.length === 0 && <p className="text-sm text-ink-soft">רשימת החניכים ריקה: קודם מכניסים אותה, למעלה.</p>}
      {days.map((d) => {
        const ofDay = lessons.filter((v) => v.lesson.day === d);
        const open = ofDay.filter((v) => v.lesson.escort_roster_id == null && !v.lesson.self_intro).length;
        return (
          <section key={d} aria-label={`יום ${DAY_NAMES[d]}`} className="space-y-2">
            <h4 className="font-display text-base font-bold text-navy">
              יום {DAY_NAMES[d]}{" "}
              <span className="text-sm font-normal text-ink-soft">
                {ofDay.length === 1 ? "שיעור אחד" : `${ofDay.length} שיעורים`}
                {open > 0 && ` · ${open} בלי מלווה`}
              </span>
            </h4>
            <ul className="grid items-start gap-2 lg:grid-cols-2">
              {ofDay.map((v) => (
                <EscortRow key={v.lesson.id} week={week} view={v} roster={roster} load={load} canEdit={canEdit} cmds={cmds} busy={busy} act={act} />
              ))}
            </ul>
          </section>
        );
      })}
    </section>
  );
}

function EscortRow({ week, view, roster, load, canEdit, cmds, busy, act }: { week: Week; view: EscortLessonView; roster: RosterMember[]; load: ReadonlyMap<number, number>; canEdit: boolean; cmds: WeekCommands; busy: string | null; act: Act }) {
  const id = useId();
  const { lesson: l } = view;
  const [rosterId, setRosterId] = useState<number | null>(l.escort_roster_id);
  const [selfIntro, setSelfIntro] = useState(l.self_intro);
  const [note, setNote] = useState(l.escort_note ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  // a save (here, by the suggestion, or by someone else) is a new version: the row shows what was saved — and the
  // focus stays on its «שמירה»
  useEffect(() => {
    setRosterId(l.escort_roster_id);
    setSelfIntro(l.self_intro);
    setNote(l.escort_note ?? "");
    setProblem(null);
  }, [l.version, l.escort_roster_id, l.self_intro, l.escort_note]);
  const nameOf = (rid: number | null) => (rid == null ? null : (week.roster.find((r) => r.id === rid)?.full_name ?? "חניך/ה שנמחק/ה"));
  const clashes = useMemo(() => (rosterId != null ? escortClashes(week, l, rosterId) : []), [week, l, rosterId]);
  const noteValue = note.trim() || null;
  const dirty = rosterId !== l.escort_roster_id || selfIntro !== l.self_intro || noteValue !== l.escort_note;
  // nothing saved yet, at night: «הצגה עצמית» is the suggestion (SELF_INTRO_FROM, «הצעה») — said, never ticked for them
  const night = l.escort_roster_id == null && !l.self_intro && l.escort_note == null && suggestSelfIntro(l);
  const label = lessonLine(view);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    await act(`escort-${l.id}`, () => cmds.setEscort(l.id, l.version, { roster_id: rosterId, self_intro: selfIntro, escort_note: noteValue }), "המלווה נשמר/ה", (code) => {
      if (code !== "bad_escort" && code !== "bad_value") return false;
      setProblem(errorMessage(code));
      return true;
    });
  };

  const clashList = clashes.length > 0 && (
    <ul aria-label="שיעורים קרובים של המלווה" className="space-y-1">
      {clashes.map(({ lesson: o, gap }) => (
        <li key={o.id} className="flex gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-sm text-amber-950 ring-1 ring-amber-200 ring-inset">
          <SeverityMark severity="warn" className="mt-0.5" />
          <span>
            {nameOf(rosterId)} כבר מלווה ב{DAY_NAMES[o.day]} <bdi dir="ltr">{fmtRange(o.start_min, o.end_min)}</bdi>: {gapText(gap)} (הצעה: לפחות {ESCORT_MIN_GAP} דקות)
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <li data-escort-lesson={l.id} aria-label={label} className="min-w-0 space-y-2 rounded-xl border border-line bg-paper-light p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-bold text-navy break-words">
            <bdi dir="ltr">{fmtRange(l.start_min, l.end_min)}</bdi> · {view.speaker}
          </p>
          <p className="text-sm text-ink-soft break-words">
            {view.room || "בלי חדר"}
            {view.title && ` · ${view.title}`}
          </p>
        </div>
        <Link to={`/lesson/${l.id}?step=escort`} aria-label={`לדף השיעור: ${label}`} className="-mt-2.5 inline-flex min-h-11 shrink-0 items-center text-sm font-bold text-navy underline underline-offset-4 hover:text-navy-800">
          לדף השיעור ‹
        </Link>
      </div>
      {!canEdit ? (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-ink-soft">מלווה</dt>
            <dd>{nameOf(l.escort_roster_id) ?? (l.self_intro ? "אין (הצגה עצמית)" : "עוד לא שובץ/ה")}</dd>
            <dt className="text-ink-soft">הצגה עצמית</dt>
            <dd>{l.self_intro ? "כן" : "לא"}</dd>
            {l.escort_note && (
              <>
                <dt className="text-ink-soft">הערה</dt>
                <dd className="break-words whitespace-pre-line">{l.escort_note}</dd>
              </>
            )}
          </dl>
          {clashList}
        </>
      ) : (
        <form onSubmit={(e) => void submit(e)} aria-label={`שיבוץ מלווה: ${label}`} className="space-y-2" noValidate>
          <Field id={`${id}-who`} label="מלווה">
            <select id={`${id}-who`} value={rosterId ?? ""} onChange={(e) => setRosterId(e.target.value ? Number(e.target.value) : null)} className={INPUT}>
              <option value="">בלי מלווה</option>
              {/* an escort deleted from the roster meanwhile stays visible until changed */}
              {rosterId != null && !roster.some((r) => r.id === rosterId) && <option value={rosterId}>{nameOf(rosterId)}</option>}
              {roster.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.full_name} · {escortLoadText(load.get(r.id) ?? 0)}
                </option>
              ))}
            </select>
          </Field>
          {clashList}
          <div>
            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" checked={selfIntro} onChange={(e) => setSelfIntro(e.target.checked)} className="size-5 accent-navy" />
              הצגה עצמית: {byGender(view.speakerGender, "המרצה מציג את עצמו", "המרצה מציגה את עצמה", "המרצה מציג/ה את עצמו/ה")}
            </label>
            {night && !selfIntro && (
              <p className="text-xs text-ink-soft">
                <b>הצעה:</b> השיעור מ-<bdi dir="ltr">{fmt(SELF_INTRO_FROM)}</bdi> ועד הבוקר — אפשר לסמן הצגה עצמית.
              </p>
            )}
          </div>
          <Field id={`${id}-note`} label="הערה למלווה (לא חובה)" hint="בלי מספרי טלפון.">
            <textarea id={`${id}-note`} rows={2} value={note} maxLength={STAGE_LIMITS.escort_note} onChange={(e) => setNote(e.target.value)} className={`${INPUT} py-2`} aria-describedby={`${id}-note-hint`} />
          </Field>
          {problem && <Problem>{problem}</Problem>}
          {/* saved, nothing is left to save: inactive, and still where the keyboard is */}
          <Button kind="primary" type="submit" disabled={!dirty} keepFocus busy={busy === `escort-${l.id}`} busyLabel="שומר…">
            שמירה
          </Button>
        </form>
      )}
    </li>
  );
}
