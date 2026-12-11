// «מכינות ותורנויות ← קבוצות» (/logistics/rota/groups; the logistics areas split «קבוצות ומכינות» into three pages, its
// parts moved as they were): the groups — a helping cohort split in one call («חלוקה לקבוצות», the sizes a «הצעה»,
// «חלוקה מחדש» behind a Confirm naming what goes), or one by one: the next number suggested, a size — TBD until known —
// and the head's name; the head's phone only behind «כולל טלפונים של ראשי הקבוצות», for those who may see it, saved
// through set_rota_contact alone. A phone is personal data: no column, no line and no field for it but those.
import { type FormEvent, useId, useState } from "react";
import { Link } from "react-router";
import { cleanHeadPhone, type RotaCohort, type RotaGroup } from "../../../data/rota";
import { cohortHelps, groupCode, splitSizes } from "../../../domain/rota";
import { cohortsInOrder, groupsInOrder } from "../../../exports/rota";
import { GroupChip, HeadPhonesToggle, useHeadPhones } from "../../rota/shared";
import { Badge, Button, Confirm, Field, Fold, INPUT, useFocusBack } from "../../settings/kit";
import { logisticsPath } from "../areas";
import { groupsLossText, sizesAgainstTrainees, splitPreviewText, splitProblem } from "./cohorts";
import { formRefusal, intOrNull, LineActions, Part, Problem, type Refused, type RotaCtx } from "./parts";

// ------------------------------------------------------------------ הקבוצות

