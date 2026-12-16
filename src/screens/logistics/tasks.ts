// The logistics home's tasks (the reset, phase 4; the logistics areas; שלב ו — the home as a dashboard,
// LogisticsHome.tsx and the pure dashboard.ts) — pure, from the loaded Week and the two reads the home makes once each:
// the rota (public.load_rota) and מכריכה לכריכה (public.load_kk). No personal-data read (שלב ו): the transports' state
// is the lesson's own (v25 `transport_arranged`, in the Week), and the requests and the transports are counted only for
// whom they are the edition's to follow (maySeeTransports — a real live edition), without reading get_transports_for.
// A task is
//   done     what it asks is there («כל הספרים הוזמנו»);
//   open     something is left, said in numbers («2 ספרים עוד לא הוזמנו»);
//   empty    nothing to do yet — no cohorts, no books, no transport asked: never a false «done»;
//   unknown  its read failed («לא נטען»), or the requests and transports outside a real live edition («לא זמין במחזור הזה»).
// A failed read turns only its own tasks unknown. Each task links to the page that does it. Every count is one of the
// rules the pages themselves use (rotaWarnings, pendingPayments, printRows, paymentRows, boardCounts, the reader's
// manifest, escortable, kkStatus, v24 shoppingOf, staffOfShift) — nothing here decides anything of its own. שלב ו: each
// open or done task also says how much of it is done in its own units (`progress` — the stages' percentages,
// dashboard.ts) and how many are left in the unit its area card's big number counts (`left`); DECISIONS «שלב ו» has
// the units task by task. «הבית לפי מרצים»: each task also says whose turn it is (`waitingOn`, WAITING_ON) — the home
// lists under «הדבר הבא» only what is logistics' own to do, and the rest under «מחכה לאחרים», saying for whom.
import type { KkData } from "../../data/kk";
import { type RotaData, staffKnown } from "../../data/rota";
import { escortable } from "../../domain/escorts";
import { daysToWeek, israelMoment } from "../../domain/israelTime";
import { kkStatus } from "../../domain/kk";
import { kkWindowState } from "../../domain/kkWindow";
import { pendingPayments } from "../../domain/mine";
import { byCohortOrder, canDrive, cohortHelps, presenceMarked, rotaSlots } from "../../domain/rota";
import { rotaWarnings } from "../../domain/rotaWarnings";
import type { Week } from "../../domain/types";
import { paymentRows, printRows } from "../../exports/logistics";
import { prepCounts, shoppingOf, staffOfShift } from "../../exports/rota";
import { todayColumn } from "../../offline/view";
import { filesAfterSent, readerManifest, readerRows } from "../../reader/model";
import { logisticsPath, type PageKey } from "./areas";
import { boardCounts } from "./lanes";

export type TaskState = "done" | "open" | "empty" | "unknown";
export type TaskKey =
  | "requests" | "drivers" | "payments" | "presence" | "assign" | "staff" | "prep" | "shopping" | "catering" | "escorts" | "signups" | "books" | "prints" | "reader";

/** Whose turn an open task is: logistics' own, the lesson's handler's, the staff's (the edition's admins), the speaker's. */
export type TaskParty = "logistics" | "handler" | "staff" | "speaker";

/**
 * Whom each task waits for, from what it needs (DECISIONS «הבית לפי מרצים — שלב א»): every page logistics fill
 * themselves is theirs — the cohorts' numbers, the duties, the staff's shifts, the escorts, the registration and the
 * books, the payments' decision and «שולם», the transports, the shopping, the reader's sending, Saturday night and the
 * caterer. «הדפסות» alone waits for others: a lesson to print with no file needs its handler to upload what the speaker
 * sends. No task waits for the staff today.
 */
export const WAITING_ON: Record<TaskKey, readonly TaskParty[]> = {
  presence: ["logistics"],
  assign: ["logistics"],
  staff: ["logistics"],
  escorts: ["logistics"],
  signups: ["logistics"],
  books: ["logistics"],
  requests: ["logistics"],
  drivers: ["logistics"],
  payments: ["logistics"],
  shopping: ["logistics"],
  prints: ["handler", "speaker"],
  reader: ["logistics"],
  prep: ["logistics"],
  catering: ["logistics"],
};

