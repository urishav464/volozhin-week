// The two homes that follow the speakers, not the days («הבית לפי מרצים — שלב א», no schema change) — pure, from a loaded
// Week alone, so every device says the same. The instructor's order of work: the speakers we want → a call, then the
// speaker's availability → try to place, and close when it fits → payment and transport → on until the week is closed.
// Where a speaker stands is src/domain/mine.ts (groupOf, teamBoard — a row per closed lesson); this file only sorts
// those rows:
//   pipeRow       a row's side — my turn (and which step of «התור שלי»), waiting (and on whom), closed, declined —
//                 its one button's address (nextStep's targets), and its short stage strip;
//   traineeHome   a trainee's «המרצים שלי»: «התור שלי» in working order, «מחכה לאחרים» by whom, «נסגר», «סירבו»;
//   funnel        «תמונת מצב»: how many of the team's rows are in each group, each a link to the filtered board;
//   dayCoverage   per day: lesson slots closed, with a live candidate, open (the grid's own model) and the balance;
//   handlerCounts per handler: their rows in four coarse stages;
//   waitingForMe  what waits for THIS staff viewer: the vetting, the payment requests, speakers nobody handles.
// Steps derived here and nowhere else: «לעדכן זמינות» (needsAvailability), «לקבוע תשלום והסעה» (paymentUnasked), and
// — the review — two of the handler's own about files: «מקראה» (marked for the reader with nothing it can print: the
// sources group, once the sources were received) and «חסר קובץ להדפסה» (printFileMissing — the prints page's own rule).
// v26 («גרסה 26»): «לחזור ב-» (followUpOf — the approach's date against Israel's today: «להיום», «באיחור») and «תקוע»
// (staleDays — nothing done to the speaker for settings.stale_days, «הצעה» 7) on every row that is neither closed nor
// declined; «התור שלי» opens with «להיום» and «באיחור»; per handler, how many are late and stale, and how many
// recommendations suggested to them nobody took yet (src/domain/recommend.ts).
import type { GridModel } from "../grid/model";
import { openSlots } from "../grid/model";
import { printFilesOf, toPrint } from "../data/sourceRules";
import { DEFAULT_GENDER_TOLERANCE, unbalanced } from "../rules/balance";
import { type DecideActor, mayDecide } from "./approvals";
import { agreedPending, distinctRows, MINE_GROUPS, type MineGroup, type MineRow, nextStep, pendingPayments, type TeamBlock } from "./mine";
import { byGender } from "./names";
import { dayPath, lessonPath, pageStepOf, recommendedPath, speakerPath, type StageFilter, teamPath } from "./routes";
import { PRINT_WHEN_LABEL, readerFilesOf, STAGE_LABEL, stagesOf, TRANSPORT_WAIT, transportState } from "./stages";
import { israelDate } from "./israelTime";
import { openSuggestedTo } from "./recommend";
import { DAYS, type Day } from "./time";
import type { Approach, EditionSettings, Lesson, Week } from "./types";

// ------------------------------------------------------------------ a row's side

/** Whom a row waits for. */
export type WaitOn = "speaker" | "staff" | "logistics";

/** «מחכה לאחרים», in this order, each saying whom. */
export const WAIT_ON: readonly { on: WaitOn; label: string }[] = [
  { on: "speaker", label: "מחכים למרצה" },
  { on: "staff", label: "מחכים לצוות" },
  { on: "logistics", label: "מחכים ללוגיסטיקה" },
];

/** A step of «התור שלי». */
export type QueueStep = "call" | "retry" | "availability" | "schedule" | "pay_refused" | "pay_ask" | "reconfirm" | "send" | "escort" | "reader" | "print_file";

const GROUP_LABEL = new Map(MINE_GROUPS.map((g) => [g.group, g.label]));

