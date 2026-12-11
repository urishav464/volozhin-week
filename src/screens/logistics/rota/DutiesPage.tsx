// «מכינות ותורנויות ← תורנויות» (/logistics/rota/duties; the logistics areas split «קבוצות ומכינות» into three pages, its
// parts moved as they were): the duties in their order («למעלה» / «למטה»: the board's and the pages' order, and which
// fills first when groups are short) with how many groups each shift needs — empty is «not set», and the suggestion
// leaves it — and a minimum of people, last year's four when the list is empty («הצעה»); and the shifts' hours — the
// edition's admins'.
import { type FormEvent, useId, useState } from "react";
import { LAST_YEAR_DUTIES, type NewDuty, type RotaCohort, type RotaDuty } from "../../../data/rota";
import { nameKey } from "../../../domain/nameKey";
import { cohortDutyIds, DEFAULT_ROTA_SHIFTS, rotaShiftsOf, SHIFTS } from "../../../domain/rota";
import { fmt, parseClock } from "../../../domain/time";
import { dutiesInOrder, shiftText } from "../../../exports/rota";
import { Badge, Button, Confirm, Field, Fold, INPUT, useFocusBack } from "../../settings/kit";
import { DUTY_ORDER_HINT, dutyHelpers, newDutyTargets } from "./cohorts";
import { CARD, formRefusal, intOrNull, LineActions, Part, Problem, type Refused, type RotaCtx } from "./parts";
import { prepMoves } from "./prep";

export function DutiesPage({ ctx }: { ctx: RotaCtx }) {
  return (
    <div className="space-y-4">
      <Duties ctx={ctx} />
      <Shifts ctx={ctx} />
    </div>
  );
}

// ------------------------------------------------------------------ התורנויות

const NEEDS = ["need_morning", "need_afternoon", "need_night"] as const;

function needsText(d: RotaDuty, labels: readonly string[]): string {
  return NEEDS.map((k, i) => `${labels[i]}: ${d[k] == null ? "לא נקבע" : d[k]}`).join(" · ");
}

