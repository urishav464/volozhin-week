// The trainees' list of an edition — «הגדרות ← חניכים» and the escorts' page (/escorts, «לוגיסטיקה ← חניכים ←
// מלווים») draw the same one: by name only (escorts pick from it, and מכריכה לכריכה), the names arriving by pasting a
// column, the preview saying what is new before anything is saved. No contact detail is ever kept here. Deleting a
// trainee who escorts lessons leaves those lessons without an escort (the foreign key sets it null), so the
// confirmation lists them first. It reads and writes through port.settings (the roster's RLS, v21: the edition's admins,
// content and logistics add and rename, its admins and logistics delete, every member reads) — `canEdit` and
// `canDelete` only hide what the database would refuse (src/screens/weekStore.tsx mayWriteRoster, mayDeleteRoster). A
// trainee who is a memorial time's liaison or a מכריכה לכריכה leader is the admins' alone to delete (`deleteRule`): the
// confirmation reads both first and, for anyone else, says so in place of «מחיקה». A name never carries a phone or an
// e-mail (cleanTraineeName ≡ app.roster_guard: `contact_in_text`).
import { type FormEvent, useCallback, useEffect, useId, useMemo, useState } from "react";
import type { EscortedLesson, RosterEntry, SettingsPort } from "../../data/settings";
import type { RosterTies } from "../weekStore";
import { escortLoadText } from "../../domain/escorts";
import { nameKey } from "../../domain/nameKey";
import { byGender } from "../../domain/names";
import { DAY_NAMES, fmtRange } from "../../domain/time";
import type { Gender } from "../../domain/types";
import { errorMessage } from "../../errors";
import { type PasteStatus, parseRosterPaste, pasteColumns, previewPaste } from "../../settings/roster";
import { Badge, Button, CHOICE, CHOICE_OFF, CHOICE_ON, Confirm, Field, Fold, GENDER_LABEL, GenderField, INPUT, LoadError, Loading, Panel, Row, Rows, useFocusBack, useRunner } from "./kit";

type Notify = (kind: "ok" | "error", text: string) => void;

export interface RosterListProps {
  port: SettingsPort;
  editionId: number;
  notify: Notify;
  clear: () => void;
  /** A table on a wide screen, stacked rows on a phone. */
  wide: boolean;
  /** May add and rename (mayWriteRoster): the edition's admins, content and logistics — an archive its admins'. */
  canEdit: boolean;
  /** May delete (mayDeleteRoster): the edition's admins and logistics, «הצעה». Absent: as `canEdit` («הגדרות», the admins'). */
  canDelete?: boolean;
  /** May delete THIS trainee, given their ties (mayDeleteRoster with them). Absent: yes («הגדרות», the admins'). */
  deleteRule?: (ties: RosterTies) => boolean;
  /** The panel's title: «רשימת החניכים» in «הגדרות». */
  title?: string;
  /** Beside each name, how many lessons they escort (escortLoad) — the escorts' page. */
  loads?: ReadonlyMap<number, number>;
  /** After a name was added, changed or deleted: the escorts' page reads the week again. */
  onChanged?: () => Promise<void> | void;
}

const STATUS: Record<PasteStatus, { label: string; tone: "ok" | "muted" }> = {
  new: { label: "חדש", tone: "ok" },
  exists: { label: "כבר ברשימה", tone: "muted" },
  repeat: { label: "כפול בהדבקה", tone: "muted" },
};

