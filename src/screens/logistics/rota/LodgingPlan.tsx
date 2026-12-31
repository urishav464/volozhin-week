// «לינה ← הצעת שיבוץ»: how many men and women each cohort sleeps here with, then a proposal of who sleeps where
// (planLodging) — looked at, and saved only when approved, in ONE insert. The numbers are typed here (a cohort's men and
// women are not kept anywhere): the staff's come from «מכינות», the trainees' from what is placed already. What is
// placed stays; «ניקוי השיבוץ» takes it all off, for a proposal from the start.
import { useId, useMemo, useState } from "react";
import { type RotaLodgingStay, staffKnown } from "../../../data/rota";
import { type Keep, LARGE_MEN, type Plan, type PlanGroup, planLodging } from "../../../domain/lodgingPlan";
import { presenceMarked, presentAt } from "../../../domain/rota";
import type { Day } from "../../../domain/time";
import { cohortsInOrder, nightName } from "../../../exports/rota";
import { Button, CHOICE, CHOICE_OFF, CHOICE_ON, Confirm, Field, Fold, INPUT } from "../../settings/kit";
import { formRefusal, intOrNull, Part, Problem, type RotaCtx } from "./parts";

const COLUMNS = [
  { key: "tm", who: "trainees", gender: "m", label: "בנים" },
  { key: "tf", who: "trainees", gender: "f", label: "בנות" },
  { key: "sm", who: "staff", gender: "m", label: "צוות בנים" },
  { key: "sf", who: "staff", gender: "f", label: "צוות בנות" },
] as const;
type Numbers = Record<(typeof COLUMNS)[number]["key"], string>;
const said = (who: "trainees" | "staff", gender: "m" | "f") => COLUMNS.find((c) => c.who === who && c.gender === gender)!.label;

/** The most of these people placed on one night; none placed: "". */
function placedNow(stays: readonly RotaLodgingStay[], cohort: number, who: string, gender: string): string {
  const by = new Map<Day, number>();
  for (const s of stays) if (s.cohort_id === cohort && s.who === who && s.gender === gender) by.set(s.day, (by.get(s.day) ?? 0) + s.people);
  return by.size === 0 ? "" : String(Math.max(...by.values()));
}

/** «כל הלילות», or the nights by name. */
const nightsWords = (nights: readonly Day[], all: readonly Day[]) => (nights.length === all.length && all.length > 1 ? "כל הלילות" : nights.map(nightName).join(", "));

