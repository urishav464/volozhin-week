// «מכינות ותורנויות ← אוכל וקניות» (schema v24) — the owner's «לתת כמות בסיסית למס' אנשים מסוים לארוחה מסוימת (כי
// הארוחות משתנות), לתת את רשימת הקניות, להגיד מתי היא צריכה לצאת (נגיד מוצ"ש, שני ורביעי), ושהמערכת תדע להכפיל לפי
// כמות האנשים מול הכמות הבסיסית»; lunch is a caterer's, sent each day how many eat. Three parts, one model
// (shoppingOf, src/exports/rota.ts — the rules are src/domain/shopping.ts's):
//   «קייטרינג»          each day's caterer's meals: who eats (trainees, the cohorts' staff, Ein Prat's «הצעה») and by
//                        diet, the message to paste («העתקה להודעה» — shown to copy by hand when the clipboard fails),
//                        «סימון נשלח» (the database's time) and its undoing.
//   «יציאות קניות»       the runs (a name, a day — מוצ״ש to Thursday — and a time), each covering the cooked meals until
//                        the next run: its list multiplied out of the menus (TBD where a meal's base N or diners are,
//                        saying which), «נקנה» per line, the lines typed into it, «העתקה», «הדפסה» (/print/rota?view=shop&run=…)
//                        and «xlsx»; the cooked meals before the first run are named.
//   «ארוחות ותפריטים»    a fold per meal, by day: «קייטרינג» or «מכינים» (a lunch the caterer's by default: «הצעה»), and for
//                        a cooked one «לכמה אנשים הכמויות» and its menu — «+ פריט» with its three fields always visible
//                        (an item, a quantity, a unit) and «למי», and a pasted list read into a table to fix row by row
//                        before it is saved (parseMenuPaste: «פריט — כמות יחידה», «פריט, כמות יחידה», «פריט כמות יחידה»,
//                        or a spreadsheet's columns) — no key to press but «הוספה».
// Who writes is the rota's (app.may_write_rota: the edition's admins, its logistics while live); everyone else reads.
// No phone anywhere (the guards refuse one in any text).
import { type FormEvent, type ReactNode, useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { CommandError } from "../../../data/commands";
import {
  cleanItemName, cleanItemQty, cleanUnit, type MealDiet, type MealKind, type NewMealItem, ROTA_LIMITS, type RotaMealItem, type RotaShopExtra, type RunDay,
} from "../../../data/rota";
import { israelMoment } from "../../../domain/israelTime";
import {
  cateringOf, cateringText, DIET_LABEL, isThousands, lineAmount, lineName, MEAL_KIND_LABEL, type MealPlan, mealDayWords, mealName, mealTitle, parseMenuPaste,
  PASTE_LIMIT, type PastedItem, qtyOf, RUN_DAY_NAMES, RUN_DAYS, runWhen, shopText,
} from "../../../domain/shopping";
import { DAY_NAMES, DAYS, fmt, fmtRange, parseClock } from "../../../domain/time";
import { download, fileName, israelDay } from "../../../exports/download";
import { type MealCount, mealCohorts, type RunShopping, shoppingOf, shopRunTable } from "../../../exports/rota";
import { toXlsx, XLSX_MIME } from "../../../exports/xlsx";
import { errorMessage } from "../../../errors";
import { Badge, Button, CHOICE, CHOICE_OFF, CHOICE_ON, Confirm, Fold, INPUT, useFocusBack } from "../../settings/kit";
import { LINK_BUTTON } from "../../stages/parts";
import { CARD, formRefusal, intOrNull, Part, Problem, type RotaCtx } from "./parts";

type Plan = MealPlan<MealCount>;

/** A meal's key on the page and in its data attribute: «1:1140». */
const keyOf = (m: Pick<Plan, "day" | "start">) => `${m.day}:${m.start}`;

/** The print of one run's list (/print/rota's «קניות», that run alone). */
export const shopPrintPath = (runId: number) => `/print/rota?view=shop&run=${runId}`;

/** A phone or an e-mail in a line of the food page: said for its fields (errors.ts's words speak of a group head's phone). */
const CONTACT_WORDS = { rota_contact_in_text: "יש כאן טלפון או מייל. ברשימות האוכל והקניות לא כותבים טלפונים או מיילים." };

const tbd = (n: number | null) => (n == null ? "TBD" : String(n));

export function FoodPage({ ctx }: { ctx: RotaCtx }) {
  const { week, data } = ctx;
  const sh = useMemo(() => shoppingOf(data, week.edition, week.rows), [data, week.edition, week.rows]);
  if (sh.meals.length === 0) {
    return <p className={`${CARD} text-sm text-ink-soft`}>בלו״ז אין שורות ארוחה (שורות קבועות ששמן «ארוחת…»), ולכן אין כאן מה לחשב.</p>;
  }
  return (
    <div className="space-y-4">
      <Catering ctx={ctx} meals={sh.meals} />
      <Runs ctx={ctx} runs={sh.runs} before={sh.before} />
      <Meals ctx={ctx} meals={sh.meals} />
    </div>
  );
}

// ------------------------------------------------------------------ copying a text

/** «העתקה»: the text to the clipboard — and when that fails (an old browser, a permission), shown to copy by hand. */
function useCopy(notify: RotaCtx["notify"]) {
  const [shown, setShown] = useState<string | null>(null);
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setShown(null);
      notify("ok", done);
    } catch {
      setShown(text);
      notify("error", "לא הצלחנו להעתיק. הטקסט מוצג למטה: אפשר להעתיק אותו משם.");
    }
  };
  return { shown, copy };
}