/** «התור שלי», in working order. A step's words are its group's (mine.ts) wherever the group has them. */
export const QUEUE: readonly { step: QueueStep; label: string }[] = [
  { step: "call", label: GROUP_LABEL.get("to_call")! },
  { step: "retry", label: GROUP_LABEL.get("retry")! },
  { step: "availability", label: "לעדכן זמינות" },
  { step: "schedule", label: "לשבץ ולסגור שעה" },
  { step: "pay_refused", label: "התשלום לא אושר: לעדכן את הבקשה" },
  { step: "pay_ask", label: "לקבוע תשלום והסעה" },
  { step: "reconfirm", label: GROUP_LABEL.get("reconfirm")! },
  { step: "send", label: GROUP_LABEL.get("send")! },
  { step: "escort", label: GROUP_LABEL.get("escort")! },
  // the sources came and are marked for the reader, with nothing it can print: the stage's own name — each row says
  // which, in the lesson page's words («חסר קובץ», «צריך PDF», «צריך קובץ אחר»: PipeRow.detail)
  { step: "reader", label: STAGE_LABEL.reader },
  { step: "print_file", label: "חסר קובץ להדפסה" },
];

/**
 * Said once under «לקבוע תשלום והסעה»: the Week cannot tell a volunteer with no transport from a lesson nobody asked
 * anything for yet (both: no amount, no transport), so the step stands until the summary message goes out.
 */
export const PAY_ASK_NOTE = "עוד לא התבקשו תשלום או הסעה. מרצה בהתנדבות ובלי הסעה? ממשיכים מדף השיעור להודעת הסיכום.";

export type Side = "mine" | "waiting" | "closed" | "declined";

export type StripKey = "call" | "availability" | "placement" | "pay" | "summary";
/** done · now (the row's own step is here) · waiting (on someone else) · todo (not reached) · na (not needed). */
export type StripState = "done" | "now" | "waiting" | "todo" | "na";

export interface StripItem {
  key: StripKey;
  label: string;
  state: StripState;
}

/** The short strip, in the order of the work. */
export const STRIP: readonly { key: StripKey; label: string }[] = [
  { key: "call", label: "שיחה" },
  { key: "availability", label: "זמינות" },
  { key: "placement", label: "שיבוץ" },
  { key: "pay", label: "תשלום והסעה" },
  { key: "summary", label: "סיכום" },
];

/** A strip state in a word — read out with the stage's name, and drawn as its mark: never colour alone. */
export const STRIP_STATE_LABEL: Record<StripState, string> = { done: "נעשה", now: "עכשיו", waiting: "מחכה", todo: "עוד לא", na: "לא נדרש" };

/** Where the row's one button leads, as the button says it. */
export type Target = "call" | "availability" | "placement" | "speaker" | "close" | "lesson";
export const TARGET_LABEL: Record<Target, string> = {
  call: "לשיחה",
  availability: "לזמינות",
  placement: "לשיבוץ",
  speaker: "לדף המרצה",
  close: "לסגירה",
  lesson: "לשיעור",
};

/** A row of mine.ts, sorted: whose turn it is, what it waits for, its one button, its strip. */
export interface PipeRow extends MineRow {
  /** The approach, and the closed lesson when the row is one's. */
  key: string;
  side: Side;
  /** «התור שלי»: which step; null on any other side. */
  step: QueueStep | null;
  /** «מחכה לאחרים»: for whom; null on any other side. */
  waitOn: WaitOn | null;
  /** What stands, in a few words — the step's, or what the row waits for (a speaker's words in the speaker's gender). */
  reason: string;
  /**
   * What the row's own state adds to its step, in words another page already says: the reader's verdict on the lesson
   * page («חסר קובץ», «צריך PDF», «צריך קובץ אחר»), when a lesson is printed («להדפיס מראש», «להדפיס באותו יום»). null: nothing to add.
   */
  detail: string | null;
  target: Target;
  to: string;
  strip: StripItem[];
  /** v25: a transport logistics have not arranged yet — said beside the row's own step, whatever it is. */
  transportWait: boolean;
  /** v26: «לחזור ב-» against today (followUpOf) — null on a closed or declined row, or with no date (or no clock given). */
  followUp: FollowUp | null;
  /** v26: «תקוע» — how many whole days nothing was done to the speaker, when at least the edition's N; else null. */
  stale: number | null;
}

