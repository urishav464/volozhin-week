// «לוגיסטיקה ← בית» as a dashboard (שלב ו — the logistics' third round; the mockup the instructor approved) — pure. The
// home answers three questions: where are we, what is next, what is happening today. It edits nothing: every number and
// line is a link to the page that holds the work. Built from the home's tasks (tasks.ts — the pages' own rules) and,
// in the week's own days, the Week and the rota alone (no personal-data read: no transport's details, no phone):
//   STAGES        eight stages in working order, each its tasks (DECISIONS «שלב ו» — the mapping); a stage's percentage
//                 is the mean of its counted tasks' shares done (progressOf), «היום» the first stage not done
//                 (todayStage) — no target date exists, so none is drawn;
//   nextItems     the first open tasks that are logistics' own turn, in the stages' order; waitingItems — the open
//                 tasks that wait for someone else (tasks.ts WAITING_ON), each saying for whom;
//   paymentsCard  the payment requests waiting for THIS viewer's decision (mayDecide — the header badge's payments);
//   areaCards     the five areas of the tree (areas.ts): one big number, a bar, a line per other task;
//   homeWhen      before the week, during it (today a day of it: todayColumn — a night's hours are the day before's),
//                 after it; the week mode by default while it is on (`?mode=` switches);
//   dayView       one day of the week: the caterer's meals (v24 cateringOf / cateringText), the day's transports by
//                 lesson time (the Week: `transport`, `transport_arranged` — no pickup, no driver), the shopping runs
//                 that go out that day (v24 shoppingOf), who is on campus now (the staff's shifts by their own hours,
//                 the cohorts marked in the shift, its duties), and what is still open that day.
import { mayOwnArea } from "../../data/recommendations";
import type { RotaData, ShiftIndex } from "../../data/rota";
import { type DecideActor, mayDecide } from "../../domain/approvals";
import { escortable } from "../../domain/escorts";
import { daysToWeek, israelLocal } from "../../domain/israelTime";
import { pendingPayments } from "../../domain/mine";
import { type DietSplit, presentAt, rotaShiftsOf } from "../../domain/rota";
import { cateringOf, cateringText, mealDayWords, mealName, mealTitle, runsInOrder, runWhen } from "../../domain/shopping";
import { STAFF_DAY_START, type Day } from "../../domain/time";
import type { Week } from "../../domain/types";
import { paymentRows, printRows, speakersOf } from "../../exports/logistics";
import { cohortsInOrder, shiftAt, shoppingOf, staffInOrder, staffWho } from "../../exports/rota";
import { rotaLens } from "../../grid/rotaLens";
import { todayColumn } from "../../offline/view";
import { LOGISTICS_HOME_PATH, type LogisticsArea, logisticsPath, splitPage } from "./areas";
import { type BoardState, onBoard } from "./lanes";
import { NOT_HERE, ourTurn, type Task, type TaskKey, type TaskState } from "./tasks";

// ------------------------------------------------------------------ «איפה אנחנו»

/** The home in its week mode — the stage «השבוע עצמו» leads there. */
export const WEEK_MODE_PATH = `${LOGISTICS_HOME_PATH}?mode=week`;

export type StageKey = "cohorts" | "duties" | "staff" | "trainees" | "speakers" | "food" | "prints" | "week";

export interface StageDef {
  key: StageKey;
  name: string;
  /** Its tasks, in their order — every task of the home in exactly one stage. */
  tasks: readonly TaskKey[];
  /** The page the stage opens. */
  to: string;
}

/**
 * The eight stages, in working order (the instructor's mockup), and the tasks each one counts (DECISIONS «שלב ו»): the
 * books go with the sign-up they follow; Saturday night's tasks and the caterer's daily numbers are the week itself.
 */