export function RosterList({ port, editionId, notify, clear, wide, canEdit, canDelete = canEdit, deleteRule, title = "רשימת החניכים", loads, onChanged }: RosterListProps) {
  const id = useId();
  const [list, setList] = useState<RosterEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState("");

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setList(await port.roster(editionId));
    } catch {
      setFailed(true);
    }
  }, [port, editionId]);
  useEffect(() => {
    setList(null);
    void load();
  }, [load]);
  const changed = useCallback(async () => {
    await load();
    await onChanged?.();
  }, [load, onChanged]);

  if (failed) return <LoadError onRetry={() => void load()} />;
  if (!list) return <Loading />;
  const shown = list.filter((r) => !filter.trim() || r.name_key.includes(nameKey(filter)));
  const item = { port, editionId, notify, clear, wide, canEdit, canDelete, deleteRule, loads, onChanged: changed };
  return (
    <Panel title={title} aside={<span aria-live="polite">{list.length === 1 ? "חניך/ה אחד/ת" : `${list.length} חניכים`}</span>}>
      {list.length === 0 ? (
        <p className="text-ink-soft">הרשימה ריקה.</p>
      ) : (
        <>
          {list.length > 8 && (
            <div className="mb-3 max-w-sm">
              <label htmlFor={`${id}-filter`} className="sr-only">
                חיפוש ברשימה
              </label>
              <input id={`${id}-filter`} type="search" className={INPUT} placeholder="חיפוש ברשימה" value={filter} onChange={(e) => setFilter(e.target.value)} />
            </div>
          )}
          <Rows label="רשימת החניכים" head={loads ? ["שם", "מגדר", "מלווה"] : ["שם", "מגדר"]} wide={wide}>
            {shown.map((r) => (
              <RosterItem key={r.id} r={r} {...item} />
            ))}
          </Rows>
          {shown.length === 0 && <p className="mt-2 text-sm text-ink-soft">אין שם שמתאים לחיפוש.</p>}
        </>
      )}
      {/* names are pasted once a season: under the list, folded — open while the list is empty */}
      {canEdit && <PasteNames key={editionId} port={port} editionId={editionId} existing={list} notify={notify} clear={clear} onAdded={changed} />}
    </Panel>
  );
}

