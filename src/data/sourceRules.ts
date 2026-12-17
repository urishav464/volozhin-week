// The sources' files, in the browser (milestone 5ב-1): the path convention, the
// four accepted types and the size, the stored name, the display name, and the
// rule that puts a lesson in the reader when its first file arrives — the same
// as app.source_path_re, app.source_mime_ok, app.source_refusal and
// public.register_source_file in supabase/schema.sql «Milestone 5ב-1», so the
// demo (src/data/engine.ts) refuses exactly what production refuses
// (tests/parity runs the same uploads through both).
import type { Lesson, SourceFile, SourceKind, SourceMime } from "../domain/types";
import { CommandError } from "./commands";
import { cleanLine } from "./speakerRules";
import { readerKind } from "./stageRules";

export const SOURCES_BUCKET = "sources";
/** The bucket's file_size_limit: 25 MB. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
export const DISPLAY_NAME_MAX = 200;
export const MAX_PAGES = 5000;

export const PDF: SourceMime = "application/pdf";
export const DOCX: SourceMime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** v19: a PowerPoint file — only ever a presentation (source_files_pptx_kind), never a source. */
export const PPTX: SourceMime = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
/** What a source may be: four types. */
export const SOURCE_MIMES: readonly SourceMime[] = [PDF, "image/png", "image/jpeg", DOCX];
/** What the bucket takes (v19): the four and a pptx — the bucket's allowed_mime_types, source_files_mime_check. */
export const BUCKET_MIMES: readonly SourceMime[] = [PDF, "image/png", "image/jpeg", DOCX, PPTX];

/** What the file picker offers (accept=…). */
export const SOURCE_ACCEPT = ".pdf,.docx,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg," + DOCX;
export const COVER_ACCEPT = ".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg";
/** The reset, phase 5 — a lesson's presentation: the five types (a PowerPoint first, the usual one). */
export const PRESENTATION_ACCEPT = ".pptx,.pdf,.png,.jpg,.jpeg,.docx," + PPTX + ",application/pdf,image/png,image/jpeg," + DOCX;
/** The week's presentation (the cover path): any of them but Word (app.source_refusal refuses a docx there). */
export const WEEK_PRESENTATION_ACCEPT = ".pptx,.pdf,.png,.jpg,.jpeg," + PPTX + ",application/pdf,image/png,image/jpeg";

const EXT: Record<SourceMime, string> = { "application/pdf": "pdf", "image/png": "png", "image/jpeg": "jpg", [DOCX]: "docx", [PPTX]: "pptx" };

/** app.source_path_re: <edition>/<lesson|cover>/<uuid>-<safe name>.<pdf|png|jpg|jpeg|docx|pptx>. */
export const SOURCE_PATH_RE =
  /^([1-9][0-9]{0,17})\/([1-9][0-9]{0,17}|cover)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[A-Za-z0-9][A-Za-z0-9_-]{0,59}\.(pdf|png|jpg|jpeg|docx|pptx)$/;

const fail = (code: string): never => {
  throw new CommandError(code);
};

/** The path's edition, lesson (null: the poster) and extension — or null when it is not the convention. */
export function parseSourcePath(path: string): { edition: number; lesson: number | null; ext: string } | null {
  const m = SOURCE_PATH_RE.exec(path);
  if (!m) return null;
  return { edition: Number(m[1]), lesson: m[2] === "cover" ? null : Number(m[2]), ext: m[3] };
}

/** app.source_mime_ok: the type is one we take, and the extension is its own. */
export function mimeMatches(mime: string, ext: string): boolean {
  switch (mime) {
    case "application/pdf":
      return ext === "pdf";
    case "image/png":
      return ext === "png";
    case "image/jpeg":
      return ext === "jpg" || ext === "jpeg";
    case DOCX:
      return ext === "docx";
    case PPTX:
      return ext === "pptx";
    default:
      return false;
  }
}

/** A PDF or an image goes into the merged reader; a Word or PowerPoint file cannot be merged in the browser («צריך PDF»). */
export function printableMime(mime: SourceMime): boolean {
  return mime !== DOCX && mime !== PPTX;
}

/** v19: a presentation (source_files.kind) — never in the reader, the manifest, the prints or the cover. Absent kind: a source. */
export function isPresentation(f: Pick<SourceFile, "kind">): boolean {
  return f.kind === "presentation";
}

/**
 * The type of a picked file: the browser's word when it is one we take, else by the name's extension
 * (some systems give a .docx no type at all). null: not a type we take.
 */
export function mimeOfFile(f: { name: string; type: string }): SourceMime | null {
  if ((BUCKET_MIMES as readonly string[]).includes(f.type)) return f.type as SourceMime;
  const ext = /\.([A-Za-z0-9]+)$/.exec(f.name)?.[1]?.toLowerCase();
  if (f.type && f.type !== "application/octet-stream") return null;
  return ext === "pdf" ? PDF : ext === "png" ? "image/png" : ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "docx" ? DOCX : ext === "pptx" ? PPTX : null;
}

/**
 * The stored name's tail: the original name's ASCII letters, digits, «_» and «-» only (everything else — a
 * Hebrew name, spaces, dots — becomes «-», runs collapse), at most 60 characters, «file» when nothing is
 * left; and the extension of its type. Never the original name: that stays in display_name.
 */
export function safeName(original: string, mime: SourceMime): string {
  const base = original.replace(/\.[A-Za-z0-9]{1,5}$/, "");
  let s = base.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/-{2,}/g, "-").replace(/^[-_]+|[-_]+$/g, "");
  s = s.slice(0, 60).replace(/[-_]+$/, "");
  if (!/^[A-Za-z0-9]/.test(s)) s = "file";
  return `${s}.${EXT[mime]}`;
}