function Duties({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite } = ctx;
  const e = week.edition;
  const focus = useFocusBack();
  const labels = rotaShiftsOf(e).labels;
  const duties = dutiesInOrder(data);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const targets = newDutyTargets(data);
  // last year's four on an empty list: every cohort already entered helps in them (none could choose a duty before)
  const lastYear = () =>
    void act(
      "last-year",
      async () => {
        for (const d of LAST_YEAR_DUTIES) await port.rota.addDuty(e.id, d);
        if (targets.length === 0) return;
        const fresh = await port.rota.load(e.id);
        const ids = dutiesInOrder(fresh).map((d) => d.id);
        for (const c of fresh.cohorts) if (targets.some((t) => t.id === c.id) && cohortDutyIds(fresh, c.id).length === 0) await port.rota.setCohortDuties(e.id, c.id, ids);
      },
      `התורנויות של אשתקד נוספו${targets.length > 0 ? ", וכל המכינות עוזרות בהן" : ""}. כמה קבוצות צריך בכל משמרת — הצעה, אפשר לשנות.`,
    );
  /** «למעלה» / «למטה»: the moved duty and its neighbour change places — only the rows whose number changed are written (prepMoves). */
  const move = async (d: RotaDuty, by: -1 | 1, key: string) => {
    const changes = prepMoves(duties, d.id, by);
    if (changes.length === 0) return;
    await act(
      key,
      async () => {
        for (const c of changes) await port.rota.updateDuty(c.id, { sort: c.sort });
      },
      null,
    );
    focus.back(key);
  };
  return (
    <Part title="התורנויות" aside={duties.length || undefined}>
      {duties.length === 0 && (
        <div data-last-year className="space-y-2 rounded-lg bg-sand-soft p-3 text-sm">
          <p>
            עוד אין תורנויות. אפשר להתחיל מארבע התורנויות של אשתקד — {LAST_YEAR_DUTIES.map((d) => d.name).join(", ")} — עם התיאורים של המדריך/ה. כמה קבוצות בכל משמרת, כמו בגיליון של אשתקד: בית מדרש 4, וכל אחת מהשאר
            1, גם בלילה. <Badge tone="accent">הצעה</Badge>
          </p>
          {targets.length > 0 && <p>המכינות שכבר הוזנו יעזרו בכולן — אפשר לשנות בעריכת המכינה.</p>}
          {mayWrite && (
            <Button kind="primary" busy={busy === "last-year"} busyLabel="מוסיף…" onClick={lastYear}>
              התורנויות של אשתקד
            </Button>
          )}
        </div>
      )}
      {duties.length > 1 && (
        <p data-duty-order className="text-sm text-ink-soft">
          {DUTY_ORDER_HINT}
        </p>
      )}
      <ol aria-label="התורנויות" className="divide-y divide-sage/60">
        {duties.map((d, i) => {
          if (editing === d.id) {
            return (
              <li key={d.id} className="py-2">
                <DutyForm
                  title={`עריכת התורנות: ${d.name}`}
                  initial={d}
                  labels={labels}
                  busy={busy === `duty-${d.id}`}
                  onCancel={() => {
                    setEditing(null);
                    focus.back(`edit-${d.id}`);
                  }}
                  onSave={async (v, _all, refused) => {
                    if (!(await act(`duty-${d.id}`, () => port.rota.updateDuty(d.id, v), "התורנות נשמרה", refused))) return;
                    setEditing(null);
                    focus.back(`edit-${d.id}`);
                  }}
                />
              </li>
            );
          }
          const helpers = dutyHelpers(data, d.id);
          // a cohort with groups that helps in this duty alone keeps it (in_use): the Confirm says so before
          const only = helpers.filter((c) => data.groups.some((g) => g.cohort_id === c.id) && cohortDutyIds(data, c.id).length === 1);
          return (
            <li key={d.id} data-rota-duty={d.name} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-bold text-navy">{d.name}</p>
                {d.description && <p className="text-sm break-words whitespace-pre-line">{d.description}</p>}
                <p className="text-sm text-ink-soft">
                  כמה קבוצות: {needsText(d, labels)}
                  {d.min_people != null ? ` · לפחות ${d.min_people} אנשים` : ""}
                </p>
                <p data-duty-helpers className={`text-sm ${helpers.length === 0 && data.cohorts.length > 0 ? "text-amber-900" : "text-ink-soft"}`}>
                  {helpers.length > 0 ? `מכינות שעוזרות בה: ${helpers.map((c) => c.letter).join(", ")}` : data.cohorts.length > 0 ? "אף מכינה לא עוזרת בה: ההצעה לא תמלא אותה." : "עוד אין מכינות."}
                </p>
              </div>
              {mayWrite && (
                <LineActions
                  name={d.name}
                  focus={focus}
                  focusKey={`delete-${d.id}`}
                  editKey={`edit-${d.id}`}
                  deleting={deleting === d.id}
                  onEdit={() => setEditing(d.id)}
                  onDelete={() => {
                    setProblem(null);
                    setDeleting(d.id);
                  }}
                  extra={
                    duties.length > 1 && (
                      <>
                        <Button kind="quiet" keepFocus disabled={i === 0} ref={focus.ref(`up-${d.id}`)} busy={busy === `up-${d.id}`} onClick={() => void move(d, -1, `up-${d.id}`)} aria-label={`הזזה למעלה: ${d.name}`}>
                          למעלה
                        </Button>
                        <Button kind="quiet" keepFocus disabled={i === duties.length - 1} ref={focus.ref(`down-${d.id}`)} busy={busy === `down-${d.id}`} onClick={() => void move(d, 1, `down-${d.id}`)} aria-label={`הזזה למטה: ${d.name}`}>
                          למטה
                        </Button>
                      </>
                    )
                  }
                  confirm={
                    <Confirm
                      text={
                        <>
                          למחוק את התורנות <b>{d.name}</b>? גם כל השיבוצים שלה יימחקו.
                          {only.length > 0 && ` ${only.map((c) => c.name).join(", ")} ${only.length === 1 ? "עוזרת" : "עוזרות"} רק בה ויש ${only.length === 1 ? "לה" : "להן"} קבוצות: קודם מסמנים ${only.length === 1 ? "לה" : "להן"} תורנות אחרת, או מוחקים את הקבוצות.`}
                        </>
                      }
                      confirm="מחיקה"
                      busy={busy === `delete-duty-${d.id}`}
                      onConfirm={() =>
                        void act(
                          `delete-duty-${d.id}`,
                          () => port.rota.deleteDuty(d.id),
                          "התורנות נמחקה",
                          formRefusal(setProblem, { in_use: "מכינה שיש לה קבוצות עוזרת רק בתורנות הזו, ולכן אי אפשר למחוק אותה. קודם מסמנים לה תורנות אחרת, או מוחקים את הקבוצות שלה." }),
                        ).then((ok) => {
                          setDeleting(null);
                          if (!ok) focus.back(`delete-${d.id}`);
                        })
                      }
                      onCancel={() => {
                        setDeleting(null);
                        focus.back(`delete-${d.id}`);
                      }}
                    />
                  }
                />
              )}
            </li>
          );
        })}
      </ol>
      <Problem>{problem}</Problem>
      {mayWrite &&
        (editing === "new" ? (
          <DutyForm
            title="תורנות חדשה"
            labels={labels}
            everyHelping={targets.length > 0 ? { label: data.duties.length === 0 ? "כל המכינות עוזרות בה" : "כל המכינות העוזרות עוזרות בה", cohorts: targets } : null}
            busy={busy === "duty-new"}
            onCancel={() => {
              setEditing(null);
              focus.back("new");
            }}
            onSave={async (v, all, refused) => {
              const sort = duties.reduce((m, d) => Math.max(m, d.sort), 0) + 1;
              const add = async () => {
                await port.rota.addDuty(e.id, { ...v, sort } as NewDuty);
                if (!all || targets.length === 0) return;
                // the new duty's id: its name is unique in the edition as names are compared (rota_duty_exists)
                const fresh = await port.rota.load(e.id);
                const duty = fresh.duties.find((x) => nameKey(x.name) === nameKey(v.name ?? ""));
                if (!duty) return;
                for (const c of fresh.cohorts) if (targets.some((t) => t.id === c.id)) await port.rota.setCohortDuties(e.id, c.id, [...cohortDutyIds(fresh, c.id), duty.id]);
              };
              const ok = all && targets.length > 0 ? `התורנות נוספה, ו${targets.length === 1 ? `${targets[0].name} עוזרת בה` : `-${targets.length} מכינות עוזרות בה`}` : "התורנות נוספה";
              if (!(await act("duty-new", add, ok, refused))) return;
              setEditing(null);
              focus.back("new");
            }}
          />
        ) : (
          <Button ref={focus.ref("new")} onClick={() => setEditing("new")}>
            + תורנות
          </Button>
        ))}
    </Part>
  );
}