// ------------------------------------------------------------------ v26: «לחזור ב-» and «תקוע»

/** «תקוע» after this many days with nothing done — the «הצעה» while settings.stale_days is unset. */
export const STALE_DAYS = 7;

export function staleDaysOf(settings: Pick<EditionSettings, "stale_days">): number {
  return settings.stale_days ?? STALE_DAYS;
}

/** «לחזור ב-» against Israel's today: due today, overdue, or later. */
export type FollowUp = "today" | "late" | "later";

export function followUpOf(a: Pick<Approach, "follow_up_on">, nowIso: string): FollowUp | null {
  if (!a.follow_up_on) return null;
  const today = israelDate(nowIso);
  return a.follow_up_on === today ? "today" : a.follow_up_on < today ? "late" : "later";
}

const DAY_MS = 86_400_000;

/** Whole days since the approach was last touched, when at least `days` (else null; unknown — never stale). */
export function staleFor(a: Pick<Approach, "touched_at">, nowIso: string, days: number): number | null {
  if (!a.touched_at) return null;
  const idle = Math.floor((Date.parse(nowIso) - Date.parse(a.touched_at)) / DAY_MS);
  return Number.isFinite(idle) && idle >= days ? idle : null;
}

/** «לחזור ב-» in words: «להיום», «באיחור», or the date — d.m, as the screens write a date. */
export function followUpText(a: Pick<Approach, "follow_up_on">, nowIso: string): string | null {
  const f = followUpOf(a, nowIso);
  if (!f || !a.follow_up_on) return null;
  const [, m, d] = a.follow_up_on.split("-").map(Number);
  return f === "today" ? "לחזור היום" : f === "late" ? `לחזור ב-${d}.${m} (באיחור)` : `לחזור ב-${d}.${m}`;
}

/** «תקוע» in words. */
export function staleText(days: number): string {
  return `תקוע — ${days === 1 ? "יום אחד" : `${days} ימים`} בלי תזוזה`;
}

/** The clock and the edition's N the rows are read against (none given: no row is late or stale). */
export interface RowClock {
  now: string;
  staleDays: number;
}

/** Has anyone written a word of this speaker's availability this edition (any row: «יכול/ה» or «לא»)? */
export function hasAvailability(week: Pick<Week, "slotAvailability">, speakerId: number): boolean {
  return week.slotAvailability.some((v) => v.speaker_id === speakerId);
}

/**
 * «לעדכן זמינות»: we talked (the call's result is «שוחחנו» or «הסכים/ה»), the speaker teaches no closed lesson yet, and
 * nobody wrote a word of their availability — so there is nothing to place them by. Any availability row ends it: the
 * row falls back to its group. The review: not while they are already proposed in a slot (a live pitch — that slot IS
 * where they may be placed: closing it is the step, M1), and never for a speaker the instructor refused (nothing of
 * theirs is my turn: the row waits for the staff, M2).
 */
export function needsAvailability(week: Pick<Week, "slotAvailability">, row: Pick<MineRow, "approach" | "closed" | "live" | "speaker">): boolean {
  const { status } = row.approach;
  return (
    (status === "approached" || status === "positive") &&
    row.closed.length === 0 &&
    row.live.length === 0 &&
    row.speaker.vetted !== "rejected" &&
    !hasAvailability(week, row.approach.speaker_id)
  );
}

/**
 * «לקבוע תשלום והסעה»: a closed lesson whose next step is the summary message, with no amount and no transport asked —
 * the message tells the speaker both, so they are settled first. The message sent, or anything asked, ends it.
 */
export function paymentUnasked(row: Pick<MineRow, "group" | "lesson">): boolean {
  const l = row.lesson;
  return row.group === "send" && !!l && l.pay_amount == null && l.transport === "none";
}