export const STAGES: readonly StageDef[] = [
  { key: "cohorts", name: "מכינות ונוכחות", tasks: ["presence"], to: logisticsPath("rota/cohorts") },
  { key: "duties", name: "קבוצות ותורנויות", tasks: ["assign"], to: logisticsPath("rota/board") },
  { key: "staff", name: "צוות ומשמרות", tasks: ["staff"], to: logisticsPath("staff/shifts") },
  { key: "trainees", name: "מלווים והרשמה", tasks: ["escorts", "signups", "books"], to: logisticsPath("trainees/escorts") },
  { key: "speakers", name: "הסעות ותשלומים", tasks: ["requests", "drivers", "payments"], to: logisticsPath("speakers/transports") },
  { key: "food", name: "אוכל וקניות", tasks: ["shopping"], to: logisticsPath("rota/food") },
  { key: "prints", name: "הדפסות ומקראה", tasks: ["prints", "reader"], to: logisticsPath("prints/day") },
  { key: "week", name: "השבוע עצמו", tasks: ["prep", "catering"], to: WEEK_MODE_PATH },
];

/** How far a group of tasks is: a stage's or an area's. `pct` only where something is counted. */
export interface Progress {
  state: TaskState;
  /** 0–100, whole: 100 only when done (an open part keeps it at 99 at most); null: nothing counted. */
  pct: number | null;
  /** Some of its tasks have nothing to count yet (empty) beside the counted ones. */
  partlyEmpty: boolean;
  /** Some of its tasks could not be read (or are not this edition's) beside the counted ones. */
  partlyUnknown: boolean;
}

/** A task's share done: a done task whole; an open one its done of its units (below 1 by construction). */
function share(t: Task): number {
  if (t.state === "done") return 1;
  const p = t.progress!;
  return p.of > 0 ? Math.min(p.done / p.of, 1) : 0;
}

/**
 * A group of tasks' progress: the mean of the shares of the tasks that count something (open or done). Open while any
 * is open (its percentage at most 99); otherwise unknown while any is unknown (a part not read is not «done»); otherwise
 * done when something was counted; otherwise empty — nothing to count, never 0% or 100% by default.
 */
export function progressOf(tasks: readonly Task[]): Progress {
  const counted = tasks.filter((t) => t.progress != null);
  const partlyEmpty = counted.length > 0 && tasks.some((t) => t.state === "empty");
  const partlyUnknown = counted.length > 0 && tasks.some((t) => t.state === "unknown");
  const flags = { partlyEmpty, partlyUnknown };
  if (tasks.some((t) => t.state === "open")) {
    const mean = counted.reduce((sum, t) => sum + share(t), 0) / counted.length;
    return { state: "open", pct: Math.min(99, Math.floor(mean * 100 + 1e-9)), ...flags };
  }
  if (tasks.some((t) => t.state === "unknown")) return { state: "unknown", pct: null, ...flags };
  if (counted.length > 0) return { state: "done", pct: 100, ...flags };
  return { state: "empty", pct: null, partlyEmpty: false, partlyUnknown: false };
}

/** A progress in a few words: «הושלם 60%» · «הושלם» · «עוד לא התחיל» · «לא ידוע»; a part not started or not read said after it. */
export function progressText(p: Progress, unknownLine?: string): string {
  const head = p.state === "open" ? `הושלם ${p.pct}%` : p.state === "done" ? "הושלם" : p.state === "empty" ? "עוד לא התחיל" : unknownLine ?? "לא ידוע";
  const notes = [...(p.partlyEmpty ? ["חלק עוד לא התחיל"] : []), ...(p.partlyUnknown && p.state !== "unknown" ? ["חלק לא ידוע"] : [])];
  return [head, ...notes].join(" · ");
}

/** A group of tasks' progress in words, an unknown one with why («לא ידוע (לא נטען)»). */
function progressLine(tasks: readonly Task[], p: Progress): string {
  const unknown = tasks.find((t) => t.state === "unknown")?.line;
  return progressText(p, unknown ? `לא ידוע (${unknown})` : undefined);
}

