// A closed lesson's stages as the lesson page draws them (src/screens/lesson/LessonScreen.tsx, the steps «הודעת
// סיכום», «מקורות ומצגת» and «מלווה»): the message, the escort, the sources and the reader's word, and last year's sheet
// for an imported lesson. A stage already filled in is read first, its form behind «עריכה». Every change is a
// WeekCommand (CONTRACT «From placement to arrival»), so the demo refuses exactly what the database refuses. The reset,
// phase 5: the grid's panel no longer lists the stages (a summary, its five dots and «לדף השיעור») — `LessonStages`,
// the panel's list of five with «איך עבר» under it, is gone; every stage is done on the lesson page.
//
// Who may do what (the database decides; the screen only offers it):
//   the handler or an admin — «סומן כנשלח»;
//   any content member or admin — the sources. The escort is read here only: it is assigned on the escorts' page
//   (/escorts, src/screens/escorts/).
import { type FormEvent, useEffect, useId, useMemo, useState } from "react";
import { isLogisticsRole } from "../../data/types";
import { Link } from "react-router";
import type { DataPort } from "../../data/port";
import { PRINT_WHENS, readerKind, SOURCES_KINDS, STAGE_LIMITS } from "../../data/stageRules";
import { dutyNotes, ticksOf } from "../../domain/escorts";
import { PRINT_WHEN_LABEL, SOURCES_LABEL } from "../../domain/stages";
import { type PrintWhen, type SourcesKind, type SpeakerContacts, TICK_ITEMS } from "../../domain/types";
import { errorMessage } from "../../errors";
import { Button, Field, INPUT } from "../settings/kit";
import type { Notify } from "../speakers/parts";
import { MessageComposer } from "./MessageComposer";
import { Choice, EscortTicksLine, LINK_BUTTON, Problem, SavedView, type StageCtx } from "./parts";
import { MEMORIAL_SAID, readerManifest, STATUS_LABEL, unreadText, wordText } from "../../reader/model";

// ------------------------------------------------------------------ last year's sheet

/**
 * What last year's tracking sheet said about an imported lesson that has no field of its own (v12, the import of
 * 5786): read one lesson at a time, under the transport details' rule — for an archive, a global admin's only. Its
 * transport words are personal data: never in the Week, Realtime or the offline copy; the purge deletes them.
 */
export function ImportNote({ cmds, lessonId }: { cmds: StageCtx["cmds"]; lessonId: number }) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    cmds.importNote(lessonId).then(
      (n) => live && setNote(n),
      () => live && setNote(null),
    );
    return () => {
      live = false;
    };
  }, [cmds, lessonId]);
  if (!note) return null;
  return (
    <section aria-label="מגיליון המעקב של אשתקד" className="rounded-xl bg-sand-soft p-3">
      <h4 className="mb-1 text-sm font-bold text-navy">מגיליון המעקב של אשתקד</h4>
      <p className="text-sm whitespace-pre-line break-words">{note}</p>
      <p className="mt-1 text-xs text-ink-soft">כמו פרטי ההסעה: רק אדמין כללי/ת רואה, ונמחק במחיקת המידע האישי של המחזור.</p>
    </section>
  );
}

// ------------------------------------------------------------------ the message

/** The composer, with the lead speaker's contacts (only when the caller may see them) for WhatsApp and mail (also the lesson page's step). */
export function MessageStage({ port, speakerId, notify, ...ctx }: StageCtx & { port: DataPort; speakerId: number | null; notify: Notify }) {
  const { week, lesson: l, actor, cmds, busy, act, handler, mine } = ctx;
  const [contacts, setContacts] = useState<SpeakerContacts | null | undefined>(undefined);
  useEffect(() => {
    if (speakerId == null || !mine) return void setContacts(null);
    let live = true;
    port.speakers.contacts(speakerId).then(
      (c) => live && setContacts(c),
      () => live && setContacts(null),
    );
    return () => {
      live = false;
    };
  }, [port, speakerId, mine]);
  const speaker = week.speakers.find((s) => s.id === speakerId) ?? null;
  return (
    <MessageComposer
      week={week}
      lesson={l}
      speaker={speaker}
      actor={actor}
      handler={handler}
      mine={mine}
      contacts={contacts}
      busy={busy === "sent"}
      notify={notify}
      onSent={() => void act("sent", () => cmds.markConfirmSent(l.id, l.version), "סומן שההודעה נשלחה")}
    />
  );
}

