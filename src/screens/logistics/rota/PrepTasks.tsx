// «מוצ״ש» — the preparations from Saturday night to Sunday («מוצ"ש–ראשון»), as two lists since v19: «משימות» and «רשימת
// קניות» (each item, its quantity as typed, «נקנה» — the row's `done`). v23 (the owner's «צריך שיהיה מחולק לתוכניות
// (המכינות שבאות) ולא לקבוצות, עם יכולת לייצא במהירות מהאפליקציה למכינה מסוימת מה עליה לעשות»): the tasks by cohort
// (prepByCohort) — a list per cohort, in the cohorts' order, numbered by its place there, and «בלי מכינה» last when some
// task has none —, each task's cohort chosen beside it («מכינה»), and per cohort «העתקה» (cohortPrepText: «מה על מכינת X
// לעשות במוצ״ש», a line per task — ready for WhatsApp) and «הדפסה» (its own page: /print/rota?view=prep&cohort=…). Each
// list has its own count, its own order changed by «למעלה» / «למטה» (prepMoves: the lists share the edition's
// numbering, so a move writes only the two rows that change places) and its own paste: «הדבקת רשימה» takes last
// year's numbered list as pasted — the numbering taken off, empty lines dropped, a phone or an e-mail refusing the
// paste (parsePrepList), into the cohort chosen beside it; «הדבקת רשימת קניות» the same, each line split at its first
// tab into the item and its quantity (parsePrepItems, a spreadsheet's two columns). A pasted list goes after the last
// row, in its order, in ONE insert. Both lists carry over to next year's edition (start_edition: the texts, the
// quantities, a task's cohort by its letter, and their order — not done or bought). The shopping list has no cohort
// (phase D of the plan replaces it).
import { type FormEvent, useId, useState } from "react";
import { Link } from "react-router";
import { CommandError } from "../../../data/commands";
import { parsePrepItems, parsePrepList, type PrepKind, type RotaCohort, type RotaPrepTask } from "../../../data/rota";
import { errorMessage } from "../../../errors";
import { type CohortPrep, cohortPrepText, cohortsInOrder, NO_COHORT, prepByCohort, prepInOrder } from "../../../exports/rota";
import { Button, Confirm, Fold, INPUT, useFocusBack } from "../../settings/kit";
import { LINK_BUTTON } from "../../stages/parts";
import { CARD, formRefusal, Problem, type RotaCtx } from "./parts";
import { prepMoves } from "./prep";

/** Each list's words: what one row is called, its count, its tick. */
const WORDS = {
  task: {
    title: "משימות",
    one: "משימה",
    listLabel: "המשימות",
    count: (done: number, n: number) => `בוצעו ${done} מתוך ${n}`,
    empty: "עוד אין משימות. אפשר להדביק את הרשימה של אשתקד.",
    tick: "בוצע",
    newLabel: "משימה חדשה",
    required: "צריך לכתוב את המשימה.",
    added: "המשימה נוספה",
    saved: "המשימה נשמרה",
    deleted: "המשימה נמחקה",
  },
  item: {
    title: "רשימת קניות",
    one: "פריט",
    listLabel: "רשימת הקניות",
    count: (done: number, n: number) => `נקנו ${done} מתוך ${n}`,
    empty: "עוד אין פריטים ברשימת הקניות.",
    tick: "נקנה",
    newLabel: "פריט חדש",
    required: "צריך לכתוב את הפריט.",
    added: "הפריט נוסף",
    saved: "הפריט נשמר",
    deleted: "הפריט נמחק",
  },
} as const;

/** A quantity's refusal, said beside its form. */
const QTY_WORDS = { bad_value: "הכמות ארוכה מדי: עד 40 תווים." };

/**
 * A phone or an e-mail in a Saturday-night line — a task, an item or its quantity (rota_contact_in_text): said for
 * these lists; errors.ts's words speak of a group head's phone, which has nothing to do with them.
 */
export const PREP_CONTACT_WORDS = { rota_contact_in_text: "יש כאן טלפון או מייל. ברשימות של מוצ״ש לא כותבים טלפונים או מיילים." };