export interface Stage extends Omit<StageDef, "tasks">, Progress {
  /** 1–8. */
  n: number;
  tasks: Task[];
  /** The stage's few words (progressText). */
  line: string;
  /** «כאן היום» (todayStage). */
  today: boolean;
}

export type Phase = "before" | "during" | "after";

/** A task that is not this edition's to follow (the requests and transports outside a real live edition, by rule). */
const notHere = (t: Task): boolean => t.state === "unknown" && t.line === NOT_HERE;

/**
 * A stage the marker passes: done — or done but for the tasks that are not this edition's (the review, L3: in a practice
 * week «הסעות ותשלומים» is unknown by rule, and the marker could never pass it). A read that failed still holds it.
 */
function passed(s: Pick<Stage, "state" | "tasks">): boolean {
  if (s.state === "done") return true;
  return s.tasks.some(notHere) && progressOf(s.tasks.filter((t) => !notHere(t))).state === "done";
}

/**
 * Where «היום» is on the timeline: during the week, «השבוע עצמו»; after it, nowhere; before it (or while its date is
 * TBD), the first stage the marker does not pass (passed) — no target dates exist, so where we are is the first stage
 * still open, not started or not known; every stage passed: the week itself is what is left.
 */
export function todayStage(stages: readonly Pick<Stage, "key" | "state" | "tasks">[], phase: Phase): StageKey | null {
  if (phase === "during") return "week";
  if (phase === "after") return null;
  return stages.find((s) => !passed(s))?.key ?? "week";
}

/** The eight stages from the home's tasks, «היום» marked. */
export function homeStages(tasks: readonly Task[], phase: Phase): Stage[] {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  const stages = STAGES.map((def, i) => {
    const mine = def.tasks.map((k) => byKey.get(k)).filter((t): t is Task => t != null);
    const p = progressOf(mine);
    return { ...def, ...p, n: i + 1, tasks: mine, line: progressLine(mine, p), today: false };
  });
  const today = todayStage(stages, phase);
  return stages.map((s) => (s.key === today ? { ...s, today: true } : s));
}

// ------------------------------------------------------------------ «הדבר הבא»

/** How many next items the home lists at most (the mockup: three to five). */
export const NEXT_LIMIT = 5;

/** The open tasks «הדבר הבא» leaves out: the payment requests — the navy card's to decide (paymentsCard); whoever does not decide has nothing to do with them. */
const LEFT_OUT: ReadonlySet<TaskKey> = new Set<TaskKey>(["requests"]);

/**
 * «הדבר הבא» — «התור שלנו»: the open tasks that are logistics' own to do (ourTurn), in the stages' order, the first
 * NEXT_LIMIT — but those left out (LEFT_OUT).
 */
export function nextItems(stages: readonly Pick<Stage, "tasks">[], limit = NEXT_LIMIT): Task[] {
  return stages
    .flatMap((s) => s.tasks)
    .filter((t) => t.state === "open" && !LEFT_OUT.has(t.key) && ourTurn(t))
    .slice(0, limit);
}

/** «מחכה לאחרים»: the open tasks that wait for someone else — all of them, in the stages' order (waitingText says for whom). */
export function waitingItems(stages: readonly Pick<Stage, "tasks">[]): Task[] {
  return stages.flatMap((s) => s.tasks).filter((t) => t.state === "open" && !ourTurn(t));
}

/** What «הדבר הבא» says when nothing is next: the open tasks it left out, each to name and link — or that nothing is open. */
export interface NextNote {
  text: string;
  leftOut: Task[];
}

/**
 * «הדבר הבא» with nothing in it (the review, L2): never «nothing open» while a task left out is — a payment request
 * waiting is named, its page linked («אין כרגע משימה הבאה — מלבד:») — nor while a task waits for someone else (it is
 * listed right below); otherwise nothing is open.
 */