export function PlanPart({ ctx, days }: { ctx: RotaCtx; days: Day[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Part title="הצעת שיבוץ" data-lodging-plan="">
      <p className="text-sm text-ink-soft">כותבים כמה בנים וכמה בנות יש בכל מכינה, והאתר מציע מי ישנים איפה. שום דבר לא נשמר עד שמאשרים.</p>
      {open ? <PlanForm ctx={ctx} days={days} close={() => setOpen(false)} /> : <Button kind="primary" onClick={() => setOpen(true)}>הצעת שיבוץ</Button>}
    </Part>
  );
}

function PlanForm({ ctx, days, close }: { ctx: RotaCtx; days: Day[]; close: () => void }) {
  const { port, week, data, busy, act } = ctx;
  const id = useId();
  const stays = useMemo(() => data.lodgingStays ?? [], [data.lodgingStays]);
  const lodgings = useMemo(() => (data.lodgings ?? []).filter((l) => l.kind !== "place"), [data.lodgings]);
  const [nights, setNights] = useState<Day[]>(days);
  const chosen = days.filter((d) => nights.includes(d));
  /** A cohort's nights here of the chosen ones; one not marked at all: every one of them (said beside it). */
  const nightsOf = (cohort: number) => (presenceMarked(data, cohort) ? chosen.filter((d) => presentAt(data, cohort, d, 2)) : chosen);
  const [numbers, setNumbers] = useState<Record<number, Numbers>>(() =>
    Object.fromEntries(
      data.cohorts.map((c) => {
        const staff = staffKnown(c);
        const known = { tm: null, tf: null, sm: staff.staff_lodge_m, sf: staff.staff_lodge_f };
        return [c.id, Object.fromEntries(COLUMNS.map((x) => [x.key, known[x.key] == null ? placedNow(stays, c.id, x.who, x.gender) : String(known[x.key])])) as Numbers];
      }),
    ),
  );
  const [large, setLarge] = useState(String(LARGE_MEN));
  const [keep, setKeep] = useState<Record<number, string>>({});
  const [shown, setShown] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const cohorts = cohortsInOrder(data).filter((c) => nightsOf(c.id).length > 0);
  const of = (cohort: number): Numbers => numbers[cohort] ?? { tm: "", tf: "", sm: "", sf: "" };
  const count = (v: string) => intOrNull(v);
  const wrong = (v: string) => v.trim() !== "" && !/^\d{1,3}$/.test(v.trim());
  const bad = cohorts.some((c) => COLUMNS.some((x) => wrong(of(c.id)[x.key]))) || wrong(large);
  const groups: PlanGroup[] = cohorts.flatMap((c) =>
    COLUMNS.flatMap((x) => {
      const people = count(of(c.id)[x.key]);
      return people ? [{ cohort_id: c.id, who: x.who, gender: x.gender, people, days: nightsOf(c.id) }] : [];
    }),
  );
  const plan = shown && !bad && groups.length > 0
    ? planLodging({
        lodgings, stays, groups, largeMen: count(large),
        keep: new Map(Object.entries(keep).filter(([, v]) => v !== "").map(([l, v]): [number, Keep] => [Number(l), v === "staff" || v === "off" ? v : Number(v)])),
      })
    : null;
  const there = stays.filter((s) => chosen.includes(s.day));
  const show = () => {
    setProblem(bad ? "במספרים כותבים רק מספר שלם, או משאירים ריק." : chosen.length === 0 ? "קודם בוחרים לפחות לילה אחד." : groups.length === 0 ? "קודם כותבים כמה בנים או בנות יש, לפחות במכינה אחת." : null);
    setShown(true);
  };
  const save = () => {
    setProblem(null);
    void act("lodging-plan", () => port.rota.addStays(week.edition.id, plan!.rows), "השיבוץ נשמר", formRefusal(setProblem)).then((ok) => ok && close());
  };
  return (
    <div className="space-y-4">
      <fieldset>
        <legend className="mb-1 text-sm font-bold text-ink">לאילו לילות</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => (
            <label key={d} className={`${CHOICE} ${nights.includes(d) ? CHOICE_ON : CHOICE_OFF}`}>
              <input type="checkbox" checked={nights.includes(d)} onChange={(ev) => setNights((all) => (ev.target.checked ? [...all, d] : all.filter((x) => x !== d)))} className="accent-navy" />
              {nightName(d)}
            </label>
          ))}
        </div>
      </fieldset>
      {cohorts.length === 0 ? <p className="text-sm text-ink-soft">אין מכינות שמסומנות בקמפוס בלילות האלה.</p> : (
        <ul aria-label="כמה ישנים מכל מכינה" className="divide-y divide-line">
          {cohorts.map((c) => {
            const n = of(c.id);
            const sum = (count(n.tm) ?? 0) + (count(n.tf) ?? 0);
            const both = count(n.tm) != null && count(n.tf) != null;
            return (
              <li key={c.id} data-plan-cohort={c.letter} className="space-y-1 py-3">
                <p className="text-sm">
                  <span className="font-bold text-navy">{c.name}</span>{" "}
                  <span className="text-ink-soft">
                    {presenceMarked(data, c.id) ? nightsWords(nightsOf(c.id), days) : "עוד לא סומן מתי בקמפוס, ולכן: כל הלילות שנבחרו"}
                    {c.trainees != null && ` · רשומים ${c.trainees} חניכים`}
                  </span>
                </p>
                <div className="grid max-w-lg grid-cols-2 gap-3 sm:grid-cols-4">
                  {COLUMNS.map((x) => (
                    <div key={x.key}>
                      <Field id={`${id}-${c.id}-${x.key}`} label={x.label}>
                        <input
                          id={`${id}-${c.id}-${x.key}`} inputMode="numeric" value={n[x.key]} placeholder="TBD" aria-invalid={wrong(n[x.key])}
                          onChange={(ev) => setNumbers((all) => ({ ...all, [c.id]: { ...of(c.id), [x.key]: ev.target.value } }))} className={INPUT}
                        />
                      </Field>
                    </div>
                  ))}
                </div>
                {both && c.trainees != null && sum !== c.trainees && <p className="text-sm text-ink">יחד {sum}, וב«מכינות» רשומים {c.trainees}.</p>}
              </li>
            );
          })}
        </ul>
      )}
      <Fold title="העדפות" hint="לא חובה" size="sm">
        <div className="space-y-4">
          <div className="max-w-sm">
            <Field id={`${id}-large`} label="קבוצת בנים מכמה ומעלה ישנה קודם ביורט (הצעה)" hint="ריק: תמיד קודם קרוואנים.">
              <input id={`${id}-large`} inputMode="numeric" value={large} onChange={(ev) => setLarge(ev.target.value)} className={INPUT} />
            </Field>
          </div>
          <div>
            <p className="mb-2 text-sm text-ink-soft">אפשר לשמור מבנה למכינה אחת או לצוות. אז אף אחד אחר לא יוצע בו.</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {lodgings.map((l) => (
                <Field key={l.id} id={`${id}-keep-${l.id}`} label={l.name}>
                  <select id={`${id}-keep-${l.id}`} value={keep[l.id] ?? ""} onChange={(ev) => setKeep((k) => ({ ...k, [l.id]: ev.target.value }))} className={INPUT}>
                    <option value="">פתוח לכולם</option>
                    {cohorts.map((c) => (
                      <option key={c.id} value={c.id}>רק {c.name}</option>
                    ))}
                    {l.kind === "caravan" && <option value="staff">רק צוות</option>}
                    <option value="off">לא להציע בו</option>
                  </select>
                </Field>
              ))}
            </div>
          </div>
        </div>
      </Fold>
      <Problem>{problem}</Problem>
      {plan && chosen.length > 0 && <Proposal ctx={ctx} plan={plan} days={chosen} />}
      <div className="flex flex-wrap gap-2">
        {plan && plan.rows.length > 0 && chosen.length > 0 ? (
          <Button kind="primary" busy={busy === "lodging-plan"} onClick={save}>אישור ושמירת השיבוץ</Button>
        ) : (
          <Button kind="primary" onClick={show}>הצגת ההצעה</Button>
        )}
        <Button onClick={close}>סגירה בלי לשמור</Button>
        {there.length > 0 && !clearing && <Button kind="danger" onClick={() => setClearing(true)}>ניקוי השיבוץ הקיים</Button>}
      </div>
      {clearing && (
        <Confirm
          text={`למחוק את כל מי שכבר משובצים ב${nightsWords(chosen, days)}? המבנים עצמם נשארים.`}
          confirm="מחיקה"
          busy={busy === "lodging-clear"}
          onConfirm={() => void act("lodging-clear", () => port.rota.deleteStays(there.map((s) => s.id)), "השיבוץ נוקה").then(() => setClearing(false))}
          onCancel={() => setClearing(false)}
        />
      )}
    </div>
  );
}

