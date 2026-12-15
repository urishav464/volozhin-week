// «מכינות ותורנויות ← מכינות» (/logistics/rota/cohorts; the logistics areas split «קבוצות ומכינות» into three pages,
// its parts moved as they were): the cohorts on campus (a letter that starts its groups' codes, a name, v20's trainees
// and three diet numbers — «מהם גם וגם» how many are both, checked here in the guard's words —, the staff contact's name
// and, for those who may see it, its phone — read when the form opens and kept in the form alone —, the duties it helps
// in — a new cohort every duty; none left while it has groups deletes them behind a Confirm —, and v19's «הצוות שלה
// יכול להסיע»), the meals they make («כמויות אוכל»: a day × meal, the cohorts on campus then — mealsTable), and when
// each is on campus (cohort × day × shift; no mark = not marked, never assumed — «כל השבוע», «כל היום»). A phone is
// personal data: no column, no line and no field for it but those. v23: «צוות המכינה» in the form — how many staff
// come, their three diet numbers, the men and the women who need lodging (checked in the guard's words: checkStaffCounts)
// —, on the cohort's line; the meals count them beside the trainees and Ein Prat's staff on shift («הצעה»), and «לינה»
// is a night × cohort table (lodgingTable).
import { type FormEvent, useEffect, useId, useState } from "react";
import { Link } from "react-router";
import { cleanCohortFields, cleanCohortName, cleanHeadPhone, cleanLetter, isCohortContact, type PresenceScope, type RotaCohort, type RotaDuty, STAFF_NUMBERS, type StaffNumber } from "../../../data/rota";
import { canDrive, cohortDutyIds, cohortHelps, ROTA_DAYS, rotaShiftActive, rotaShiftsOf, SHIFTS } from "../../../domain/rota";
import { DAY_NAMES } from "../../../domain/time";
import { errorMessage } from "../../../errors";
import { cohortsInOrder, dutiesInOrder, lodgingTable, mealsTable } from "../../../exports/rota";
import { LODGING_HINT, MEALS_HINT } from "../../outputs/rota/FoodSheet";
import { TableView } from "../../outputs/rota/TableView";
import { Badge, Button, Confirm, Field, Fold, INPUT, TABLE_HEAD, TABLE_ROW, TABLE_TH, useFocusBack } from "../../settings/kit";
import { logisticsPath } from "../areas";
import { cohortDutyNames, cohortNumbersText, dietSplitText, groupsLossText, sameIds, staffNumbersText } from "./cohorts";
import { formRefusal, intOrNull, LineActions, Part, Problem, type Refused, refusalOf, type RotaCtx } from "./parts";

export function CohortsPage({ ctx }: { ctx: RotaCtx }) {
  return (
    <div className="space-y-4">
      <Cohorts ctx={ctx} />
      <Food ctx={ctx} />
      <Lodging ctx={ctx} />
      <Presence ctx={ctx} />
    </div>
  );
}

// ------------------------------------------------------------------ המכינות