/** «ל…» — whom a task waits for, as the line says it. */
const PARTY_TO: Record<TaskParty, string> = { logistics: "ללוגיסטיקה", handler: "למי שמטפל/ת בשיעור", staff: "לצוות המחזור", speaker: "למרצה" };

/** Is the task logistics' own turn (nobody else to wait for)? */
export function ourTurn(t: Pick<Task, "waitingOn">): boolean {
  return t.waitingOn.every((p) => p === "logistics");
}

/** «מחכה למי שמטפל/ת בשיעור ולמרצה» — whom a task that is not logistics' turn waits for. */
export function waitingText(t: Pick<Task, "waitingOn">): string {
  return `מחכה ${t.waitingOn.filter((p) => p !== "logistics").map((p) => PARTY_TO[p]).join(" ו")}`;
}

export interface Task {
  key: TaskKey;
  /** The task's name — said before its line where its page has more than one task. */
  title: string;
  state: TaskState;
  /** What stands, in a line («2 ספרים עוד לא הוזמנו»). */
  line: string;
  /** The page that does it (areas.ts). */
  page: PageKey;
  /** That page's address. */
  to: string;
  /**
   * שלב ו: how much of it is done, in its own units (an open task's `done` is always below its `of`; a done task's may
   * be 0 of 0 — nothing was needed). null while it is empty or unknown: nothing to count.
   */
  progress: { done: number; of: number } | null;
  /** שלב ו: how many are left, in the unit its area card's big number counts (null: nothing to count). */
  left: number | null;
  /** Whose turn it is while it is open (WAITING_ON): logistics alone — theirs; anyone else — «מחכה לאחרים». */
  waitingOn: readonly TaskParty[];
}

export interface TasksInput {
  week: Week;
  /** public.load_rota; null: the read failed. */
  rota: RotaData | null;
  /** public.load_kk; null: the read failed. */
  kk: KkData | null;
  /**
   * maySeeTransports(actor, edition): the edition's requests and transports are this viewer's to follow here (the staff
   * of a real live edition; v22: whether or not they decide the requests — mayDecide). שלב ו: nothing is read for it —
   * the Week says each transport's state.
   */
  seesTransports: boolean;
}

/** The chips' words for each state. */
export const TASK_STATE_LABEL: Record<TaskState, string> = { done: "הושלם", open: "לטיפול", empty: "עוד לא התחיל", unknown: "לא ידוע" };

/** A read that failed. */
export const NOT_LOADED = "לא נטען";
/** The transports outside a real live edition (or for a viewer the read answers none there): nothing, by rule. */
export const NOT_HERE = "לא זמין במחזור הזה";

/** שלב ו: the week is over — no day of it is today any more (homeLine). */
export const WEEK_ENDED = "השבוע הסתיים";

/** «בעוד 21 ימים» · «בעוד יומיים» · «מחר» · «היום» · «השבוע כבר התחיל» · «תאריך השבוע עוד לא נקבע» (daysToWeek's answer). */
export function weekLine(days: number | null): string {
  if (days == null) return "תאריך השבוע עוד לא נקבע";
  if (days < 0) return "השבוע כבר התחיל";
  if (days === 0) return "היום";
  if (days === 1) return "מחר";
  if (days === 2) return "בעוד יומיים";
  return `בעוד ${days} ימים`;
}

/** «1 → the singular phrase, N → the plural one». */
const count = (n: number, one: string, many: (n: number) => string) => (n === 1 ? one : many(n));

/** «20.2.2027» — an instant's date in Israel (israelMoment's date). */
const dmy = (iso: string): string => israelMoment(iso).split(" ")[0];

type Base = Pick<Task, "key" | "title" | "page">;
/** What a task counts (its done of its units, and — when it is not all of what is not done — what its card counts as left). */
type Counted = { done: number; of: number; left?: number };
const task = (base: Base, state: TaskState, line: string, counted?: Counted): Task => {
  const known = counted != null && (state === "open" || state === "done");
  return {
    ...base, state, line, to: logisticsPath(base.page),
    progress: known ? { done: counted.done, of: counted.of } : null,
    left: known ? (counted.left ?? counted.of - counted.done) : null,
    waitingOn: WAITING_ON[base.key],
  };
};