function Shown({ text, label }: { text: string | null; label: string }) {
  const id = useId();
  if (text == null) return null;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-bold text-ink">
        {label}
      </label>
      <textarea id={id} readOnly value={text} rows={Math.min(12, text.split("\n").length + 1)} onFocus={(ev) => ev.target.select()} className={`${INPUT} py-2`} />
    </div>
  );
}

// ------------------------------------------------------------------ קייטרינג

function Catering({ ctx, meals }: { ctx: RotaCtx; meals: readonly Plan[] }) {
  const days = DAYS.map((d) => ({ day: d, meals: cateringOf(meals, d) })).filter((x) => x.meals.length > 0);
  return (
    <Part title="קייטרינג" aside="מספר הסועדים לכל יום" data-food-catering="">
      <p className="text-sm text-ink-soft">
        בכל יום שולחים לקייטרינג את מספר הסועדים: החניכים, צוות המכינות וצוות עין פרת (הצעה, לפי משמרות הצוות). את ההודעה מעתיקים, ואחרי השליחה מסמנים «נשלח».
      </p>
      {days.length === 0 ? (
        <p className="text-sm text-ink-soft">אין ארוחות בקייטרינג. אפשר לסמן ארוחה כ«קייטרינג» ב«ארוחות ותפריטים».</p>
      ) : (
        <div className="space-y-3">
          {days.flatMap((x) => x.meals.map((m) => <CateringMeal key={keyOf(m)} ctx={ctx} meal={m} />))}
        </div>
      )}
    </Part>
  );
}

function CateringMeal({ ctx, meal: m }: { ctx: RotaCtx; meal: Plan }) {
  const { port, week, busy, act, mayWrite, notify } = ctx;
  const id = useId();
  const { shown, copy } = useCopy(notify);
  const text = cateringText(m, week.edition);
  const title = `${mealName(m.label)}, ${mealDayWords(week.edition, m)}`;
  const k = `sent-${keyOf(m)}`;
  const t = m.total;
  return (
    <section aria-labelledby={id} data-catering={keyOf(m)} className="space-y-2 rounded-lg border border-sage/70 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 id={id} className="font-bold text-navy">
          {title} <bdi dir="ltr" className="text-sm font-normal text-ink-soft">{fmtRange(m.start, m.end)}</bdi>
        </h4>
        {m.sentAt ? (
          <Badge tone="ok">
            נשלח · <bdi dir="ltr">{israelMoment(m.sentAt)}</bdi>
          </Badge>
        ) : (
          <Badge tone="muted">עוד לא נשלח</Badge>
        )}
      </div>
      <p data-catering-numbers className="text-sm">
        חניכים {tbd(m.counts.trainees)} · צוות מכינות {tbd(m.cohortStaff.trainees)} · צוות עין פרת (הצעה) {m.einPrat.length} ·{" "}
        <strong>סה״כ {tbd(t.trainees)}</strong>
      </p>
      <p className="text-sm text-ink-soft">{mealCohorts(m)}</p>
      <p data-catering-text className="rounded-lg bg-sage-soft p-2 text-sm">
        {text}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button kind="secondary" onClick={() => void copy(text, "ההודעה הועתקה")} aria-label={`העתקה להודעה: ${title}`}>
          העתקה להודעה
        </Button>
        {mayWrite &&
          (m.sentAt ? (
            <Button kind="quiet" busy={busy === k} onClick={() => void act(k, () => port.rota.setMeal(week.edition.id, { day: m.day, start_min: m.start }, { sent: false }), "הסימון «נשלח» בוטל")} aria-label={`ביטול הסימון «נשלח»: ${title}`}>
              ביטול הסימון
            </Button>
          ) : (
            <Button kind="primary" busy={busy === k} onClick={() => void act(k, () => port.rota.setMeal(week.edition.id, { day: m.day, start_min: m.start }, { sent: true }), "סומן שנשלח")} aria-label={`סימון נשלח: ${title}`}>
              סימון נשלח
            </Button>
          ))}
      </div>
      <Shown text={shown} label={`ההודעה: ${title}`} />
    </section>
  );
}

// ------------------------------------------------------------------ יציאות קניות

function Runs({ ctx, runs, before }: { ctx: RotaCtx; runs: readonly RunShopping[]; before: readonly Plan[] }) {
  const { mayWrite } = ctx;
  return (
    <Part title="יציאות קניות" aside={runs.length || undefined} data-food-runs="">
      <p className="text-sm text-ink-soft">
        כל יציאה קונה לארוחות שמכינים מהשעה שלה ועד היציאה הבאה (האחרונה: עד סוף השבוע). הכמויות מוכפלות לפי מספר הסועדים מול הכמות הבסיסית של כל ארוחה, ומעוגלות
        למעלה: ק״ג וליטר לעשירית, כל השאר ליחידה שלמה.
      </p>
      {before.length > 0 && (
        <p data-food-before className="rounded-lg bg-sand-soft p-2 text-sm text-ink">
          {runs.length === 0 ? "עוד אין יציאות קניות. ארוחות שמכינים: " : "ארוחות שמכינים לפני היציאה הראשונה: "}
          {before.map(mealTitle).join(" · ")}
        </p>
      )}
      <div className="space-y-3">
        {runs.map((r) => (
          <RunCard key={r.run.id} ctx={ctx} r={r} />
        ))}
      </div>
      {mayWrite && <NewRun ctx={ctx} />}
    </Part>
  );
}