function Cohorts({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite, phonesAllowed } = ctx;
  const e = week.edition;
  const focus = useFocusBack();
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const cohorts = cohortsInOrder(data);
  const groupsOf = (c: RotaCohort) => data.groups.filter((g) => g.cohort_id === c.id);
  const duties = dutiesInOrder(data);
  /** The contact's phone, asked when a form opens (only for those who may see it) — kept in that form alone. */
  const phoneOf = (cohortId: number) => async () => (await port.rota.contacts(e.id)).filter(isCohortContact).find((r) => r.cohort_id === cohortId)?.phone ?? null;
  return (
    <Part title="המכינות" aside={cohorts.length || undefined}>
      {cohorts.length === 0 && <p className="text-sm text-ink-soft">עוד אין מכינות. לכל מכינה אות משלה (למשל א, ב, נ): ממנה מתחילים הקודים של הקבוצות שלה.</p>}
      <ul aria-label="המכינות" className="divide-y divide-sage/60">
        {cohorts.map((c) => {
          const mine = groupsOf(c);
          if (editing === c.id) {
            return (
              <li key={c.id} className="py-2">
                <CohortForm
                  title={`עריכת המכינה: ${c.name}`}
                  initial={c}
                  busy={busy === `cohort-${c.id}`}
                  onCancel={() => {
                    setEditing(null);
                    focus.back(`edit-${c.id}`);
                  }}
                  duties={duties}
                  dutyIds={cohortDutyIds(data, c.id)}
                  loss={mine.length > 0 ? groupsLossText(data, c.id) : null}
                  phone={phonesAllowed ? phoneOf(c.id) : null}
                  onSave={async ({ duties: helps, ...v }, phone, drop, refused) => {
                    const save = async () => {
                      const p = phone === undefined ? undefined : cleanHeadPhone(phone); // a bad phone refused before anything is written
                      await port.rota.updateCohort(c.id, v);
                      // none left while it has groups: its groups go first (the Confirm said so), then the duties
                      if (drop) for (const g of mine) await port.rota.deleteGroup(g.id);
                      if (!sameIds(helps, cohortDutyIds(data, c.id))) await port.rota.setCohortDuties(e.id, c.id, helps);
                      if (p !== undefined) await port.rota.setContact({ cohort: c.id }, p);
                    };
                    const ok = drop ? `המכינה נשמרה, ו${mine.length === 1 ? "הקבוצה שלה נמחקה" : `-${mine.length} הקבוצות שלה נמחקו`}.` : "המכינה נשמרה";
                    if (!(await act(`cohort-${c.id}`, save, ok, refused))) return;
                    setEditing(null);
                    focus.back(`edit-${c.id}`);
                  }}
                />
              </li>
            );
          }
          const helpsIn = cohortDutyNames(data, c.id);
          return (
            <li
              key={c.id}
              data-rota-cohort={c.letter}
              data-helps-rota={cohortHelps(data, c.id) ? "y" : "-"}
              data-can-drive={canDrive(c) ? "y" : "-"}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
            >
              <div className="min-w-0 flex-1 basis-48 space-y-0.5">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-navy">
                  <span>
                    <bdi>{c.letter}</bdi> · {c.name}
                  </span>
                  {helpsIn.length === 0 && <Badge tone="muted">לא עוזרת בתורנויות</Badge>}
                  {canDrive(c) && <Badge tone="accent">הצוות יכול להסיע</Badge>}
                </p>
                <p data-cohort-numbers className="text-sm">
                  {cohortNumbersText(c)} · {mine.length === 1 ? "קבוצה אחת" : mine.length === 0 ? "בלי קבוצות" : `${mine.length} קבוצות`}
                </p>
                <p data-cohort-staff className="text-sm">
                  {staffNumbersText(c)}
                </p>
                {helpsIn.length > 0 && (
                  <p data-cohort-duties className="text-sm text-ink-soft">
                    עוזרת ב: {helpsIn.join(", ")}
                  </p>
                )}
                <p className="text-sm text-ink-soft">{c.contact_name ? `איש/אשת קשר: ${c.contact_name}` : "איש/אשת קשר מהצוות: עוד לא נקבע/ה"}</p>
              </div>
              {mayWrite && (
                <LineActions
                  name={c.name}
                  focus={focus}
                  focusKey={`delete-${c.id}`}
                  editKey={`edit-${c.id}`}
                  deleting={deleting === c.id}
                  onEdit={() => setEditing(c.id)}
                  onDelete={() => {
                    setProblem(null);
                    setDeleting(c.id);
                  }}
                  confirm={
                    <Confirm
                      text={
                        <>
                          למחוק את המכינה <b>{c.name}</b>?{" "}
                          {mine.length > 0
                            ? "יש לה קבוצות: קודם מוחקים אותן."
                            : `גם מתי היא בקמפוס, באילו תורנויות היא עוזרת והטלפון של איש/אשת הקשר יימחקו.${data.prep.some((t) => t.cohort_id === c.id) ? " משימות מוצ״ש שלה יישארו, בלי מכינה." : ""}`}
                        </>
                      }
                      confirm="מחיקה"
                      busy={busy === `delete-cohort-${c.id}`}
                      onConfirm={() =>
                        void act(`delete-cohort-${c.id}`, () => port.rota.deleteCohort(c.id), "המכינה נמחקה", formRefusal(setProblem, { in_use: "יש למכינה הזו קבוצות, ולכן אי אפשר למחוק אותה. קודם מוחקים את הקבוצות שלה." })).then((ok) => {
                          setDeleting(null);
                          if (!ok) focus.back(`delete-${c.id}`);
                        })
                      }
                      onCancel={() => {
                        setDeleting(null);
                        focus.back(`delete-${c.id}`);
                      }}
                    />
                  }
                />
              )}
            </li>
          );
        })}
      </ul>
      <Problem>{problem}</Problem>
      {mayWrite &&
        (editing === "new" ? (
          <CohortForm
            title="מכינה חדשה"
            busy={busy === "cohort-new"}
            duties={duties}
            dutyIds={duties.map((d) => d.id)}
            loss={null}
            phone={phonesAllowed ? async () => null : null}
            onCancel={() => {
              setEditing(null);
              focus.back("new");
            }}
            onSave={async ({ duties: helps, ...v }, phone, _drop, refused) => {
              const sort = cohorts.reduce((m, c) => Math.max(m, c.sort), 0) + 1;
              const save = async () => {
                const p = phone === undefined ? undefined : cleanHeadPhone(phone);
                const id = await port.rota.addCohort(e.id, { ...v, sort });
                if (helps.length > 0) await port.rota.setCohortDuties(e.id, id, helps);
                if (p != null) await port.rota.setContact({ cohort: id }, p);
              };
              if (!(await act("cohort-new", save, "המכינה נוספה", refused))) return;
              setEditing(null);
              focus.back("new");
            }}
          />
        ) : (
          <Button ref={focus.ref("new")} onClick={() => setEditing("new")}>
            + מכינה
          </Button>
        ))}
    </Part>
  );
}

