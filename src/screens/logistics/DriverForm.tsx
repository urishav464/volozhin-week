// The arrangement of a transport, on the board (the reset, phase 3; v25 — logistics' own, no approval): the driver's
// name and phone and the pickup time — set_transport_driver's side only (never the address, which is the handler's).
// «סידור ההסעה» needs a name and a time (arrangePatch: the database refuses an arranged row without them, so the form
// says so beside its fields first) and makes the transport «סודרה»; on an arranged one «שמירה» sends what changed. Only
// what changed is sent; cleaned first, as the database cleans (cleanTransportDriver: a phone of at least six digits), so
// a refusal is said beside its field. The lesson page never shows this form: only logistics close a transport (v25).
// v20 — two suggestion lists (lanes.ts driverSuggestions; the owner's «הצעה: נהג/ת מהמשמרת»): «במשמרת בשעת האיסוף»
// (a click fills «שם הנהג/ת») and «אחריות של מכינה» (a click fills «צוות מכינת X — איש/אשת קשר: Y» and — only for whom
// app.may_see_rota_contacts lets read it, fetched on that click, one call — the contact's phone into «טלפון הנהג/ת»).
// Every pick sets the phone too (the review): a pick that puts ANOTHER name in the field and fills no phone empties
// «טלפון הנהג/ת», so the phone of whoever was there before (the saved driver, an earlier pick) is never saved under
// another name. A pick of the name already in the field (the last review) changes no person, so the phone stays — the
// saved driver's, or one typed — unless the pick has a phone of its own to fill (a cohort's contact).
// A pick only fills the fields: typing by hand stays, and nothing is sent before the button.
// The patch is against the row the form OPENED on (the last review): the board reads the transports again while the form
// is open (useTransports — the tab back in view, every two minutes), and a field this form never touched must never
// undo what another device saved meanwhile; a line says the row changed elsewhere (`movedOn`).
import { type FormEvent, useId, useMemo, useRef, useState } from "react";
import { CommandError, type TransportDriverPatch } from "../../data/commands";
import type { DataPort } from "../../data/port";
import { isCohortContact } from "../../data/rota";
import { cleanTransportDriver, STAGE_LIMITS } from "../../data/stageRules";
import { pickupInput } from "../../domain/pickup";
import { fmt, fmtRange, nightLabel } from "../../domain/time";
import { errorMessage } from "../../errors";
import { Button, Field, INPUT } from "../settings/kit";
import { Problem } from "../stages/parts";
import { type ArrangeBase, arrangePatch, type CohortPick, type DriverSuggestions } from "./lanes";

/** Once «סודרה», the escort's link shows the driver, and the lesson page says it — said where it is arranged. */
export const ARRANGED_NOTE = "כשההסעה מסודרת, דף המלווה מציג את השם והטלפון של הנהג/ת, ובדף השיעור רואים שהיא סודרה ומי הנהג/ת.";

/** What «סידור ההסעה» needs, said beside the form before anything is sent. */
export const NEED_DRIVER = "כדי לסדר את ההסעה צריך שם נהג/ת.";
export const NEED_TIME = "כדי לסדר את ההסעה צריך שעת איסוף.";

/** What the form suggests: the lists (null while the rota loads), whether the rota failed, and the contact's phone for whom may read it. */
export interface DriverSuggest {
  lists: DriverSuggestions | null;
  failed?: boolean;
  /** Only where app.may_see_rota_contacts would give any (maySeeRotaContacts): a cohort's contact's phone, read on the click. */
  phoneFor?: (cohortId: number) => Promise<string | null>;
}

/**
 * A cohort's contact's phone, read when a cohort is picked — one port.rota.contacts call per click, nothing kept: only
 * while `allowed` (maySeeRotaContacts ≡ app.may_see_rota_contacts; the database decides again, row by row), else none.
 */
export function useCohortPhone(port: DataPort, editionId: number, allowed: boolean): DriverSuggest["phoneFor"] {
  return useMemo(
    () =>
      allowed
        ? async (cohortId: number) => {
            const rows = await port.rota.contacts(editionId);
            return rows.filter(isCohortContact).find((r) => r.cohort_id === cohortId)?.phone ?? null;
          }
        : undefined,
    [port, editionId, allowed],
  );
}