/** A run's day, time and name, as a form fills them (a new run's, an edited one's). */
function RunFields({ id, name, setName, day, setDay, time, setTime }: {
  id: string;
  name: string;
  setName: (v: string) => void;
  day: RunDay;
  setDay: (v: RunDay) => void;
  time: string;
  setTime: (v: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-48">
        <label htmlFor={`${id}-name`} className="mb-1 block text-sm font-bold text-ink">
          שם היציאה
        </label>
        <input id={`${id}-name`} value={name} onChange={(ev) => setName(ev.target.value)} maxLength={ROTA_LIMITS.runName} placeholder="למשל: קניות לשני–רביעי" className={INPUT} />
      </div>
      <div className="w-32 shrink-0">
        <label htmlFor={`${id}-day`} className="mb-1 block text-sm font-bold text-ink">
          יום
        </label>
        <select id={`${id}-day`} value={day} onChange={(ev) => setDay(Number(ev.target.value) as RunDay)} className="min-h-11 w-full rounded-lg border border-line bg-card px-2 text-base">
          {RUN_DAYS.map((d) => (
            <option key={d} value={d}>
              {RUN_DAY_NAMES[d]}
            </option>
          ))}
        </select>
      </div>
      <div className="w-32 shrink-0">
        <label htmlFor={`${id}-time`} className="mb-1 block text-sm font-bold text-ink">
          שעה
        </label>
        <input id={`${id}-time`} type="time" step={300} dir="ltr" value={time} onChange={(ev) => setTime(ev.target.value)} className={INPUT} />
      </div>
    </div>
  );
}

/** A typed time as the run's minutes (after midnight: the night of that day, as the week's clock has it); none → NaN (bad_value). */
const runMinutes = (s: string): number => parseClock(s) ?? Number.NaN;

function NewRun({ ctx }: { ctx: RotaCtx }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const [name, setName] = useState("");
  const [day, setDay] = useState<RunDay>(-1);
  const [time, setTime] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    void act("run-new", () => port.rota.addShopRun(week.edition.id, { name, day, time_min: runMinutes(time) }), "יציאת הקניות נוספה", formRefusal(setProblem, { name_required: "צריך לתת שם ליציאה.", bad_value: "צריך לבחור יום ושעה (בקפיצות של 5 דקות).", ...CONTACT_WORDS })).then((ok) => {
      if (!ok) return;
      setName("");
      setTime("");
    });
  };
  return (
    <Fold title="+ יציאת קניות" size="sm">
      <form aria-label="יציאת קניות חדשה" onSubmit={add} className="space-y-2">
        <RunFields id={id} name={name} setName={setName} day={day} setDay={setDay} time={time} setTime={setTime} />
        <Problem>{problem}</Problem>
        <Button kind="primary" type="submit" busy={busy === "run-new"}>
          הוספה
        </Button>
      </form>
    </Fold>
  );
}

function RunCard({ ctx, r }: { ctx: RotaCtx; r: RunShopping }) {
  const { port, week, busy, act, mayWrite, notify } = ctx;
  const id = useId();
  const focus = useFocusBack();
  const { shown, copy } = useCopy(notify);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const run = r.run;
  const total = r.lines.length + r.own.length;
  const bought = r.lines.filter((l) => r.bought.has(l.key)).length + r.own.filter((x) => x.bought).length;
  const save = () => {
    download(fileName(`shopping-${run.id}`, week.edition, israelDay(), "xlsx"), toXlsx([shopRunTable(r)]), XLSX_MIME);
    notify("ok", "הקובץ ירד.");
  };
  return (
    <section aria-labelledby={id} data-food-run={run.id} className="space-y-2 rounded-lg border border-sage/70 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h4 id={id} className="font-bold text-navy">
          {run.name} <span className="text-sm font-normal text-ink-soft">· {runWhen(run)}</span>
        </h4>
        {total > 0 && (
          <span data-run-count className="text-sm text-ink-soft">
            נקנו {bought} מתוך {total}
          </span>
        )}
        {mayWrite && !deleting && !editing && (
          <div className="flex flex-wrap gap-1 sm:ms-auto">
            <Button kind="quiet" ref={focus.ref("edit")} onClick={() => setEditing(true)} aria-label={`עריכה: ${run.name}`}>
              עריכה
            </Button>
            <Button kind="danger" ref={focus.ref("delete")} onClick={() => setDeleting(true)} aria-label={`מחיקה: ${run.name}`}>
              מחיקה
            </Button>
          </div>
        )}
      </div>
      {editing && (
        <EditRun
          ctx={ctx}
          run={run}
          onDone={() => {
            setEditing(false);
            focus.back("edit");
          }}
        />
      )}
      {deleting && (
        <Confirm
          text={<>למחוק את היציאה «{run.name}»? הפריטים שנוספו לה ביד והסימונים «נקנה» יימחקו איתה.</>}
          confirm="מחיקה"
          busy={busy === `run-delete-${run.id}`}
          onConfirm={() =>
            void act(`run-delete-${run.id}`, () => port.rota.deleteShopRun(run.id), "היציאה נמחקה").then((ok) => {
              setDeleting(false);
              if (!ok) focus.back("delete");
            })
          }
          onCancel={() => {
            setDeleting(false);
            focus.back("delete");
          }}
        />
      )}
      <p className="text-sm text-ink-soft">
        {r.next ? `עד היציאה הבאה: ${r.next.name} (${runWhen(r.next)})` : "עד סוף השבוע"} ·{" "}
        {r.meals.length === 0 ? "אין ארוחות שמכינים בזמן הזה" : `הארוחות: ${r.meals.map(mealTitle).join(" · ")}`}
      </p>
      <ComputedLines ctx={ctx} r={r} />
      <OwnLines ctx={ctx} r={r} />
      <div className="flex flex-wrap gap-2">
        <Button kind="secondary" onClick={() => void copy(shopText(run, r.lines, r.own, r.bought, week.edition.label), "הרשימה הועתקה")} aria-label={`העתקה: ${run.name}`}>
          העתקה
        </Button>
        <Link to={shopPrintPath(run.id)} aria-label={`הדפסה: ${run.name}`} className={LINK_BUTTON}>
          הדפסה
        </Link>
        <Button kind="secondary" onClick={save} aria-label={`הורדת xlsx: ${run.name}`}>
          xlsx
        </Button>
      </div>
      <Shown text={shown} label={`הרשימה: ${run.name}`} />
    </section>
  );
}