export function nextNote(stages: readonly Pick<Stage, "tasks">[]): NextNote {
  const leftOut = stages.flatMap((s) => s.tasks).filter((t) => t.state === "open" && LEFT_OUT.has(t.key));
  if (leftOut.length > 0) return { text: "אין כרגע משימה הבאה — מלבד:", leftOut };
  if (waitingItems(stages).length > 0) return { text: "אין כרגע משימה בתור שלנו. מה שמחכה לאחרים — כאן למטה.", leftOut: [] };
  return { text: "אין כרגע משימות פתוחות. מה שעוד לא התחיל — בשלבים למעלה.", leftOut: [] };
}

// ------------------------------------------------------------------ «ממתין לאישור שלך»

/** Where the payments card leads: «אישורים» (for logistics, /approvals lands on «מרצים ← בקשות»). */
export const APPROVALS_PATH = "/approvals";

/**
 * «ממתין לאישור שלך: N תשלומים»: the payment requests waiting for a decision, for a viewer who decides them (mayDecide —
 * the rule of decide_payments and of the header badge's payments, approvalsBadge); null for anyone else, and when none waits.
 */
export function paymentsCard(week: Week, actor: DecideActor): { n: number; to: string } | null {
  if (!mayDecide(actor, week.edition)) return null;
  const n = pendingPayments(week).length;
  return n > 0 ? { n, to: APPROVALS_PATH } : null;
}

// ------------------------------------------------------------------ the five areas

/** One line of a card: a task's title (none where its line already starts with it) and its line's first parts, the link to its page. */
export interface CardLine {
  key: TaskKey;
  label: string | null;
  text: string;
  to: string;
}

export interface AreaCard extends Progress {
  key: LogisticsArea;
  title: string;
  /** The big number: what is left of the area's headline task, its words, its page («—» and the task's line while nothing is counted). */
  big: { key: TaskKey; value: string; label: string; to: string; state: TaskState };
  /** The bar's words (progressText). */
  line: string;
  lines: CardLine[];
}

/** Each area's headline (the big number: how many are left of it, in the singular and the plural) and the tasks of its lines. */
export const AREA_CARDS: readonly { key: LogisticsArea; title: string; head: TaskKey; one: string; many: string; lines: readonly TaskKey[] }[] = [
  { key: "speakers", title: "מרצים", head: "drivers", one: "הסעה ממתינה לסידור", many: "הסעות ממתינות לסידור", lines: ["requests", "payments"] },
  { key: "rota", title: "מכינות ותורנויות", head: "assign", one: "משמרת שחסרות בה קבוצות", many: "משמרות שחסרות בהן קבוצות", lines: ["presence", "shopping", "prep"] },
  { key: "staff", title: "צוות", head: "staff", one: "משמרת בלי צוות", many: "משמרות בלי צוות", lines: [] },
  { key: "trainees", title: "חניכים", head: "escorts", one: "שיעור בלי מלווה", many: "שיעורים בלי מלווה", lines: ["signups", "books"] },
  { key: "prints", title: "הדפסות", head: "prints", one: "שיעור להדפסה בלי קבצים", many: "שיעורים להדפסה בלי קבצים", lines: ["reader"] },
];

/**
 * A task as a card's line — short: its title («ההרשמה», none when the line starts with it) and the first two parts of
 * its line («4 מכינות · 165 חניכים»); the whole line is in the fold «כל המשימות».
 */
export function cardLine(t: Task): CardLine {
  return { key: t.key, label: t.line.startsWith(t.title) ? null : t.title, text: t.line.split(" · ").slice(0, 2).join(" · "), to: t.to };
}

/**
 * The five areas' cards (areas.ts — the tree's areas): the headline task's count of what is left (its line in place
 * of a number while it counts nothing — «עוד אין קבוצות», «לא נטען»), the area's progress over all its tasks (each
 * task's page is in the area), and a line per other task named.
 */
