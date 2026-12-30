// «מכינות ותורנויות ← לינה» (schema v31) — which cohort sleeps in which caravan or yurt, night by night: counts, never a
// name (the names are a later step). Two parts:
//   «מי ישנים איפה»  a night picker (the nights people sleep here), how many of each cohort still have no bed, a simple
//                     map (a computer's width; a phone has the list alone) and every building: taken, free (TBD where its
//                     beds are), who sleeps in it — opened: a cohort added for one night or several in ONE insert (all or
//                     nothing), a number fixed, a line removed.
//   «המבנים»          a building added, changed, deleted, or a list pasted (parseLodgings).
// The rules are the database's (the owner's: men and women apart, trainees and staff apart, no staff in a yurt, never more
// than the beds), said beside the form. Who writes is the rota's (app.may_write_rota); everyone else here reads.
import { type FormEvent, useId, useMemo, useRef, useState } from "react";
import {
  cleanLodging, cleanPeople, type LodgingKind, type NewLodging, parseLodgings, ROTA_LIMITS, type RotaLodging, type RotaLodgingStay, type StayWho,
} from "../../../data/rota";
import { type BuildingNight, type CohortNight, lodgingAt, lodgingDays, type ToPlace } from "../../../domain/lodging";
import { presentAt } from "../../../domain/rota";
import type { Day } from "../../../domain/time";
import { cohortsInOrder, nightName } from "../../../exports/rota";
import { Badge, Button, CHOICE, CHOICE_OFF, CHOICE_ON, Confirm, Field, Fold, INPUT, useFocusBack } from "../../settings/kit";
import { CARD, formRefusal, intOrNull, LineActions, Part, Problem, refusalOf, type RotaCtx } from "./parts";

const WHOSE = { m: "בנים", f: "בנות" } as const;
const WHO: Record<StayWho, string> = { trainees: "חניכים", staff: "צוות" };
const KIND: Record<LodgingKind, string> = { caravan: "קרוואן", yurt: "יורטה" };
/** A building's name takes no phone or e-mail; the map's cell takes both numbers. */
const WORDS = {
  rota_contact_in_text: "יש כאן טלפון או מייל. בשם של מבנה לא כותבים אותם.",
  bad_value: `השם עד ${ROTA_LIMITS.lodgingName} תווים, המיטות מ-1 עד ${ROTA_LIMITS.beds}, ובמפה בוחרים גם טור וגם שורה (או אף אחד מהם).`,
};

const whose = (g: "m" | "f" | null) => (g ? WHOSE[g] : "בנים או בנות");
const bedsWord = (n: number | null) => (n == null ? "מיטות: TBD" : n === 1 ? "מיטה אחת" : `${n} מיטות`);
const freeWord = (b: BuildingNight) => (b.free == null ? `תפוס ${b.taken} · פנוי TBD` : b.free === 0 ? "מלא" : `תפוס ${b.taken} · פנוי ${b.free}`);
/** A line of a building's night: «א׳ · חניכים · בנים · 6». */
const stayWho = (s: Pick<RotaLodgingStay, "who" | "gender">) => `${WHO[s.who]} · ${WHOSE[s.gender]}`;

export function LodgingPage({ ctx }: { ctx: RotaCtx }) {
  const days = useMemo(() => lodgingDays(ctx.week.edition), [ctx.week.edition]);
  const [picked, setPicked] = useState<Day | null>(null);
  const day = picked != null && days.includes(picked) ? picked : days[0];
  return (
    <div className="space-y-4">
      {day === undefined ? <p className={`${CARD} text-sm text-ink-soft`}>אין לילות לינה בשבוע הזה.</p> : <Night ctx={ctx} days={days} day={day} pick={setPicked} />}
      <Buildings ctx={ctx} />
    </div>
  );
}

// ------------------------------------------------------------------ מי ישנים איפה