function EditRun({ ctx, run, onDone }: { ctx: RotaCtx; run: RunShopping["run"]; onDone: () => void }) {
  const { port, busy, act } = ctx;
  const id = useId();
  const [name, setName] = useState(run.name);
  const [day, setDay] = useState<RunDay>(run.day);
  const [time, setTime] = useState(fmt(run.time_min));
  const [problem, setProblem] = useState<string | null>(null);
  const k = `run-edit-${run.id}`;
  return (
    <form
      aria-label={`עריכת היציאה: ${run.name}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        setProblem(null);
        void act(k, () => port.rota.updateShopRun(run.id, { name, day, time_min: runMinutes(time) }), "היציאה נשמרה", formRefusal(setProblem, { name_required: "צריך לתת שם ליציאה.", bad_value: "צריך לבחור יום ושעה (בקפיצות של 5 דקות).", ...CONTACT_WORDS })).then((ok) => ok && onDone());
      }}
      className="space-y-2 rounded-lg bg-sand-soft p-3"
    >
      <RunFields id={id} name={name} setName={setName} day={day} setDay={setDay} time={time} setTime={setTime} />
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" busy={busy === k}>
          שמירה
        </Button>
        <Button onClick={onDone}>ביטול</Button>
      </div>
    </form>
  );
}

/** The list the run computed: each line «נקנה» (its mark), its amount, and what is missing for a TBD one. */
function ComputedLines({ ctx, r }: { ctx: RotaCtx; r: RunShopping }) {
  const { port, week, act, mayWrite } = ctx;
  if (r.lines.length === 0) return <p className="text-sm text-ink-soft">{r.meals.length === 0 ? "" : "לארוחות האלה עוד אין תפריט, ולכן אין מה לחשב."}</p>;
  return (
    <ul aria-label={`הרשימה המחושבת: ${r.run.name}`} className="divide-y divide-sage/60">
      {r.lines.map((l) => {
        const on = r.bought.has(l.key);
        return (
          <li key={l.key} data-shop-line={l.key} data-qty={l.qty ?? "TBD"} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm">
              <input
                type="checkbox"
                className="size-4 accent-navy"
                checked={on}
                disabled={!mayWrite}
                onChange={(ev) => void act(`bought-${r.run.id}-${l.key}`, () => port.rota.setBought(week.edition.id, r.run.id, l.key, ev.target.checked), null)}
                aria-label={`נקנה: ${lineName(l)}`}
              />
              נקנה
            </label>
            <span className={`min-w-0 flex-1 basis-40 break-words ${on ? "text-ink-soft line-through" : ""}`}>
              <strong className="font-bold">{lineName(l)}</strong> · <span data-amount>{lineAmount(l)}</span>
            </span>
            {l.qty == null && (
              <p className="basis-full text-sm text-warn" data-missing>
                חסר: {l.missing.join("; ")}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The lines typed into a run (cleaning things, what no menu says): «נקנה», «עריכה», «מחיקה», and «+ פריט נוסף». */
function OwnLines({ ctx, r }: { ctx: RotaCtx; r: RunShopping }) {
  const { port, week, busy, act, mayWrite } = ctx;
  const id = useId();
  const focus = useFocusBack();
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [v, setV] = useState({ name: "", qty: "", unit: "" });
  const k = `line-new-${r.run.id}`;
  const words = { name_required: "צריך לכתוב את הפריט.", bad_value: "ארוך מדי: פריט עד 200 תווים, כמות עד 40, יחידה עד 20.", ...CONTACT_WORDS };
  const add = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    void act(k, () => port.rota.addShopLines(week.edition.id, r.run.id, [{ name: v.name, qty: v.qty || null, unit: v.unit || null }]), "הפריט נוסף", formRefusal(setProblem, words)).then(
      (ok) => ok && setV({ name: "", qty: "", unit: "" }),
    );
  };
  return (
    <div className="space-y-2">
      {r.own.length > 0 && (
        <>
          <h5 className="text-sm font-bold text-ink">נוספו ביד</h5>
          <ul aria-label={`נוספו ביד: ${r.run.name}`} className="divide-y divide-sage/60">
            {r.own.map((x) =>
              editing === x.id ? (
                <li key={x.id} className="py-2">
                  <EditLine
                    ctx={ctx}
                    line={x}
                    words={words}
                    onDone={() => {
                      setEditing(null);
                      focus.back(`edit-${x.id}`);
                    }}
                  />
                </li>
              ) : (
                <li key={x.id} data-shop-own={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-navy"
                      checked={x.bought}
                      disabled={!mayWrite}
                      onChange={(ev) => void act(`line-bought-${x.id}`, () => port.rota.updateShopLine(x.id, { bought: ev.target.checked }), null)}
                      aria-label={`נקנה: ${x.name}`}
                    />
                    נקנה
                  </label>
                  <span className={`min-w-0 flex-1 basis-40 break-words ${x.bought ? "text-ink-soft line-through" : ""}`}>
                    <strong className="font-bold">{x.name}</strong>
                    {(x.qty || x.unit) && <> · {[x.qty, x.unit].filter(Boolean).join(" ")}</>}
                  </span>
                  {mayWrite && deleting !== x.id && (
                    <div className="flex flex-wrap gap-1">
                      <Button kind="quiet" ref={focus.ref(`edit-${x.id}`)} onClick={() => setEditing(x.id)} aria-label={`עריכה: ${x.name}`}>
                        עריכה
                      </Button>
                      <Button kind="danger" ref={focus.ref(`delete-${x.id}`)} onClick={() => setDeleting(x.id)} aria-label={`מחיקה: ${x.name}`}>
                        מחיקה
                      </Button>
                    </div>
                  )}
                  {deleting === x.id && (
                    <div className="basis-full">
                      <Confirm
                        text={<>למחוק את «{x.name}»?</>}
                        confirm="מחיקה"
                        busy={busy === `line-delete-${x.id}`}
                        onConfirm={() =>
                          void act(`line-delete-${x.id}`, () => port.rota.deleteShopLine(x.id), "הפריט נמחק").then((ok) => {
                            setDeleting(null);
                            if (!ok) focus.back(`delete-${x.id}`);
                          })
                        }
                        onCancel={() => {
                          setDeleting(null);
                          focus.back(`delete-${x.id}`);
                        }}
                      />
                    </div>
                  )}
                </li>
              ),
            )}
          </ul>
        </>
      )}
      {mayWrite && (
        <form aria-label={`פריט נוסף: ${r.run.name}`} onSubmit={add} className="space-y-2">
          <ThreeFields id={id} v={v} setV={setV} qtyHint="כמו שכותבים: 2, 3 חבילות" freeQty />
          <Problem>{problem}</Problem>
          <Button kind="secondary" type="submit" busy={busy === k}>
            + פריט נוסף
          </Button>
        </form>
      )}
    </div>
  );
}

function EditLine({ ctx, line, words, onDone }: { ctx: RotaCtx; line: RotaShopExtra; words: Record<string, string>; onDone: () => void }) {
  const { port, busy, act } = ctx;
  const id = useId();
  const [v, setV] = useState({ name: line.name ?? "", qty: line.qty ?? "", unit: line.unit ?? "" });
  const [problem, setProblem] = useState<string | null>(null);
  const k = `line-edit-${line.id}`;
  return (
    <form
      aria-label={`עריכת ${line.name}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        setProblem(null);
        void act(k, () => port.rota.updateShopLine(line.id, { name: v.name, qty: v.qty || null, unit: v.unit || null }), "הפריט נשמר", formRefusal(setProblem, words)).then((ok) => ok && onDone());
      }}
      className="space-y-2 rounded-lg bg-sand-soft p-3"
    >
      <ThreeFields id={id} v={v} setV={setV} freeQty />
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" busy={busy === k}>
          שמירה
        </Button>
        <Button onClick={onDone}>ביטול</Button>
      </div>
    </form>
  );
}