export function areaCards(tasks: readonly Task[]): AreaCard[] {
  const byKey = new Map(tasks.map((t) => [t.key, t]));
  return AREA_CARDS.map((a) => {
    const head = byKey.get(a.head)!;
    const mine = tasks.filter((t) => splitPage(t.page).area === a.key);
    const p = progressOf(mine);
    const counted = head.left != null;
    return {
      key: a.key,
      title: a.title,
      ...p,
      line: progressLine(mine, p),
      big: {
        key: head.key,
        value: counted ? String(head.left) : "—",
        label: counted ? (head.left === 1 ? a.one : a.many) : head.line,
        to: head.to,
        state: head.state,
      },
      lines: a.lines.map((k) => byKey.get(k)).filter((t): t is Task => t != null).map(cardLine),
    };
  });
}

// ------------------------------------------------------------------ before, during, after

export type HomeMode = "before" | "week";

export interface HomeWhen {
  phase: Phase;
  /** Today's day column while the week is on (todayColumn — a night's hours are the day before's); else null. */
  today: Day | null;
  /** The mode the home opens in: the week's own while it is on. */
  auto: HomeMode;
}

/**
 * Before the week, during it, after it — by Israel's clock: during while today is one of its five days (from its first
 * day's 06:30 to Friday's 06:30 — the grid's day, todayColumn: the caterer's day and the board's); after once its date
 * passed; before it otherwise, and while its date is TBD.
 */
export function homeWhen(startDate: string | null | undefined, nowIso: string): HomeWhen {
  const today = todayColumn(startDate ?? null, nowIso);
  if (today != null) return { phase: "during", today, auto: "week" };
  const days = daysToWeek(startDate, nowIso);
  return { phase: days != null && days < 0 ? "after" : "before", today: null, auto: "before" };
}

/** `?mode=` as a mode (anything else: none — the home's own by the date). */
export function homeModeParam(v: string | null | undefined): HomeMode | null {
  return v === "week" || v === "before" ? v : null;
}

/** The day the week mode shows: `?day=` (0–4), else today's while the week is on, else its first day. */
export function shownDay(param: string | null | undefined, today: Day | null): Day {
  return param != null && /^[0-4]$/.test(param) ? (Number(param) as Day) : (today ?? 0);
}

/** Now on the staff's clock — today's day column and the minute of it (390–1830: before 06:30 the night of the day before); null outside the week. */
export function staffClockNow(startDate: string | null | undefined, nowIso: string): { day: Day; min: number } | null {
  const day = todayColumn(startDate ?? null, nowIso);
  if (day == null) return null;
  const [h, m] = israelLocal(nowIso).split("T")[1].split(":").map(Number);
  const min = h * 60 + m;
  return { day, min: min < STAFF_DAY_START ? min + 1440 : min };
}

// ------------------------------------------------------------------ «השבוע עצמו»: one day

/** One of the caterer's meals of the day: who eats, by diet, and the message to paste (v24 cateringText). */
export interface CateringMeal {
  /** «1:795» — the meal's key (day, start). */
  key: string;
  /** «ארוחת צהריים, יום שני 15.2». */
  title: string;
  start: number;
  end: number;
  trainees: number | null;
  cohortStaff: number | null;
  /** Ein Prat's staff on shift during the meal («הצעה»). */
  einPrat: number;
  /** Everyone, by diet (`trainees` is how many). */
  total: DietSplit;
  text: string;
  sentAt: string | null;
}

/** A transport of the day, as the Week has it: the lesson's time, its speakers, the way, the state — never a pickup, a driver or a phone. */
export interface DayTransport {
  lessonId: number;
  start: number;
  speaker: string;
  title: string;
  roundTrip: boolean;
  state: BoardState;
}