type DutyValues = Omit<RotaDuty, "id" | "edition_id" | "sort">;

function DutyForm({ title, initial, labels, everyHelping, busy, onSave, onCancel }: {
  title: string;
  initial?: RotaDuty;
  labels: readonly string[];
  /** A new duty: «כל המכינות העוזרות עוזרות בה» (ticked to begin with) and the cohorts it adds the duty to; null — no such box. */
  everyHelping?: { label: string; cohorts: readonly RotaCohort[] } | null;
  busy: boolean;
  /** `all`: add it to everyHelping's cohorts. The order is not the form's: a new duty goes last, and «למעלה» / «למטה» move it. */
  onSave: (v: DutyValues, all: boolean, refused: Refused) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [needs, setNeeds] = useState<[string, string, string]>(() => NEEDS.map((k) => (initial?.[k] == null ? "" : String(initial[k]))) as [string, string, string]);
  const [min, setMin] = useState(initial?.min_people == null ? "" : String(initial.min_people));
  const [all, setAll] = useState(true);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    void onSave(
      {
        name,
        description,
        need_morning: intOrNull(needs[0]),
        need_afternoon: intOrNull(needs[1]),
        need_night: intOrNull(needs[2]),
        min_people: intOrNull(min),
      },
      everyHelping != null && all,
      formRefusal(setProblem, { bad_value: "אחד הערכים לא תקין: כמה קבוצות — מספר שלם עד 20 (או ריק), מינימום אנשים — 1 עד 500 (או ריק).", name_required: "צריך שם לתורנות." }),
    );
  };
  return (
    <form aria-label={title} onSubmit={submit} className="space-y-3 rounded-lg bg-sand-soft p-3">
      <p className="font-bold text-navy">{title}</p>
      <Field id={`${id}-name`} label="שם התורנות">
        <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className={INPUT} />
      </Field>
      <Field id={`${id}-description`} label="מה עושים בה (לא חובה)">
        <textarea id={`${id}-description`} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} className={`${INPUT} py-2`} />
      </Field>
      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-bold text-ink">כמה קבוצות צריך בכל משמרת</legend>
        <div className="grid grid-cols-3 gap-2">
          {SHIFTS.map((s) => (
            <Field key={s} id={`${id}-need-${s}`} label={labels[s]}>
              <input
                id={`${id}-need-${s}`}
                inputMode="numeric"
                value={needs[s]}
                onChange={(e) => setNeeds(needs.map((x, j) => (j === s ? e.target.value : x)) as [string, string, string])}
                className={INPUT}
              />
            </Field>
          ))}
        </div>
        <p className="mt-1 text-xs text-ink-soft">ריק = עוד לא נקבע: ההצעה לא ממלאת את המשמרת הזו, ובלוח יש על זה אזהרה.</p>
      </fieldset>
      <div className="sm:max-w-sm">
        <Field id={`${id}-min`} label="מינימום אנשים (לא חובה)" hint="כשיש מינימום, ההצעה מוסיפה עוד קבוצות עד שמגיעים אליו (עד 2 נוספות).">
          <input id={`${id}-min`} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} className={INPUT} />
        </Field>
      </div>
      {everyHelping && (
        <div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-5 shrink-0 accent-navy" checked={all} onChange={(e) => setAll(e.target.checked)} data-every-helping />
            <span>{everyHelping.label}</span>
          </label>
          <p className="text-xs text-ink-soft">
            {everyHelping.cohorts.map((c) => c.name).join(", ")}. אפשר לשנות אחר כך בעריכת המכינה. התורנות החדשה נכנסת בסוף הרשימה.
          </p>
        </div>
      )}
      {!initial && !everyHelping && <p className="text-xs text-ink-soft">התורנות החדשה נכנסת בסוף הרשימה.</p>}
      <Problem>{problem}</Problem>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" busy={busy}>
          שמירה
        </Button>
        <Button onClick={onCancel}>ביטול</Button>
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ שעות המשמרות