// ------------------------------------------------------------------ the escort

/**
 * The lesson page's «מלווה» step, read only (the logistics areas, PR A): who escorts, «הצגה עצמית», the note, what the
 * escorts' list will say and what the escort ticked through their link. The escort is assigned on the escorts' page
 * (/escorts: the trainees' list, the suggestion, every lesson's escort) — «לשיבוץ המלווים». The step's dot is the
 * stage's, as before (src/domain/stages.ts).
 */
export function EscortStage({ week, lesson: l }: Pick<StageCtx, "week" | "lesson">) {
  const name = l.escort_roster_id == null ? null : (week.roster.find((r) => r.id === l.escort_roster_id)?.full_name ?? "חניך/ה שנמחק/ה");
  // what the escorts' list says beside the note: the instructor's phrases that apply
  const notes = dutyNotes({ kind: l.kind, self_intro: l.self_intro, transport: l.transport, approval: l.approval }, week.edition.settings.duty_phrases);
  const tickTimes = ticksOf(week.escortTicks ?? [], l.id);
  return (
    <>
      {name == null && <p data-no-escort className="text-sm font-bold text-ink">עוד לא שובץ/ה מלווה.</p>}
      <dl aria-label="המלווה" className="grid min-w-0 grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-ink-soft">מלווה</dt>
        <dd data-escort-name>{name ?? "עוד לא שובץ/ה"}</dd>
        <dt className="text-ink-soft">הצגה עצמית</dt>
        <dd>{l.self_intro ? "כן" : "לא"}</dd>
        <dt className="text-ink-soft">הערה למלווה</dt>
        <dd className="break-words whitespace-pre-line">{l.escort_note ?? "אין"}</dd>
      </dl>
      <div className="space-y-1">
        <p className="text-sm font-bold">ברשימת המלווים יופיע</p>
        {notes.length === 0 && !l.escort_note ? (
          <p className="text-sm text-ink-soft">
            {(week.edition.settings.duty_phrases ?? []).length === 0 ? "עוד אין ניסוחים — בהגדרות ← «תבניות»." : "אין ניסוח שחל על השיעור הזה."}
          </p>
        ) : (
          <ul aria-label="משהו שחשוב לדעת" className="list-disc space-y-0.5 ps-5 text-sm">
            {notes.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
            {l.escort_note && <li>{l.escort_note}</li>}
          </ul>
        )}
      </div>
      {/* what the escort ticked through their link (the team only reads it); before the first tick, one quiet line */}
      {l.escort_roster_id != null &&
        (TICK_ITEMS.some((item) => tickTimes[item] != null) ? (
          <div className="space-y-1">
            <p className="text-sm font-bold">מה המלווה סימן/ה בקישור</p>
            <EscortTicksLine week={week} lessonId={l.id} />
          </div>
        ) : (
          <p className="text-sm text-ink-soft">המלווה עוד לא סימן/ה דבר בקישור.</p>
        ))}
      <Link to="/escorts" className={LINK_BUTTON}>
        לשיבוץ המלווים ‹
      </Link>
    </>
  );
}

// ------------------------------------------------------------------ sources

/**
 * What arrived for the lesson and when it is printed (the files themselves: SourceFiles, above it). Read first once
 * anything arrived; «עריכה» opens the form, a save (a new version, a new key) closes it.
 */
export function SourcesStage({ lesson: l, actor, cmds, busy, act }: StageCtx) {
  const id = useId();
  const pending = l.sources_kind === "pending";
  const [editing, setEditing] = useState(pending);
  const [kind, setKind] = useState<SourcesKind>(l.sources_kind);
  const [print, setPrint] = useState<PrintWhen>(l.print_when);
  const [note, setNote] = useState(l.sources_note ?? "");
  const [url, setUrl] = useState(l.presentation_url ?? "");
  const [inReader, setInReader] = useState(l.in_reader);
  const [problem, setProblem] = useState<{ text: string; url: boolean } | null>(null);
  const printable = readerKind(kind);
  const showUrl = kind === "presentation" || kind === "sheet_presentation" || url.trim() !== "";
  const next = { sources_kind: kind, print_when: print, sources_note: note.trim() || null, presentation_url: url.trim() || null, in_reader: inReader && printable };
  const dirty =
    next.sources_kind !== l.sources_kind || next.print_when !== l.print_when || next.sources_note !== l.sources_note || next.presentation_url !== l.presentation_url || next.in_reader !== l.in_reader;
  const link = l.presentation_url && /^https?:\/\//i.test(l.presentation_url) ? l.presentation_url : null;

  const cancel = () => {
    setKind(l.sources_kind);
    setPrint(l.print_when);
    setNote(l.sources_note ?? "");
    setUrl(l.presentation_url ?? "");
    setInReader(l.in_reader);
    setProblem(null);
    setEditing(false);
  };

  if (!actor.canEdit || !editing) {
    return (
      <SavedView onEdit={actor.canEdit ? () => setEditing(true) : undefined}>
        <dt className="text-ink-soft">מה התקבל</dt>
        <dd>{SOURCES_LABEL[l.sources_kind]}</dd>
        <dt className="text-ink-soft">הדפסה</dt>
        <dd>{PRINT_WHEN_LABEL[l.print_when]}</dd>
        {l.sources_note && (
          <>
            <dt className="text-ink-soft">הערה</dt>
            <dd className="whitespace-pre-line break-words">{l.sources_note}</dd>
          </>
        )}
        {link && (
          <>
            <dt className="text-ink-soft">מצגת</dt>
            <dd className="min-w-0 break-all">
              <a href={link} target="_blank" rel="noopener noreferrer" className="font-bold text-navy underline underline-offset-4 hover:text-navy-800">
                פתיחת המצגת
              </a>
            </dd>
          </>
        )}
        <dt className="text-ink-soft">במקראה</dt>
        <dd>{l.in_reader ? "כן" : "לא"}</dd>
      </SavedView>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    await act("sources", () => cmds.setSources(l.id, l.version, next), "המקורות נשמרו", (code) => {
      if (code !== "bad_url" && code !== "bad_value") return false;
      setProblem({ text: errorMessage(code), url: code === "bad_url" });
      return true;
    });
  };

  return (
    <form onSubmit={(e) => void submit(e)} aria-label="מקורות" className="space-y-3" noValidate>
      <Choice name={`${id}-kind`} legend="מה התקבל מהמרצה" value={kind} options={SOURCES_KINDS.map((k) => [k, SOURCES_LABEL[k]] as const)} onChange={setKind} />
      <Choice name={`${id}-print`} legend="הדפסה" value={print} options={PRINT_WHENS.map((p) => [p, PRINT_WHEN_LABEL[p]] as const)} onChange={setPrint} />
      {showUrl && (
        <Field id={`${id}-url`} label="קישור למצגת" hint="מתחיל ב-https://">
          <input
            id={`${id}-url`}
            type="url"
            dir="ltr"
            inputMode="url"
            value={url}
            maxLength={STAGE_LIMITS.url}
            onChange={(e) => setUrl(e.target.value)}
            aria-invalid={problem?.url ? true : undefined}
            aria-describedby={`${id}-url-hint`}
            className={INPUT}
            autoComplete="off"
          />
        </Field>
      )}
      {link && (
        <a href={link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-bold text-navy underline underline-offset-4 hover:text-navy-800">
          פתיחת המצגת ‹
        </a>
      )}
      <Field id={`${id}-note`} label="הערה (לא חובה)">
        <textarea id={`${id}-note`} rows={2} value={note} maxLength={STAGE_LIMITS.sources_note} onChange={(e) => setNote(e.target.value)} className={`${INPUT} py-2`} />
      </Field>
      <div>
        <label className={`flex min-h-11 items-center gap-2 ${printable ? "cursor-pointer" : "text-ink-soft"}`}>
          <input type="checkbox" checked={inReader && printable} disabled={!printable} onChange={(e) => setInReader(e.target.checked)} className="size-5 accent-navy" />
          להכניס למקראה
        </label>
        {!printable && <p className="text-xs text-ink-soft">אין מה להדפיס.</p>}
      </div>
      {problem && <Problem>{problem.text}</Problem>}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" disabled={!dirty} busy={busy === "sources"} busyLabel="שומר…">
          שמירה
        </Button>
        {!pending && (
          <Button kind="quiet" onClick={cancel}>
            ביטול
          </Button>
        )}
      </div>
    </form>
  );
}

/**
 * The reader's place: what the manifest says of this lesson (src/reader/model.ts), and the way to the reader — and to
 * the sources, when `onSources` is given (the lesson page has them right above, in the same step).
 */
export function ReaderStage({ week, lesson: l, actor, onSources }: StageCtx & { onSources?: () => void }) {
  const row = useMemo(() => readerManifest(week).rows.find((r) => r.lesson.id === l.id), [week, l.id]);
  const status = row?.status ?? "missing";
  const said: Record<typeof status, string> = {
    included: `בתוך המקראה: ${row?.printable.length === 1 ? "קובץ אחד" : `${row?.printable.length} קבצים`}, ${row?.pages === 1 ? "עמוד אחד" : `${row?.pages} עמודים`}, אחרי הכותרת «${row?.header}».`,
    needs_pdf: "מסומן למקראה, אבל הקבצים הם Word: צריך להעלות PDF (Word לא נכנס למקראה שנבנית בדפדפן).",
    unreadable: "מסומן למקראה, אבל הקבצים שהועלו לא נקראו (מוגנים בסיסמה, פגומים או בפורמט אחר): צריך להעלות קובץ אחר.",
    missing: "מסומן למקראה, ועוד לא הועלה קובץ: חסר.",
    not_marked: "הקבצים הועלו, ועוד לא סומן שהשיעור נכנס למקראה.",
    pending: "",
    presentation_only: "מצגת בלבד: לא נכנסת למקראה.",
    no_sources: "בלי מקורות: אין מה להדפיס במקראה.",
    ...MEMORIAL_SAID,
  };
  // what the reader leaves out beside it, in the manifest's words (Word is the whole story of «צריך PDF», as the unread files are of «צריך קובץ אחר»)
  const besides = [
    row && row.word.length > 0 && status === "included" && wordText(row.word.length),
    row && row.unread.length > 0 && status !== "unreadable" && unreadText(row.unread.length, status === "included"),
  ].filter(Boolean);
  // «למקורות ולקבצים» only while something there is still to do
  const settled = (status === "included" && besides.length === 0) || status === "presentation_only" || status === "no_sources";
  const toSources = !!onSources && actor.canEdit && !settled;
  const toReader = !isLogisticsRole(actor.role);
  return (
    <div className="space-y-2 text-sm">
      <p>
        <b>{STATUS_LABEL[status]}.</b> {said[status]}
        {besides.map((t) => ` ${t}.`).join("")}
      </p>
      {(toSources || toReader) && (
        <div className="flex flex-wrap gap-2">
          {toSources && <Button onClick={onSources}>למקורות ולקבצים</Button>}
          {toReader && (
            <Link to="/reader" className={LINK_BUTTON}>
              למקראה ‹
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