/** A shopping run that goes out on the day: its list's counts, the meals it covers, the way to its list. */
export interface DayRun {
  id: number;
  name: string;
  time: number;
  /** Its lines, computed and typed. */
  lines: number;
  bought: number;
  /** Computed lines whose quantity is TBD. */
  tbd: number;
  /** The cooked meals it buys for, in order («ארוחת ערב, שני» — the food page's mealTitle). */
  covers: string[];
  /** Its list alone, to print (/print/rota?view=shop&run=…). */
  to: string;
}

export interface OnCampus {
  /** The rota shift now (its name: «בוקר»). */
  shift: ShiftIndex;
  shiftLabel: string;
  /** The staff whose own hours hold this minute — a team member's name or as typed («צוות <מכינה>»). */
  staff: { id: number; who: string; start: number; end: number }[];
  /** The cohorts marked on campus in the shift, by their order; of how many. */
  cohorts: string[];
  cohortsOf: number;
  /** The shift's duties and their groups' codes (the lens's own). */
  duties: { name: string; codes: string[] }[];
}

/** Something still open on the day, the link to where it is done. */
export interface OpenItem {
  key: "catering" | "transports" | "escorts" | "prints" | "shopping" | "payments";
  text: string;
  to: string;
}

export interface DayView {
  day: Day;
  /** The day shown is today (the week is on, and it is today's column). */
  today: boolean;
  /** «יום שני 15.2». */
  title: string;
  /** The caterer's meals of the day; null: the rota was not read. */
  catering: CateringMeal[] | null;
  /** The day's transports; null: not this viewer's in this edition (maySeeTransports). */
  transports: { requested: number; arranged: number; rows: DayTransport[]; to: string } | null;
  /** The runs that go out that day, and the next one after it; null: the rota was not read. */
  runs: { today: DayRun[]; next: { name: string; when: string } | null } | null;
  /** Who is on campus now — only for today, the rota read. */
  onCampus: OnCampus | null;
  open: OpenItem[];
}

export interface DayInput {
  week: Week;
  rota: RotaData | null;
  /** maySeeTransports: the edition's transports are this viewer's to follow here. */
  seesTransports: boolean;
}

const count = (n: number, one: string, many: (n: number) => string) => (n === 1 ? one : many(n));

/** The print of one run's list (FoodPage's shopPrintPath — /print/rota's «קניות», that run alone). */
export const shopListPath = (runId: number) => `/print/rota?view=shop&run=${runId}`;

/** The transport board on a day (its own `?day=`). */
export const boardDayPath = (day: Day) => `${logisticsPath("speakers/transports")}?day=${day}`;

/**
 * One day of the week mode — the Week and the rota alone. `nowIso` says whether the day is today and, when it is, who is
 * on campus now.
 */
