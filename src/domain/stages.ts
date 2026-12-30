// A closed lesson's five stages after it closes (DESIGN «מסך הרשת», «התא לפי
// שלב»): תשלום/הסעה · הודעה · מלווה · מקורות · מקראה — and the one next step
// «המרצים שלי» groups it by. Pure, from the lesson's own columns and the count
// of its files (readerFilesOf — the «מקראה» stage is the reader manifest's own
// verdict: «במקראה» only when a PDF or a picture the browser read is there), so the card's dots,
// the lesson panel and page, «המרצים שלי», the progress table, the tracking table and the reader's manifest
// all say the same.
import { amountText } from "./message";
import type { Approval, Lesson, PrintWhen, SourcesKind, Transport, TransportState, Week } from "./types";

export type StageKey = "pay" | "msg" | "escort" | "sources" | "reader";
/** done · open (a step to take) · waiting (on someone else) · problem (something to fix) · na (not needed). */
export type StageState = "done" | "open" | "waiting" | "problem" | "na";

export interface Stage {
  key: StageKey;
  label: string;
  state: StageState;
  note: string;
}

export const STAGE_LABEL: Record<StageKey, string> = {
  pay: "תשלום/הסעה",
  msg: "הודעת סיכום",
  escort: "מלווה",
  sources: "מקורות",
  reader: "מקראה",
};

export const TRANSPORT_LABEL: Record<Transport, string> = { none: "בלי הסעה", one_way: "הלוך", round_trip: "הלוך ושוב" };

export const SOURCES_LABEL: Record<SourcesKind, string> = {
  pending: "טרם התקבלו",
  sheet: "דף מקורות",
  presentation: "מצגת",
  sheet_presentation: "דף מקורות ומצגת",
  sheet_video: "דף מקורות וסרטון",
  none: "בלי מקורות",
  other: "אחר",
};

export const PRINT_WHEN_LABEL: Record<PrintWhen, string> = { none: "לא צריך להדפיס", before: "להדפיס מראש", same_day: "להדפיס באותו יום" };

/** The payment's word (v25: the payment's alone). */
export const APPROVAL_LABEL: Record<Approval, string> = {
  none: "לא התבקשו",
  pending: "ממתין לאישור",
  approved: "אושר",
  rejected: "לא אושר",
};

/** v25: a transport's own state, in words — the lesson page, the board, the tracking table. */
export const TRANSPORT_STATE_LABEL: Record<TransportState, string> = { none: "בלי הסעה", requested: "התבקשה", arranged: "סודרה" };

/**
 * v25: where a lesson's transport stands — none asked; «התבקשה» (a kind, logistics not yet arranged it); «סודרה»
 * (lessons.transport_arranged: a driver and a time set by logistics). No approval step.
 */
export function transportState(l: Pick<Lesson, "transport" | "transport_arranged">): TransportState {
  if (l.transport === "none") return "none";
  return l.transport_arranged ? "arranged" : "requested";
}

/**
 * The payment and the transport, as the tracking table writes them (v25: each its own state): «1,500 ₪ · אושר · טרם
 * שולם · הלוך ושוב · סודרה», «בלי תשלום · הלוך · התבקשה»; «בלי תשלום · בלי הסעה» once saved so (v30); «לא התבקשו»
 * when nothing was.
 */
export function requestStatusText(l: Pick<Lesson, "pay_amount" | "pay_none" | "transport" | "transport_arranged" | "approval" | "paid_at">): string {
  if (l.pay_amount == null && !l.pay_none && l.transport === "none") return "לא התבקשו";
  const pay =
    l.pay_amount == null
      ? "בלי תשלום"
      : `${shekels(l.pay_amount)} · ${l.approval === "approved" ? (l.paid_at ? "אושר · שולם" : "אושר · טרם שולם") : l.approval === "none" ? IMPORTED_PAY : APPROVAL_LABEL[l.approval]}`;
  const transport = l.transport === "none" ? TRANSPORT_LABEL.none : `${TRANSPORT_LABEL[l.transport]} · ${TRANSPORT_STATE_LABEL[transportState(l)]}`;
  return `${pay} · ${transport}`;
}

/** «1,500 ₪» — digits as the message writes them, and the sign. */
export function shekels(n: number): string {
  return `${amountText(n)} ₪`;
}

/** What was asked: «1,500 ₪ · הלוך ושוב», «בלי תשלום · הלוך»; null when nothing was (a volunteer, or not decided yet). */
export function requestText(l: Pick<Lesson, "pay_amount" | "transport">): string | null {
  if (l.pay_amount == null && l.transport === "none") return null;
  return `${l.pay_amount != null ? shekels(l.pay_amount) : "בלי תשלום"} · ${TRANSPORT_LABEL[l.transport]}`;
}