/** «פריט», «כמות», «יחידה» — the three fields, always visible, side by side (one under the other on a phone). */
function ThreeFields({ id, v, setV, qtyHint, freeQty, children }: {
  id: string;
  v: { name: string; qty: string; unit: string };
  setV: (v: { name: string; qty: string; unit: string }) => void;
  qtyHint?: string;
  /** A run's own line: its quantity as typed (any text ≤ 40); a menu item's is a number. */
  freeQty?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="min-w-0 flex-1 basis-48">
        <label htmlFor={`${id}-name`} className="mb-1 block text-sm font-bold text-ink">
          פריט
        </label>
        <input id={`${id}-name`} value={v.name} onChange={(ev) => setV({ ...v, name: ev.target.value })} maxLength={freeQty ? ROTA_LIMITS.lineName : ROTA_LIMITS.itemName} className={INPUT} />
      </div>
      <div className="w-28 shrink-0">
        <label htmlFor={`${id}-qty`} className="mb-1 block text-sm font-bold text-ink">
          כמות
        </label>
        <input
          id={`${id}-qty`}
          value={v.qty}
          onChange={(ev) => setV({ ...v, qty: ev.target.value })}
          inputMode={freeQty ? undefined : "decimal"}
          dir={freeQty ? undefined : "ltr"}
          maxLength={freeQty ? ROTA_LIMITS.lineQty : 12}
          title={qtyHint}
          className={INPUT}
        />
      </div>
      <div className="w-28 shrink-0">
        <label htmlFor={`${id}-unit`} className="mb-1 block text-sm font-bold text-ink">
          יחידה
        </label>
        <input id={`${id}-unit`} value={v.unit} onChange={(ev) => setV({ ...v, unit: ev.target.value })} maxLength={ROTA_LIMITS.unit} placeholder="ק״ג, יח׳…" className={INPUT} />
      </div>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ ארוחות ותפריטים

function Meals({ ctx, meals }: { ctx: RotaCtx; meals: readonly Plan[] }) {
  const { week } = ctx;
  return (
    <Part title="ארוחות ותפריטים" aside={`${meals.length} ארוחות`} data-food-meals="">
      <p className="text-sm text-ink-soft">
        לכל ארוחה: קייטרינג או מכינים. לארוחה שמכינים: לכמה אנשים הכמויות, והתפריט (פריט, כמות ויחידה לאותו מספר אנשים). המערכת מכפילה לפי מספר הסועדים בכל ארוחה.
        אפשר להדביק רשימה מוורד, מוואטסאפ או מגיליון.
      </p>
      {DAYS.map((d) => {
        const ofDay = meals.filter((m) => m.day === d);
        if (ofDay.length === 0) return null;
        return (
          <section key={d} aria-label={`יום ${DAY_NAMES[d]}`} className="space-y-2">
            <h4 className="font-display text-base font-bold text-navy">{mealDayWords(week.edition, { day: d, start: 0 })}</h4>
            {ofDay.map((m) => (
              <MealCard key={keyOf(m)} ctx={ctx} meal={m} />
            ))}
          </section>
        );
      })}
    </Part>
  );
}

/** «קייטרינג (הצעה) · 63 סועדים · ל-50 · 4 פריטים» — a meal's fold's line. */
function mealSummary(m: Plan): string {
  const kind = `${MEAL_KIND_LABEL[m.kind]}${m.suggested ? " (הצעה)" : ""}`;
  const diners = `${tbd(m.total.trainees)} סועדים`;
  if (m.kind === "catering") return `${kind} · ${diners}`;
  const items = m.items.length === 0 ? "בלי תפריט" : m.items.length === 1 ? "פריט אחד" : `${m.items.length} פריטים`;
  return `${kind} · ${diners} · ${m.base_n == null ? "לכמה אנשים: TBD" : `ל-${m.base_n} אנשים`} · ${items}`;
}

function MealCard({ ctx, meal: m }: { ctx: RotaCtx; meal: Plan }) {
  const { port, week, busy, act, mayWrite } = ctx;
  const id = useId();
  const key = { day: m.day, start_min: m.start };
  const title = mealTitle(m);
  const setKind = (kind: MealKind) => void act(`kind-${keyOf(m)}`, () => port.rota.setMeal(week.edition.id, key, { kind }), null);
  return (
    <div data-food-meal={keyOf(m)} data-kind={m.kind} className="rounded-lg border border-sage/70 px-3">
      <Fold
        title={
          <>
            {mealName(m.label)} <bdi dir="ltr" className="font-normal text-ink-soft">{fmtRange(m.start, m.end)}</bdi>
          </>
        }
        hint={mealSummary(m)}
        size="sm"
      >
        <div className="space-y-3 pb-2">
          <fieldset className="min-w-0" disabled={!mayWrite || busy === `kind-${keyOf(m)}`}>
            <legend className="mb-1 text-sm font-bold text-ink">
              סוג הארוחה{m.suggested ? <span className="font-normal text-ink-soft"> (הצעה: {m.kind === "catering" ? "צהריים בקייטרינג" : "מכינים"})</span> : null}
            </legend>
            <div className="flex flex-wrap gap-1.5">
              {(["catering", "cook"] as const).map((k) => (
                <label key={k} className={`${CHOICE} ${m.kind === k ? CHOICE_ON : CHOICE_OFF}`}>
                  <input type="radio" name={`${id}-kind`} checked={m.kind === k} onChange={() => setKind(k)} className="accent-navy" aria-label={`${MEAL_KIND_LABEL[k]}: ${title}`} />
                  {MEAL_KIND_LABEL[k]}
                </label>
              ))}
            </div>
          </fieldset>
          <p className="text-sm">
            סועדים: <strong data-diners={tbd(m.total.trainees)}>{tbd(m.total.trainees)}</strong> — צמחוני/טבעוני בלבד {tbd(m.total.veg_only)} · ללא גלוטן בלבד {tbd(m.total.gf_only)} · גם וגם{" "}
            {tbd(m.total.both)}
          </p>
          {m.kind === "catering" ? (
            <>
              <p className="text-sm text-ink-soft">הארוחה בקייטרינג: את מספר הסועדים שולחים מ«קייטרינג» למעלה, והיא לא נכנסת לקניות.</p>
              {m.items.length > 0 && <MenuItems ctx={ctx} meal={m} muted />}
            </>
          ) : (
            <>
              <BaseN ctx={ctx} meal={m} />
              <MenuItems ctx={ctx} meal={m} />
              {mayWrite && <NewItem ctx={ctx} meal={m} />}
              {mayWrite && <PasteMenu ctx={ctx} meal={m} />}
            </>
          )}
        </div>
      </Fold>
    </div>
  );
}

function BaseN({ ctx, meal: m }: { ctx: RotaCtx; meal: Plan }) {
  const { port, week, busy, act, mayWrite } = ctx;
  const id = useId();
  const [v, setV] = useState(m.base_n == null ? "" : String(m.base_n));
  const [problem, setProblem] = useState<string | null>(null);
  const k = `base-${keyOf(m)}`;
  if (!mayWrite) return <p className="text-sm">לכמה אנשים הכמויות: {tbd(m.base_n)}</p>;
  return (
    <form
      aria-label={`לכמה אנשים הכמויות: ${mealTitle(m)}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        setProblem(null);
        void act(k, () => port.rota.setMeal(week.edition.id, { day: m.day, start_min: m.start }, { base_n: intOrNull(v) }), "המספר נשמר", formRefusal(setProblem, { bad_value: "מספר שלם בין 1 ל-1000, או ריק (עוד לא ידוע)." }));
      }}
      className="flex flex-wrap items-end gap-2"
    >
      <div className="w-44 shrink-0">
        <label htmlFor={`${id}-n`} className="mb-1 block text-sm font-bold text-ink">
          לכמה אנשים הכמויות
        </label>
        <input id={`${id}-n`} value={v} onChange={(ev) => setV(ev.target.value)} inputMode="numeric" dir="ltr" maxLength={4} className={INPUT} />
      </div>
      <Button kind="secondary" type="submit" busy={busy === k}>
        שמירה
      </Button>
      <Problem>{problem}</Problem>
    </form>
  );
}

/** «2.5 ק״ג (ללא גלוטן)» — a menu item's line. */
const itemText = (i: RotaMealItem) => `${String(i.qty)}${i.unit ? ` ${i.unit}` : ""}${i.diet ? ` (${DIET_LABEL[i.diet]})` : ""}`;

function MenuItems({ ctx, meal: m, muted }: { ctx: RotaCtx; meal: Plan; muted?: boolean }) {
  const { port, busy, act, mayWrite } = ctx;
  const focus = useFocusBack();
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  if (m.items.length === 0) return <p className="text-sm text-ink-soft">עוד אין תפריט לארוחה הזאת.</p>;
  return (
    <ul aria-label={`התפריט: ${mealTitle(m)}`} className={`divide-y divide-sage/60 ${muted ? "text-ink-soft" : ""}`}>
      {m.items.map((i) =>
        editing === i.id ? (
          <li key={i.id} className="py-2">
            <EditItem
              ctx={ctx}
              item={i}
              onDone={() => {
                setEditing(null);
                focus.back(`edit-${i.id}`);
              }}
            />
          </li>
        ) : (
          <li key={i.id} data-menu-item={i.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5">
            <span className="min-w-0 flex-1 basis-40 break-words">
              <strong className="font-bold">{i.name}</strong> · <bdi>{itemText(i)}</bdi>
            </span>
            {mayWrite && deleting !== i.id && (
              <div className="flex flex-wrap gap-1">
                <Button kind="quiet" ref={focus.ref(`edit-${i.id}`)} onClick={() => setEditing(i.id)} aria-label={`עריכה: ${i.name}`}>
                  עריכה
                </Button>
                <Button kind="danger" ref={focus.ref(`delete-${i.id}`)} onClick={() => setDeleting(i.id)} aria-label={`מחיקה: ${i.name}`}>
                  מחיקה
                </Button>
              </div>
            )}
            {deleting === i.id && (
              <div className="basis-full">
                <Confirm
                  text={<>למחוק את «{i.name}» מהתפריט?</>}
                  confirm="מחיקה"
                  busy={busy === `item-delete-${i.id}`}
                  onConfirm={() =>
                    void act(`item-delete-${i.id}`, () => port.rota.deleteMealItem(i.id), "הפריט נמחק").then((ok) => {
                      setDeleting(null);
                      if (!ok) focus.back(`delete-${i.id}`);
                    })
                  }
                  onCancel={() => {
                    setDeleting(null);
                    focus.back(`delete-${i.id}`);
                  }}
                />
              </div>
            )}
          </li>
        ),
      )}
    </ul>
  );
}

const DIET_CHOICES: readonly ["" | MealDiet, string][] = [
  ["", "לכולם"],
  ["veg", DIET_LABEL.veg],
  ["gf", DIET_LABEL.gf],
];

function DietSelect({ id, value, onChange, label = "למי" }: { id: string; value: "" | MealDiet; onChange: (v: "" | MealDiet) => void; label?: string }) {
  return (
    <div className="w-40 shrink-0">
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-ink">
        {label}
      </label>
      <select id={id} value={value} onChange={(ev) => onChange(ev.target.value as "" | MealDiet)} className="min-h-11 w-full rounded-lg border border-line bg-card px-2 text-base">
        {DIET_CHOICES.map(([k, text]) => (
          <option key={k} value={k}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A menu item's words for its form's refusals. */
const ITEM_WORDS = {
  name_required: "צריך לכתוב את הפריט.",
  bad_value: "הכמות: מספר גדול מ-0, עד שתי ספרות אחרי הנקודה. הפריט עד 80 תווים, היחידה עד 20.",
  ...CONTACT_WORDS,
};

/** A form's three fields (and the diet) as a menu item — «1,500» is NaN (qtyOf), refused by the cleaner, never 1.5. */
export const asItem = (v: { name: string; qty: string; unit: string }, diet: "" | MealDiet): NewMealItem => ({ name: v.name, qty: qtyOf(v.qty), unit: v.unit || null, diet: diet || null });

/** «1,500» in a quantity: said in its own words before anything is sent (the cleaner would refuse it as bad_value). */
export const THOUSANDS_WORDS = "הכמות: בלי פסיק של אלפים — 1500, או 1.5 לאחד וחצי";

function NewItem({ ctx, meal: m }: { ctx: RotaCtx; meal: Plan }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const [v, setV] = useState({ name: "", qty: "", unit: "" });
  const [diet, setDiet] = useState<"" | MealDiet>("");
  const [problem, setProblem] = useState<string | null>(null);
  const k = `item-new-${keyOf(m)}`;
  const add = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    if (isThousands(v.qty)) return setProblem(`${THOUSANDS_WORDS}.`);
    void act(k, () => port.rota.addMealItems(week.edition.id, { day: m.day, start_min: m.start }, [asItem(v, diet)]), "הפריט נוסף", formRefusal(setProblem, ITEM_WORDS)).then((ok) => {
      if (!ok) return;
      setV({ name: "", qty: "", unit: "" });
      setDiet("");
    });
  };
  return (
    <form aria-label={`פריט חדש: ${mealTitle(m)}`} onSubmit={add} className="space-y-2 rounded-lg bg-paper-light p-2">
      <ThreeFields id={id} v={v} setV={setV}>
        <DietSelect id={`${id}-diet`} value={diet} onChange={setDiet} />
      </ThreeFields>
      <Problem>{problem}</Problem>
      <Button kind="secondary" type="submit" busy={busy === k}>
        + פריט
      </Button>
    </form>
  );
}

function EditItem({ ctx, item, onDone }: { ctx: RotaCtx; item: RotaMealItem; onDone: () => void }) {
  const { port, busy, act } = ctx;
  const id = useId();
  const [v, setV] = useState({ name: item.name, qty: String(item.qty), unit: item.unit ?? "" });
  const [diet, setDiet] = useState<"" | MealDiet>(item.diet ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const k = `item-edit-${item.id}`;
  return (
    <form
      aria-label={`עריכת ${item.name}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        setProblem(null);
        if (isThousands(v.qty)) return setProblem(`${THOUSANDS_WORDS}.`);
        void act(k, () => port.rota.updateMealItem(item.id, asItem(v, diet)), "הפריט נשמר", formRefusal(setProblem, ITEM_WORDS)).then((ok) => ok && onDone());
      }}
      className="space-y-2 rounded-lg bg-sand-soft p-3"
    >
      <ThreeFields id={id} v={v} setV={setV}>
        <DietSelect id={`${id}-diet`} value={diet} onChange={setDiet} />
      </ThreeFields>
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" busy={busy === k}>
          שמירה
        </Button>
        <Button onClick={onDone}>ביטול</Button>
      </div>
    </form>
  );
}

/** What is wrong with a pasted row, in its own words — the cleaners' order (the item, the quantity, the unit); null: nothing. */
export function pastedProblem(r: PastedItem): string | null {
  const code = (f: () => unknown): string | null => {
    try {
      f();
      return null;
    } catch (e) {
      return e instanceof CommandError ? e.code : "bad_value";
    }
  };
  const name = code(() => cleanItemName(r.name));
  if (name === "name_required") return "חסר שם הפריט";
  if (name === "rota_contact_in_text") return "בלי טלפונים ומיילים";
  if (name) return "שם הפריט ארוך מדי (עד 80 תווים)";
  if (!r.qty.trim()) return "חסרה כמות";
  if (isThousands(r.qty)) return THOUSANDS_WORDS;
  if (code(() => cleanItemQty(qtyOf(r.qty)))) return "הכמות: מספר גדול מ-0, עד שתי ספרות אחרי הנקודה";
  const unit = code(() => cleanUnit(r.unit));
  if (unit === "rota_contact_in_text") return "בלי טלפונים ומיילים";
  if (unit) return "היחידה ארוכה מדי (עד 20 תווים)";
  return null;
}

/**
 * A pasted row's soft warning — it never blocks the «הוספה»: a number left in the item's name («קולה 6 בקבוקים של», 1.5
 * ליטר) is where the reading took one number of two; the quantity is to be checked by eye. null: nothing to say.
 */
export function pastedWarning(r: Pick<PastedItem, "name">): string | null {
  return /\d/.test(r.name) ? "בשם יש מספר — לבדוק את הכמות" : null;
}

/**
 * «הדבקת רשימה»: a pasted list read into a table (parseMenuPaste) — every row's item, quantity, unit and «למי» fixable,
 * a row that cannot be saved saying why, a row taken out with «הסרה» — then «הוספה» writes them all in ONE insert.
 */
function PasteMenu({ ctx, meal: m }: { ctx: RotaCtx; meal: Plan }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const [text, setText] = useState("");
  const [rows, setRows] = useState<PastedItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const k = `paste-${keyOf(m)}`;
  const problems = rows?.map(pastedProblem) ?? [];
  const tooMany = (rows?.length ?? 0) > PASTE_LIMIT;
  const ready = rows != null && rows.length > 0 && !tooMany && problems.every((p) => p == null);
  const set = (i: number, patch: Partial<PastedItem>) => setRows((rs) => rs!.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    if (!rows || !ready) return;
    const items = rows.map((r) => asItem(r, r.diet));
    void act(k, () => port.rota.addMealItems(week.edition.id, { day: m.day, start_min: m.start }, items), items.length === 1 ? "נוסף פריט אחד" : `נוספו ${items.length} פריטים`, formRefusal(setProblem, { ...ITEM_WORDS, bad_value: errorMessage("bad_value") })).then((ok) => {
      if (!ok) return;
      setRows(null);
      setText("");
    });
  };
  return (
    <Fold title="הדבקת רשימה" size="sm">
      <div className="space-y-2">
        <label htmlFor={`${id}-text`} className="block text-sm text-ink-soft">
          שורה לכל פריט, למשל «עגבניות — 6 ק״ג», «עגבניות, 6 ק״ג» או «עגבניות 6 ק״ג». אפשר גם להעתיק עמודות מגיליון (פריט, כמות, יחידה). «ללא גלוטן:» או «צמחוני:» בתחילת שורה —
          הפריט לאוכלים האלה. לפני ההוספה רואים טבלה, ואפשר לתקן בה כל שורה.
        </label>
        <textarea id={`${id}-text`} value={text} onChange={(ev) => setText(ev.target.value)} rows={5} className={`${INPUT} py-2`} />
        <Button kind="secondary" keepFocus disabled={!text.trim()} onClick={() => setRows(parseMenuPaste(text))}>
          קריאת הרשימה
        </Button>
        {rows != null && (
          <form aria-label={`הרשימה לפני ההוספה: ${mealTitle(m)}`} onSubmit={save} className="space-y-2" data-paste-preview>
            {rows.length === 0 ? (
              <p className="text-sm text-ink-soft">לא נמצאו שורות.</p>
            ) : (
              <ol className="space-y-2">
                {rows.map((r, i) => (
                  <li key={i} data-paste-row={i + 1} className="space-y-1 rounded-lg border border-line p-2">
                    <ThreeFields id={`${id}-r${i}`} v={r} setV={(v) => set(i, v)}>
                      <DietSelect id={`${id}-r${i}-diet`} value={r.diet} onChange={(diet) => set(i, { diet })} />
                      <Button kind="danger" onClick={() => setRows((rs) => rs!.filter((_, j) => j !== i))} aria-label={`הסרת שורה ${i + 1}`}>
                        הסרה
                      </Button>
                    </ThreeFields>
                    {problems[i] && (
                      <p data-paste-problem className="text-sm text-bad">
                        שורה {i + 1}: {problems[i]}
                      </p>
                    )}
                    {pastedWarning(r) && (
                      <p data-paste-warning className="text-sm text-warn">
                        שורה {i + 1}: {pastedWarning(r)}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {tooMany && <p className="text-sm text-bad">עד {PASTE_LIMIT} שורות בהדבקה אחת.</p>}
            <Problem>{problem}</Problem>
            <div className="flex flex-wrap gap-2">
              <Button kind="primary" type="submit" keepFocus disabled={!ready} busy={busy === k}>
                {rows.length === 1 ? "הוספת פריט אחד" : `הוספת ${rows.length} פריטים`}
              </Button>
              <Button onClick={() => setRows(null)}>ביטול</Button>
            </div>
          </form>
        )}
      </div>
    </Fold>
  );
}