/**
 * «חסר קובץ להדפסה» (the review, M4): the lesson is printed ahead or on the day and its speaker's files hold nothing to
 * print — the prints page's own rule (src/data/sourceRules.ts toPrint, printFilesOf: what the logistics' «הדפסות» counts
 * as «בלי קבצים», and waits for the handler to bring).
 */
export function printFileMissing(week: Pick<Week, "sourceFiles" | "lessonSpeakers">, l: Lesson): boolean {
  return toPrint(l) && printFilesOf(week, l.id).length === 0;
}

/** A row's step of «התור שלי» (null: not my turn — waiting, closed or declined). */
function queueStep(week: Pick<Week, "slotAvailability" | "sourceFiles" | "lessonSpeakers">, row: MineRow): QueueStep | null {
  if (needsAvailability(week, row)) return "availability";
  switch (row.group) {
    case "to_call":
      return "call";
    case "retry":
      return "retry";
    case "to_schedule":
      return "schedule";
    case "payment":
      // refused: the handler's to update; waiting for its decision: logistics'
      return row.lesson?.approval === "rejected" ? "pay_refused" : null;
    case "send":
      return paymentUnasked(row) ? "pay_ask" : "send";
    case "reconfirm":
    case "escort":
      return row.group;
    case "sources":
      // not received yet: the speaker's to send; received and marked for the reader with nothing it can print: mine (M3)
      return row.lesson && row.lesson.sources_kind !== "pending" ? "reader" : null;
    case "closed":
      // every stage in place — but a lesson to print with no file is still the handler's to bring (M4)
      return row.lesson && printFileMissing(week, row.lesson) ? "print_file" : null;
    default:
      return null;
  }
}

/** What a row's state adds to its step's words (PipeRow.detail). */
function detailOf(week: Pick<Week, "sourceFiles" | "lessonSpeakers">, row: MineRow, step: QueueStep | null): string | null {
  const l = row.lesson;
  if (!l) return null;
  // the reader stage's note: the very words the lesson page's «מקורות ומצגת» step says
  if (step === "reader") return stagesOf(l, readerFilesOf(week, l.id))[4].note;
  if (step === "print_file") return PRINT_WHEN_LABEL[l.print_when];
  return null;
}

/** Whom a row that is not my turn waits for (null: nobody — closed, or declined). */
function waitOn(row: MineRow): WaitOn | null {
  switch (row.group) {
    case "awaiting": // talked, their answer is theirs
    case "sources": // not received yet (queueStep took the rest): the speaker's to send
      return "speaker";
    case "agreed": // the vetting is the staff's
      return "staff";
    case "payment": // the decision is logistics'
      return "logistics";
    case "closed":
      // every step of mine done — but a transport asked and not arranged still waits for logistics
      return row.lesson && transportState(row.lesson) === "requested" ? "logistics" : null;
    default:
      return null;
  }
}

/** What a waiting row waits for, in words. */
function waitReason(row: MineRow): string {
  const g = row.speaker.gender;
  switch (row.group) {
    case "awaiting":
      return GROUP_LABEL.get("awaiting")!;
    case "sources":
      return GROUP_LABEL.get("sources")!;
    case "agreed":
      return row.speaker.vetted === "rejected"
        ? `${byGender(g, "הסכים", "הסכימה")}, ${byGender(g, "לא אושר", "לא אושרה")} על ידי המדריך/ה`
        : `${byGender(g, "הסכים", "הסכימה")}, ${byGender(g, "ממתין", "ממתינה")} לאישור`;
    case "payment":
      return "התשלום ממתין להחלטה";
    default:
      return TRANSPORT_WAIT;
  }
}