/** What the cohort form saves (v20): its fields, the four numbers (null = TBD), the contact's name, and the duties it helps in; v23 the staff's six numbers. */
type CohortValues = {
  letter: string;
  name: string;
  trainees: number | null;
  diet_veg: number | null;
  diet_gf: number | null;
  diet_both: number | null;
  contact_name: string | null;
  can_drive: boolean;
  duties: number[];
} & Record<StaffNumber, number | null>;

/** v23: the «צוות המכינה» fields' labels — each its own words, so none is read as a trainees' field. */
const STAFF_LABELS: Record<StaffNumber, string> = {
  staff: "צוות שמגיע",
  staff_diet_veg: "צמחוני/טבעוני (צוות)",
  staff_diet_gf: "ללא גלוטן (צוות)",
  staff_diet_both: "מהם גם וגם (צוות)",
  staff_lodge_m: "גברים שצריכים לינה",
  staff_lodge_f: "נשים שצריכות לינה",
};

const COHORT_WORDS = {
  bad_value: "אחד הערכים לא תקין: אות בלי ספרות ורווחים, ומספרים שלמים מ-0 עד 1000 (או ריק, אם עוד לא ידוע).",
  name_required: "צריך שם למכינה.",
  in_use: "יש למכינה קבוצות, ולכן היא צריכה לעזור בתורנות אחת לפחות. קודם מוחקים את הקבוצות שלה.",
};