export function dayView({ week, rota, seesTransports }: DayInput, day: Day, nowIso: string): DayView {
  const edition = week.edition;
  const now = staffClockNow(edition.start_date, nowIso);
  const today = now?.day === day;
  const shop = rota ? shoppingOf(rota, edition, week.rows) : null;

  const catering: CateringMeal[] | null = shop
    ? cateringOf(shop.meals, day).map((m) => ({
        key: `${m.day}:${m.start}`,
        title: `${mealName(m.label)}, ${mealDayWords(edition, m)}`,
        start: m.start,
        end: m.end,
        trainees: m.counts.trainees,
        cohortStaff: m.cohortStaff.trainees,
        einPrat: m.einPrat.length,
        total: m.total,
        text: cateringText(m, edition),
        sentAt: m.sentAt ?? null,
      }))
    : null;

  const ofDay = week.lessons.filter((l) => l.day === day && onBoard(l)).sort((a, b) => a.start_min - b.start_min || a.id - b.id);
  const transports = seesTransports
    ? {
        requested: ofDay.filter((l) => !l.transport_arranged).length,
        arranged: ofDay.filter((l) => l.transport_arranged).length,
        rows: ofDay.map((l): DayTransport => ({
          lessonId: l.id,
          start: l.start_min,
          speaker: speakersOf(week, l.id) || "TBD",
          title: l.title ?? "TBD",
          roundTrip: l.transport === "round_trip",
          state: l.transport_arranged ? "arranged" : "requested",
        })),
        to: boardDayPath(day),
      }
    : null;

  const later = rota ? runsInOrder(rota.shopRuns).find((r) => r.day > day) : undefined;
  const runs = shop
    ? {
        today: shop.runs
          .filter((r) => r.run.day === day)
          .map((r): DayRun => ({
            id: r.run.id,
            name: r.run.name,
            time: r.run.time_min,
            lines: r.lines.length + r.own.length,
            bought: r.lines.filter((l) => r.bought.has(l.key)).length + r.own.filter((x) => x.bought).length,
            tbd: r.lines.filter((l) => l.qty == null).length,
            covers: r.meals.map(mealTitle),
            to: shopListPath(r.run.id),
          })),
        next: later ? { name: later.name, when: runWhen(later) } : null,
      }
    : null;

  let onCampus: OnCampus | null = null;
  if (today && rota && now) {
    const team = new Map(week.team.map((t) => [t.id, t.display_name]));
    const shift = shiftAt(edition, now.min);
    const cohorts = cohortsInOrder(rota);
    onCampus = {
      shift,
      shiftLabel: rotaShiftsOf(edition).labels[shift],
      staff: staffInOrder(rota)
        .filter((s) => s.day === day && s.start_min <= now.min && now.min < s.end_min)
        .map((s) => ({ id: s.id, who: (s.member_id != null ? team.get(s.member_id) : undefined) ?? staffWho(rota, s), start: s.start_min, end: s.end_min })),
      cohorts: cohorts.filter((c) => presentAt(rota, c.id, day, shift)).map((c) => c.name),
      cohortsOf: cohorts.length,
      duties: rotaLens(edition, rota)[day][shift].duties.map((d) => ({ name: d.name, codes: d.groups.map((g) => g.code) })),
    };
  }

  // what is still open that day — each the pages' own rule, kept to the day
  const open: OpenItem[] = [];
  const unsent = (catering ?? []).filter((m) => m.sentAt == null).length;
  if (unsent > 0) open.push({ key: "catering", text: count(unsent, "קייטרינג: עוד לא סומן «נשלח»", (n) => `קייטרינג: ${n} ארוחות עוד לא סומנו «נשלח»`), to: logisticsPath("rota/food") });
  if (transports && transports.requested > 0) {
    open.push({ key: "transports", text: count(transports.requested, "הסעה אחת עוד לא סודרה", (n) => `${n} הסעות עוד לא סודרו`), to: transports.to });
  }
  const noEscort = week.lessons.filter((l) => l.day === day && l.state === "closed" && escortable(l) && !l.self_intro && l.escort_roster_id == null).length;
  if (noEscort > 0) open.push({ key: "escorts", text: count(noEscort, "שיעור אחד בלי מלווה", (n) => `${n} שיעורים בלי מלווה`), to: logisticsPath("trainees/escorts") });
  const noFiles = printRows(week).filter((r) => r.day === day && r.files.length === 0).length;
  if (noFiles > 0) open.push({ key: "prints", text: count(noFiles, "שיעור אחד להדפסה עוד בלי קבצים", (n) => `${n} שיעורים להדפסה עוד בלי קבצים`), to: logisticsPath("prints/day") });
  for (const r of runs?.today ?? []) {
    if (r.lines > r.bought) open.push({ key: "shopping", text: `קניות «${r.name}»: נקנו ${r.bought} מתוך ${r.lines}`, to: logisticsPath("rota/food") });
  }
  const unpaid = paymentRows(week).filter((r) => r.day === day && r.paidAt == null).length;
  if (unpaid > 0) open.push({ key: "payments", text: count(unpaid, "תשלום אחד עוד לא שולם", (n) => `${n} תשלומים עוד לא שולמו`), to: logisticsPath("speakers/payments") });

  return {
    day,
    today,
    title: mealDayWords(edition, { day, start: STAFF_DAY_START }),
    catering,
    transports,
    runs,
    onCampus,
    open,
  };
}