/** The one button: nextStep's targets (mine.ts), and the two derived steps' own. */
function buttonOf(row: MineRow, step: QueueStep | null): { target: Target; to: string } {
  const id = row.speaker.id;
  if (step === "availability") return { target: "availability", to: speakerPath(id, "availability") };
  if (step === "pay_ask" && row.lesson) return { target: "lesson", to: lessonPath(row.lesson.id, "pay") };
  // the files are uploaded in «מקורות ומצגת»
  if (step === "print_file" && row.lesson) return { target: "lesson", to: lessonPath(row.lesson.id, "sources") };
  const next = nextStep(row.group);
  switch (next) {
    case "call":
      return { target: "call", to: speakerPath(id, "call") };
    case "close": {
      // the first cell they are pitched in, else where they may be placed
      const first = row.live[0];
      return first ? { target: "close", to: lessonPath(first.lesson_id, "close") } : { target: "placement", to: speakerPath(id, "placement") };
    }
    case "payment":
    case "reconfirm":
    case "send":
    case "escort":
    case "sources":
      return row.lesson ? { target: "lesson", to: lessonPath(row.lesson.id, pageStepOf(next)) } : { target: "speaker", to: speakerPath(id) };
    case "lesson":
      // nothing of mine left: the lesson — at the transport, while logistics have not arranged it
      return row.lesson ? { target: "lesson", to: lessonPath(row.lesson.id, transportState(row.lesson) === "requested" ? "pay" : null) } : { target: "speaker", to: speakerPath(id) };
    default:
      // accept, vet, and a speaker who declined: their page
      return { target: "speaker", to: speakerPath(id) };
  }
}

/** The five-stage strip of a row: a closed lesson's from its stages (stages.ts), before one from where the call stands. */
function stripOf(week: Pick<Week, "slotAvailability" | "sourceFiles" | "lessonSpeakers">, row: MineRow, step: QueueStep | null): StripItem[] {
  const state: Record<StripKey, StripState> = { call: "todo", availability: "todo", placement: "todo", pay: "todo", summary: "todo" };
  const l: Lesson | undefined = row.lesson;
  if (l) {
    const [pay, msg] = stagesOf(l, readerFilesOf(week, l.id));
    state.call = state.availability = state.placement = "done";
    state.pay = step === "pay_ask" ? "now" : pay.state === "problem" ? "now" : pay.state === "waiting" ? "waiting" : pay.state === "na" ? "na" : "done";
    state.summary = msg.state === "done" ? "done" : msg.state === "waiting" ? "waiting" : step === "send" || step === "reconfirm" ? "now" : "todo";
  } else if (row.approach.status === "declined") {
    state.call = "done";
    state.availability = state.placement = state.pay = state.summary = "na";
  } else {
    const { status } = row.approach;
    // a slot they are proposed in says when they can come, as a written word of availability does (M1)
    const known = hasAvailability(week, row.speaker.id) || row.live.length > 0;
    state.call = status === "positive" ? "done" : status === "approached" ? "waiting" : "now";
    if (status === "approached" || status === "positive") state.availability = known ? "done" : step === "availability" ? "now" : "todo";
    // agreed: to place (mine) once approved; waiting for the vetting — or refused by it (M2) — until then
    if (status === "positive" && step !== "availability") state.placement = row.group === "to_schedule" ? "now" : "waiting";
  }
  return STRIP.map((s) => ({ ...s, state: state[s.key] }));
}