function Night({ ctx, days, day, pick }: { ctx: RotaCtx; days: Day[]; day: Day; pick: (d: Day) => void }) {
  const { data } = ctx;
  const name = useId();
  const at = useMemo(() => lodgingAt(data, day), [data, day]);
  const [open, setOpen] = useState<number | null>(null);
  const cards = useRef(new Map<number, HTMLButtonElement>());
  const known = at.buildings.filter((b) => b.free != null);
  const tbd = at.buildings.length - known.length;
  const show = (id: number) => {
    setOpen(id);
    cards.current.get(id)?.focus();
  };
  return (
    <Part title="מי ישנים איפה" data-lodging-night={String(day)}>
      <fieldset>
        <legend className="sr-only">לילה</legend>
        <div className="flex flex-wrap gap-2">
          {days.map((d) => (
            <label key={d} className={`${CHOICE} ${d === day ? CHOICE_ON : CHOICE_OFF}`}>
              <input type="radio" name={name} checked={d === day} onChange={() => pick(d)} className="accent-navy" />
              {nightName(d)}
            </label>
          ))}
        </div>
      </fieldset>
      {at.buildings.length === 0 ? (
        <p className="text-sm text-ink-soft">עוד אין מבנים. מוסיפים אותם למטה, אחד אחד או בהדבקת רשימה.</p>
      ) : (
        <>
          <p data-lodging-sum className="text-sm text-ink">
            תפוסות {at.buildings.reduce((n, b) => n + b.taken, 0)} מיטות · פנויות {known.reduce((n, b) => n + b.free!, 0)}
            {tbd > 0 && ` (בלי ${tbd === 1 ? "מבנה אחד שהמיטות שלו" : `${tbd} מבנים שהמיטות שלהם`} TBD)`}
          </p>
          <ToPlaceList cohorts={at.cohorts} />
          <LodgingMap buildings={at.buildings} open={open} show={show} />
          <ul aria-label={`המבנים ב${nightName(day)}`} className="grid items-start gap-2 md:grid-cols-2 xl:grid-cols-3">
            {at.buildings.map((b) => (
              <Building
                key={`${b.lodging.id}-${day}`}
                ctx={ctx}
                b={b}
                day={day}
                days={days}
                cohorts={at.cohorts}
                open={open === b.lodging.id}
                toggle={() => setOpen(open === b.lodging.id ? null : b.lodging.id)}
                headRef={(el) => {
                  if (el) cards.current.set(b.lodging.id, el);
                  else cards.current.delete(b.lodging.id);
                }}
              />
            ))}
          </ul>
        </>
      )}
    </Part>
  );
}

/** «חניכים: 12 מתוך 45 עוד בלי מיטה» — or that all have one, that more were placed than there are, or TBD. */
export function leftWords(label: string, t: ToPlace): { text: string; tone: "ok" | "todo" | "bad" } | null {
  if (t.need === 0 && t.placed === 0) return null;
  if (t.left == null) return { text: `${label}: שובצו ${t.placed}, הסך הכול TBD`, tone: "todo" };
  if (t.left < 0) return { text: `${label}: שובצו ${t.placed}, ויש רק ${t.need}`, tone: "bad" };
  if (t.left === 0) return { text: `${label}: לכולם יש מיטה (${t.need})`, tone: "ok" };
  return { text: `${label}: ${t.left} מתוך ${t.need} עוד בלי מיטה`, tone: "todo" };
}

function ToPlaceList({ cohorts }: { cohorts: CohortNight[] }) {
  if (cohorts.length === 0) return <p className="text-sm text-ink-soft">אף מכינה לא מסומנת בקמפוס בלילה הזה.</p>;
  return (
    <ul data-lodging-left aria-label="מי עוד בלי מיטה" className="grid gap-x-6 gap-y-1 rounded-lg bg-sage-soft p-3 text-sm sm:grid-cols-2">
      {cohorts.map((c) => {
        const lines = [leftWords("חניכים", c.trainees), leftWords("צוות בנים", c.men), leftWords("צוות בנות", c.women)].filter((x) => x != null);
        return (
          <li key={c.cohort.id} data-left={c.cohort.letter}>
            <span className="font-bold text-navy">{c.cohort.name}</span>
            {c.presence !== "here" && <span className="text-ink-soft"> ({c.presence === "away" ? "לא מסומנת בקמפוס בלילה הזה" : "עוד לא סומן מתי בקמפוס"})</span>}
            {lines.map((l) => (
              <span key={l.text} className={`block ${l.tone === "bad" ? "font-bold text-bad" : l.tone === "ok" ? "text-ink-soft" : "text-ink"}`}>
                {l.text}
              </span>
            ))}
          </li>
        );
      })}
    </ul>
  );
}