/**
 * «נוכחות המכינות»: the cohorts entered, each marked on campus somewhere (rotaWarnings' presence_unknown) and (v20) with
 * its trainees and its three diet numbers typed — the meals count them (mealsTable: a cohort marked nowhere, or whose
 * trainees are TBD, makes them TBD; a diet TBD, its columns); done, the trainees added up and those that help (in some
 * duty) and can drive counted. v23 (the review): and its staff known — how many come, and (more than 0) their three diet
 * numbers: the meals' total counts them (staff 0 is known — no staff, nothing to count: staffKnown).
 */
function presenceTask(rota: RotaData | null): Task {
  const base: Base = { key: "presence", title: "נוכחות המכינות", page: "rota/cohorts" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  const cohorts = [...rota.cohorts].sort(byCohortOrder);
  if (cohorts.length === 0) return task(base, "empty", "עוד לא הוזנו מכינות");
  // presence_unknown's rule: no presence row at all for the cohort (never assumed)
  const unmarked = cohorts.filter((c) => !presenceMarked(rota, c.id));
  const uncounted = cohorts.filter((c) => c.trainees == null);
  // the review: the three diet numbers too — four of the meals' five columns are theirs (dietSplit: TBD while any is)
  const undieted = cohorts.filter((c) => c.diet_veg == null || c.diet_gf == null || c.diet_both == null);
  // v23: the staff — TBD, or more than 0 with a diet TBD (the lodging is not the meals')
  const unstaffed = cohorts.filter((c) => {
    const s = staffKnown(c);
    return s.staff == null || s.staff_diet_veg == null || s.staff_diet_gf == null || s.staff_diet_both == null;
  });
  // שלב ו: a cohort is one unit, done when nothing of it is missing
  const missing = new Set([...unmarked, ...uncounted, ...undieted, ...unstaffed].map((c) => c.id));
  const counted = { done: cohorts.length - missing.size, of: cohorts.length };
  const open = [
    ...(unmarked.length > 0 ? [`לא סומן מתי בקמפוס: ${unmarked.map((c) => c.name).join(", ")}`] : []),
    ...(uncounted.length > 0 ? [`לא הוזן כמה חניכים: ${uncounted.map((c) => c.name).join(", ")}`] : []),
    ...(undieted.length > 0 ? [`לא הוזנה תזונה: ${undieted.map((c) => c.name).join(", ")}`] : []),
    ...(unstaffed.length > 0 ? [`לא הוזן צוות המכינה: ${unstaffed.map((c) => c.name).join(", ")}`] : []),
  ];
  if (open.length > 0) return task(base, "open", open.join(" · "), counted);
  const n = count(cohorts.length, "מכינה אחת", (k) => `${k} מכינות`);
  const trainees = cohorts.reduce((sum, c) => sum + (c.trainees ?? 0), 0);
  return task(base, "done", `${n} · ${trainees} חניכים · עוזרות בתורנויות: ${cohorts.filter((c) => cohortHelps(rota, c.id)).length} · יכולות להסיע: ${cohorts.filter(canDrive).length}`, counted);
}

/**
 * «שיבוץ התורנויות»: what the board warns about that someone has to fill in — groups without a size or a head, duties
 * without a target, shifts short of groups or with too many, and hand-made assignments on a duty the group's cohort
 * does not help in (v20: the `not_eligible` warning's rule). None of these: every shift is placed. שלב ו — its units: every
 * shift of the week (done unless short of groups or with too many), every group (done with a size and a head), every
 * duty (done with its targets), and each hand-made assignment on a duty its cohort does not help in (never done); its
 * card counts the shifts short of groups.
 */
function assignTask(rota: RotaData | null, week: Week): Task {
  const base: Base = { key: "assign", title: "שיבוץ התורנויות", page: "rota/board" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  if (rota.groups.length === 0) return task(base, "empty", "עוד אין קבוצות");
  if (rota.duties.length === 0) return task(base, "empty", "עוד אין תורנויות");
  const warnings = rotaWarnings(rota, week.edition);
  const of = (kind: string) => warnings.filter((w) => w.kind === kind);
  /** The distinct shifts (day × shift) a kind of warning is about. */
  const shifts = (kind: string) => new Set(of(kind).map((w) => `${w.day}:${w.shift}`)).size;
  const sizeless = rota.groups.filter((g) => g.size == null).length;
  const headless = of("no_head").reduce((n, w) => n + w.groupIds.length, 0);
  const noTarget = of("no_target").length;
  const under = shifts("under");
  const over = shifts("over");
  const byHand = of("not_eligible").length; // one warning per assignment
  const slots = rotaSlots(week.edition).length;
  const badShifts = new Set(warnings.filter((w) => w.kind === "under" || w.kind === "over").map((w) => `${w.day}:${w.shift}`)).size;
  const headlessIds = new Set(of("no_head").flatMap((w) => w.groupIds));
  const badGroups = rota.groups.filter((g) => g.size == null || headlessIds.has(g.id)).length;
  const counted = {
    done: Math.max(0, slots - badShifts) + (rota.groups.length - badGroups) + (rota.duties.length - noTarget),
    of: slots + rota.groups.length + rota.duties.length + byHand,
    left: under,
  };
  const parts = [
    sizeless && count(sizeless, "קבוצה אחת בלי גודל", (n) => `${n} קבוצות בלי גודל`),
    headless && count(headless, "קבוצה אחת בלי ראש/ת קבוצה", (n) => `${n} קבוצות בלי ראש/ת קבוצה`),
    noTarget && count(noTarget, "תורנות אחת בלי מספר קבוצות", (n) => `${n} תורנויות בלי מספר קבוצות`),
    under && count(under, "חסרות קבוצות במשמרת אחת", (n) => `חסרות קבוצות ב-${n} משמרות`),
    over && count(over, "יותר מדי קבוצות במשמרת אחת", (n) => `יותר מדי קבוצות ב-${n} משמרות`),
    byHand && count(byHand, "שיבוץ אחד בתורנות שהמכינה לא עוזרת בה", (n) => `${n} שיבוצים בתורנויות שהמכינה לא עוזרת בהן`),
  ].filter((p): p is string => typeof p === "string");
  return parts.length > 0 ? task(base, "open", parts.join(" · "), counted) : task(base, "done", "כל המשמרות שובצו", counted);
}

/**
 * «בקשות שממתינות»: the payment requests waiting for a decision (pendingPayments) — for the staff of a real live edition
 * (v22: who decides them is «צוות לוגיסטיקה»; the count is the same for every reader of the requests' page). v25: payments
 * only — a transport has no approval (driversTask).
 */
function requestsTask(week: Week, seesTransports: boolean): Task {
  const base: Base = { key: "requests", title: "בקשות שממתינות", page: "speakers/requests" };
  if (!seesTransports) return task(base, "unknown", NOT_HERE);
  const asked = week.lessons.filter((l) => l.state === "closed" && l.pay_amount != null && l.approval !== "none").length;
  if (asked === 0) return task(base, "empty", "עוד לא התבקשו תשלומים");
  const n = pendingPayments(week).length;
  // שלב ו: a request is one unit, done once decided
  const counted = { done: asked - n, of: asked };
  return n > 0 ? task(base, "open", count(n, "בקשת תשלום אחת ממתינה", (k) => `${k} בקשות תשלום ממתינות`), counted) : task(base, "done", "אין בקשות תשלום שממתינות", counted);
}

/** «ספרים»: the groups with a book, each with its order marked «הוזמן» (a line with no «הוזמן», or none at all, waits). */
function booksTask(week: Week, kk: KkData | null, nowMs: number): Task {
  const base: Base = { key: "books", title: "ספרים", page: "trainees/kk" };
  if (!kk) return task(base, "unknown", NOT_LOADED);
  const books = kk.groups.filter((g) => g.title != null);
  if (books.length === 0) return task(base, "empty", "עוד אין ספרים");
  const ordered = new Set(kk.orders.filter((o) => o.ordered_at != null).map((o) => o.group_id));
  const waiting = books.filter((g) => !ordered.has(g.id)).length;
  const counted = { done: books.length - waiting, of: books.length };
  if (waiting === 0) return task(base, "done", "כל הספרים הוזמנו", counted);
  const open = kkWindowState(week.edition.settings?.kk_window, nowMs) === "open";
  return task(base, "open", `${count(waiting, "ספר אחד עוד לא הוזמן", (n) => `${n} ספרים עוד לא הוזמנו`)}${open ? " · ההרשמה עדיין פתוחה" : ""}`, counted);
}

/** «הדפסות»: the lessons printed ahead or on the day (printRows), each with its files. */
function printsTask(week: Week): Task {
  const base: Base = { key: "prints", title: "הדפסות", page: "prints/day" };
  const rows = printRows(week);
  if (rows.length === 0) return task(base, "empty", "אין שיעורים להדפסה");
  const none = rows.filter((r) => r.files.length === 0).length;
  const counted = { done: rows.length - none, of: rows.length };
  return none > 0 ? task(base, "open", count(none, "שיעור אחד עוד בלי קבצים", (n) => `${n} שיעורים עוד בלי קבצים`), counted) : task(base, "done", "לכל השיעורים להדפסה יש קבצים", counted);
}

/**
 * «הסעות» (v25 — logistics' own, no approval): every transport asked, each «סודרה» — the board's counts from the Week
 * (boardCounts: the state is the lesson's). שלב ו: from the Week alone — the home reads no transport's details, so how
 * many still have no pickup time is the board's to say, not the home's.
 */
function driversTask(week: Week, seesTransports: boolean): Task {
  const base: Base = { key: "drivers", title: "הסעות", page: "speakers/transports" };
  if (!seesTransports) return task(base, "unknown", NOT_HERE);
  const c = boardCounts(week);
  if (c.requested + c.arranged === 0) return task(base, "empty", "עוד לא התבקשו הסעות");
  const counted = { done: c.arranged, of: c.requested + c.arranged };
  if (c.requested === 0) return task(base, "done", "כל ההסעות סודרו", counted);
  return task(base, "open", count(c.requested, "הסעה אחת עוד לא סודרה", (n) => `${n} הסעות עוד לא סודרו`), counted);
}

/** «תשלומים»: the approved amounts (paymentRows), each marked «שולם». */
function paymentsTask(week: Week): Task {
  const base: Base = { key: "payments", title: "תשלומים", page: "speakers/payments" };
  const rows = paymentRows(week);
  if (rows.length === 0) return task(base, "empty", "אין תשלומים שאושרו");
  const unpaid = rows.filter((r) => r.paidAt == null).length;
  const counted = { done: rows.length - unpaid, of: rows.length };
  return unpaid > 0 ? task(base, "open", count(unpaid, "תשלום אחד עוד לא שולם", (n) => `${n} תשלומים עוד לא שולמו`), counted) : task(base, "done", "כל התשלומים שולמו", counted);
}

/**
 * «המקראה לדפוס»: marked «נשלח לדפוס» (settings.reader_sent) with no file uploaded since (filesAfterSent); not sent while
 * the reader has something to print (a readable file of a lesson in it) is open; nothing in it yet is empty.
 */
function readerTask(week: Week): Task {
  const base: Base = { key: "reader", title: "המקראה לדפוס", page: "prints/reader" };
  const at = week.edition.settings?.reader_sent?.at;
  if (at && Number.isFinite(Date.parse(at))) {
    const after = filesAfterSent(week);
    // שלב ו: one unit — sent, with nothing uploaded since
    if (after === 0) return task(base, "done", `נשלחה לדפוס ב-${dmy(at)}`, { done: 1, of: 1 });
    return task(base, "open", `נשלחה ב-${dmy(at)} · ${count(after, "נוסף קובץ אחד אחרי השליחה", (n) => `נוספו ${n} קבצים אחרי השליחה`)}`, { done: 0, of: 1 });
  }
  const printable = readerRows(readerManifest(week)).some((r) => r.printable.length > 0);
  return printable ? task(base, "open", "עוד לא נשלחה לדפוס", { done: 0, of: 1 }) : task(base, "empty", "עוד אין חומרים במקראה");
}

/** «מוצ״ש»: Saturday night's tasks done (v24: its shopping is a run's — «יציאות קניות»). */
function prepTask(rota: RotaData | null): Task {
  const base: Base = { key: "prep", title: "מוצ״ש", page: "rota/prep" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  const c = prepCounts(rota);
  if (c.tasks === 0) return task(base, "empty", "עוד אין משימות");
  return task(base, c.tasksDone === c.tasks ? "done" : "open", `${c.tasksDone}/${c.tasks} משימות בוצעו`, { done: c.tasksDone, of: c.tasks });
}

/**
 * v24 «יציאות קניות»: the runs, and of their lists (shoppingOf — the page's own model) the lines not computable yet
 * (TBD), the cooked meals before the first run and the lines bought of all; done when every line is bought and none is
 * TBD or left out. Counts only, no date. שלב ו — its units: every line (done when bought — a computed one also with its
 * quantity known), and every cooked meal before the first run (never done); runs with no line at all are one unit not
 * done. Its card counts the lines not bought.
 */
function shoppingTask(rota: RotaData | null, week: Week): Task {
  const base: Base = { key: "shopping", title: "יציאות קניות", page: "rota/food" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  const sh = shoppingOf(rota, week.edition, week.rows);
  if (sh.runs.length === 0) return task(base, "empty", "עוד אין יציאות קניות");
  const lines = sh.runs.flatMap((r) => [...r.lines.map((l) => r.bought.has(l.key)), ...r.own.map((x) => x.bought)]);
  const bought = lines.filter(Boolean).length;
  const tbd = sh.runs.filter((r) => r.lines.some((l) => l.qty == null)).length;
  const parts = [
    `יציאות קניות: ${sh.runs.length}`,
    lines.length === 0 ? "עוד אין פריטים ברשימות" : `נקנו ${bought} מתוך ${lines.length}`,
    ...(tbd > 0 ? [count(tbd, "ברשימה אחת חסרים נתונים (TBD)", (n) => `ב-${n} רשימות חסרים נתונים (TBD)`)] : []),
    ...(sh.before.length > 0 ? [count(sh.before.length, "ארוחה אחת לפני היציאה הראשונה", (n) => `${n} ארוחות לפני היציאה הראשונה`)] : []),
  ];
  const done = lines.length > 0 && bought === lines.length && tbd === 0 && sh.before.length === 0;
  const settled = sh.runs.reduce((n, r) => n + r.lines.filter((l) => l.qty != null && r.bought.has(l.key)).length + r.own.filter((x) => x.bought).length, 0);
  const counted = lines.length === 0 ? { done: 0, of: 1, left: 0 } : { done: settled, of: lines.length + sh.before.length, left: lines.length - bought };
  return task(base, done ? "done" : "open", parts.join(" · "), counted);
}

/**
 * v24 «קייטרינג»: during the week (today is one of its days, todayColumn — a night's hours are the day before's), today's
 * caterer's meals: each marked «נשלח», or «לא נשלח היום». Before it (or while its date is TBD) nothing is sent yet — how
 * many meals are the caterer's; after it, nothing to do.
 */
function cateringTask(rota: RotaData | null, week: Week, nowIso: string): Task {
  const base: Base = { key: "catering", title: "קייטרינג", page: "rota/food" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  const catering = shoppingOf(rota, week.edition, week.rows).meals.filter((m) => m.kind === "catering");
  if (catering.length === 0) return task(base, "empty", "אין ארוחות בקייטרינג");
  const today = todayColumn(week.edition.start_date, nowIso);
  if (today == null) {
    const days = daysToWeek(week.edition.start_date, nowIso);
    if (days != null && days < 0) return task(base, "empty", WEEK_ENDED);
    return task(base, "empty", `${count(catering.length, "ארוחה אחת בקייטרינג", (n) => `${n} ארוחות בקייטרינג`)} · שולחים את המספרים בכל יום`);
  }
  const ofToday = catering.filter((m) => m.day === today);
  if (ofToday.length === 0) return task(base, "done", "אין קייטרינג היום", { done: 0, of: 0 });
  const unsent = ofToday.filter((m) => m.sentAt == null);
  const counted = { done: ofToday.length - unsent.length, of: ofToday.length };
  if (unsent.length > 0) return task(base, "open", "לא נשלח היום", counted);
  const last = ofToday.map((m) => m.sentAt!).sort().at(-1)!;
  return task(base, "done", `נשלח היום ב-${israelMoment(last).split(" ")[1]}`, counted);
}

/**
 * «מלווים»: the closed lessons that need an escort (escortable) and have none (escort_roster_id) — the escorts' page
 * fills them. No closed lesson yet: nothing to do.
 */
function escortsTask(week: Week): Task {
  const base: Base = { key: "escorts", title: "מלווים", page: "trainees/escorts" };
  const closed = week.lessons.filter((l) => l.state === "closed" && escortable(l));
  if (closed.length === 0) return task(base, "empty", "עוד אין שיעורים סגורים");
  // a lesson whose speaker introduces themself needs none (its stage, the escorts' page and the suggestion say so too)
  const need = closed.filter((l) => !l.self_intro);
  const none = need.filter((l) => l.escort_roster_id == null).length;
  const counted = { done: need.length - none, of: need.length };
  return none > 0 ? task(base, "open", count(none, "שיעור אחד בלי מלווה", (n) => `${n} שיעורים בלי מלווה`), counted) : task(base, "done", "לכל השיעורים הסגורים יש מלווה", counted);
}

/**
 * «ההרשמה» to מכריכה לכריכה: the trainees signed up of those who may sign up (kkStatus — the roster without the
 * trainee leaders, «נרשמו N מתוך M» as /kk says it). No roster, or no group offered and nobody signed up: nothing yet.
 */
function signupsTask(week: Week, kk: KkData | null): Task {
  const base: Base = { key: "signups", title: "ההרשמה", page: "trainees/kk" };
  if (!kk) return task(base, "unknown", NOT_LOADED);
  const s = kkStatus(kk, week.roster);
  if (s.eligible === 0) return task(base, "empty", "עוד אין רשימת חניכים");
  if (s.signedUp === 0 && s.offered === 0) return task(base, "empty", "עוד אין קבוצות פתוחות להרשמה");
  return task(base, s.signedUp >= s.eligible ? "done" : "open", `נרשמו ${s.signedUp} מתוך ${s.eligible}`, { done: Math.min(s.signedUp, s.eligible), of: s.eligible });
}

/** The threshold behind «משמרות הצוות» — ours, so said as one (CLAUDE.md: a threshold not confirmed is «הצעה»). */
export const STAFF_SUGGESTION = "(הצעה: לפחות אחד/ת בכל משמרת)";

/**
 * שלב ו «משמרות הצוות»: every shift of the week (rotaSlots — Sunday from the opening, Thursday to the close) with someone
 * of the staff on in it (staffOfShift: the day sheet's and «השבוע ← משמרות צוות»'s rule); no staff shift at all yet:
 * nothing to count. «At least one in every shift, nights too» is OUR threshold, not the instructor's (the review): its
 * line says «הצעה».
 */
function staffTask(rota: RotaData | null, week: Week): Task {
  const base: Base = { key: "staff", title: "משמרות הצוות", page: "staff/shifts" };
  if (!rota) return task(base, "unknown", NOT_LOADED);
  if (rota.staff.length === 0) return task(base, "empty", "עוד אין משמרות צוות");
  const slots = rotaSlots(week.edition);
  const bare = slots.filter((x) => staffOfShift(rota, week.edition, x.day, x.shift).length === 0).length;
  const counted = { done: slots.length - bare, of: slots.length };
  if (bare === 0) return task(base, "done", "בכל המשמרות יש איש/אשת צוות", counted);
  return task(base, "open", `${count(bare, "משמרת אחת בלי איש/אשת צוות", (n) => `${n} משמרות בלי איש/אשת צוות`)} ${STAFF_SUGGESTION}`, counted);
}

/**
 * Every task of the home, once each, in the order of the stages they belong to (dashboard.ts STAGES — the working order:
 * the cohorts, the duties, the staff, the trainees, transports and payments, food, prints, the week itself).
 */
export function homeTasks(input: TasksInput, nowIso: string): Task[] {
  const { week, rota, kk, seesTransports } = input;
  const nowMs = Date.parse(nowIso);
  return [
    presenceTask(rota),
    assignTask(rota, week),
    staffTask(rota, week),
    escortsTask(week),
    signupsTask(week, kk),
    booksTask(week, kk, nowMs),
    requestsTask(week, seesTransports),
    driversTask(week, seesTransports),
    paymentsTask(week),
    shoppingTask(rota, week),
    printsTask(week),
    readerTask(week),
    prepTask(rota),
    cateringTask(rota, week, nowIso),
  ];
}

/**
 * How far the week is, in words (weekLine of daysToWeek — Israel's calendar days); «השבוע הסתיים» only once no day of
 * the week is today (todayColumn — the review, M1: Thursday's night after midnight is still Thursday's, as the home's
 * week mode and the caterer have it).
 */
export function homeLine(week: Pick<Week, "edition">, nowIso: string): string {
  const start = week.edition.start_date;
  const days = daysToWeek(start, nowIso);
  if (days != null && days < 0 && todayColumn(start ?? null, nowIso) == null) return WEEK_ENDED;
  return weekLine(days);
}