/** One row of mine.ts, sorted (v26: against `clock`, its «לחזור ב-» and «תקוע»). */
export function pipeRow(week: Pick<Week, "slotAvailability" | "sourceFiles" | "lessonSpeakers">, row: MineRow, clock?: RowClock): PipeRow {
  const step = row.group === "declined" ? null : queueStep(week, row);
  const on = step == null && row.group !== "declined" ? waitOn(row) : null;
  const side: Side = row.group === "declined" ? "declined" : step != null ? "mine" : on != null ? "waiting" : "closed";
  const reason =
    step != null ? QUEUE.find((q) => q.step === step)!.label : on != null ? waitReason(row) : (GROUP_LABEL.get(row.group) ?? "");
  return {
    ...row,
    key: `${row.approach.id}:${row.lesson?.id ?? ""}`,
    side,
    step,
    waitOn: on,
    reason,
    detail: detailOf(week, row, step),
    ...buttonOf(row, step),
    strip: stripOf(week, row, step),
    // beside the row's own step; where the transport IS what the row waits for, the reason already says it
    transportWait: !!row.lesson && transportState(row.lesson) === "requested" && !(on === "logistics" && row.group === "closed"),
    // v26: only a row still in the work — neither closed nor declined
    followUp: clock && (side === "mine" || side === "waiting") ? followUpOf(row.approach, clock.now) : null,
    stale: clock && (side === "mine" || side === "waiting") ? staleFor(row.approach, clock.now, clock.staleDays) : null,
  };
}

/** The board's rows as «כל הצוות» lists them: never a retired speaker (filters.ts filterTeam). */
function shown(rows: readonly MineRow[]): MineRow[] {
  return rows.filter((r) => !r.speaker.retired);
}

// ------------------------------------------------------------------ «המרצים שלי»

/** v26: «התור שלי» opens with these two — the rows whose «לחזור ב-» is today, then those past it. */
export const DUE: readonly { key: "today" | "late"; label: string }[] = [
  { key: "today", label: "להיום" },
  { key: "late", label: "באיחור" },
];

export interface TraineeHome {
  /** Every row of mine. */
  rows: PipeRow[];
  /**
   * v26: «להיום» and «באיחור» — at the top of «התור שלי», those that have rows. A row due is here, not under its step
   * (or under whom it waits for): coming back to the speaker is my turn now.
   */
  due: { key: "today" | "late"; label: string; rows: PipeRow[] }[];
  /** «התור שלי»: the steps that have rows, in working order. */
  queue: { step: QueueStep; label: string; rows: PipeRow[] }[];
  /** «מחכה לאחרים»: by whom, those that have rows. */
  waiting: { on: WaitOn; label: string; rows: PipeRow[] }[];
  closed: PipeRow[];
  declined: PipeRow[];
}

/**
 * A handler's rows of the team's board (mine.ts teamBoard), sorted into the home's parts — never a retired speaker's
 * (the review, L1: as «כל הצוות» and the funnel leave them out, so the status line's numbers are their links' lists).
 */
export function traineeHome(week: Week, mine: readonly MineRow[], now: string = new Date().toISOString()): TraineeHome {
  const rows = shown(mine).map((r) => pipeRow(week, r, { now, staleDays: staleDaysOf(week.edition.settings) }));
  const due = (r: PipeRow) => r.followUp === "today" || r.followUp === "late";
  return {
    rows,
    due: DUE.map((d) => ({ ...d, rows: rows.filter((r) => r.followUp === d.key) })).filter((d) => d.rows.length > 0),
    queue: QUEUE.map((q) => ({ ...q, rows: rows.filter((r) => r.step === q.step && !due(r)) })).filter((q) => q.rows.length > 0),
    waiting: WAIT_ON.map((w) => ({ ...w, rows: rows.filter((r) => r.waitOn === w.on && !due(r)) })).filter((w) => w.rows.length > 0),
    closed: rows.filter((r) => r.side === "closed"),
    declined: rows.filter((r) => r.side === "declined"),
  };
}

// ------------------------------------------------------------------ the coarse stages

export type CoarseStage = "call" | "place" | "after" | "closed";

/** Four coarse stages a row is in by its group — «לפי חניך/ה»'s columns and the trainee's status line. */
export const COARSE: readonly { key: CoarseStage; label: string; groups: readonly MineGroup[] }[] = [
  { key: "call", label: "שיחה", groups: ["to_call", "retry", "awaiting"] },
  { key: "place", label: "זמינות ושיבוץ", groups: ["agreed", "to_schedule"] },
  { key: "after", label: "אחרי סגירה", groups: ["payment", "reconfirm", "send", "escort", "sources"] },
  { key: "closed", label: GROUP_LABEL.get("closed")!, groups: ["closed"] },
];