/** The proposal, building by building, and who is left with no bed. */
function Proposal({ ctx, plan, days }: { ctx: RotaCtx; plan: Plan; days: Day[] }) {
  const { data } = ctx;
  const name = (id: number) => data.cohorts.find((c) => c.id === id)?.name ?? "?";
  /** The same people on several nights: one line. */
  const lines = <T extends { cohort_id: number; who: "trainees" | "staff"; gender: "m" | "f"; people: number; day: Day }>(rows: readonly T[]) => {
    const by = new Map<string, { text: string; nights: Day[] }>();
    for (const r of rows) {
      const text = `${name(r.cohort_id)} · ${said(r.who, r.gender)} · ${r.people}`;
      const had = by.get(text);
      if (had) had.nights.push(r.day);
      else by.set(text, { text, nights: [r.day] });
    }
    return [...by.values()].map((x) => ({ ...x, nights: x.nights.sort((a, b) => a - b) }));
  };
  const buildings = (data.lodgings ?? []).filter((l) => plan.rows.some((r) => r.lodging_id === l.id));
  const tbd = (data.lodgings ?? []).filter((l) => l.kind !== "place" && l.beds == null);
  return (
    <section aria-label="ההצעה" className="space-y-3 rounded-lg bg-sage-soft p-3">
      <h4 className="font-bold text-navy">ההצעה (עוד לא נשמרה)</h4>
      {plan.missing.length > 0 && (
        <div role="alert" data-plan-missing className="text-sm text-bad">
          <p className="font-bold">אין מספיק מיטות מתאימות ל:</p>
          <ul>{lines(plan.missing).map((l) => <li key={l.text}>{l.text} ({nightsWords(l.nights, days)})</li>)}</ul>
        </div>
      )}
      {buildings.length === 0 ? <p className="text-sm text-ink">{plan.missing.length > 0 ? "אין מה להציע." : "לכולם כבר יש מיטה. אין מה להוסיף."}</p> : (
        <ul aria-label="המבנים בהצעה" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {buildings.map((l) => (
            <li key={l.id} data-plan-building={l.name} className="rounded-lg border border-line bg-card p-3 text-sm">
              <p className="font-bold text-navy">{l.name} <span className="font-normal text-ink-soft">({l.beds} מיטות)</span></p>
              {lines(plan.rows.filter((r) => r.lodging_id === l.id)).map((x) => (
                <p key={x.text}>{x.text} <span className="text-ink-soft">({nightsWords(x.nights, days)})</span></p>
              ))}
            </li>
          ))}
        </ul>
      )}
      {tbd.length > 0 && <p className="text-sm text-ink-soft">לא הוצעו, כי המיטות שלהם TBD: {tbd.map((l) => l.name).join(", ")}.</p>}
    </section>
  );
}