/** Where an upload goes: <edition>/<lesson|cover>/<uuid>-<safe name>. */
export function sourcePath(edition: number, lesson: number | null, uuid: string, original: string, mime: SourceMime): string {
  return `${edition}/${lesson ?? "cover"}/${uuid.toLowerCase()}-${safeName(original, mime)}`;
}

/**
 * What a picked file must be before it is sent, each with its own reason, the type before the size. A presentation
 * (the reset, phase 5 — the words of «העלאת מצגת»): one of the five types (presentation_bad_file — an old ppt or a
 * Keynote is none), and the week's own (the cover path) never Word (week_presentation_bad_file: the bucket refuses a
 * docx there whatever it is meant to be — app.source_refusal ≡ Engine.sourceRefusal, a path carries no kind). A source:
 * the poster a PDF or a picture (cover_bad_file), a pptx never (pptx_source — the server's own word for it is bad_file,
 * source_files_pptx_kind), else one of the four (bad_file). Then at most 25 MB (file_too_big). Every code is the
 * browser's, said before the bytes go up; the server refuses the same files with its own.
 */
export function checkPicked(f: { name: string; type: string; size: number }, cover: boolean, kind: SourceKind = "source"): SourceMime {
  const mime = mimeOfFile(f);
  if (kind === "presentation") {
    if (mime == null) fail("presentation_bad_file");
    if (cover && mime === DOCX) fail("week_presentation_bad_file");
  } else {
    if (cover && (mime == null || !printableMime(mime))) fail("cover_bad_file");
    if (mime === PPTX) fail("pptx_source");
    if (mime == null) fail("bad_file");
  }
  if (f.size > MAX_SOURCE_BYTES) fail("file_too_big");
  return mime!;
}

/**
 * The display name a picked file is registered under: its own name on one line (as register_source_file cleans
 * it), and when that is longer than the 200 characters it takes (Windows allows 255) — cut before the
 * extension, which stays: «שם ארוך מאוד….pdf». Checked before the bytes go up, never refused after.
 */
export function displayNameOf(original: string): string {
  const s = cleanLine(original, Number.MAX_SAFE_INTEGER) ?? original;
  const chars = [...s];
  if (chars.length <= DISPLAY_NAME_MAX) return s;
  const ext = /\.[A-Za-z0-9]{1,5}$/.exec(s)?.[0] ?? "";
  return `${chars.slice(0, DISPLAY_NAME_MAX - ext.length - 1).join("").trimEnd()}…${ext}`;
}

/** register_source_file's display name: one line, ≤ 200, required (bad_value). */
export function cleanDisplayName(v: string | null | undefined): string {
  return cleanLine(v, DISPLAY_NAME_MAX) ?? fail("bad_value");
}

/**
 * register_source_file's page count: what the browser read of the file as the reader would (src/reader/pages.ts) —
 * a PDF's pages (1–5000, else bad_value), a picture 1 whatever number came; null when it could not be read (the
 * reader leaves it out, «לא נקרא»); Word and PowerPoint null, always.
 */
export function pagesFor(mime: SourceMime, pages: number | null | undefined): number | null {
  if (pages != null && (!Number.isInteger(pages) || pages < 1 || pages > MAX_PAGES)) fail("bad_value");
  if (mime === DOCX || mime === PPTX || pages == null) return null;
  return mime === PDF ? pages : 1;
}

/**
 * What a lesson's sources become when a file arrives (register_source_file): «טרם התקבלו» → a sheet (a file
 * came), and the current speaker's first file puts the lesson in the reader — when its kind has something to
 * print (in_reader's own rule: never a presentation alone). A later file leaves in_reader as it is (an
 * instructor who took the lesson out of the reader meant it).
 */
export function arrived(l: Pick<Lesson, "sources_kind" | "in_reader">, first: boolean): Pick<Lesson, "sources_kind" | "in_reader"> {
  const kind = l.sources_kind === "pending" ? "sheet" : l.sources_kind;
  return { sources_kind: kind, in_reader: l.in_reader || (first && readerKind(kind)) };
}

/** «מהמרצה הקודם»: a file that arrived for a speaker who is not the lesson's lead now (or the lesson is no longer closed). */
export function fromPreviousSpeaker(f: Pick<SourceFile, "speaker_id">, lead: number | null): boolean {
  return lead == null || f.speaker_id !== lead;
}

/** Is the lesson one whose sources are printed — a closed lesson marked «להדפיס מראש» or «להדפיס באותו יום»? */
export function toPrint<L extends Pick<Lesson, "state" | "kind" | "print_when">>(l: L): l is L & { print_when: "before" | "same_day" } {
  return l.state === "closed" && l.kind === "lesson" && (l.print_when === "before" || l.print_when === "same_day");
}

/**
 * A lesson's files to print: its current lead speaker's — never a previous speaker's, never a presentation (v19: shown
 * in the room, not printed) — by id. The ONE rule of «הדפסות»: the prints page and the logistics home's task
 * (src/exports/logistics.ts printRows) and the handler's «חסר קובץ להדפסה» (src/domain/pipeline.ts) all ask it.
 */
export function printFilesOf(week: { sourceFiles?: SourceFile[]; lessonSpeakers: { lesson_id: number; speaker_id: number; role: "lead" | "co" }[] }, lessonId: number): SourceFile[] {
  const lead = week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead")?.speaker_id ?? null;
  return (week.sourceFiles ?? []).filter((f) => f.lesson_id === lessonId && !fromPreviousSpeaker(f, lead) && !isPresentation(f)).sort((a, b) => a.id - b.id);
}

/** «1.2MB», «340KB». */
export function sizeText(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  return `${Math.max(1, Math.round(bytes / 1024))}KB`;
}