/** A group's coarse stage (null: «סירבו» — and «הוצעו לי», which is nobody's row). */
export function coarseOf(group: MineGroup): CoarseStage | null {
  return COARSE.find((c) => c.groups.includes(group))?.key ?? null;
}

/** Does a row's group answer the address's `stage=` — the group itself, or its coarse stage? */
export function stageMatches(group: MineGroup, stage: StageFilter): boolean {
  return group === stage || coarseOf(group) === stage;
}

/** `stage=` in words, for the list's chip. */
export function stageLabel(stage: StageFilter): string {
  return COARSE.find((c) => c.key === stage)?.label ?? GROUP_LABEL.get(stage as MineGroup) ?? stage;
}

const zero = (): Record<CoarseStage, number> => ({ call: 0, place: 0, after: 0, closed: 0 });

/** How many rows are in each coarse stage (a row that declined is in none). */
export function coarseCounts(rows: readonly Pick<MineRow, "group">[]): Record<CoarseStage, number> {
  const out = zero();
  for (const r of rows) {
    const c = coarseOf(r.group);
    if (c) out[c]++;
  }
  return out;
}

// ------------------------------------------------------------------ «תמונת מצב»

type Board = { owners: TeamBlock[]; unowned: MineRow[] };

/**
 * «בלי אחראי/ת» as «כל הצוות» lists it and «מחכה לי» counts it (the review, L2): speakers in process whom nobody
 * handles — never one who declined (nothing is left to take; they are listed only when the board is asked for «סירבו»).
 */
export function unownedInProcess(rows: readonly MineRow[]): MineRow[] {
  return shown(rows).filter((r) => r.group !== "declined");
}

export interface FunnelStage {
  group: MineGroup;
  label: string;
  count: number;
  /** «מרצים ← כל הצוות», that group alone. */
  to: string;
}

/** The team's groups a row can be in, in the order of the work (mine.ts — «הוצעו לי» is nobody's row). */
const FUNNEL_GROUPS = MINE_GROUPS.filter((g) => g.group !== "offered");

/**
 * The funnel: how many of the whole team's rows — every handler's and «בלי אחראי/ת» — are in each group; the counts add
 * up to the board's rows, and each is the list its link opens.
 */
export function funnel(board: Board): FunnelStage[] {
  const rows = shown(distinctRows([...board.owners.flatMap((o) => o.rows), ...board.unowned]));
  return FUNNEL_GROUPS.map((g) => ({
    group: g.group,
    label: g.label,
    count: rows.filter((r) => r.group === g.group).length,
    to: teamPath({ stage: g.group as StageFilter }),
  }));
}

export interface DayCoverage {
  day: Day;
  /** Closed lessons (a parallel pair is two). */
  closed: number;
  /** Drafts with a live candidate. */
  candidate: number;
  /** Free cells, and drafts nobody is pitched for. */
  open: number;
  total: number;
  /** The closed lessons' women and men (a co-taught lesson splits its 1 — src/rules/balance.ts). */
  women: number;
  men: number;
  /** Further apart than the tolerance («לא מאוזן»: the day header's rule). */
  unbalanced: boolean;
  /** «ימים», that day. */
  to: string;
}

/** Each day's lesson slots — closed, with a live candidate, open — from the grid's own model, and its closed lessons' balance. */
export function dayCoverage(model: GridModel): DayCoverage[] {
  const tolerance = model.week.edition.settings.gender_tolerance ?? DEFAULT_GENDER_TOLERANCE;
  return DAYS.map((day) => {
    const slots = openSlots(model, day);
    const closed = model.week.lessons.filter((l) => l.day === day && l.kind === "lesson" && l.state === "closed").length;
    const candidate = slots.filter((o) => o.candidates > 0).length;
    const open = slots.length - candidate;
    const b = model.days[day].balance.closed;
    return { day, closed, candidate, open, total: closed + slots.length, women: b.f, men: b.m, unbalanced: unbalanced(b, tolerance), to: dayPath(day) };
  });
}