function Shifts({ ctx }: { ctx: RotaCtx }) {
  const { port, week, busy, act, isAdmin, reloadWeek } = ctx;
  const e = week.edition;
  const current = rotaShiftsOf(e);
  const own = e.settings?.rota_shifts != null;
  const id = useId();
  const [labels, setLabels] = useState<[string, string, string]>([...current.labels]);
  const [cuts, setCuts] = useState<[string, string]>([fmt(current.cuts[0]), fmt(current.cuts[1])]);
  const [problem, setProblem] = useState<string | null>(null);
  const summary = SHIFTS.map((s) => shiftText(e, s)).join(" · ");
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const [a, b] = cuts.map(parseClock);
    if (a == null || b == null) return setProblem("שעה בפורמט HH:MM, למשל 14:30.");
    void act(
      "shifts",
      async () => {
        await port.rota.setShifts(e.id, { cuts: [a, b], labels });
        await reloadWeek();
      },
      "שעות המשמרות נשמרו",
      formRefusal(setProblem, { bad_value: "נקודות המעבר צריכות להיות בסדר: הבוקר מתחיל ב-06:30, אחר הצהריים אחריו, הלילה אחרי שניהם ועד 06:30 למחרת — בקפיצות של 5 דקות.", name_required: "לכל משמרת צריך שם." }),
    );
  };
  const reset = () =>
    void act(
      "shifts-reset",
      async () => {
        await port.rota.setShifts(e.id, null);
        await reloadWeek();
      },
      "חזרנו לשעות של אשתקד",
    ).then((ok) => {
      if (ok) {
        setLabels([...DEFAULT_ROTA_SHIFTS.labels]);
        setCuts([fmt(DEFAULT_ROTA_SHIFTS.cuts[0]), fmt(DEFAULT_ROTA_SHIFTS.cuts[1])]);
      }
    });
  return (
    <section aria-label="שעות המשמרות" className={`${CARD} sm:px-4`}>
      <Fold title="שעות המשמרות" hint={summary}>
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">
            {own ? "השעות שנקבעו למחזור הזה." : "השעות של אשתקד."} ביום ראשון המשמרת מתחילה בפתיחת השבוע, וביום חמישי נגמרת בסיום שלו. שיבוץ נשאר במשמרת שלו (בוקר, אחר צהריים או לילה) גם כששעות
            משתנות; שיבוץ על משמרת שהשבוע כבר לא כולל מקבל אזהרה בלוח, ולא נמחק.
          </p>
          {isAdmin ? (
            <form aria-label="עריכת שעות המשמרות" onSubmit={save} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-3">
                {SHIFTS.map((s) => (
                  <Field key={s} id={`${id}-label-${s}`} label={`שם משמרת ${s + 1}`}>
                    <input id={`${id}-label-${s}`} value={labels[s]} onChange={(ev) => setLabels(labels.map((x, j) => (j === s ? ev.target.value : x)) as [string, string, string])} maxLength={20} className={INPUT} />
                  </Field>
                ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id={`${id}-cut-0`} label="מעבר ממשמרת 1 ל-2">
                  <input id={`${id}-cut-0`} dir="ltr" inputMode="numeric" placeholder="14:30" value={cuts[0]} onChange={(ev) => setCuts([ev.target.value, cuts[1]])} className={INPUT} />
                </Field>
                <Field id={`${id}-cut-1`} label="מעבר ממשמרת 2 ל-3">
                  <input id={`${id}-cut-1`} dir="ltr" inputMode="numeric" placeholder="22:30" value={cuts[1]} onChange={(ev) => setCuts([cuts[0], ev.target.value])} className={INPUT} />
                </Field>
              </div>
              <Problem>{problem}</Problem>
              <div className="flex flex-wrap gap-2">
                <Button kind="primary" type="submit" busy={busy === "shifts"}>
                  שמירת השעות
                </Button>
                {own && (
                  <Button busy={busy === "shifts-reset"} onClick={reset}>
                    חזרה לשעות של אשתקד
                  </Button>
                )}
              </div>
            </form>
          ) : (
            <p className="text-sm">את השעות והשמות של המשמרות קובע/ת המדריך/ה של המחזור.</p>
          )}
        </div>
      </Fold>
    </section>
  );
}