/** The simple map: a cell per building placed on it, the grid's left the map's left; a cell leads to the building's card. */
function LodgingMap({ buildings, open, show }: { buildings: BuildingNight[]; open: number | null; show: (id: number) => void }) {
  const cells = new Map<string, BuildingNight[]>();
  for (const b of buildings) {
    if (b.lodging.map_col == null) continue;
    const k = `${b.lodging.map_col}-${b.lodging.map_row}`;
    cells.set(k, [...(cells.get(k) ?? []), b]);
  }
  if (cells.size === 0) return null;
  return (
    <div data-lodging-map role="group" aria-label="מפה סכמטית" className="hidden rounded-lg border border-line bg-paper-light p-2 md:block">
      <div dir="ltr" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${ROTA_LIMITS.mapCols}, minmax(0, 1fr))` }}>
        {[...cells.values()].map((here) => (
          <div key={here[0].lodging.id} className="space-y-1" style={{ gridColumn: here[0].lodging.map_col!, gridRow: here[0].lodging.map_row! }}>
            {here.map((b) => (
              <button
                key={b.lodging.id}
                type="button"
                dir="rtl"
                aria-pressed={open === b.lodging.id}
                onClick={() => show(b.lodging.id)}
                className={`block min-h-14 w-full rounded-md border px-1 py-1 text-center text-xs text-ink hover:border-navy ${b.free === 0 ? "bg-sand-soft" : "bg-card"} ${open === b.lodging.id ? "border-navy ring-1 ring-navy" : "border-line"}`}
              >
                <span className="block font-bold break-words text-navy">{b.lodging.name}</span>
                <span className="block">{whose(b.lodging.gender)}</span>
                <span className="block">{b.free === 0 ? "מלא" : `פנוי ${b.free ?? "TBD"}`}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Building({ ctx, b, day, days, cohorts, open, toggle, headRef }: {
  ctx: RotaCtx;
  b: BuildingNight;
  day: Day;
  days: Day[];
  cohorts: CohortNight[];
  open: boolean;
  toggle: () => void;
  headRef: (el: HTMLButtonElement | null) => void;
}) {
  const { data, mayWrite } = ctx;
  const l = b.lodging;
  const letter = (id: number) => data.cohorts.find((c) => c.id === id)?.name ?? "?";
  return (
    <li data-lodging={l.name} className={`min-w-0 rounded-lg border bg-card ${open ? "border-navy md:col-span-2 xl:col-span-3" : "border-line"}`}>
      <button ref={headRef} type="button" aria-expanded={open} onClick={toggle} className="flex min-h-11 w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-lg p-3 text-start hover:bg-accent-soft">
        <span className="font-bold text-navy">{l.name}</span>
        <Badge>{whose(l.gender)}</Badge>
        <span className="ms-auto text-sm text-ink">{freeWord(b)}</span>
        {!open && b.stays.length > 0 && (
          <span className="basis-full text-sm text-ink-soft">{b.stays.map((s) => `${letter(s.cohort_id)} · ${stayWho(s)}: ${s.people}`).join(" | ")}</span>
        )}
      </button>
      {open && (
        <div className="space-y-3 border-t border-line p-3">
          <p className="text-sm text-ink-soft">
            {KIND[l.kind]} · {bedsWord(l.beds)}
          </p>
          {b.stays.length === 0 ? <p className="text-sm text-ink-soft">אף אחד עוד לא ישן כאן ב{nightName(day)}.</p> : (
            <ul className="divide-y divide-line">
              {b.stays.map((s) => (
                <Stay key={s.id} ctx={ctx} s={s} who={`${letter(s.cohort_id)} · ${stayWho(s)}`} />
              ))}
            </ul>
          )}
          {mayWrite && <AddStay ctx={ctx} b={b} day={day} days={days} cohorts={cohorts} />}
        </div>
      )}
    </li>
  );
}

function Stay({ ctx, s, who }: { ctx: RotaCtx; s: RotaLodgingStay; who: string }) {
  const { port, busy, act, mayWrite } = ctx;
  const id = useId();
  const [people, setPeople] = useState(String(s.people));
  const [problem, setProblem] = useState<string | null>(null);
  if (!mayWrite) return <li className="py-2 text-sm">{who}: {s.people}</li>;
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    void act(`stay-${s.id}`, () => port.rota.setStayPeople(s.id, intOrNull(people) ?? Number.NaN), "המספר נשמר", formRefusal(setProblem, { bad_value: "כמה אנשים: מספר שלם מ-1." }));
  };
  return (
    <li className="space-y-1 py-2">
      <form onSubmit={save} aria-label={`שינוי: ${who}`} className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="min-w-0 grow text-sm">
          {who}
        </label>
        <input id={id} inputMode="numeric" value={people} onChange={(ev) => setPeople(ev.target.value)} className={`${INPUT} !w-20`} />
        <Button type="submit" keepFocus busy={busy === `stay-${s.id}`} disabled={people.trim() === String(s.people)}>
          שמירה
        </Button>
        <Button kind="danger" busy={busy === `stay-del-${s.id}`} onClick={() => void act(`stay-del-${s.id}`, () => port.rota.deleteStay(s.id), "הוסר מהמבנה")} aria-label={`הסרה: ${who}`}>
          הסרה
        </Button>
      </form>
      <Problem>{problem}</Problem>
    </li>
  );
}

/** «שיבוץ מכינה»: a cohort, trainees or staff, men or women (the building's own when it is one's), how many, which nights. */
function AddStay({ ctx, b, day, days, cohorts }: { ctx: RotaCtx; b: BuildingNight; day: Day; days: Day[]; cohorts: CohortNight[] }) {
  const { port, week, data, busy, act } = ctx;
  const l = b.lodging;
  const id = useId();
  const [cohortId, setCohortId] = useState("");
  const [who, setWho] = useState<StayWho>("trainees");
  const [picked, setGender] = useState<"m" | "f" | null>(b.stays[0]?.gender ?? null);
  const [people, setPeople] = useState("");
  const [nights, setNights] = useState<Day[]>([day]);
  const [problem, setProblem] = useState<string | null>(null);
  const gender = l.gender ?? picked;
  const c = cohortId === "" ? null : Number(cohortId);
  const k = `stay-add-${l.id}`;
  const now = cohorts.find((x) => x.cohort.id === c);
  const left = now && (who === "trainees" ? now.trainees : gender === "m" ? now.men : gender === "f" ? now.women : null)?.left;
  const already = (d: Day) => (data.lodgingStays ?? []).some((s) => s.lodging_id === l.id && s.cohort_id === c && s.who === who && s.day === d);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const n = intOrNull(people);
    if (c == null) return setProblem("קודם בוחרים מכינה.");
    if (!gender) return setProblem("קודם בוחרים: בנים או בנות.");
    if (n == null || refusalOf(() => cleanPeople(n))) return setProblem("כמה אנשים: מספר שלם מ-1.");
    if (nights.length === 0) return setProblem("קודם בוחרים לפחות לילה אחד.");
    const twice = days.filter((d) => nights.includes(d) && already(d));
    if (twice.length > 0) return setProblem(`המכינה כבר רשומה כאן ב${twice.map(nightName).join(", ")}. שם משנים את המספר שלה.`);
    void act(
      k,
      () => port.rota.addStays(week.edition.id, days.filter((d) => nights.includes(d)).map((d) => ({ lodging_id: l.id, day: d, cohort_id: c, who, gender, people: n }))),
      nights.length === 1 ? "המכינה שובצה ללילה אחד" : `המכינה שובצה ל-${nights.length} לילות`,
      formRefusal(setProblem),
    ).then((ok) => {
      if (!ok) return;
      setPeople("");
      setCohortId("");
    });
  };
  const radio = <T extends string>(legend: string, name: string, options: readonly (readonly [T, string])[], value: T | null, set: (v: T) => void) => (
    <fieldset>
      <legend className="mb-1 text-sm font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, label]) => (
          <label key={v} className={`${CHOICE} ${value === v ? CHOICE_ON : CHOICE_OFF}`}>
            <input type="radio" name={`${id}-${name}`} checked={value === v} onChange={() => set(v)} className="accent-navy" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
  if (data.cohorts.length === 0) return <p className="text-sm text-ink-soft">קודם מוסיפים מכינה, בדף «מכינות».</p>;
  return (
    <form onSubmit={save} aria-label={`שיבוץ מכינה: ${l.name}`} className="space-y-3 rounded-lg bg-paper-light p-3">
      <h4 className="font-bold text-navy">שיבוץ מכינה</h4>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-40 grow">
          <Field id={`${id}-cohort`} label="מכינה">
            <select id={`${id}-cohort`} value={cohortId} onChange={(ev) => setCohortId(ev.target.value)} className={INPUT}>
              <option value="">בחירה…</option>
              {cohortsInOrder(data).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                  {presentAt(data, x.id, day, 2) ? "" : " (לא מסומנת בלילה הזה)"}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="w-32">
          <Field id={`${id}-people`} label="כמה אנשים">
            <input id={`${id}-people`} inputMode="numeric" value={people} onChange={(ev) => setPeople(ev.target.value)} className={INPUT} />
          </Field>
        </div>
        {l.kind === "caravan" && radio("מי", "who", [["trainees", WHO.trainees], ["staff", WHO.staff]], who, setWho)}
        {l.gender == null && radio("בנים או בנות", "gender", [["m", WHOSE.m], ["f", WHOSE.f]], picked, setGender)}
      </div>
      {left != null && (
        <p className="text-sm text-ink-soft">
          ב{nightName(day)}: עוד בלי מיטה {Math.max(0, left)} · פנוי כאן {b.free ?? "TBD"}
        </p>
      )}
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
      <Problem>{problem}</Problem>
      <Button type="submit" kind="primary" busy={busy === k}>
        שיבוץ
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ המבנים

function Buildings({ ctx }: { ctx: RotaCtx }) {
  const { port, data, busy, act, mayWrite } = ctx;
  const focus = useFocusBack();
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const all = data.lodgings ?? [];
  if (!mayWrite) return null;
  return (
    <Part title="המבנים" aside={all.length === 0 ? undefined : all.length === 1 ? "מבנה אחד" : `${all.length} מבנים`} data-lodging-buildings="">
      {all.length > 0 && (
        <Fold title="רשימת המבנים" hint="עריכה ומחיקה" size="sm">
          <ul className="divide-y divide-line">
            {all.map((l) => {
              const used = (data.lodgingStays ?? []).some((s) => s.lodging_id === l.id);
              const done = () => {
                setEditing(null);
                focus.back(`edit-${l.id}`);
              };
              return (
                <li key={l.id} className="py-2">
                  {editing === l.id ? <LodgingForm ctx={ctx} lodging={l} done={done} /> : (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 text-sm">
                        <span className="font-bold text-navy">{l.name}</span> · {KIND[l.kind]} · {whose(l.gender)} · {bedsWord(l.beds)}
                      </span>
                      <LineActions
                        name={l.name}
                        deleting={deleting === l.id}
                        onEdit={() => setEditing(l.id)}
                        onDelete={() => setDeleting(l.id)}
                        focus={focus}
                        focusKey={`del-${l.id}`}
                        editKey={`edit-${l.id}`}
                        confirm={
                          <Confirm
                            text={`למחוק את «${l.name}»?${used ? " יימחק גם מי שמשובצים בו, בכל הלילות." : ""}`}
                            confirm="מחיקה"
                            busy={busy === `lodging-del-${l.id}`}
                            onConfirm={() => void act(`lodging-del-${l.id}`, () => port.rota.deleteLodging(l.id), "המבנה נמחק").then(() => setDeleting(null))}
                            onCancel={() => {
                              setDeleting(null);
                              focus.back(`del-${l.id}`);
                            }}
                          />
                        }
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Fold>
      )}
      <Fold title="מבנה חדש" size="sm">
        <LodgingForm ctx={ctx} />
      </Fold>
      <Paste ctx={ctx} defaultOpen={all.length === 0} />
    </Part>
  );
}

function LodgingForm({ ctx, lodging: l, done }: { ctx: RotaCtx; lodging?: RotaLodging; done?: () => void }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const str = (n: number | null | undefined) => (n == null ? "" : String(n));
  const start = { name: l?.name ?? "", kind: l?.kind ?? ("caravan" as LodgingKind), gender: l?.gender ?? "", beds: str(l?.beds), col: str(l?.map_col), row: str(l?.map_row) };
  const [f, setF] = useState(start);
  const [problem, setProblem] = useState<string | null>(null);
  const set = (patch: Partial<typeof start>) => setF((x) => ({ ...x, ...patch }));
  const k = l ? `lodging-${l.id}` : "lodging-new";
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const row: NewLodging = { name: f.name, kind: f.kind, gender: f.gender === "" ? null : (f.gender as "m" | "f"), beds: intOrNull(f.beds), map_col: intOrNull(f.col), map_row: intOrNull(f.row) };
    const refused = formRefusal(setProblem, WORDS);
    if (refused(refusalOf(() => cleanLodging(row)))) return;
    void act(k, () => (l ? port.rota.updateLodging(l.id, row) : port.rota.addLodgings(week.edition.id, [row])), l ? "המבנה נשמר" : "המבנה נוסף", refused).then((ok) => {
      if (!ok) return;
      if (l) done?.();
      else setF(start);
    });
  };
  const cells = (n: number) => Array.from({ length: n }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>);
  return (
    <form onSubmit={save} aria-label={l ? `עריכה: ${l.name}` : "מבנה חדש"} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field id={`${id}-name`} label="שם">
          <input id={`${id}-name`} value={f.name} onChange={(ev) => set({ name: ev.target.value })} autoFocus={!!l} className={INPUT} />
        </Field>
        <Field id={`${id}-kind`} label="סוג">
          <select id={`${id}-kind`} value={f.kind} onChange={(ev) => set({ kind: ev.target.value as LodgingKind })} className={INPUT}>
            <option value="caravan">{KIND.caravan}</option>
            <option value="yurt">{KIND.yurt}</option>
          </select>
        </Field>
        <Field id={`${id}-gender`} label="של מי">
          <select id={`${id}-gender`} value={f.gender} onChange={(ev) => set({ gender: ev.target.value })} className={INPUT}>
            <option value="">{whose(null)}</option>
            <option value="m">{WHOSE.m}</option>
            <option value="f">{WHOSE.f}</option>
          </select>
        </Field>
        <Field id={`${id}-beds`} label="מיטות (ריק: לא ידוע)">
          <input id={`${id}-beds`} inputMode="numeric" value={f.beds} onChange={(ev) => set({ beds: ev.target.value })} className={INPUT} />
        </Field>
        <Field id={`${id}-col`} label="טור במפה (1 משמאל)">
          <select id={`${id}-col`} value={f.col} onChange={(ev) => set({ col: ev.target.value })} className={INPUT}>
            <option value="">לא במפה</option>
            {cells(ROTA_LIMITS.mapCols)}
          </select>
        </Field>
        <Field id={`${id}-row`} label="שורה במפה (1 למעלה)">
          <select id={`${id}-row`} value={f.row} onChange={(ev) => set({ row: ev.target.value })} className={INPUT}>
            <option value="">לא במפה</option>
            {cells(ROTA_LIMITS.mapRows)}
          </select>
        </Field>
      </div>
      <Problem>{problem}</Problem>
      <div className="flex gap-2">
        <Button type="submit" kind="primary" busy={busy === k}>
          {l ? "שמירה" : "הוספה"}
        </Button>
        {l && <Button onClick={done}>ביטול</Button>}
      </div>
    </form>
  );
}

function Paste({ ctx, defaultOpen }: { ctx: RotaCtx; defaultOpen: boolean }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const save = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    let rows: NewLodging[] = [];
    const refused = formRefusal(setProblem, {
      ...WORDS, name_required: "באחת השורות חסר שם.", bad_value: "יש שורה שלא הובנה. הסדר: שם, בנים או בנות (או ריק), מיטות, טור, שורה.",
      rota_lodging_exists: "אחד השמות ברשימה כבר קיים, או מופיע בה פעמיים. לא נוסף כלום.",
    });
    if (refused(refusalOf(() => (rows = parseLodgings(text))))) return;
    if (rows.length === 0) return setProblem("הרשימה ריקה.");
    void act("lodging-paste", () => port.rota.addLodgings(week.edition.id, rows), rows.length === 1 ? "נוסף מבנה אחד" : `נוספו ${rows.length} מבנים`, refused).then((ok) => ok && setText(""));
  };
  return (
    <Fold title="הדבקת רשימה" size="sm" defaultOpen={defaultOpen}>
      <form onSubmit={save} aria-label="הדבקת רשימת מבנים" className="space-y-2">
        <label htmlFor={`${id}-text`} className="block text-sm text-ink-soft">
          שורה לכל מבנה: שם, בנים או בנות (ריק: שניהם אפשריים), מיטות (ריק: לא ידוע), טור ושורה במפה (אפשר בלי). למשל «קרוואן לדוגמה, בנים, 8, 2, 3». שם עם המילה «יורטה» נרשם כיורטה.
        </label>
        <textarea id={`${id}-text`} rows={6} value={text} onChange={(ev) => setText(ev.target.value)} className={`${INPUT} py-2`} />
        <Problem>{problem}</Problem>
        <Button type="submit" kind="primary" busy={busy === "lodging-paste"}>
          הוספה
        </Button>
      </form>
    </Fold>
  );
}