/** The week's lesson slots: how many are closed, of how many. */
export function weekCoverage(days: readonly Pick<DayCoverage, "closed" | "total">[]): { closed: number; total: number } {
  return { closed: days.reduce((n, d) => n + d.closed, 0), total: days.reduce((n, d) => n + d.total, 0) };
}

export interface HandlerCount {
  id: number;
  name: string;
  color: string;
  counts: Record<CoarseStage, number>;
  /** The rows in the four stages (who declined is in none). */
  total: number;
  /** Their block in «מרצים ← כל הצוות». */
  to: string;
  /**
   * v26: the recommendations suggested to them that nobody took yet, their speakers whose «לחזור ב-» passed and those
   * «תקוע» — each with the list it opens (0 without a week and a clock).
   */
  suggested: { count: number; to: string };
  late: { count: number; to: string };
  stale: { count: number; to: string };
}

/** «לפי חניך/ה»: each handler, in the team's order, with their rows in each coarse stage — and (v26, given the week and a clock) their flags. */
export function handlerCounts(board: Board, week?: Week, now?: string): HandlerCount[] {
  const clock = week && now ? { now, staleDays: staleDaysOf(week.edition.settings) } : undefined;
  return board.owners.map((o) => {
    const rows = shown(o.rows);
    const counts = coarseCounts(rows);
    // a speaker once: their rows share one approach
    const flagged = (f: (r: PipeRow) => boolean) =>
      clock && week ? new Set(rows.map((r) => pipeRow(week, r, clock)).filter(f).map((r) => r.approach.id)).size : 0;
    return {
      id: o.id, name: o.name, color: o.color, counts, total: COARSE.reduce((n, c) => n + counts[c.key], 0), to: teamPath({ handler: o.id }),
      suggested: { count: week ? openSuggestedTo(week, o.id).length : 0, to: recommendedPath({ to: o.id, open: true }) },
      late: { count: flagged((r) => r.followUp === "late"), to: teamPath({ handler: o.id, flag: "late" }) },
      stale: { count: flagged((r) => r.stale != null), to: teamPath({ handler: o.id, flag: "stale" }) },
    };
  });
}

export interface WaitingItem {
  key: "vetting" | "payments" | "unowned";
  count: number;
  label: string;
  to: string;
}

/**
 * «מחכה לי»: what waits for THIS viewer, each a link, none with a count of 0 — the speakers who agreed and wait for the
 * vetting (a global admin's: the rule of public.vet_speakers and of the approvals page), the payment requests (who may
 * decide them: mayDecide, the header badge's rule), and the speakers in process whom nobody handles.
 */
export function waitingForMe(week: Week, board: Board, actor: DecideActor): WaitingItem[] {
  const vetting = actor.global ? agreedPending(week).length : 0;
  const payments = mayDecide(actor, week.edition) ? pendingPayments(week).length : 0;
  const unowned = unownedInProcess(board.unowned).length;
  const items: WaitingItem[] = [
    { key: "vetting", count: vetting, label: vetting === 1 ? "מרצה אחד/ת הסכים/ה ומחכה לאישור שלך" : `${vetting} מרצים הסכימו ומחכים לאישור שלך`, to: "/approvals" },
    { key: "payments", count: payments, label: payments === 1 ? "בקשת תשלום אחת מחכה להחלטה שלך" : `${payments} בקשות תשלום מחכות להחלטה שלך`, to: "/approvals" },
    { key: "unowned", count: unowned, label: unowned === 1 ? "מרצה אחד/ת בתהליך בלי אחראי/ת" : `${unowned} מרצים בתהליך בלי אחראי/ת`, to: teamPath({ handler: "none" }) },
  ];
  return items.filter((i) => i.count > 0);
}