export function Groups({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite, phonesAllowed } = ctx;
  const heads = useHeadPhones(port, week.edition.id, phonesAllowed);
  const focus = useFocusBack();
  const cohorts = cohortsInOrder(data);
  // v20: only a cohort that helps in some duty has groups (cohort_not_helping) — the new group's cohorts are those
  const helping = cohorts.filter((c) => cohortHelps(data, c.id));
  const groups = groupsInOrder(data);
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [cohort, setCohort] = useState<number | null>(null);
  const chosen = helping.find((c) => c.id === cohort) ?? helping[0] ?? null;
  const phones = heads.phones; // only while «כולל טלפונים» is on, here, and answered
  return (
    <Part title="הקבוצות" aside={groups.length || undefined}>
      <HeadPhonesToggle allowed={phonesAllowed} on={heads.on} setOn={heads.setOn} failed={heads.failed} />
      {phonesAllowed && !heads.on && mayWrite && groups.length > 0 && <p className="text-xs text-ink-soft">כדי להוסיף או לשנות טלפון של ראש/ת קבוצה, מסמנים «כולל טלפונים של ראשי הקבוצות».</p>}
      {cohorts.length === 0 && <p className="text-sm text-ink-soft">קודם מוסיפים מכינה: הקוד של קבוצה הוא האות של המכינה והמספר שלה (א1, א2…).</p>}
      {cohorts.length > 0 && helping.length === 0 && (
        <p className="text-sm text-ink-soft">אף מכינה עוד לא עוזרת בתורנות: קבוצות יש רק למכינה שעוזרת. מסמנים לה תורנויות בדף <Link to={logisticsPath("rota/cohorts")} className="font-bold text-navy underline underline-offset-2">«מכינות»</Link> («עריכה»).</p>
      )}
      {cohorts.map((c) => {
        const mine = groups.filter((g) => g.cohort_id === c.id);
        const helps = cohortHelps(data, c.id);
        if (!helps && mine.length === 0) {
          return (
            <p key={c.id} data-cohort-groups={c.letter} className="text-sm text-ink-soft">
              {c.name} לא עוזרת באף תורנות, ולכן אין לה קבוצות.
            </p>
          );
        }
        const against = sizesAgainstTrainees(c, mine.map((g) => g.size));
        return (
          <div key={c.id} data-cohort-groups={c.letter} className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <h4 className="font-bold text-navy">{c.name}</h4>
              <span className="text-sm text-ink-soft">
                {mine.length === 0 ? "עוד אין קבוצות" : mine.length === 1 ? "קבוצה אחת" : `${mine.length} קבוצות`}
                {c.trainees != null ? ` · ${c.trainees} חניכים` : " · חניכים: TBD"}
              </span>
              {against && (
                <span data-sizes-against className="text-sm text-amber-900">
                  {against}
                </span>
              )}
            </div>
            {mine.length > 0 && (
              <ul aria-label={`הקבוצות של ${c.name}`} className="divide-y divide-sage/60">
                {mine.map((g) => {
                  const code = groupCode(c.letter, g.number);
                  if (editing === g.id) {
                    return (
                      <li key={g.id} className="py-2">
                        <GroupForm
                          title={`עריכת הקבוצה ${code}`}
                          initial={g}
                          phone={phones ? (phones.get(g.id) ?? "") : null}
                          busy={busy === `group-${g.id}`}
                          onCancel={() => {
                            setEditing(null);
                            focus.back(`edit-${g.id}`);
                          }}
                          onSave={async (v, phone, refused) => {
                            // the form sends a phone only when it differs from the one its field was filled with — never
                            // compared with the phones as they are now (a later answer would read as a change: a deletion)
                            const changed = phone != null;
                            const ok = await act(
                              `group-${g.id}`,
                              async () => {
                                const p = changed ? cleanHeadPhone(phone) : undefined; // a bad phone refused before anything is written
                                await port.rota.updateGroup(g.id, v);
                                if (changed) await port.rota.setContact({ group: g.id }, p ?? null);
                              },
                              "הקבוצה נשמרה",
                              refused,
                            );
                            if (changed) heads.reload();
                            if (!ok) return;
                            setEditing(null);
                            focus.back(`edit-${g.id}`);
                          }}
                        />
                      </li>
                    );
                  }
                  return (
                    <li key={g.id} data-rota-group={code} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                      <div className="flex min-w-0 flex-1 basis-48 flex-wrap items-center gap-x-2 gap-y-0.5">
                        <GroupChip code={code} />
                        <span className="text-sm">{g.size == null ? "גודל: TBD" : `${g.size} חניכים`}</span>
                        <span className="min-w-0 text-sm break-words text-ink-soft">{g.head_name ? `ראש/ת קבוצה: ${g.head_name}` : "אין עדיין ראש/ת קבוצה"}</span>
                        {phones && (
                          <span data-head-phone className="text-sm text-ink-soft">
                            טלפון: <bdi>{phones.get(g.id) ?? "—"}</bdi>
                          </span>
                        )}
                      </div>
                      {mayWrite && (
                        <LineActions
                          name={code}
                          focus={focus}
                          focusKey={`delete-${g.id}`}
                          editKey={`edit-${g.id}`}
                          deleting={deleting === g.id}
                          onEdit={() => setEditing(g.id)}
                          onDelete={() => setDeleting(g.id)}
                          confirm={
                            <Confirm
                              text={
                                <>
                                  למחוק את הקבוצה <b>{code}</b>? גם השיבוצים שלה והטלפון של ראש/ת הקבוצה יימחקו; משימות מוצ״ש שלה נשארות בלי קבוצה.
                                </>
                              }
                              confirm="מחיקה"
                              busy={busy === `delete-group-${g.id}`}
                              onConfirm={() =>
                                void act(`delete-group-${g.id}`, () => port.rota.deleteGroup(g.id), `הקבוצה ${code} נמחקה`).then((ok) => {
                                  setDeleting(null);
                                  if (!ok) focus.back(`delete-${g.id}`);
                                })
                              }
                              onCancel={() => {
                                setDeleting(null);
                                focus.back(`delete-${g.id}`);
                              }}
                            />
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {mayWrite && helps && <SplitCohort ctx={ctx} cohort={c} />}
          </div>
        );
      })}
      {mayWrite && chosen && (
        // never remounted (no key): the focus stays on the field or the button it was on after an add or a cohort chosen
        <NewGroup
          cohorts={helping}
          cohort={chosen}
          next={data.groups.filter((g) => g.cohort_id === chosen.id).reduce((m, g) => Math.max(m, g.number), 0) + 1}
          onCohort={setCohort}
          busy={busy === "group-new"}
          onSave={(v, refused) => act("group-new", () => port.rota.addGroup(week.edition.id, { cohort_id: chosen.id, ...v }), `הקבוצה ${groupCode(chosen.letter, v.number)} נוספה`, refused)}
        />
      )}
    </Part>
  );
}

/**
 * v20 «חלוקה לקבוצות» of one helping cohort: the size of a group typed, the split as equal as possible from the cohort's
 * own trainees (splitSizes — a «הצעה»: every size can be changed by hand afterwards), applied in ONE call
 * (rota_split_cohort: the cohort's groups replaced, in one transaction). A cohort that has groups splits again only
 * behind a Confirm that names what goes with them (groupsLossText); its «ביטול» gives the button the focus back.
 */
function SplitCohort({ ctx, cohort: c }: { ctx: RotaCtx; cohort: RotaCohort }) {
  const { port, week, data, busy, act } = ctx;
  const id = useId();
  const focus = useFocusBack();
  const [per, setPer] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const again = data.groups.some((g) => g.cohort_id === c.id);
  // where the fold starts, once (the review): <details open> follows its prop, so the first split — `again` turning true —
  // would close the fold the focus is in, and the focus fall to the page; it stays open, «חלוקה מחדש» focused
  const [startOpen] = useState(!again);
  const perGroup = intOrNull(per);
  const sizes = c.trainees != null && perGroup != null && Number.isInteger(perGroup) ? splitSizes(c.trainees, perGroup) : [];
  const preview = splitPreviewText(c.letter, sizes);
  const key = `split-${c.id}`;
  const label = again ? "חלוקה מחדש" : "חלוקה לקבוצות";
  const run = () =>
    void act(
      key,
      () => port.rota.splitCohort(week.edition.id, c.id, sizes),
      `${c.name} חולקה ל${sizes.length === 1 ? "קבוצה אחת" : `-${sizes.length} קבוצות`}. הגדלים הם הצעה: אפשר לשנות כל אחד ביד.`,
      formRefusal(setProblem, { bad_value: splitProblem(sizes) ?? "אחד הגדלים לא תקין." }),
    ).then((ok) => {
      setConfirming(false);
      if (ok) setPer("");
      focus.back("split");
    });
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const why = per.trim() === "" || perGroup == null || !Number.isInteger(perGroup) || perGroup < 1 ? "כמה חניכים בקבוצה — מספר שלם מ-1 ומעלה." : splitProblem(sizes);
    if (why) return setProblem(why);
    if (again) return setConfirming(true);
    run();
  };
  return (
    <Fold title={label} hint={again ? "מחליפה את הקבוצות שיש" : undefined} defaultOpen={startOpen} size="sm">
      {c.trainees == null ? (
        <p className="text-sm text-ink-soft">כדי לחלק, קודם כותבים כמה חניכים יש ב{c.name} («עריכה» בדף <Link to={logisticsPath("rota/cohorts")} className="font-bold text-navy underline underline-offset-2">«מכינות»</Link>).</p>
      ) : c.trainees === 0 ? (
        <p className="text-sm text-ink-soft">ב{c.name} 0 חניכים: אין מה לחלק.</p>
      ) : (
        <form aria-label={`${label}: ${c.name}`} data-split={c.letter} onSubmit={submit} className="space-y-2 rounded-lg border border-line p-3">
          <div className="sm:max-w-xs">
            <Field id={`${id}-per`} label="כמה חניכים בקבוצה" hint={`${c.trainees} חניכים ב${c.name}. החלוקה כמה שיותר שווה.`}>
              <input id={`${id}-per`} inputMode="numeric" value={per} onChange={(e) => setPer(e.target.value)} maxLength={3} className={INPUT} />
            </Field>
          </div>
          {preview && (
            <p data-split-preview className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span>{preview}</span> <Badge tone="accent">הצעה</Badge>
            </p>
          )}
          <Problem>{problem}</Problem>
          {confirming ? (
            <Confirm
              text={
                <>
                  לחלק מחדש את <b>{c.name}</b>? {groupsLossText(data, c.id)}. במקומן: {preview}.
                </>
              }
              confirm="חלוקה מחדש"
              busy={busy === key}
              onConfirm={run}
              onCancel={() => {
                setConfirming(false);
                focus.back("split");
              }}
            />
          ) : (
            <Button kind={again ? "secondary" : "primary"} type="submit" ref={focus.ref("split")} busy={busy === key} busyLabel="מחלק…">
              {label}
            </Button>
          )}
        </form>
      )}
    </Fold>
  );
}

type GroupValues = { number: number; size: number | null; head_name: string | null };

const GROUP_WORDS = {
  bad_value: "אחד הערכים לא תקין: מספר קבוצה בין 1 ל-99, וגודל מספר שלם עד 200 (או ריק, אם עוד לא ידוע).",
  name_required: "צריך מספר לקבוצה.",
};

function GroupFields({ id, number, setNumber, size, setSize, head, setHead }: { id: string; number: string; setNumber: (v: string) => void; size: string; setSize: (v: string) => void; head: string; setHead: (v: string) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-[7rem_7rem_1fr]">
      <Field id={`${id}-number`} label="מספר">
        <input id={`${id}-number`} inputMode="numeric" value={number} onChange={(e) => setNumber(e.target.value)} className={INPUT} />
      </Field>
      <Field id={`${id}-size`} label="גודל" hint="ריק = עוד לא ידוע">
        <input id={`${id}-size`} inputMode="numeric" value={size} onChange={(e) => setSize(e.target.value)} className={INPUT} />
      </Field>
      <Field id={`${id}-head`} label="ראש/ת הקבוצה (לא חובה)">
        <input id={`${id}-head`} value={head} onChange={(e) => setHead(e.target.value)} maxLength={80} className={INPUT} />
      </Field>
    </div>
  );
}

const groupValues = (number: string, size: string, head: string): GroupValues => ({ number: intOrNull(number) ?? Number.NaN, size: intOrNull(size), head_name: head });

function GroupForm({ title, initial, phone: phone0, busy, onSave, onCancel }: {
  title: string;
  initial: RotaGroup;
  /** The head's phone as loaded; null — not shown (the switch off, or not allowed): no field at all. */
  phone: string | null;
  busy: boolean;
  /** `phone`: the phone to save — null when there is no field, or it holds what it was filled with («ריק» deletes). */
  onSave: (v: GroupValues, phone: string | null, refused: Refused) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [number, setNumber] = useState(String(initial.number));
  const [size, setSize] = useState(initial.size == null ? "" : String(initial.size));
  const [head, setHead] = useState(initial.head_name ?? "");
  const [phone, setPhone] = useState(phone0 ?? "");
  // The phone the field was filled with. The loaded phone may come while the form is open (the switch checked after
  // «עריכה», a late answer, a re-read after a save): the field takes it while it still holds what it was filled with —
  // React's «state from the previous render» pattern, so the other fields keep what was typed.
  const [base, setBase] = useState<string | null>(phone0);
  if (phone0 !== base && phone === (base ?? "")) {
    setBase(phone0);
    setPhone(phone0 ?? "");
  }
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const changed = phone0 != null && phone.trim() !== (base ?? "");
    void onSave(groupValues(number, size, head), changed ? phone : null, formRefusal(setProblem, GROUP_WORDS));
  };
  return (
    <form aria-label={title} onSubmit={submit} className="space-y-3 rounded-lg bg-sand-soft p-3">
      <p className="font-bold text-navy">{title}</p>
      <GroupFields id={id} number={number} setNumber={setNumber} size={size} setSize={setSize} head={head} setHead={setHead} />
      {phone0 != null && (
        <div className="sm:max-w-sm">
          <Field id={`${id}-phone`} label="הטלפון של ראש/ת הקבוצה" hint="מידע אישי: נשמר רק במסד, ורואים אותו רק הלוגיסטיקה והמדריך/ה. ריק — נמחק.">
            <input id={`${id}-phone`} dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} className={INPUT} />
          </Field>
        </div>
      )}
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

/**
 * «קבוצה חדשה», one form for every group added: after an add it empties itself in place (and the number follows the
 * list again), so the focus stays where it was — never a remount (DECISIONS «המיקוד»). v20: its cohorts are those that
 * help in some duty (a group of one that helps in none is refused: cohort_not_helping).
 */
function NewGroup({ cohorts, cohort, next, onCohort, busy, onSave }: { cohorts: RotaCohort[]; cohort: RotaCohort; next: number; onCohort: (id: number) => void; busy: boolean; onSave: (v: GroupValues, refused: Refused) => Promise<boolean> }) {
  const id = useId();
  // null: the suggested number — the cohort's next, as the list is now (after an add, after another cohort is chosen)
  const [typed, setTyped] = useState<string | null>(null);
  const number = typed ?? String(next);
  const [size, setSize] = useState("");
  const [head, setHead] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    void onSave(groupValues(number, size, head), formRefusal(setProblem, GROUP_WORDS)).then((ok) => {
      if (!ok) return;
      setTyped(null);
      setSize("");
      setHead("");
    });
  };
  return (
    <form aria-label="קבוצה חדשה" onSubmit={submit} className="space-y-3 rounded-lg border border-line p-3">
      <p className="font-bold text-navy">קבוצה חדשה</p>
      <Field id={`${id}-cohort`} label="מכינה">
        <select
          id={`${id}-cohort`}
          value={cohort.id}
          onChange={(e) => {
            onCohort(Number(e.target.value));
            setTyped(null);
          }}
          className={INPUT}
        >
          {cohorts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.letter} · {c.name}
            </option>
          ))}
        </select>
      </Field>
      <GroupFields id={id} number={number} setNumber={setTyped} size={size} setSize={setSize} head={head} setHead={setHead} />
      <Problem>{problem}</Problem>
      <Button kind="primary" type="submit" busy={busy}>
        הוספת הקבוצה
      </Button>
    </form>
  );
}