function PasteNames({ port, editionId, existing, notify, clear, onAdded }: { port: SettingsPort; editionId: number; existing: RosterEntry[]; notify: Notify; clear: () => void; onAdded: () => Promise<void> }) {
  const { busy, run } = useRunner(notify, clear);
  // where the fold starts, once: the first names pasted do not close it under the hand that pasted them
  const [startOpen] = useState(existing.length === 0);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  const id = useId();
  // From a spreadsheet one column is read in every row — the likeliest by default, another if the admin picks it.
  const cols = useMemo(() => pasteColumns(text), [text]);
  const column = picked != null && cols.columns.some((c) => c.index === picked) ? picked : cols.best;
  const preview = useMemo(() => previewPaste(parseRosterPaste(text, column), new Set(existing.map((r) => r.name_key))), [text, column, existing]);
  const fresh = preview.filter((p) => p.status === "new").map((p) => p.name);
  const count = (s: PasteStatus) => preview.filter((p) => p.status === s).length;
  const exists = count("exists");
  const repeat = count("repeat");

  const save = async (e: FormEvent) => {
    e.preventDefault();
    let added = 0;
    const ok = await run(
      "add",
      async () => {
        added = await port.addRoster(
          editionId,
          fresh.map((n) => ({ full_name: n.full_name, gender: n.gender })),
        );
      },
      null,
    );
    if (ok) {
      notify("ok", added === 1 ? "נוסף שם אחד לרשימה" : `נוספו ${added} שמות לרשימה`);
      setText("");
      setPicked(null);
      await onAdded();
    }
  };

  return (
    <Fold title="+ הדבקת שמות" defaultOpen={startOpen} className="mt-2">
      <form onSubmit={save} className="space-y-3">
        <Field
          id={`${id}-paste`}
          label="הדבקת שמות"
          hint="שם בכל שורה. אפשר להעתיק עמודה מגיליון, גם עם עמודת מגדר (ז/נ). טלפונים ומיילים שמודבקים יחד לא נשמרים."
        >
          <textarea
            id={`${id}-paste`}
            rows={5}
            className={`${INPUT} py-2 leading-relaxed`}
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby={`${id}-paste-hint`}
          />
        </Field>
        {cols.columns.length > 1 && (
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-bold text-ink">מאיזו עמודה לקחת את השמות?</legend>
            <div className="flex flex-wrap gap-1.5">
              {cols.columns.map((c) => (
                <label
                  key={c.index}
                  className={`${CHOICE} min-w-0 max-w-full ${column === c.index ? CHOICE_ON : CHOICE_OFF}`}
                >
                  <input type="radio" name={`${id}-column`} checked={column === c.index} onChange={() => setPicked(c.index)} className="accent-navy" />
                  <span className="min-w-0 truncate">
                    עמודה {c.index + 1}: {c.sample}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {preview.length > 0 && (
          <div>
            <p className="mb-1.5 text-sm" aria-live="polite">
              <b>{fresh.length === 1 ? "שם חדש אחד" : `${fresh.length} חדשים`}</b>
              {exists > 0 && ` · ${exists === 1 ? "אחד כבר ברשימה" : `${exists} כבר ברשימה`}`}
              {repeat > 0 && ` · ${repeat === 1 ? "כפול אחד בהדבקה" : `${repeat} כפולים בהדבקה`}`}
            </p>
            <ul aria-label="תצוגה מקדימה" className="max-h-64 divide-y divide-sage/60 overflow-y-auto rounded-lg border border-line bg-paper-light">
              {preview.map((p, i) => (
                <li key={i} className={`flex min-w-0 items-center gap-2 px-3 py-1.5 ${p.status === "new" ? "" : "text-ink-soft"}`}>
                  <span className="min-w-0 flex-1 break-words">
                    {p.name.full_name}
                    {p.name.gender && <span className="text-ink-soft"> · {GENDER_LABEL[p.name.gender]}</span>}
                  </span>
                  <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button kind="primary" type="submit" busy={busy === "add"} busyLabel="מוסיף…" disabled={fresh.length === 0}>
            {fresh.length === 0 ? "הוספה לרשימה" : fresh.length === 1 ? "הוספת שם אחד" : `הוספת ${fresh.length} שמות`}
          </Button>
          {text && (
            <Button
              onClick={() => {
                setText("");
                setPicked(null);
              }}
            >
              ניקוי
            </Button>
          )}
        </div>
      </form>
    </Fold>
  );
}

function RosterItem({ r, port, editionId, notify, clear, wide, canEdit, canDelete, deleteRule, loads, onChanged }: Omit<RosterListProps, "title"> & { r: RosterEntry; onChanged: () => Promise<void> }) {
  const { busy, run } = useRunner(notify, clear);
  const [mode, setMode] = useState<"view" | "edit" | "delete">("view");
  // «ביטול» takes the confirm (and its focus) away: the row's «מחיקה» takes it back — on a phone, where «מחיקה» is in the
  // edit form the cancel closes, «עריכה», which holds it
  const focusBack = useFocusBack();
  /**
   * The lessons this trainee escorts and whether they lead a מכריכה לכריכה group — read when the delete is asked for, shown
   * before it is confirmed (a read that fails says nothing: the database still refuses what it must).
   */
  const [ties, setTies] = useState<{ escorted: EscortedLesson[]; kkLeader: boolean } | null>(null);
  useEffect(() => {
    if (mode !== "delete") return;
    let live = true;
    setTies(null);
    void Promise.all([port.rosterEscorts(editionId, r.id).catch(() => []), port.rosterLeadsKk(editionId, r.id).catch(() => false)]).then(
      ([escorted, kkLeader]) => live && setTies({ escorted, kkLeader }),
    );
    return () => {
      live = false;
    };
  }, [mode, port, editionId, r.id]);
  const escorted = ties?.escorted ?? null;
  const liaison = !!escorted?.some((l) => l.kind === "memorial");
  const blocked = ties != null && !!deleteRule && !deleteRule({ memorialLiaison: liaison, kkLeader: ties.kkLeader });
  const backFromDelete = () => {
    setMode("view");
    focusBack.back(wide || !canEdit ? "delete" : "edit");
  };
  const [name, setName] = useState(r.full_name);
  const [gender, setGender] = useState<Gender | null>(r.gender);
  const [problem, setProblem] = useState<string | null>(null);
  const id = useId();
  // beside the load (the escorts' page, each value under its column's name on a phone), a gender not given says so
  const cells = [r.full_name, r.gender ? GENDER_LABEL[r.gender] : loads ? "לא צוין" : "", ...(loads ? [<span data-escort-load={loads.get(r.id) ?? 0}>{escortLoadText(loads.get(r.id) ?? 0)}</span>] : [])];

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const ok = await run("save", () => port.updateRoster(r.id, { full_name: name, gender }), "נשמר", (code) => {
      if (code !== "roster_exists" && code !== "name_required" && code !== "contact_in_text") return false;
      setProblem(errorMessage(code));
      return true;
    });
    if (ok) {
      setMode("view");
      await onChanged();
    }
  };
  const remove = async () => {
    const ok = await run("delete", () => port.deleteRoster(r.id), `${r.full_name} הוסר/ה מהרשימה`);
    if (ok) await onChanged();
  };

  if (canEdit && mode === "edit") {
    return (
      <Row
        wide={wide}
        cells={cells}
        labelled={!!loads}
        editing={
          <form onSubmit={save} className="grid gap-3 rounded-xl bg-sand-soft p-3 sm:grid-cols-2" noValidate>
            <Field id={`${id}-name`} label="שם">
              <input id={`${id}-name`} className={INPUT} value={name} maxLength={120} autoFocus onChange={(e) => setName(e.target.value)} />
            </Field>
            <GenderField name={`${id}-gender`} value={gender} onChange={setGender} />
            {problem && (
              <p role="alert" className="text-sm text-bad sm:col-span-2">
                {problem}
              </p>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button kind="primary" type="submit" busy={busy === "save"} busyLabel="שומר…">
                שמירה
              </Button>
              <Button
                onClick={() => {
                  setName(r.full_name);
                  setGender(r.gender);
                  setProblem(null);
                  setMode("view");
                }}
              >
                ביטול
              </Button>
              {canDelete && (
                <Button kind="danger" className="ms-auto" onClick={() => setMode("delete")} aria-label={`מחיקת ${r.full_name}`}>
                  מחיקה
                </Button>
              )}
            </div>
          </form>
        }
      />
    );
  }
  if (canDelete && mode === "delete" && blocked) {
    // a memorial time's liaison or a מכריכה לכריכה leader: the admins' to set, so the admins' to delete — said, not offered
    const why = [liaison && "מלווה של זמן זיכרון", ties.kkLeader && "מעביר/ה במכריכה לכריכה"].filter(Boolean).join(" ו");
    return (
      <Row
        wide={wide}
        cells={cells}
        labelled={!!loads}
        editing={
          <div role="group" aria-label="אישור" data-roster-delete-blocked className="rounded-xl border border-sand bg-sand-soft p-3">
            <p className="mb-2 text-sm text-ink">
              את <b>{r.full_name}</b> מוחק/ת רק המדריך/ה: {why}.
            </p>
            <Button onClick={backFromDelete} autoFocus>
              חזרה
            </Button>
          </div>
        }
      />
    );
  }
  if (canDelete && mode === "delete") {
    return (
      <Row
        wide={wide}
        cells={cells}
        labelled={!!loads}
        editing={
          <Confirm
            text={
              <>
                למחוק את <b>{r.full_name}</b> מרשימת החניכים?
                {escorted == null ? (
                  <span className="mt-1 block text-ink-soft">בודקים אילו שיעורים {byGender(r.gender, "הוא מלווה", "היא מלווה", "הוא/היא מלווה")}…</span>
                ) : escorted.length > 0 ? (
                  <span className="mt-1 block">
                    {byGender(r.gender, "הוא מלווה", "היא מלווה", "הוא/היא מלווה")}{" "}
                    {escorted.length === 1 ? "שיעור אחד, שיישאר בלי מלווה:" : `${escorted.length} שיעורים, שיישארו בלי מלווה:`}
                    <span role="list" aria-label="השיעורים שיישארו בלי מלווה" className="mt-1 block space-y-0.5">
                      {escorted.map((l) => (
                        <span role="listitem" key={l.id} className="block">
                          · {DAY_NAMES[l.day]} <bdi>{fmtRange(l.start_min, l.end_min)}</bdi>
                          {l.title ? ` · ${l.title}` : ""}
                        </span>
                      ))}
                    </span>
                  </span>
                ) : null}
                {ties?.kkLeader && (
                  <span className="mt-1 block">
                    {byGender(r.gender, "הוא מעביר", "היא מעבירה", "הוא/היא מעביר/ה")} קבוצה במכריכה לכריכה, {byGender(r.gender, "ויוסר", "ותוסר", "ויוסר/תוסר")} ממנה.
                  </span>
                )}
              </>
            }
            confirm="מחיקה"
            busy={busy === "delete" || ties == null}
            onConfirm={() => void remove()}
            onCancel={backFromDelete}
          />
        }
      />
    );
  }
  return (
    <Row
      wide={wide}
      cells={cells}
      labelled={!!loads}
      actions={
        (canEdit || canDelete) && (
          <>
            {canEdit && (
              <Button ref={focusBack.ref("edit")} kind="quiet" onClick={() => setMode("edit")} aria-label={`עריכת ${r.full_name}`}>
                עריכה
              </Button>
            )}
            {/* on a phone «מחיקה» is inside «עריכה», so a row of ~61 stays one line (without «עריכה», on its own) */}
            {canDelete && (wide || !canEdit) && (
              <Button ref={focusBack.ref("delete")} kind="danger" onClick={() => setMode("delete")} aria-label={`מחיקת ${r.full_name}`}>
                מחיקה
              </Button>
            )}
          </>
        )
      }
    />
  );
}