function CohortForm({ title, initial, busy, duties, dutyIds, loss, phone: loadPhone, onSave, onCancel }: {
  title: string;
  initial?: RotaCohort;
  busy: boolean;
  duties: readonly RotaDuty[];
  /** The duties ticked to begin with: the cohort's own; a new cohort's every duty. */
  dutyIds: readonly number[];
  /** What deleting its groups takes with it (groupsLossText); null — it has none. */
  loss: string | null;
  /** Reads the contact's phone (null: none saved) — only for those who may see it; null: no phone field at all. */
  phone: (() => Promise<string | null>) | null;
  /**
   * `phone`: undefined — not changed (or no field); else what to save («» deletes). `drop`: its groups are deleted first
   * (the Confirm said so) — no duty left while it had groups.
   */
  onSave: (v: CohortValues, phone: string | undefined, drop: boolean, refused: Refused) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const focus = useFocusBack();
  const [letter, setLetter] = useState(initial?.letter ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [drives, setDrives] = useState(initial ? canDrive(initial) : false);
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  const [counts, setCounts] = useState<Record<"trainees" | "diet_veg" | "diet_gf" | "diet_both" | StaffNumber, string>>({
    trainees: text(initial?.trainees), diet_veg: text(initial?.diet_veg), diet_gf: text(initial?.diet_gf), diet_both: text(initial?.diet_both),
    staff: text(initial?.staff), staff_diet_veg: text(initial?.staff_diet_veg), staff_diet_gf: text(initial?.staff_diet_gf), staff_diet_both: text(initial?.staff_diet_both),
    staff_lodge_m: text(initial?.staff_lodge_m), staff_lodge_f: text(initial?.staff_lodge_f),
  });
  const [contact, setContact] = useState(initial?.contact_name ?? "");
  const [helpsIn, setHelpsIn] = useState<number[]>([...dutyIds]);
  const [problem, setProblem] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  // the contact's phone: read once, when the form opens; it lives in this form alone (never in the page's state)
  const [load] = useState(() => loadPhone);
  const [phone, setPhone] = useState("");
  /** The phone as read: undefined while it is read; null — none saved. */
  const [base, setBase] = useState<string | null | undefined>(undefined);
  const [phoneFailed, setPhoneFailed] = useState(false);
  useEffect(() => {
    if (!load) return;
    let live = true;
    load().then(
      (p) => {
        if (!live) return;
        setBase(p);
        setPhone(p ?? "");
      },
      () => live && setPhoneFailed(true),
    );
    return () => {
      live = false;
    };
  }, [load]);
  const phoneReady = load != null && base !== undefined && !phoneFailed;

  // the review: «צוות שמגיע» 0 — the five left empty are 0 too (the guard allows nothing else), so the database says so
  const staffOf = (): Record<StaffNumber, number | null> => {
    const none = intOrNull(counts.staff) === 0;
    return Object.fromEntries(STAFF_NUMBERS.map((k) => [k, intOrNull(counts[k]) ?? (none ? 0 : null)])) as Record<StaffNumber, number | null>;
  };
  const values = (): CohortValues => ({
    letter, name, trainees: intOrNull(counts.trainees), diet_veg: intOrNull(counts.diet_veg), diet_gf: intOrNull(counts.diet_gf), diet_both: intOrNull(counts.diet_both),
    ...staffOf(),
    contact_name: contact.trim() || null, can_drive: drives, duties: duties.map((d) => d.id).filter((d) => helpsIn.includes(d)),
  });
  const changedPhone = (): string | undefined => (phoneReady && phone.trim() !== (base ?? "") ? phone : undefined);
  const refused = formRefusal(setProblem, COHORT_WORDS);
  const send = (drop: boolean) => void onSave(values(), changedPhone(), drop, refused);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    if (!letter.trim()) return setProblem("צריך אות למכינה (למשל א, ב, נ).");
    const v = values();
    const p = changedPhone();
    // the guard's rules, said before anything is written — the four numbers between them in its own words
    const code = refusalOf(() => {
      cleanLetter(v.letter);
      cleanCohortName(v.name);
      cleanCohortFields(v);
      if (p !== undefined) cleanHeadPhone(p);
    });
    if (code != null) return void (refused(code) || setProblem(errorMessage(code)));
    if (loss && v.duties.length === 0) return setDropping(true);
    send(false);
  };
  const live = dietSplitText({ trainees: intOrNull(counts.trainees), diet_veg: intOrNull(counts.diet_veg), diet_gf: intOrNull(counts.diet_gf), diet_both: intOrNull(counts.diet_both) });
  // v23: the staff's meals, by the same rule
  const staffLive = dietSplitText({ trainees: intOrNull(counts.staff), diet_veg: intOrNull(counts.staff_diet_veg), diet_gf: intOrNull(counts.staff_diet_gf), diet_both: intOrNull(counts.staff_diet_both) });
  const numberField = (key: keyof typeof counts, label: string) => (
    <Field id={`${id}-${key}`} label={label}>
      <input id={`${id}-${key}`} inputMode="numeric" value={counts[key]} onChange={(e) => setCounts({ ...counts, [key]: e.target.value })} maxLength={4} className={INPUT} />
    </Field>
  );
  return (
    <form aria-label={title} onSubmit={submit} className="space-y-3 rounded-lg bg-sand-soft p-3">
      <p className="font-bold text-navy">{title}</p>
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <Field id={`${id}-letter`} label="אות" hint="עד 3 אותיות, בלי ספרות">
          <input id={`${id}-letter`} value={letter} onChange={(e) => setLetter(e.target.value)} maxLength={3} className={INPUT} />
        </Field>
        <Field id={`${id}-name`} label="שם המכינה">
          <input id={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} className={INPUT} />
        </Field>
      </div>
      <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 text-sm font-bold text-ink">חניכים ותזונה (לכמויות האוכל)</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {numberField("trainees", "חניכים")}
          {numberField("diet_veg", "צמחוני/טבעוני")}
          {numberField("diet_gf", "ללא גלוטן")}
          {numberField("diet_both", "מהם גם וגם")}
        </div>
        <p className="text-xs text-ink-soft">ריק = עוד לא ידוע (TBD). «מהם גם וגם» — כמה מהם גם צמחוני/טבעוני וגם ללא גלוטן: הם נספרים פעם אחת.</p>
        {live && (
          <p data-diet-split className="text-sm">
            {live}
          </p>
        )}
      </fieldset>
      <fieldset className="min-w-0 space-y-1" data-cohort-staff-fields>
        <legend className="mb-1 text-sm font-bold text-ink">צוות המכינה (לכמויות האוכל וללינה)</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {numberField("staff", STAFF_LABELS.staff)}
          {numberField("staff_diet_veg", STAFF_LABELS.staff_diet_veg)}
          {numberField("staff_diet_gf", STAFF_LABELS.staff_diet_gf)}
          {numberField("staff_diet_both", STAFF_LABELS.staff_diet_both)}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {numberField("staff_lodge_m", STAFF_LABELS.staff_lodge_m)}
          {numberField("staff_lodge_f", STAFF_LABELS.staff_lodge_f)}
        </div>
        <p className="text-xs text-ink-soft">
          כמה אנשי צוות מגיעים עם המכינה, מה הם אוכלים, וכמה מהם צריכים מקום לישון. ריק = עוד לא ידוע (TBD); אם לא מגיע צוות, כותבים 0.
        </p>
        {staffLive && (
          <p data-staff-diet-split className="text-sm">
            {staffLive}
          </p>
        )}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`${id}-contact`} label="איש/אשת קשר מהצוות (משבץ/ת)" hint="שם בלבד — כל הצוות רואה אותו.">
          <input id={`${id}-contact`} value={contact} onChange={(e) => setContact(e.target.value)} maxLength={80} className={INPUT} />
        </Field>
        {load && (
          <Field
            id={`${id}-phone`}
            label="הטלפון של איש/אשת הקשר"
            hint={
              phoneFailed
                ? "לא הצלחנו לטעון את הטלפון, ולכן אי אפשר לשנות אותו עכשיו. שאר השדות יישמרו."
                : base === undefined
                  ? "טוען…"
                  : "מידע אישי: נשמר רק במסד, ורואים אותו רק הלוגיסטיקה והמדריך/ה. ריק — נמחק."
            }
          >
            <input id={`${id}-phone`} dir="ltr" inputMode="tel" value={phone} disabled={!phoneReady} onChange={(e) => setPhone(e.target.value)} maxLength={40} className={INPUT} data-cohort-phone />
          </Field>
        )}
      </div>
      <fieldset className="min-w-0 space-y-1">
        <legend className="mb-1 text-sm font-bold text-ink">באילו תורנויות היא עוזרת</legend>
        {duties.length === 0 ? (
          <p className="text-xs text-ink-soft">עוד אין תורנויות. כשמוסיפים תורנויות (בדף <Link to={logisticsPath("rota/duties")} className="font-bold text-navy underline underline-offset-2">«תורנויות»</Link>), מסמנים כאן באילו המכינה עוזרת.</p>
        ) : (
          <p className="text-xs text-ink-soft">מכינה שלא עוזרת באף תורנות — אין לה קבוצות, והיא נספרת רק בכמויות האוכל.</p>
        )}
        {duties.map((d) => (
          <label key={d.id} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-5 shrink-0 accent-navy"
              checked={helpsIn.includes(d.id)}
              onChange={(e) => setHelpsIn(e.target.checked ? [...helpsIn, d.id] : helpsIn.filter((x) => x !== d.id))}
            />
            <span>{d.name}</span>
          </label>
        ))}
      </fieldset>
      <label className="flex min-h-11 cursor-pointer items-center gap-2">
        <input type="checkbox" className="size-5 shrink-0 accent-navy" checked={drives} onChange={(e) => setDrives(e.target.checked)} />
        <span>הצוות שלה יכול להסיע</span>
      </label>
      <Problem>{problem}</Problem>
      {dropping ? (
        <Confirm
          text={
            <>
              בלי אף תורנות אין ל<b>{name || initial?.name}</b> קבוצות: {loss}. לשמור כך?
            </>
          }
          confirm="שמירה ומחיקת הקבוצות"
          busy={busy}
          onConfirm={() => {
            setDropping(false);
            send(true);
            focus.back("save");
          }}
          onCancel={() => {
            setDropping(false);
            focus.back("save");
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" type="submit" busy={busy} ref={focus.ref("save")}>
            שמירה
          </Button>
          <Button onClick={onCancel}>ביטול</Button>
        </div>
      )}
    </form>
  );
}

// ------------------------------------------------------------------ כמויות אוכל

/**
 * v20 «כמויות אוכל» under the cohorts: a day × meal, the cohorts on campus then, their trainees by diet (mealsTable);
 * v23 their staff and Ein Prat's staff on shift («הצעה») beside them, and the total by diet.
 */
function Food({ ctx }: { ctx: RotaCtx }) {
  const { week, data } = ctx;
  if (data.cohorts.length === 0) return null;
  const t = mealsTable(data, week.edition, week.rows);
  return (
    <Part title="כמויות אוכל" aside="חניכים וצוות" data-rota-food="">
      <p className="text-sm text-ink-soft">
        {MEALS_HINT}{" "}
        <Link to="/print/rota?view=food" className="font-bold text-navy underline">
          להדפסה
        </Link>
      </p>
      {t.rows.length === 0 ? (
        <p className="text-sm text-ink-soft">בלו״ז אין שורות ארוחה (שורות קבועות ששמן «ארוחת…»).</p>
      ) : (
        <>
          {/* a phone: a card per meal makes a long page — folded, the count beside it; wider, the table itself */}
          <div className="md:hidden">
            <Fold title="לכל ארוחה" hint={`${t.rows.length} ארוחות`} size="sm">
              <TableView table={t} keys={2} />
            </Fold>
          </div>
          <div className="hidden md:block">
            <TableView table={t} keys={2} />
          </div>
        </>
      )}
    </Part>
  );
}

// ------------------------------------------------------------------ לינה

/** v23 «לינה»: a night × cohort, the cohort's staff who need lodging — men and women — and each night's sums (lodgingTable). */
function Lodging({ ctx }: { ctx: RotaCtx }) {
  const { week, data } = ctx;
  if (data.cohorts.length === 0) return null;
  const t = lodgingTable(data, week.edition);
  return (
    <Part title="לינה" aside="צוות המכינות" data-rota-lodging="">
      <p className="text-sm text-ink-soft">
        {LODGING_HINT}{" "}
        <Link to="/print/rota?view=lodging" className="font-bold text-navy underline">
          להדפסה
        </Link>
      </p>
      {t.rows.length === 0 ? (
        <p className="text-sm text-ink-soft">בשבוע הזה אין לילות.</p>
      ) : (
        <>
          <div className="md:hidden">
            <Fold title="לכל לילה" hint={`${new Set(t.rows.map((r) => r[0])).size} לילות`} size="sm">
              <TableView table={t} keys={2} />
            </Fold>
          </div>
          <div className="hidden md:block">
            <TableView table={t} keys={2} />
          </div>
        </>
      )}
    </Part>
  );
}

// ------------------------------------------------------------------ מתי בקמפוס

function Presence({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite } = ctx;
  const e = week.edition;
  const labels = rotaShiftsOf(e).labels;
  const cohorts = cohortsInOrder(data);
  const marked = (c: number, d: number, s: number) => data.presence.some((p) => p.cohort_id === c && p.day === d && p.shift === s);
  const set = (c: RotaCohort, scope: PresenceScope, present: boolean, key: string) =>
    void act(key, () => port.rota.setPresence(e.id, c.id, scope, present), null);
  return (
    <Part title="מתי בקמפוס">
      <p className="text-sm text-ink-soft">משמרת שלא סומנה — המכינה לא בקמפוס בה: ההצעה לא משבצת שם את הקבוצות שלה, ושיבוץ ביד מקבל אזהרה.</p>
      {cohorts.length === 0 && <p className="text-sm text-ink-soft">קודם מוסיפים מכינה.</p>}
      <div className="grid gap-x-6 gap-y-4 lg:grid-cols-2 xl:grid-cols-3">
      {cohorts.map((c) => {
        const slots = ROTA_DAYS.flatMap((d) => SHIFTS.filter((s) => rotaShiftActive(e, d, s)).map((s) => [d, s] as const));
        const all = slots.length > 0 && slots.every(([d, s]) => marked(c.id, d, s));
        const count = slots.filter(([d, s]) => marked(c.id, d, s)).length;
        return (
          <div key={c.id} data-presence={c.letter} className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <h4 className="font-bold text-navy">{c.name}</h4>
              <span className="text-sm text-ink-soft">
                {count} מתוך {slots.length} משמרות
              </span>
              {mayWrite && (
                <Button kind="secondary" className="ms-auto text-sm aria-pressed:bg-accent-soft" aria-pressed={all} busy={busy === `week-${c.id}`} onClick={() => set(c, {}, !all, `week-${c.id}`)} aria-label={`כל השבוע: ${c.name}`}>
                  כל השבוע
                </Button>
              )}
            </div>
            <table aria-label={`מתי ${c.name} בקמפוס`} className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className={TABLE_HEAD}>
                  <th scope="col" className={`${TABLE_TH} w-16 px-1.5 py-1`}>
                    יום
                  </th>
                  {SHIFTS.map((s) => (
                    <th key={s} scope="col" className={`${TABLE_TH} px-1 py-1 text-center text-xs break-words`}>
                      {labels[s]}
                    </th>
                  ))}
                  {mayWrite && (
                    <th scope="col" className="w-[4.75rem] px-1 py-1">
                      <span className="sr-only">כל היום</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {ROTA_DAYS.map((d) => {
                  const of = SHIFTS.filter((s) => rotaShiftActive(e, d, s));
                  const day = of.length > 0 && of.every((s) => marked(c.id, d, s));
                  return (
                    <tr key={d} className={TABLE_ROW}>
                      <th scope="row" className={`${TABLE_TH} px-1.5 py-0.5 text-navy`}>
                        {DAY_NAMES[d]}
                      </th>
                      {SHIFTS.map((s) => (
                        <td key={s} className="px-1 py-0.5 text-center">
                          {rotaShiftActive(e, d, s) ? (
                            <label className="inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                className="size-5 accent-navy"
                                checked={marked(c.id, d, s)}
                                disabled={!mayWrite}
                                onChange={(ev) => set(c, { day: d, shift: s }, ev.target.checked, `presence-${c.id}-${d}-${s}`)}
                                aria-label={`${c.name} · ${DAY_NAMES[d]} · ${labels[s]}`}
                              />
                            </label>
                          ) : (
                            <span className="text-xs text-ink-faint" title="לא חלק מהשבוע">
                              —
                            </span>
                          )}
                        </td>
                      ))}
                      {mayWrite && (
                        <td className="px-0.5 py-0.5">
                          {of.length > 0 && (
                            <Button kind="quiet" className="w-full px-1 text-xs sm:px-1 aria-pressed:bg-accent-soft" aria-pressed={day} busy={busy === `day-${c.id}-${d}`} onClick={() => set(c, { day: d }, !day, `day-${c.id}-${d}`)} aria-label={`כל היום: ${DAY_NAMES[d]} · ${c.name}`}>
                              כל היום
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      </div>
    </Part>
  );
}