/** A list's form refusals: its own «required», the phone, and (an item) the quantity's length. */
const formWords = (kind: PrepKind) => ({ name_required: WORDS[kind].required, ...PREP_CONTACT_WORDS, ...(kind === "item" ? QTY_WORDS : {}) });

/** v23: a cohort's list's name, as its rows and buttons say it («בלי מכינה» for none). */
const cohortName = (c: RotaCohort | null) => c?.name ?? NO_COHORT;

/** v23: «בוצעו 1 מתוך 3» for a cohort's own list. */
const doneOf = (rows: readonly RotaPrepTask[]) => WORDS.task.count(rows.filter((t) => t.done).length, rows.length);

/** v23: the print of one cohort's page (/print/rota's «מוצ״ש–ראשון», that cohort alone). */
export const cohortPrintPath = (cohortId: number) => `/print/rota?view=prep&cohort=${cohortId}`;

export function PrepTasks({ ctx }: { ctx: RotaCtx }) {
  return (
    <div className="space-y-4">
      <h3 className="font-display text-lg font-bold text-navy">הכנות מוצ״ש–ראשון</h3>
      <Tasks ctx={ctx} />
      <Items ctx={ctx} />
    </div>
  );
}

// ------------------------------------------------------------------ the tasks, by cohort (v23)

function Tasks({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite } = ctx;
  const w = WORDS.task;
  const id = useId();
  // one focus map for every cohort's list: a task moved to another cohort keeps the focus on its «מכינה» there
  const focus = useFocusBack();
  const all = prepInOrder(data, "task");
  const lists = prepByCohort(data);
  const cohorts = cohortsInOrder(data);
  const [text, setText] = useState("");
  const [cohort, setCohort] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const done = all.filter((t) => t.done).length;

  const add = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const to = cohort ? Number(cohort) : null;
    void act("task-new", () => port.rota.addPrepTasks(week.edition.id, [text], "task", to), w.added, formRefusal(setProblem, formWords("task"))).then((ok) => ok && setText(""));
  };

  return (
    <section aria-labelledby={`${id}-title`} data-prep-list="task" className={`${CARD} space-y-3 sm:p-4`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 id={`${id}-title`} className="font-display text-lg font-bold text-navy">
          {w.title}
        </h4>
        {all.length > 0 && (
          <span data-prep-count data-prep-done="" className="text-sm text-ink-soft">
            {w.count(done, all.length)}
          </span>
        )}
      </div>
      <p className="text-sm text-ink-soft">
        המשימות מחולקות לפי מכינה. לכל מכינה: «העתקה» — טקסט מוכן לשליחה בוואטסאפ, ו«הדפסה» — דף משלה.
      </p>
      {all.length === 0 && <p className="text-sm text-ink-soft">{w.empty}</p>}
      {cohorts.length === 0 && <p className="text-sm text-ink-soft">עוד אין מכינות: מוסיפים אותן בדף «מכינות», ואז מחלקים להן את המשימות.</p>}
      <div className="space-y-3">
        {lists.map((g) => (
          <CohortTasks key={g.cohort?.id ?? "none"} ctx={ctx} list={g} cohorts={cohorts} focus={focus} />
        ))}
      </div>
      {mayWrite && (
        <>
          <form aria-label={w.newLabel} onSubmit={add} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <label htmlFor={`${id}-new`} className="mb-1 block text-sm font-bold text-ink">
                {w.newLabel}
              </label>
              <input id={`${id}-new`} value={text} onChange={(ev) => setText(ev.target.value)} maxLength={200} className={INPUT} />
            </div>
            <CohortSelect id={`${id}-cohort`} cohorts={cohorts} value={cohort} onChange={setCohort} />
            <Button kind="primary" type="submit" busy={busy === "task-new"}>
              הוספה
            </Button>
          </form>
          <Problem>{problem}</Problem>
          <Paste ctx={ctx} kind="task" cohorts={cohorts} />
        </>
      )}
    </section>
  );
}

