// What the «לוגיסטיקה ← מכינות ותורנויות» pages (and «צוות») share (milestone 7, schema v16): the loaded rota and who may do what in it, one
// way to run a write (its toast, then the rota read again — it is never in Realtime), the problems a form says itself,
// and the small parts every view draws with. The rota is direct writes under RLS (CONTRACT «תורנויות»): the port cleans
// every value first (src/data/rota.ts), so a refusal comes back as a code, said in Hebrew beside the form.
import { type ReactNode, useId, useState } from "react";
import { CommandError } from "../../../data/commands";
import type { DataPort } from "../../../data/port";
import type { RotaData } from "../../../data/rota";
import { codeOf } from "../../../domain/rota";
import type { Week } from "../../../domain/types";
import { errorMessage } from "../../../errors";
import { Button, INPUT, type useFocusBack } from "../../settings/kit";
import type { Notify } from "../../speakers/parts";

/** Runs a write: progress on its button (`key`), a toast, the rota read again — after a refusal too. */
export type Act = (key: string, fn: () => Promise<unknown>, ok: string | null, onRefused?: (code: string | null) => boolean) => Promise<boolean>;

export interface RotaCtx {
  port: DataPort;
  week: Week;
  data: RotaData;
  /** app.may_write_rota: the edition's admins, its logistics team while it is not archived. */
  mayWrite: boolean;
  /** An admin of the edition: the shifts' cuts and names (set_rota_shifts). */
  isAdmin: boolean;
  /** maySeeRotaContacts: the heads' phones may be shown here, behind their switch. */
  phonesAllowed: boolean;
  busy: string | null;
  act: Act;
  notify: Notify;
  /** Re-reads the week (the shifts live in the edition's settings). */
  reloadWeek: () => Promise<void>;
}

/** The codes a rota form says beside itself (anything else is the screen's toast). */
export const FORM_CODES = new Set([
  "name_required", "bad_value", "rota_letter_taken", "rota_group_taken", "rota_duty_exists", "rota_contact_in_text", "bad_phone", "in_use", "outside_week", "rota_group_busy",
  // v20
  "rota_diets_exceed", "cohort_not_helping",
  // v23
  "rota_staff_diets_exceed", "rota_lodging_exceed",
  // v31
  "rota_lodging_exists", "rota_lodging_mixed", "rota_lodging_staff_apart", "rota_lodging_yurt_staff", "rota_lodging_place", "rota_lodging_full",
]);

/** onRefused for a form: its own codes into `set`, the rest left to the toast. */
export function formRefusal(set: (text: string | null) => void, words: Partial<Record<string, string>> = {}) {
  return (code: string | null) => {
    if (!code || !FORM_CODES.has(code)) return false;
    set(words[code] ?? errorMessage(code));
    return true;
  };
}

/** A form's problem line, read out when it appears. */
export function Problem({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="text-sm text-bad">
      {children}
    </p>
  );
}

/** A group's code by id in the loaded rota («א1»). */
export function codeById(data: Pick<RotaData, "cohorts" | "groups">, id: number): string {
  const g = data.groups.find((x) => x.id === id);
  return g ? codeOf(data, g) : "?";
}

/** A whole number from a field: empty → null; anything else that is not one → NaN (the port's cleaner refuses it as bad_value). */
export function intOrNull(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

/** A card of the rota views: a line of the list, the brand's card. */
export const CARD = "rounded-xl border border-line bg-card p-3 shadow-sm";

// ------------------------------------------------------------------ the setup pages' parts (מכינות, קבוצות, תורנויות)

/** A part of the setup: its heading and a muted aside, a region by its name. */
export function Part({ title, aside, children, ...rest }: { title: string; aside?: ReactNode; children: ReactNode } & Record<`data-${string}`, string>) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} space-y-3 sm:p-4`} {...rest}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 id={id} className="font-display text-lg font-bold text-navy">
          {title}
        </h3>
        {aside != null && <span className="text-sm text-ink-soft">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/**
 * «עריכה» / «מחיקה» of a line (and, before them, `extra` — the duties' «למעלה» / «למטה»), the delete behind a Confirm
 * whose «ביטול» gives the button the focus back; the edit form stands in for the line, so its save and its «ביטול» give
 * «עריכה» the focus back (`editKey`).
 */
export function LineActions({ name, deleting, onEdit, onDelete, confirm, focusKey, editKey, focus, extra }: {
  name: string;
  deleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
  confirm: ReactNode;
  focusKey: string;
  editKey: string;
  focus: ReturnType<typeof useFocusBack>;
  extra?: ReactNode;
}) {
  if (deleting) return <div className="basis-full">{confirm}</div>;
  return (
    <div className="flex shrink-0 flex-wrap gap-1 sm:ms-auto">
      {extra}
      <Button kind="quiet" ref={focus.ref(editKey)} onClick={onEdit} aria-label={`עריכה: ${name}`}>
        עריכה
      </Button>
      <Button kind="danger" ref={focus.ref(focusKey)} onClick={onDelete} aria-label={`מחיקה: ${name}`}>
        מחיקה
      </Button>
    </div>
  );
}

export type Refused = (code: string | null) => boolean;

/** A refusal a form says before anything is sent — the port's own cleaners, so the words are the guard's (null: none). */
export function refusalOf(check: () => unknown): string | null {
  try {
    check();
    return null;
  } catch (e) {
    if (e instanceof CommandError) return e.code;
    throw e;
  }
}

// ------------------------------------------------------------------ copying a text (v24's caterer and runs; שלב ו the home's caterer)

/** «העתקה»: the text to the clipboard — and when that fails (an old browser, a permission), shown to copy by hand. */
export function useCopy(notify: Notify) {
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

/** The text a failed copy shows, to select and copy by hand. */
export function Shown({ text, label }: { text: string | null; label: string }) {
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