export function ArrangeForm({
  label,
  d,
  lessonStart,
  busy,
  onSave,
  onClose,
  suggest,
}: {
  /** Whose transport (the speaker, or the lesson's title) — the form's name for a screen reader. */
  label: string;
  d: ArrangeBase;
  /** The lesson's start: the time typed is placed on its grid day (pickupMin). */
  lessonStart: number;
  busy: boolean;
  /** Sends the patch (set_transport_driver); `onRefused` keeps a field's refusal beside the field. */
  onSave: (patch: TransportDriverPatch, onRefused: (code: string | null) => boolean) => Promise<boolean>;
  /** Closes the form (saved, nothing to save, or «ביטול»). */
  onClose: () => void;
  /** v20: who could drive (the board). */
  suggest?: DriverSuggest;
}) {
  const id = useId();
  // the row as the form opened on it: what «only what changed» is measured against, whatever is read meanwhile
  const [base] = useState<ArrangeBase>(() => ({
    driver_name: d.driver_name, driver_phone: d.driver_phone, pickup_time: d.pickup_time, pickup_min: d.pickup_min, arranged: d.arranged,
    pickup_address: d.pickup_address, transport: d.transport,
  }));
  const [name, setName] = useState(d.driver_name ?? "");
  // the review (L3): the address and the kind, logistics' to fix without wiping the driver (when the board gives them)
  const [address, setAddress] = useState(d.pickup_address ?? "");
  const [kind, setKind] = useState(d.transport);
  const [phone, setPhone] = useState(d.driver_phone ?? "");
  const [time, setTime] = useState(pickupInput(d.pickup_time));
  const [problem, setProblem] = useState<string | null>(null);
  // this form's own save reads the board again before it closes: never «השתנו במכשיר אחר» for that
  const [sending, setSending] = useState(false);
  const changedElsewhere = !sending && movedOn(base, d);
  // a pickup an older screen wrote as words («אחרי השיעור»): shown beside the time input, which cannot hold it
  const oldWords = d.pickup_time && pickupInput(d.pickup_time) === "" ? d.pickup_time : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(null);
    const { patch, missing } = arrangePatch(base, { name, phone, time, ...(base.transport ? { address, kind } : {}) }, lessonStart);
    if (missing) return setProblem(missing === "name" ? NEED_DRIVER : NEED_TIME);
    if (Object.keys(patch).length === 0) return onClose();
    try {
      cleanTransportDriver(patch);
    } catch (err) {
      setProblem(errorMessage(err instanceof CommandError ? err.code : "bad_value"));
      return;
    }
    setSending(true);
    const ok = await onSave(patch, (code) => {
      if (code !== "bad_phone" && code !== "bad_value") return false;
      setProblem(errorMessage(code));
      return true;
    });
    if (ok) return onClose();
    setSending(false);
  };
  return (
    <form onSubmit={(e) => void submit(e)} aria-label={`${base.arranged ? "עריכת הסידור" : "סידור ההסעה"}: ${label}`} className="space-y-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id={`${id}-name`} label="שם הנהג/ת">
          <input
            id={`${id}-name`}
            value={name}
            maxLength={STAGE_LIMITS.driver_name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={problem === NEED_DRIVER ? true : undefined}
            className={INPUT}
            autoComplete="off"
            autoFocus
          />
        </Field>
        <Field id={`${id}-phone`} label="טלפון הנהג/ת">
          <input
            id={`${id}-phone`}
            type="tel"
            inputMode="tel"
            dir="ltr"
            value={phone}
            maxLength={STAGE_LIMITS.driver_phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={problem && problem !== NEED_DRIVER && problem !== NEED_TIME ? true : undefined}
            aria-describedby={problem ? `${id}-problem` : undefined}
            className={INPUT}
            autoComplete="off"
          />
        </Field>
        <Field id={`${id}-time`} label="שעת איסוף" hint={oldWords ? <>נרשם בבקשה: «{oldWords}»</> : undefined}>
          <input
            id={`${id}-time`}
            type="time"
            step={300}
            dir="ltr"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            aria-invalid={problem === NEED_TIME ? true : undefined}
            aria-describedby={oldWords ? `${id}-time-hint` : undefined}
            className={`${INPUT} tabular-nums`}
          />
        </Field>
      </div>
      {base.transport && kind && (
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Field id={`${id}-addr`} label="כתובת איסוף">
            <input id={`${id}-addr`} value={address} maxLength={STAGE_LIMITS.pickup_address} onChange={(e) => setAddress(e.target.value)} className={INPUT} autoComplete="off" />
          </Field>
          <Field id={`${id}-kind`} label="סוג ההסעה">
            <select id={`${id}-kind`} value={kind} onChange={(e) => setKind(e.target.value as "one_way" | "round_trip")} className={INPUT}>
              <option value="one_way">הלוך</option>
              <option value="round_trip">הלוך ושוב</option>
            </select>
          </Field>
        </div>
      )}
      {suggest && <Suggestions suggest={suggest} name={name} phone={phone} onName={setName} onPhone={setPhone} />}
      <p className="text-xs text-ink-soft">{ARRANGED_NOTE}</p>
      {changedElsewhere && (
        <p role="status" data-driver-moved-on className="rounded-lg border border-line bg-sand-soft p-2 text-sm text-ink">
          {MOVED_ON_NOTE}
        </p>
      )}
      {problem && <Problem id={`${id}-problem`}>{problem}</Problem>}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" busy={busy} busyLabel="שומר…">
          {base.arranged ? "שמירה" : "סידור ההסעה"}
        </Button>
        <Button onClick={onClose}>ביטול</Button>
      </div>
    </form>
  );
}

/** Said in the form when the row it opened on was saved differently elsewhere meanwhile (the last review). */
export const MOVED_ON_NOTE = "פרטי ההסעה השתנו במכשיר אחר מאז שהטופס נפתח. השמירה שולחת רק את מה ששונה כאן. כדי לראות מה נשמר — «ביטול», ופותחים שוב.";

/** Was the row saved differently since the form opened on `base` (a read of the board while the form is open)? */
export function movedOn(base: ArrangeBase, now: ArrangeBase): boolean {
  return (
    (base.driver_name ?? null) !== (now.driver_name ?? null) ||
    (base.driver_phone ?? null) !== (now.driver_phone ?? null) ||
    base.arranged !== now.arranged ||
    (base.pickup_time ?? null) !== (now.pickup_time ?? null) ||
    (base.pickup_min ?? null) !== (now.pickup_min ?? null) ||
    (base.pickup_address ?? null) !== (now.pickup_address ?? null) ||
    (base.transport ?? null) !== (now.transport ?? null)
  );
}

/** Is a pick's name the one already in the field (as «שמירה» reads it: trimmed)? Then the pick changes no person. */
export function sameDriver(field: string, picked: string): boolean {
  return field.trim() !== "" && field.trim() === picked.trim();
}

/** Would «שמירה» take this as the driver's phone (cleanTransportDriver: one line, at least six digits)? */
function phoneOk(phone: string): boolean {
  try {
    cleanTransportDriver({ driver_phone: phone });
    return true;
  } catch {
    return false;
  }
}

const PICK = "inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-navy/40 bg-card px-3 text-start text-sm font-semibold text-navy break-words hover:bg-accent-soft";

/** What the status line adds when a pick of the name already in the field leaves a phone as it was. */
export const PHONE_KEPT = "השם כבר בשדה, והטלפון שבשדה נשאר.";

/**
 * The two lists; a pick fills the fields, and a line says what it filled (read out, the focus stays on the pick). Every
 * pick of another name sets both fields: with no phone to fill it empties «טלפון הנהג/ת» (the review) — another person's
 * phone never stays beside the new name. A pick of the name already there (`sameDriver`) keeps a phone in the field
 * unless it brings one of its own (the last review).
 */
function Suggestions({
  suggest,
  name,
  phone: current,
  onName,
  onPhone,
}: {
  suggest: DriverSuggest;
  /** The fields as they are now: a pick of the same name changes no person. */
  name: string;
  phone: string;
  onName: (v: string) => void;
  onPhone: (v: string) => void;
}) {
  const id = useId();
  const [said, setSaid] = useState("");
  const last = useRef(0);
  const { lists, failed, phoneFor } = suggest;
  const pickCohort = async (c: CohortPick) => {
    const n = ++last.current;
    // the same person picked again, with a phone beside it: kept unless the contact's phone comes to take its place
    const keep = sameDriver(name, c.fill) && current.trim() !== "";
    const or = (typing: string) => (keep ? PHONE_KEPT : typing);
    onName(c.fill);
    if (!keep) onPhone(""); // until the contact's phone comes (if it does): never the one of whoever was there before
    if (!phoneFor) return setSaid(`מולא שם הנהג/ת: ${c.fill}. ${or("את הטלפון מקלידים.")}`);
    setSaid(`מולא שם הנהג/ת: ${c.fill}. טוען את הטלפון של איש/אשת הקשר…`);
    try {
      const phone = await phoneFor(c.cohort.id);
      if (n !== last.current) return;
      if (!phone) return setSaid(`מולא שם הנהג/ת. לאיש/אשת הקשר של ${c.cohort.name} לא שמור טלפון — ${or("אפשר להקליד.")}`);
      // only what «שמירה» would take (a phone of at least six digits, as the database cleans it)
      if (!phoneOk(phone)) return setSaid(`מולא שם הנהג/ת. הטלפון השמור של איש/אשת הקשר של ${c.cohort.name} לא נראה כמו מספר טלפון — ${or("אפשר להקליד.")}`);
      onPhone(phone);
      setSaid(`מולאו השם והטלפון של איש/אשת הקשר של ${c.cohort.name}.`);
    } catch {
      if (n === last.current) setSaid(`מולא שם הנהג/ת. לא הצלחנו לטעון את הטלפון — ${or("אפשר להקליד.")}`);
    }
  };
  const pickStaff = (who: string) => {
    last.current++;
    const fill = who.slice(0, STAGE_LIMITS.driver_name);
    // the site keeps no staff member's phone: typed by hand — never the one before, but the same person's stays
    const keep = sameDriver(name, fill) && current.trim() !== "";
    onName(fill);
    if (!keep) onPhone("");
    setSaid(`מולא שם הנהג/ת: ${who}. ${keep ? PHONE_KEPT : "את הטלפון מקלידים."}`);
  };
  const at = lists?.at;
  const night = at ? nightLabel(at.day, at.min) : null;
  return (
    <div role="group" aria-labelledby={`${id}-title`} data-driver-suggestions className="space-y-2 rounded-lg border border-line bg-card p-3">
      <p id={`${id}-title`} className="text-sm font-bold text-ink">
        הצעות — לחיצה ממלאת את הפרטים, ואפשר גם להקליד
      </p>
      {lists == null ? (
        <p className="text-sm text-ink-soft">{failed ? "לא הצלחנו לטעון את משמרות הצוות והמכינות. אפשר להקליד." : "טוען הצעות…"}</p>
      ) : at == null ? (
        <p className="text-sm text-ink-soft">אין שעת איסוף, ולכן אין הצעות.</p>
      ) : (
        <>
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              במשמרת בשעת האיסוף{" "}
              <span className="font-normal text-ink-soft">
                (<bdi dir="ltr">{fmt(at.min)}</bdi>
                {night ? `, ${night}` : ""} עד תחילת השיעור)
              </span>
            </p>
            {lists.staff.length === 0 ? (
              <p className="text-sm text-ink-soft">אין אנשי צוות במשמרת בשעות האלה.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {lists.staff.map((p) => (
                  <li key={p.shift.id} className="min-w-0">
                    <button
                      type="button"
                      data-suggest-staff={p.shift.id}
                      className={PICK}
                      onClick={() => pickStaff(p.who)}
                    >
                      <span className="min-w-0">{p.who}</span>
                      <bdi dir="ltr" className="text-xs font-normal text-ink-soft tabular-nums">
                        {fmtRange(p.shift.start_min, p.shift.end_min)}
                      </bdi>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold">
              אחריות של מכינה <span className="font-normal text-ink-soft">(מכינות שהצוות שלהן יכול להסיע ונמצאות בקמפוס במשמרת הזו)</span>
            </p>
            {lists.cohorts.length === 0 ? (
              <p className="text-sm text-ink-soft">אין מכינה כזו במשמרת הזו.</p>
            ) : (
              <ul className="flex flex-wrap gap-1.5">
                {lists.cohorts.map((c) => (
                  <li key={c.cohort.id} className="min-w-0">
                    <button type="button" data-suggest-cohort={c.cohort.id} className={PICK} onClick={() => void pickCohort(c)}>
                      <span className="min-w-0">{c.fill}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
      <p role="status" className="text-xs text-ink-soft empty:hidden">
        {said}
      </p>
    </div>
  );
}