/** «מכינה» beside a new task or a paste: «בלי מכינה» or one of the cohorts, in their order. */
function CohortSelect({ id, cohorts, value, onChange }: { id: string; cohorts: readonly RotaCohort[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="w-48 min-w-0 shrink-0">
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-ink">
        מכינה
      </label>
      <select id={id} value={value} onChange={(ev) => onChange(ev.target.value)} className="min-h-11 w-full rounded-lg border border-line bg-card px-2 text-base">
        <option value="">{NO_COHORT}</option>
        {cohorts.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** One cohort's list: its heading and count, «העתקה» and «הדפסה», and its tasks (numbered by their place in it). */
function CohortTasks({ ctx, list, cohorts, focus }: { ctx: RotaCtx; list: CohortPrep; cohorts: readonly RotaCohort[]; focus: ReturnType<typeof useFocusBack> }) {
  const { port, week, data, act, mayWrite, notify } = ctx;
  const id = useId();
  const c = list.cohort;
  const name = cohortName(c);
  const [shown, setShown] = useState<string | null>(null);
  const copy = async () => {
    if (!c) return;
    const text = cohortPrepText(data, c.id, week.edition.label);
    try {
      await navigator.clipboard.writeText(text);
      setShown(null);
      notify("ok", "הטקסט הועתק");
    } catch {
      // no clipboard (an old browser, a permission): the text, shown to copy by hand
      setShown(text);
      notify("error", "לא הצלחנו להעתיק. הטקסט מוצג מתחת לרשימה: אפשר להעתיק אותו משם.");
    }
  };
  const moved = (t: RotaPrepTask, to: string) =>
    void act(`prep-cohort-${t.id}`, () => port.rota.updatePrepTask(t.id, { cohort_id: to ? Number(to) : null }), null).then(() => focus.back(`cohort-${t.id}`));
  return (
    <section aria-labelledby={`${id}-name`} data-prep-cohort={c?.letter ?? ""} className="space-y-2 rounded-lg border border-sage/70 p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h5 id={`${id}-name`} className="font-bold text-navy">
          {name}
        </h5>
        <span data-prep-cohort-count className="text-sm text-ink-soft">
          {list.tasks.length === 0 ? "אין משימות" : doneOf(list.tasks)}
        </span>
        {c && list.tasks.length > 0 && (
          <div className="flex flex-wrap gap-2 sm:ms-auto">
            <Button kind="secondary" className="text-sm" onClick={() => void copy()} aria-label={`העתקה: ${name}`}>
              העתקה
            </Button>
            <Link to={cohortPrintPath(c.id)} aria-label={`הדפסה: ${name}`} className={LINK_BUTTON}>
              הדפסה
            </Link>
          </div>
        )}
      </div>
      <PrepRows ctx={ctx} kind="task" rows={list.tasks} nameOf={(n) => `${name}, משימה ${n}`} cohorts={cohorts} onCohort={mayWrite ? moved : null} focus={focus} />
      {shown != null && (
        <div className="space-y-1">
          <label htmlFor={`${id}-text`} className="block text-sm font-bold text-ink">
            הטקסט של {name}
          </label>
          <textarea id={`${id}-text`} readOnly value={shown} rows={Math.min(12, shown.split("\n").length + 1)} onFocus={(ev) => ev.target.select()} className={`${INPUT} py-2`} />
        </div>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ the shopping list (v19, no cohort)

function Items({ ctx }: { ctx: RotaCtx }) {
  const { port, week, data, busy, act, mayWrite } = ctx;
  const w = WORDS.item;
  const id = useId();
  const focus = useFocusBack();
  const rows = prepInOrder(data, "item");
  const [text, setText] = useState("");
  const [qty, setQty] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const done = rows.filter((t) => t.done).length;

  const add = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    const row = { text, qty: qty.trim() ? qty : null };
    void act("item-new", () => port.rota.addPrepTasks(week.edition.id, [row], "item"), w.added, formRefusal(setProblem, formWords("item"))).then((ok) => {
      if (!ok) return;
      setText("");
      setQty("");
    });
  };

  return (
    <section aria-labelledby={`${id}-title`} data-prep-list="item" className={`${CARD} space-y-3 sm:p-4`}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h4 id={`${id}-title`} className="font-display text-lg font-bold text-navy">
          {w.title}
        </h4>
        {rows.length > 0 && (
          <span data-prep-count className="text-sm text-ink-soft">
            {w.count(done, rows.length)}
          </span>
        )}
      </div>
      {rows.length === 0 && <p className="text-sm text-ink-soft">{w.empty}</p>}
      <PrepRows ctx={ctx} kind="item" rows={rows} nameOf={(n) => `${w.one} ${n}`} cohorts={[]} onCohort={null} focus={focus} />
      {mayWrite && (
        <>
          <form aria-label={w.newLabel} onSubmit={add} className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-56">
              <label htmlFor={`${id}-new`} className="mb-1 block text-sm font-bold text-ink">
                {w.newLabel}
              </label>
              <input id={`${id}-new`} value={text} onChange={(ev) => setText(ev.target.value)} maxLength={200} className={INPUT} />
            </div>
            <div className="w-36 min-w-0 shrink-0">
              <label htmlFor={`${id}-qty`} className="mb-1 block text-sm font-bold text-ink">
                כמות
              </label>
              <input id={`${id}-qty`} value={qty} onChange={(ev) => setQty(ev.target.value)} maxLength={40} className={INPUT} />
            </div>
            <Button kind="primary" type="submit" busy={busy === "item-new"}>
              הוספה
            </Button>
          </form>
          <Problem>{problem}</Problem>
          <Paste ctx={ctx} kind="item" cohorts={[]} />
        </>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ the rows of a list

/**
 * A list's rows: its number, the text (an item's quantity), v23 a task's «מכינה», the tick, and for those who write
 * «למעלה» / «למטה» inside this list, «עריכה», «מחיקה» behind a Confirm.
 */
function PrepRows({ ctx, kind, rows, nameOf, cohorts, onCohort, focus }: {
  ctx: RotaCtx;
  kind: PrepKind;
  rows: readonly RotaPrepTask[];
  /** The row's name in its buttons' labels («מכינה לדוגמה א, משימה 2», «פריט 3»). */
  nameOf: (n: number) => string;
  cohorts: readonly RotaCohort[];
  /** v23: a task's cohort changed (null — no «מכינה» field: an item, or one who only reads). */
  onCohort: ((t: RotaPrepTask, to: string) => void) | null;
  focus: ReturnType<typeof useFocusBack>;
}) {
  const { port, busy, act, mayWrite } = ctx;
  const w = WORDS[kind];
  const [editing, setEditing] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const k = (s: string) => `${kind}-${s}`;

  /** «למעלה» / «למטה»: only the rows whose number changed are written (prepMoves, inside this list). */
  const move = async (t: RotaPrepTask, by: -1 | 1, key: string) => {
    const changes = prepMoves(rows, t.id, by);
    if (changes.length === 0) return;
    await act(
      key,
      async () => {
        for (const c of changes) await port.rota.updatePrepTask(c.id, { sort: c.sort });
      },
      null,
    );
    focus.back(key);
  };

  if (rows.length === 0) return null;
  return (
    <ol aria-label={w.listLabel} className="divide-y divide-sage/60">
      {rows.map((t, i) => {
        const n = i + 1;
        const name = nameOf(n);
        if (editing === t.id) {
          return (
            <li key={t.id} className="py-2">
              <PrepEdit
                kind={kind}
                name={name}
                initial={t}
                busy={busy === k(`edit-${t.id}`)}
                onCancel={() => setEditing(null)}
                onSave={async (v, refused) => {
                  if (await act(k(`edit-${t.id}`), () => port.rota.updatePrepTask(t.id, kind === "item" ? { text: v.text, qty: v.qty } : { text: v.text }), w.saved, refused)) setEditing(null);
                }}
              />
            </li>
          );
        }
        return (
          <li key={t.id} {...(kind === "task" ? { "data-prep": n } : { "data-prep-item": n })} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
            <span className="w-7 shrink-0 text-end font-bold text-navy tabular-nums">{n}.</span>
            <span className={`min-w-0 flex-1 basis-48 break-words ${t.done ? "text-ink-soft line-through" : ""}`}>
              {t.text}
              {kind === "item" && t.qty != null && (
                <span data-qty={t.qty} className="ms-2 text-sm text-ink-soft">
                  · כמות: {t.qty}
                </span>
              )}
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {kind === "task" && onCohort && (
                <select
                  aria-label={`מכינה: ${name}`}
                  ref={focus.ref(`cohort-${t.id}`)}
                  value={t.cohort_id ?? ""}
                  onChange={(ev) => onCohort(t, ev.target.value)}
                  className="min-h-11 max-w-48 rounded-lg border border-line bg-card px-2 text-sm"
                >
                  <option value="">{NO_COHORT}</option>
                  {cohorts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
              <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-navy"
                  checked={t.done}
                  disabled={!mayWrite}
                  onChange={(ev) => void act(`prep-done-${t.id}`, () => port.rota.updatePrepTask(t.id, { done: ev.target.checked }), null)}
                  aria-label={`${w.tick}: ${name}`}
                />
                {w.tick}
              </label>
              {mayWrite && deleting !== t.id && (
                <>
                  <Button kind="quiet" keepFocus disabled={i === 0} ref={focus.ref(`up-${t.id}`)} busy={busy === `up-${t.id}`} onClick={() => void move(t, -1, `up-${t.id}`)} aria-label={`הזזה למעלה: ${name}`}>
                    למעלה
                  </Button>
                  <Button kind="quiet" keepFocus disabled={i === rows.length - 1} ref={focus.ref(`down-${t.id}`)} busy={busy === `down-${t.id}`} onClick={() => void move(t, 1, `down-${t.id}`)} aria-label={`הזזה למטה: ${name}`}>
                    למטה
                  </Button>
                  <Button kind="quiet" onClick={() => setEditing(t.id)} aria-label={`עריכה: ${name}`}>
                    עריכה
                  </Button>
                  <Button kind="danger" ref={focus.ref(`delete-${t.id}`)} onClick={() => setDeleting(t.id)} aria-label={`מחיקה: ${name}`}>
                    מחיקה
                  </Button>
                </>
              )}
            </div>
            {deleting === t.id && (
              <div className="basis-full">
                <Confirm
                  text={<>למחוק את {name}?</>}
                  confirm="מחיקה"
                  busy={busy === `delete-prep-${t.id}`}
                  onConfirm={() =>
                    void act(`delete-prep-${t.id}`, () => port.rota.deletePrepTask(t.id), w.deleted).then((ok) => {
                      setDeleting(null);
                      if (!ok) focus.back(`delete-${t.id}`);
                    })
                  }
                  onCancel={() => {
                    setDeleting(null);
                    focus.back(`delete-${t.id}`);
                  }}
                />
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function PrepEdit({ kind, name, initial, busy, onSave, onCancel }: {
  kind: PrepKind;
  name: string;
  initial: Pick<RotaPrepTask, "text" | "qty">;
  busy: boolean;
  onSave: (v: { text: string; qty: string | null }, refused: (code: string | null) => boolean) => Promise<void>;
  onCancel: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(initial.text);
  const [qty, setQty] = useState(initial.qty ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      aria-label={`עריכת ${name}`}
      onSubmit={(ev) => {
        ev.preventDefault();
        setProblem(null);
        void onSave({ text, qty: qty.trim() ? qty : null }, formRefusal(setProblem, formWords(kind)));
      }}
      className="space-y-2 rounded-lg bg-sand-soft p-3"
    >
      <label htmlFor={`${id}-text`} className="block text-sm font-bold text-ink">
        {name}
      </label>
      <input id={`${id}-text`} value={text} onChange={(ev) => setText(ev.target.value)} maxLength={200} className={INPUT} />
      {kind === "item" && (
        <>
          <label htmlFor={`${id}-qty`} className="block text-sm font-bold text-ink">
            כמות
          </label>
          <input id={`${id}-qty`} value={qty} onChange={(ev) => setQty(ev.target.value)} maxLength={40} className={`${INPUT} max-w-60`} />
        </>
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

/** «כמה יתווספו», in each list's words. */
function countWords(kind: PrepKind, n: number): { preview: string; done: string } {
  if (kind === "task") return n === 1 ? { preview: "תתווסף משימה אחת, אחרי האחרונה.", done: "נוספה משימה אחת" } : { preview: `יתווספו ${n} משימות, אחרי האחרונה.`, done: `נוספו ${n} משימות` };
  return n === 1 ? { preview: "יתווסף פריט אחד, אחרי האחרון.", done: "נוסף פריט אחד" } : { preview: `יתווספו ${n} פריטים, אחרי האחרון.`, done: `נוספו ${n} פריטים` };
}

/**
 * «הדבקת רשימה» / «הדבקת רשימת קניות»: last year's list as pasted — what will be added is counted before it is; v23 the
 * tasks into the cohort chosen beside it (none: «בלי מכינה»).
 */
function Paste({ ctx, kind, cohorts }: { ctx: RotaCtx; kind: PrepKind; cohorts: readonly RotaCohort[] }) {
  const { port, week, busy, act } = ctx;
  const id = useId();
  const [text, setText] = useState("");
  const [cohort, setCohort] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  let parsed: (string | { text: string; qty: string | null })[] | null = null;
  let refused: string | null = null;
  try {
    parsed = text.trim() ? (kind === "item" ? parsePrepItems(text) : parsePrepList(text)) : null;
  } catch (e) {
    const tooLong = kind === "item" ? "הרשימה ארוכה מדי: עד 200 שורות, עד 200 תווים לפריט ועד 40 לכמות." : "הרשימה ארוכה מדי: עד 200 שורות, ועד 200 תווים בשורה.";
    const code = e instanceof CommandError ? e.code : null;
    refused = code === "bad_value" ? tooLong : code === "rota_contact_in_text" ? PREP_CONTACT_WORDS.rota_contact_in_text : errorMessage(code);
  }
  const key = `paste-${kind}`;
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    setProblem(null);
    if (!parsed || refused) return;
    const list = parsed;
    const to = kind === "task" && cohort ? Number(cohort) : null;
    void act(key, () => port.rota.addPrepTasks(week.edition.id, list, kind, to), countWords(kind, list.length).done, formRefusal(setProblem, PREP_CONTACT_WORDS)).then((ok) => ok && setText(""));
  };
  const hint =
    kind === "item"
      ? "שורה לכל פריט. את הכמות כותבים אחרי טאב (כמו עמודה שנייה בגיליון). המספור בתחילת השורה יורד, ושורות ריקות לא נספרות. בלי טלפונים ומיילים."
      : "שורה לכל משימה. המספור בתחילת השורה יורד, ושורות ריקות לא נספרות. בלי טלפונים ומיילים.";
  const title = kind === "item" ? "הדבקת רשימת קניות" : "הדבקת רשימה";
  return (
    <Fold title={title} size="sm">
      <form aria-label={title} onSubmit={submit} className="space-y-2">
        <label htmlFor={`${id}-paste`} className="block text-sm text-ink-soft">
          {hint}
        </label>
        <textarea id={`${id}-paste`} value={text} onChange={(ev) => setText(ev.target.value)} rows={6} className={`${INPUT} py-2`} />
        {kind === "task" && <CohortSelect id={`${id}-cohort`} cohorts={cohorts} value={cohort} onChange={setCohort} />}
        {parsed && !refused && <p className="text-sm text-ink-soft">{countWords(kind, parsed.length).preview}</p>}
        <Problem>{refused ?? problem}</Problem>
        <Button kind="primary" type="submit" keepFocus disabled={!parsed || !!refused} busy={busy === key}>
          {kind === "item" ? "הוספת הפריטים" : "הוספת הרשימה"}
        </Button>
      </form>
    </Fold>
  );
}