// ------------------------------------------------------------------ v26: «שלי», and what is new since the last visit

/** The areas this member answers for (logistics_area_owners, in the Week). */
export function myAreas(week: Pick<Week, "areaOwners" | "team">, memberId: number): Set<LogisticsArea> {
  return new Set((week.areaOwners ?? []).filter((o) => o.member_id === memberId && mayOwnArea(o.member_id, week.team)).map((o) => o.area as LogisticsArea));
}

/** Who is stored as answering for an area (members.id), or null — the select's value. */
export function areaOwnerOf(week: Pick<Week, "areaOwners">, area: LogisticsArea): number | null {
  return (week.areaOwners ?? []).find((o) => o.area === area)?.member_id ?? null;
}

/**
 * Who answers for an area as it stands: the stored owner while they are an active logistics-role member of the edition
 * (the team) — else nobody (deactivated, or moved to another role since; the row stays until someone clears it).
 */
export function activeAreaOwner(week: Pick<Week, "areaOwners" | "team">, area: LogisticsArea): number | null {
  const id = areaOwnerOf(week, area);
  return id != null && mayOwnArea(id, week.team) ? id : null;
}

/** An owner in the select's words: their name while they may own an area; else what became of them. */
export function ownerLabel(team: Week["team"], memberId: number): string {
  const m = team.find((t) => t.id === memberId);
  if (!m) return "חבר/ת צוות (לא פעיל/ה)";
  return mayOwnArea(memberId, team) ? m.display_name : `${m.display_name} (לא בצוות הלוגיסטי)`;
}

/** «שלי» first: the items of my areas, then the rest — each part in the order it came (a stable sort). */
export function mineFirst<T>(items: readonly T[], areaOf: (item: T) => LogisticsArea, mine: ReadonlySet<LogisticsArea>): T[] {
  if (mine.size === 0) return [...items];
  return [...items.filter((x) => mine.has(areaOf(x))), ...items.filter((x) => !mine.has(areaOf(x)))];
}

/** A task's area: the area of its page. */
export const taskArea = (t: Pick<Task, "page">): LogisticsArea => splitPage(t.page).area;

export interface NewSince {
  /** Closed lessons whose transport was asked or changed since (a transport still asked). */
  transports: number;
  /** Closed lessons whose amount was set or changed since (an amount still asked). */
  payments: number;
  transportsTo: string;
  paymentsTo: string;
}

/**
 * «חדש מאז הביקור הקודם» (v26): what the handlers asked since `since` — lessons.transport_asked_at and pay_asked_at, the
 * database's clock — counted, each a link to its page. Withdrawn since (no transport, no amount): not counted. No
 * previous visit: null (nothing to compare with).
 */
export function newSince(week: Pick<Week, "lessons">, since: string | null): NewSince | null {
  if (since == null) return null;
  const after = (t: string | null | undefined) => t != null && Date.parse(t) > Date.parse(since);
  const closed = week.lessons.filter((l) => l.state === "closed");
  return {
    transports: closed.filter((l) => l.transport !== "none" && after(l.transport_asked_at)).length,
    payments: closed.filter((l) => l.pay_amount != null && after(l.pay_asked_at)).length,
    transportsTo: logisticsPath("speakers/transports"),
    paymentsTo: logisticsPath("speakers/payments"),
  };
}

/** The line, in words: «2 בקשות הסעה, תשלום אחד» — or that nothing came. */
export function newSinceText(n: NewSince): { transports: string; payments: string } {
  return {
    transports: n.transports === 1 ? "בקשת הסעה אחת" : `${n.transports} בקשות הסעה`,
    payments: n.payments === 1 ? "תשלום אחד" : `${n.payments} תשלומים`,
  };
}
