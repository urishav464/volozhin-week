// «מקראה» (/reader — every member of the edition; desktop first; also «לוגיסטיקה ← הדפסות ← מקראה», embedded): the manifest
// «התקבל / חסר», always on screen, lesson by lesson in schedule order;
// «בניית המקראה (PDF)» — the PDF assembled in a worker from the files,
// downloaded and never uploaded; on a computer (a mouse, or a wide screen) —
// and the Word skeleton beside it; «נשלח לדפוס» (v19, set_reader_sent: the
// edition's logistics and admins mark it, everyone reads it, with the files
// uploaded since); and for the content team and the admins the cover (a poster
// an admin uploads and marks, else a schedule page made from the week), the
// two running headers (the admin's own words) and the files waiting or left
// over. Logistics builds, downloads and sends it to print — no cover, headers,
// upload or removal. Nothing here is a text of ours: a missing title stays TBD,
// an empty header stays empty.
import { type FormEvent, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { CommandError } from "../../data/commands";
import type { DataPort } from "../../data/port";
import { checkPicked, COVER_ACCEPT } from "../../data/sourceRules";
import { isLogisticsRole, type Me } from "../../data/types";
import { fallenName } from "../../domain/memorial";
import { lessonPath } from "../../domain/routes";
import { SOURCES_LABEL } from "../../domain/stages";
import { DAY_NAMES } from "../../domain/time";
import type { SourceFile, Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { download, fileName, israelDay } from "../../exports/download";
import { useMedia } from "../../lib/useMedia";
import { type BuildProgress, type BuildResult, buildReader, type ReaderBuild, scheduleLines } from "../../reader/build";
import {
  byDay, filesAfterSent, IN_READER, type Manifest, manifestTotals, type ManifestRow, type ManifestStatus, readableFile, readerEstimate, readerManifest, STATUS_LABEL, unreadForReader, unreadText, wordText,
} from "../../reader/model";
import { readerPages } from "../../reader/pages";
import { OutputsTabs } from "../outputs/parts";
import { Badge, Button, Field, Fold, INPUT, Panel, useFocusRescue } from "../settings/kit";
import { EditionSelect, useToast } from "../speakers/parts";
import { FileRow } from "../stages/SourceFiles";
import { actorIn, type Actor, useWeekStore } from "../weekStore";
import { afterSentLine, maySendReader, sentLine } from "./sent";

const TONE: Record<ManifestStatus, "ok" | "accent" | "bad" | "muted" | "neutral"> = {
  included: "ok",
  memorial: "accent",
  memorial_received: "ok",
  memorial_needs_pdf: "bad",
  memorial_unreadable: "bad",
  memorial_missing: "bad",
  needs_pdf: "bad",
  unreadable: "bad",
  missing: "bad",
  not_marked: "neutral",
  pending: "bad",
  presentation_only: "muted",
  no_sources: "muted",
};

const STEP_LABEL: Record<BuildProgress["step"], string> = { fetch: "מוריד את הקבצים", read: "קורא את הקבצים", draw: "מצייר את העמודים", save: "שומר" };

const pagesText = (n: number) => (n === 1 ? "עמוד אחד" : `${n} עמודים`);

/** `embedded`: inside «לוגיסטיקה ← הדפסות ← מקראה» — no title of its own, no outputs' strip, no column of its own. */
export function ReaderScreen({ port, me, embedded = false }: { port: DataPort; me: Me; embedded?: boolean }) {
  const store = useWeekStore();
  const { week } = store;
  const { notify, clear, node } = useToast();
  const actor = actorIn(me, week?.edition);
  const manifest = useMemo(() => (week ? readerManifest(week) : null), [week]);

  if (store.problem === "none") return <p className="mt-10 text-center text-ink-soft">עוד לא נפתח מחזור.</p>;
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון. כדאי לרענן את הדף.</p>;
  if (!week || !manifest) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;

  const header = embedded ? null : (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h2 className="font-display text-2xl font-extrabold text-navy">מקראה</h2>
      <EditionSelect />
      <OutputsTabs admin={actor.isAdmin} />
    </div>
  );
  // logistics builds, downloads and sends it to print: no cover, headers, upload or removal (the content team's and the admins')
  const logistics = isLogisticsRole(actor.role);
  const reload = store.reload;
  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-5xl space-y-4 pb-20"}>
      {header}
      <Fold title="מה נכנס למקראה" className="rounded-xl border border-line bg-card px-4 py-1 shadow-sm sm:px-5">
        <p className="text-sm text-ink-soft">
          המקראה נבנית מהקבצים שהועלו לשיעורים, לפי הלו״ז: שער, תוכן עניינים, ואחריהם כל שיעור שמסומן «במקראה» ויש לו PDF או תמונה — כותרת «מרצה – כותרת» ואחריה הקבצים, כל
          עמוד מוקטן או מוגדל לגודל A4 — וזמני הזיכרון, ועמוד «סיכום יום» בסוף כל יום.
        </p>
      </Fold>
      <BuildPanel port={port} week={week} manifest={manifest} notify={notify} clear={clear} />
      <SentPanel port={port} week={week} actor={actor} notify={notify} clear={clear} reload={reload} />
      <ManifestPanel manifest={manifest} />
      {!logistics && <CoverPanel port={port} week={week} manifest={manifest} actor={actor} notify={notify} clear={clear} reload={reload} />}
      {!logistics && <HeadersPanel port={port} week={week} actor={actor} notify={notify} clear={clear} reload={reload} />}
      {!logistics && manifest.waiting.length > 0 && (
        <Panel title="ממתין לשיבוץ" aside="חומרים של תוכניות זיכרון שבמגש — נכנסים למקראה אחרי השיבוץ">
          <p className="mb-2 text-sm text-ink-soft">התוכניות האלה עוד לא שובצו בזמן זיכרון (במסך «זמני זיכרון»). החומרים שלהן שמורים, ועוברים עם כל תוכנית למשבצת שבה היא תשובץ.</p>
          <ul aria-label="חומרים שממתינים לשיבוץ" className="divide-y divide-sage/60">
            {manifest.waiting.map((f) => (
              <FileRow
                key={f.id}
                port={port}
                week={week}
                file={f}
                actor={actor}
                notify={notify}
                reload={reload}
                before={
                  <span className="text-sm text-ink-soft">
                    <bdi>{fallenName(week, f.fallen_id!)}</bdi>:
                  </span>
                }
              />
            ))}
          </ul>
        </Panel>
      )}
      {!logistics && manifest.leftovers.length > 0 && (
        <Panel title="קבצים בלי שיעור" aside="של משבצות שנפתחו מחדש או נמחקו — לא נכנסים למקראה">
          <ul className="divide-y divide-sage/60">
            {manifest.leftovers.map((f) => (
              <FileRow key={f.id} port={port} week={week} file={f} actor={actor} notify={notify} reload={reload} previous />
            ))}
          </ul>
        </Panel>
      )}
      {node}
    </div>
  );
}

// ------------------------------------------------------------------ build

type Notify = ReturnType<typeof useToast>["notify"];

function BuildPanel({ port, week, manifest, notify, clear }: { port: DataPort; week: Week; manifest: Manifest; notify: Notify; clear: () => void }) {
  // built on a computer: a mouse at any width (half a screen, a zoomed page) or a wide screen — never a phone or a tablet by touch
  const computer = useMedia("(min-width: 1024px), (pointer: fine)");
  const [progress, setProgress] = useState<BuildProgress | null>(null);
  const [result, setResult] = useState<(BuildResult & { at: number }) | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [wordBusy, setWordBusy] = useState(false);
  const job = useRef<ReaderBuild | null>(null);
  useEffect(() => () => job.current?.cancel(), []);
  const estimate = useMemo(() => readerEstimate(manifest, scheduleLines(week)), [manifest, week]);

  const build = async () => {
    clear();
    setFailed(null);
    setResult(null);
    setProgress({ step: "fetch", done: 0, total: 1 });
    // the files the browser could not read on upload are not tried (the manifest says so): named with what the build
    // left out — a lesson's whose files were all unread too, though it is not in the reader
    const notRead = unreadForReader(manifest).map((f) => ({ name: f.display_name, reason: "unreadable" as const }));
    try {
      job.current = buildReader(port, week, manifest, setProgress);
      const r = await job.current.promise;
      download(fileName("reader", week.edition, israelDay(), "pdf"), r.bytes, "application/pdf");
      setResult({ ...r, skipped: [...notRead, ...r.skipped], at: Date.now() });
      notify("ok", `המקראה ירדה: ${pagesText(r.pages)}.`);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") notify("ok", "הבנייה בוטלה.");
      else {
        const why = e instanceof Error && e.message === "no_canvas" ? "הדפדפן הזה לא יודע לצייר בעברית ברקע (OffscreenCanvas). בונים ב-Chrome, Edge או Firefox עדכני." : e instanceof CommandError ? errorMessage(e.code) : "הבנייה נכשלה. אפשר לנסות שוב; אם זה חוזר, כדאי לספר למדריך/ה.";
        setFailed(why);
      }
    } finally {
      job.current = null;
      setProgress(null);
    }
  };
  const word = async () => {
    clear();
    setWordBusy(true);
    try {
      const { buildSkeleton, DOCX_MIME } = await import("../../reader/docx");
      download(fileName("reader-skeleton", week.edition, israelDay(), "docx"), await buildSkeleton({ manifest, editionLabel: week.edition.label, headers: week.edition.settings.reader_headers }), DOCX_MIME);
      notify("ok", "שלד ה-Word ירד.");
    } catch {
      notify("error", "לא הצלחנו להכין את שלד ה-Word. אפשר לנסות שוב.");
    } finally {
      setWordBusy(false);
    }
  };
  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Panel title="בניית המקראה" aside={`בערך ${pagesText(estimate)} (הערכה, לפי מה שהתקבל עד עכשיו)`}>
      {!computer && (
        <p className="mb-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">את המקראה בונים במחשב: הקבצים גדולים, והבנייה כבדה לטלפון ולטאבלט. הרשימה של מה התקבל ומה חסר מוצגת גם כאן.</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        {computer && (
          <Button kind="primary" disabled={!!progress} busy={!!progress} busyLabel="בונה…" onClick={() => void build()}>
            בניית המקראה (PDF)
          </Button>
        )}
        {progress && (
          <Button kind="danger" onClick={() => job.current?.cancel()}>
            ביטול
          </Button>
        )}
        <Button busy={wordBusy} busyLabel="מכין…" onClick={() => void word()}>
          שלד Word
        </Button>
      </div>
      {progress && (
        <div className="mt-3 space-y-1" aria-live="polite">
          <p className="text-sm">
            {STEP_LABEL[progress.step]}
            {progress.step !== "save" && progress.total > 0 && ` · ${progress.done} מתוך ${progress.total}`}
          </p>
          <div role="progressbar" aria-label="בניית המקראה" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-2 rounded-full bg-sand-soft ring-1 ring-inset ring-line">
            <div className="h-2 rounded-full bg-navy transition-[width]" style={{ width: `${pct}%` }} />
          </div>
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-3 rounded-lg bg-bad/10 px-3 py-2 text-sm text-bad">
          {failed}
        </p>
      )}
      {result && (
        <div className="mt-3 space-y-1 text-sm" data-reader-result>
          <p>
            המקראה ירדה: <b>{pagesText(result.pages)}</b>. כדי לשתף אותה שולחים את הקובץ שירד — הוא לא נשמר במערכת.
          </p>
          {result.skipped.length > 0 && (
            <div role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-900">
              <p className="font-semibold">לא נכנסו (צריך להעלות קובץ אחר):</p>
              <ul className="list-disc ps-5">
                {result.skipped.map((s, i) => (
                  <li key={i}>
                    <bdi>{s.name}</bdi> — {s.reason === "protected" ? "הקובץ מוגן בסיסמה" : s.reason === "missing" ? "לא הצלחנו להוריד אותו" : "הקובץ לא נקרא"}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-ink-soft">הקובץ נבנה במחשב הזה ולא נשמר בשום מקום. שלד ה-Word: הכותרות ותוכן העניינים, להדבקת מקורות שהגיעו ב-Word.</p>
    </Panel>
  );
}

// ------------------------------------------------------------------ «נשלח לדפוס»

/**
 * v19: the mark that the reader went to the printer — when, by whom, and the files uploaded since («אולי צריך לשלוח
 * שוב»). Logistics and the edition's admins mark, send again (a new stamp) or take it back (an archived edition: its
 * admins); everyone else reads it.
 */
function SentPanel({ port, week, actor, notify, clear, reload }: { port: DataPort; week: Week; actor: Actor; notify: Notify; clear: () => void; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState<"send" | "undo" | null>(null);
  const sent = week.edition.settings?.reader_sent != null;
  const after = filesAfterSent(week);
  const afterLine = afterSentLine(after);
  const may = maySendReader(actor, week.edition);
  const send = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // «ביטול הסימון» leaves once the mark is gone: the focus goes to the button that stays (or the panel)
  const rescue = useFocusRescue();
  const set = async (value: boolean) => {
    clear();
    setBusy(value ? "send" : "undo");
    try {
      await port.sources.setReaderSent(week.edition.id, value);
      notify("ok", value ? "סומן שהמקראה נשלחה לדפוס" : "הסימון בוטל");
      await reload();
    } catch (e) {
      notify("error", errorMessage(e instanceof CommandError ? e.code : null));
    } finally {
      setBusy(null);
      rescue(() => send.current ?? root.current);
    }
  };
  return (
    <Panel title="נשלח לדפוס">
      <div ref={root} tabIndex={-1} data-reader-sent data-sent={sent ? "y" : "-"} data-after-sent={after} className="space-y-2 outline-none">
        <p className="text-sm">{sentLine(week)}</p>
        {afterLine && (
          <p role="status" className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
            {afterLine}
          </p>
        )}
        {may && (
          <div className="flex flex-wrap gap-2">
            {/* busy = aria-disabled (kit.tsx): the pressed button keeps the focus while the call runs; the other one is
                inert the same way (keepFocus), never natively disabled */}
            <Button ref={send} kind={sent ? "secondary" : "primary"} keepFocus disabled={busy != null} busy={busy === "send"} busyLabel="שומר…" onClick={() => void set(true)}>
              {sent ? "שליחה מחדש" : "סימון שנשלחה לדפוס"}
            </Button>
            {sent && (
              <Button kind="quiet" keepFocus disabled={busy != null} busy={busy === "undo"} busyLabel="שומר…" onClick={() => void set(false)}>
                ביטול הסימון
              </Button>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------------ the manifest

function ManifestPanel({ manifest }: { manifest: Manifest }) {
  const navigate = useNavigate();
  const t = manifestTotals(manifest);
  const parts = [
    `${t.included} בתוך המקראה`,
    t.missing + t.pending > 0 && `${t.missing + t.pending} חסרים`,
    t.needsPdf > 0 && `${t.needsPdf} צריך PDF`,
    t.unreadable > 0 && `${t.unreadable} צריך קובץ אחר`,
    t.notMarked > 0 && `${t.notMarked} לא סומנו`,
    t.presentationOnly > 0 && `${t.presentationOnly} מצגת בלבד`,
    t.noSources > 0 && `${t.noSources} בלי מקורות`,
    `${t.memorial} זמני זיכרון`,
  ].filter(Boolean);
  return (
    <Panel title="מה התקבל ומה חסר" aside={`${t.lessons} שיעורים סגורים · ${t.files} קבצים · ${pagesText(t.filePages)} של מקורות`}>
      <p className="mb-3 text-sm" data-manifest-totals>
        <Parts parts={parts as string[]} />
      </p>
      {manifest.rows.length === 0 ? (
        <p className="text-ink-soft">עוד אין שיעורים סגורים או זמני זיכרון במחזור הזה.</p>
      ) : (
        <div className="space-y-4">
          {byDay(manifest.rows).filter((d) => d.rows.length > 0).map(({ day, rows }) => (
            <section key={day} aria-label={`יום ${DAY_NAMES[day]}`}>
              <h3 className="mb-1 font-display text-lg font-bold text-navy">יום {DAY_NAMES[day]}</h3>
              <ul className="divide-y divide-sage/60">
                {rows.map((r) => (
                  <ManifestLine key={r.lesson.id} row={r} onOpen={() => navigate(r.kind === "lesson" ? lessonPath(r.lesson.id, "sources") : "/memorial")} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Panel>
  );
}

/**
 * «… · 1 צריך PDF · 1 מצגת בלבד · …» — each part isolated (bdi): run together, the bidi algorithm reads «PDF · 1»
 * as one left-to-right run, and the line comes out «1 צריך 1 · PDF מצגת בלבד». Isolated right to left: every part
 * is a Hebrew phrase of ours (or a Hebrew label before the team's text), and a bare bdi takes its direction from
 * its first letter — a part that opened with «PDF» would turn left to right, «PDF» at its far end.
 */
function Parts({ parts }: { parts: string[] }) {
  return (
    <>
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && " · "}
          <bdi dir="rtl">{p}</bdi>
        </span>
      ))}
    </>
  );
}

/** What kind of sources the lesson has, when the status does not already say it («דף מקורות וסרטון», «אחר: …»). */
const KIND_SHOWN = new Set(["sheet", "sheet_presentation", "sheet_video", "other"]);
const clip = (s: string, n = 80) => ([...s].length > n ? `${[...s].slice(0, n).join("").trimEnd()}…` : s);

function ManifestLine({ row: r, onOpen }: { row: ManifestRow; onOpen: () => void }) {
  const notes: string[] = [];
  if (r.kind === "lesson" && KIND_SHOWN.has(r.sourcesKind)) {
    const note = r.lesson.sources_note?.trim();
    notes.push(note ? `${SOURCES_LABEL[r.sourcesKind]}: ${clip(note)}` : SOURCES_LABEL[r.sourcesKind]);
  }
  const included = r.status === "included" || r.status === "memorial_received";
  if (r.files.length > 0) {
    // in the reader: what goes in, as the lesson panel counts it — the rest is named after it («ועוד …»); else every
    // file that came, unless the note on the unread ones already counts them all
    const n = included ? r.printable.length : r.files.length;
    if (included || n > r.unread.length) notes.push(n === 1 ? "קובץ אחד" : `${n} קבצים`);
    if (included) notes.push(pagesText(r.pages));
  }
  if (r.word.length > 0 && included) notes.push(wordText(r.word.length));
  if (r.unread.length > 0) notes.push(unreadText(r.unread.length, included));
  if (r.previous.length > 0) {
    const n = r.previous.length === 1 ? "קובץ אחד" : `${r.previous.length} קבצים`;
    notes.push(r.kind === "memorial" ? `מתוכנית שנמחקה מהמחזור: ${n} להסרה` : `מהמרצה הקודם: ${n} להסרה`);
  }
  if (r.kind === "lesson" && IN_READER[r.status] && !r.title) notes.push("אין כותרת: בכותרת שבמקראה יופיע TBD");
  // a slot with nobody placed says nothing more than its badge «זמן זיכרון» (else the one sentence, on every free slot)
  if (r.status === "memorial_missing") notes.push("עמוד כותרת; החומרים עוד לא הועלו (בלוח של זמן הזיכרון)");
  // a lesson's verdicts (the badge): what came is Word, or was not read — never «not uploaded» when something was
  else if (r.status === "memorial_needs_pdf") notes.push(r.word.length === 1 ? "הועלה קובץ Word, שלא נכנס למקראה — צריך PDF; בינתיים עמוד כותרת בלבד" : `הועלו ${r.word.length} קבצי Word, שלא נכנסים למקראה — צריך PDF; בינתיים עמוד כותרת בלבד`);
  else if (r.status === "memorial_unreadable") notes.push("בינתיים עמוד כותרת בלבד");
  return (
    <li data-manifest-row={r.lesson.id} data-status={r.status} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-2">
      <span className="w-full shrink-0 text-sm text-ink-soft sm:w-44">
        <bdi>{r.when}</bdi>
      </span>
      <div className="min-w-0 flex-1 basis-48">
        <button type="button" onClick={onOpen} className="min-h-11 text-start font-bold text-navy underline-offset-4 hover:underline">
          <bdi>{r.header}</bdi>
        </button>
        {notes.length > 0 && (
          <p className="text-xs text-ink-soft">
            <Parts parts={notes} />
          </p>
        )}
      </div>
      <Badge tone={TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
    </li>
  );
}

// ------------------------------------------------------------------ the cover

function CoverPanel({ port, week, manifest, actor, notify, clear, reload }: { port: DataPort; week: Week; manifest: Manifest; actor: Actor; notify: Notify; clear: () => void; reload: () => Promise<void> }) {
  const id = useId();
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const marked = week.edition.settings.reader_cover ?? null;
  // the cover the reader opens with: a marked poster the browser could not read is not one (the schedule is)
  const shown = manifest.cover?.id ?? null;
  const markedUnread = manifest.covers.some((f) => f.id === marked && !readableFile(f));
  const upload = async (file: File) => {
    clear();
    setBusy("upload");
    setProgress(0);
    try {
      const mime = checkPicked(file, true);
      const pages = await readerPages(file, mime);
      await port.sources.upload(week.edition.id, null, file, { pages, onProgress: setProgress });
      notify("ok", "הפוסטר הועלה");
      await reload();
    } catch (e) {
      notify("error", errorMessage(e instanceof CommandError ? e.code : "upload_failed"));
    } finally {
      setBusy(null);
      setProgress(null);
    }
  };
  const mark = async (fileId: number | null) => {
    clear();
    setBusy(`mark-${fileId}`);
    try {
      await port.sources.setCover(week.edition.id, fileId);
      notify("ok", fileId == null ? "השער: עמוד לו״ז מהשבוע" : "השער נבחר");
      await reload();
    } catch (e) {
      notify("error", errorMessage(e instanceof CommandError ? e.code : null));
    } finally {
      setBusy(null);
    }
  };
  return (
    <Panel
      title="שער"
      aside={
        manifest.cover ? (
          <>
            הפוסטר: <bdi>{manifest.cover.display_name}</bdi>
          </>
        ) : markedUnread ? (
          "הפוסטר שסומן לא נקרא — השער הוא עמוד לו״ז מהשבוע"
        ) : (
          "עמוד לו״ז שנוצר מהשבוע (אין פוסטר מסומן)"
        )
      }
    >
      <p className="mb-2 text-sm text-ink-soft">
        העמוד הראשון של המקראה הוא הפוסטר של השבוע — PDF או תמונה שהמדריך/ה מעלה ומסמן/ת כאן. כל עוד אין, העמוד הראשון הוא הלו״ז, כפי שהוא בשבוע.
      </p>
      {manifest.covers.length > 0 && (
        <ul aria-label="פוסטרים" className="divide-y divide-sage/60">
          {manifest.covers.map((f: SourceFile) => (
            <FileRow
              key={f.id}
              port={port}
              week={week}
              file={f}
              actor={actor}
              notify={notify}
              reload={reload}
              pick={
                actor.isAdmin && (
                  // a poster the browser could not read cannot be the cover: its row says why
                  <input type="radio" name={`${id}-cover`} aria-label={`השער: ${f.display_name}`} checked={shown === f.id} disabled={!!busy || !readableFile(f)} onChange={() => void mark(f.id)} className="size-5 shrink-0 accent-navy" />
                )
              }
              before={!actor.isAdmin && shown === f.id && <Badge tone="ok">השער</Badge>}
            />
          ))}
        </ul>
      )}
      {actor.isAdmin && manifest.covers.length > 0 && (
        <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
          <input type="radio" name={`${id}-cover`} checked={shown == null} disabled={!!busy} onChange={() => void mark(null)} className="size-5 accent-navy" />
          בלי פוסטר: עמוד לו״ז מהשבוע
        </label>
      )}
      {actor.isAdmin && actor.canEdit && (
        <div className="mt-2">
          <input
            id={`${id}-pick`}
            type="file"
            accept={COVER_ACCEPT}
            className="peer sr-only"
            disabled={!!busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          {/* the input is 1px and clipped: the focus ring is drawn on the label that looks like the button */}
          <label
            htmlFor={`${id}-pick`}
            className={`inline-flex min-h-11 cursor-pointer items-center rounded-full border border-navy bg-card px-3 font-bold text-navy transition-colors duration-150 sm:px-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent ${busy ? "opacity-50" : "hover:bg-accent-soft"}`}
          >
            {busy === "upload" ? `מעלה… ${Math.round((progress ?? 0) * 100)}%` : "העלאת פוסטר (PDF או תמונה)"}
          </label>
        </div>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------ the running headers

function HeadersPanel({ port, week, actor, notify, clear, reload }: { port: DataPort; week: Week; actor: Actor; notify: Notify; clear: () => void; reload: () => Promise<void> }) {
  const id = useId();
  const saved = week.edition.settings.reader_headers ?? ["", ""];
  const [left, setLeft] = useState(saved[0]);
  const [right, setRight] = useState(saved[1]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setLeft(saved[0]);
    setRight(saved[1]);
  }, [saved[0], saved[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = left.trim() !== saved[0] || right.trim() !== saved[1];
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    clear();
    setBusy(true);
    try {
      await port.sources.setHeaders(week.edition.id, left, right);
      notify("ok", "הכותרות נשמרו");
      await reload();
    } catch (err) {
      notify("error", errorMessage(err instanceof CommandError ? err.code : null));
    } finally {
      setBusy(false);
    }
  };
  const help = (
    <>
      בראש כל עמוד, לסירוגין: עמוד שמאלי ועמוד ימני (בספר שנכרך מימין, העמוד האי-זוגי הוא השמאלי). למשל, אשתקד: «שבוע וולוז׳ין תשפ״ו 2026» ו«המדרשה הגבוהה עין פרת מחזור כ״ג».
      שום דבר לא נכתב מעצמו — כל עוד ריק, אין כותרות רצות.
    </>
  );
  if (!actor.isAdmin) {
    return (
      <Panel title="כותרות רצות">
        <p className="text-sm">
          {saved[0] || saved[1] ? (
            <>
              ימין: «<bdi>{saved[1] || "—"}</bdi>» · שמאל: «<bdi>{saved[0] || "—"}</bdi>»
            </>
          ) : (
            "אין כותרות רצות (המדריך/ה כותב/ת אותן כאן)."
          )}
        </p>
        <p className="mt-1 text-xs text-ink-soft">{help}</p>
      </Panel>
    );
  }
  return (
    <Panel title="כותרות רצות">
      <form onSubmit={(e) => void submit(e)} className="space-y-3" aria-label="כותרות רצות">
        {/* laid out as the spread it describes: on a right-to-left page the first field is on the right — the right (even) page */}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id={`${id}-right`} label="עמוד ימני (זוגי)">
            <input id={`${id}-right`} value={right} maxLength={120} onChange={(e) => setRight(e.target.value)} className={INPUT} />
          </Field>
          <Field id={`${id}-left`} label="עמוד שמאלי (אי-זוגי)">
            <input id={`${id}-left`} value={left} maxLength={120} onChange={(e) => setLeft(e.target.value)} className={INPUT} />
          </Field>
        </div>
        <p className="text-xs text-ink-soft">{help}</p>
        <Button kind="primary" type="submit" disabled={!dirty} busy={busy} busyLabel="שומר…">
          שמירת הכותרות
        </Button>
      </form>
    </Panel>
  );
}