/**
 * What the «מקראה» stage reads of a lesson's files: its current lead speaker's PDFs and pictures the browser read
 * on upload (printable), Word files, and PDFs and pictures it could not read (unread: no page count).
 */
export interface ReaderFiles {
  printable: number;
  word: number;
  unread: number;
}
export const NO_FILES: ReaderFiles = { printable: 0, word: 0, unread: 0 };
const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * A lesson's files as the reader's manifest counts them (src/reader/model.ts): the current lead speaker's only — a
 * previous speaker's («מהמרצה הקודם») never count — split into what the PDF build merges, Word files, and files
 * the browser could not read on upload (src/reader/pages.ts: no page count — the manifest's readableFile).
 */
export function readerFilesOf(week: Pick<Week, "sourceFiles" | "lessonSpeakers">, lessonId: number): ReaderFiles {
  const lead = week.lessonSpeakers.find((x) => x.lesson_id === lessonId && x.role === "lead")?.speaker_id;
  const out = { printable: 0, word: 0, unread: 0 };
  if (lead == null) return out;
  for (const f of week.sourceFiles ?? []) {
    // a presentation (v19) is shown in the room, never printed: not the stage's
    if (f.lesson_id !== lessonId || f.speaker_id !== lead || f.kind === "presentation") continue;
    if (f.mime === WORD) out.word++;
    else if (f.page_count == null) out.unread++;
    else out.printable++;
  }
  return out;
}

/** Marked «במקראה» with nothing the PDF build can merge: «חסר קובץ», «צריך PDF» when Word files came, «צריך קובץ אחר» when they could not be read. */
const readerFileMissing = (l: Pick<Lesson, "sources_kind" | "in_reader">, files: ReaderFiles) =>
  l.in_reader && l.sources_kind !== "none" && l.sources_kind !== "presentation" && files.printable === 0;

type StageFields = Pick<
  Lesson,
  "pay_amount" | "pay_none" | "transport" | "transport_arranged" | "approval" | "paid_at" | "confirm_sent_at" | "needs_reconfirm" | "escort_roster_id" | "self_intro" | "sources_kind" | "in_reader"
>;

/** v30: neither, and the handler said so (Lesson.pay_none): the step is done. */
export const NOTHING_NEEDED = "בלי תשלום ובלי הסעה";

/** An imported archive lesson's amount: what last year's tracking sheet said — a record, never a request waiting. */
export const IMPORTED_PAY = "מגיליון המעקב של אשתקד";

/**
 * v25: is the «תשלום/הסעה» stage settled — the payment approved (or none asked, or last year's record) AND the
 * transport none or arranged? The dot and the next step both follow it.
 */
export function payStageSettled(l: Pick<StageFields, "pay_amount" | "approval" | "transport" | "transport_arranged">): boolean {
  const paySettled = l.pay_amount == null || l.approval === "approved" || l.approval === "none";
  return paySettled && transportState(l) !== "requested";
}

/**
 * The «תשלום/הסעה» stage (v25: two parts, each its own state) — nothing asked: not needed (v30: done, once saved so); the payment refused: a
 * problem (the handler's to update); the payment waiting for its approval or the transport not yet arranged by
 * logistics: waiting; else done. An amount with no request behind it (approval 'none'): only the import of last year's
 * sheet writes one — the record, not a request.
 */
function payStage(l: StageFields): Pick<Stage, "state" | "note"> {
  const transport = transportState(l);
  if (l.pay_amount == null && transport === "none") return l.pay_none ? { state: "done", note: NOTHING_NEEDED } : { state: "na", note: "לא התבקשו" };
  const payNote =
    l.pay_amount == null
      ? null
      : l.approval === "approved"
        ? l.paid_at ? "אושר ושולם" : "אושר, טרם שולם"
        : l.approval === "rejected"
          ? "התשלום לא אושר: לעדכן את הבקשה"
          : l.approval === "pending"
            ? "התשלום ממתין לאישור"
            : IMPORTED_PAY;
  const transportNote = transport === "none" ? null : transport === "arranged" ? "ההסעה סודרה" : "ההסעה התבקשה, עוד לא סודרה";
  const note = [payNote, transportNote].filter(Boolean).join(" · ");
  if (l.pay_amount != null && l.approval === "rejected") return { state: "problem", note };
  if (!payStageSettled(l)) return { state: "waiting", note };
  // last year's record alone: a record, never a step
  if (l.pay_amount != null && l.approval === "none" && transport === "none") return { state: "na", note };
  return { state: "done", note };
}

/** The five stages of a closed lesson, in the card's order; `files`: readerFilesOf(week, l.id). */
export function stagesOf(l: StageFields, files: ReaderFiles): Stage[] {
  const stage = (key: StageKey, state: StageState, note: string): Stage => ({ key, label: STAGE_LABEL[key], state, note });
  const p = payStage(l);
  const pay = stage("pay", p.state, p.note);
  // the message waits for the payment's decision (mark_confirm_sent refuses it); never for the transport — the
  // message says logistics will arrange it (v25)
  const msg = l.needs_reconfirm
    ? stage("msg", "problem", "השיעור השתנה: לעדכן את המרצה")
    : l.confirm_sent_at
      ? stage("msg", "done", "נשלחה")
      : l.approval === "pending"
        ? stage("msg", "waiting", "מחכה לאישור התשלום")
        : l.approval === "rejected"
          ? stage("msg", "waiting", "מחכה לעדכון בקשת התשלום")
          : stage("msg", "open", "טרם נשלחה");
  const escort =
    l.escort_roster_id != null
      ? stage("escort", "done", l.self_intro ? "שובץ/ה · הצגה עצמית" : "שובץ/ה")
      : l.self_intro
        ? stage("escort", "done", "הצגה עצמית")
        : stage("escort", "open", "חסר/ה");
  const sources =
    l.sources_kind === "pending" ? stage("sources", "open", "טרם התקבלו") : stage("sources", "done", SOURCES_LABEL[l.sources_kind]);
  const reader =
    l.sources_kind === "none" || l.sources_kind === "presentation"
      ? stage("reader", "na", "אין מה להדפיס")
      : l.in_reader
        ? files.printable > 0
          ? stage("reader", "done", "במקראה")
          : stage("reader", "open", files.word > 0 ? "צריך PDF" : files.unread > 0 ? "צריך קובץ אחר" : "חסר קובץ")
        : l.sources_kind === "pending"
          ? stage("reader", "open", "מחכה למקורות")
          : stage("reader", "open", "עוד לא סומן למקראה");
  return [pay, msg, escort, sources, reader];
}

/**
 * What reopen_lesson erases with the speaker (CONTRACT: the stages were theirs, and start over), as the
 * reopen confirmation lists it — empty when no stage holds anything yet. Transport details count whenever a
 * transport was asked: they live apart (transport_details) and go with it.
 */
export function reopenLoses(
  l: Pick<Lesson, "pay_amount" | "transport" | "confirm_sent_at" | "escort_roster_id" | "self_intro" | "escort_note" | "sources_kind" | "print_when" | "sources_note" | "presentation_url" | "in_reader">,
): string[] {
  const out: string[] = [];
  if (l.transport !== "none") out.push(l.pay_amount != null ? "בקשת התשלום וההסעה, ופרטי ההסעה" : "בקשת ההסעה ופרטיה");
  else if (l.pay_amount != null) out.push("בקשת התשלום");
  if (l.confirm_sent_at) out.push("הסימון שהודעת הסיכום נשלחה");
  if (l.escort_roster_id != null || l.self_intro || l.escort_note) out.push("המלווה");
  if (l.sources_kind !== "pending" || l.print_when !== "none" || l.sources_note || l.presentation_url || l.in_reader) out.push("המקורות");
  return out;
}

/** Said beside a slot's step (or in place of «הכול מוכן») while logistics have not arranged its transport (the review, M3). */
export const TRANSPORT_WAIT = "ההסעה מחכה לסידור של הלוגיסטיקה";

/** What the handler does next with a closed lesson — «המרצים שלי» groups by it (null: everything is in place). */
export type LessonStep = "payment" | "reconfirm" | "send" | "escort" | "sources";

/**
 * In this order: the payment not settled (v25, the review M3: waiting for its approval, or refused — an amount's; a
 * transport logistics have not arranged yet holds none of the handler's own steps: the dot waits for it,
 * payStageSettled, and the slot says it beside the step — TRANSPORT_WAIT), the speaker to be told again, the message
 * to send, an escort, the sources — not received yet, or marked «במקראה» with no PDF or picture uploaded that the
 * reader can print (`files`: readerFilesOf(week, l.id)).
 */
export function nextLessonStep(l: StageFields, files: ReaderFiles): LessonStep | null {
  if (l.pay_amount != null && (l.approval === "pending" || l.approval === "rejected")) return "payment";
  if (l.needs_reconfirm) return "reconfirm";
  if (!l.confirm_sent_at) return "send";
  if (l.escort_roster_id == null && !l.self_intro) return "escort";
  if (l.sources_kind === "pending" || readerFileMissing(l, files)) return "sources";
  return null;
}
