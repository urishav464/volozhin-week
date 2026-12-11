// Small shared pieces of the settings screens: the context every tab reads,
// one way to run an action (progress → toast in Hebrew), and the form parts.
// Phone first: one column, every control at least 44px tall.
import { type ButtonHTMLAttributes, createContext, type ReactNode, type Ref, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CommandError } from "../../data/commands";
import type { SettingsPort } from "../../data/settings";
import type { Me } from "../../data/types";
import type { Edition, Gender } from "../../domain/types";
import { errorMessage } from "../../errors";

export interface SettingsContext {
  port: SettingsPort;
  me: Me;
  wide: boolean;
  notify: (kind: "ok" | "error", text: string) => void;
  /** Takes the last toast away — something new has started. */
  clear: () => void;
  /** Re-reads who I am (my name in the header). */
  onMeChanged: () => Promise<void> | void;
}

export const Ctx = createContext<SettingsContext | null>(null);

export function useSettings(): SettingsContext {
  const c = useContext(Ctx);
  if (!c) throw new Error("useSettings outside SettingsScreen");
  return c;
}

/**
 * Runs one action at a time: `busy` names it (its button shows progress), a
 * success is toasted, a refusal is toasted in Hebrew — unless `onRefused`
 * handles the code itself (returns true), beside the form. A new action first
 * takes the last toast away, so an old «נשמר» never covers a new error.
 */
export function useAction() {
  const { notify, clear } = useSettings();
  return useRunner(notify, clear);
}

/** useAction outside «הגדרות» (the speaker screens): the same runner, with the screen's own toast. */
export function useRunner(notify: (kind: "ok" | "error", text: string) => void, clear: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const run = useCallback(
    async (key: string, fn: () => Promise<unknown>, ok: string | null, onRefused?: (code: string | null) => boolean): Promise<boolean> => {
      clear();
      setBusy(key);
      try {
        await fn();
        if (ok) notify("ok", ok);
        return true;
      } catch (e) {
        const code = e instanceof CommandError ? e.code : null;
        if (!onRefused?.(code)) notify("error", errorMessage(code));
        return false;
      } finally {
        setBusy(null);
      }
    },
    [notify, clear],
  );
  return { busy, run };
}

/**
 * A fold: an occasional act or a rarely-needed detail behind one line — its title, a muted hint
 * (a count, the value in use), and ▾. A real <details>/<summary>, at least 44px tall, the same
 * look everywhere. `defaultOpen` is only where it starts (an empty list opens its add form).
 */
export function Fold({
  title,
  hint,
  defaultOpen,
  size = "md",
  className = "",
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  defaultOpen?: boolean;
  /** md: a panel's part, as a Section heading; sm: a fold inside a part. */
  size?: "md" | "sm";
  className?: string;
  children: ReactNode;
}) {
  return (
    <details className={`group ${className}`} open={defaultOpen}>
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md [&::-webkit-details-marker]:hidden ${size === "md" ? "text-[15px] font-bold text-navy hover:text-navy-800" : "text-sm font-bold text-ink-soft hover:text-ink"}`}
      >
        <span>{title}</span>
        {hint != null && hint !== false && <span className="min-w-0 truncate text-[13px] font-normal text-ink-soft">{hint}</span>}
        <span aria-hidden className={`ms-auto shrink-0 motion-safe:transition-transform group-open:rotate-180 ${size === "md" ? "text-navy" : "text-ink-soft"}`}>▾</span>
      </summary>
      <div className="pb-1 pt-2">{children}</div>
    </details>
  );
}

// Ein Prat's buttons are pills: the primary a solid navy, the secondary a navy outline (a white fill, so it reads the same
// on a card, on parchment or on a tinted panel), quiet a ghost, danger in red. A busy or disabled one only fades: no
// hover fill while it cannot act.
const BUTTON = {
  primary: "bg-navy text-white enabled:not-aria-disabled:hover:bg-navy-800",
  secondary: "border border-navy bg-card text-navy enabled:not-aria-disabled:hover:bg-accent-soft",
  quiet: "text-navy enabled:not-aria-disabled:hover:bg-accent-soft",
  danger: "text-bad enabled:not-aria-disabled:hover:bg-bad/10",
  dangerSolid: "bg-bad text-white enabled:not-aria-disabled:hover:bg-bad/90",
};

export function Button({
  kind = "secondary",
  busy = false,
  busyLabel = "רגע…",
  keepFocus = false,
  disabled,
  className = "",
  children,
  ref,
  onClick,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: keyof typeof BUTTON;
  busy?: boolean;
  busyLabel?: string;
  /**
   * `disabled` drawn as `busy` is (aria-disabled, a click that does nothing) — for a button its own success disables (a save
   * with nothing left to save, a placement whose name left the field): the focus stays on it, not on the page.
   */
  keepFocus?: boolean;
  ref?: Ref<HTMLButtonElement>;
}) {
  const inert = busy || (keepFocus && !!disabled);
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      disabled={keepFocus ? undefined : disabled}
      // busy, it keeps the focus (a disabled button loses it, and the keyboard its place): aria-disabled, and a click — or a
      // form's Enter — does nothing until the work ends
      aria-disabled={inert || undefined}
      onClick={inert ? (e) => e.preventDefault() : onClick}
      aria-busy={busy || undefined}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-full px-3 font-bold transition duration-150 ease-out sm:px-4 motion-safe:enabled:not-aria-disabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 ${BUTTON[kind]} ${className}`}
    >
      {busy ? busyLabel : children}
    </button>
  );
}

export const INPUT =
  "block w-full min-h-11 rounded-lg border border-line bg-card px-3 text-base text-ink placeholder:text-ink-faint hover:border-ink-faint focus:border-navy disabled:bg-paper-light disabled:text-ink-soft";

export function Field({ id, label, hint, children }: { id: string; label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-bold text-ink">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-ink-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

export const GENDER_LABEL: Record<Gender, string> = { f: "נקבה", m: "זכר" };

/**
 * A choice drawn as a chip — a radio or a checkbox inside its own label, at least 44px tall: `CHOICE` always, then
 * `CHOICE_ON` when chosen (navy: its border, a navy tint, bold navy words) or `CHOICE_OFF`. The input takes `accent-navy`.
 */
export const CHOICE = "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3";
export const CHOICE_ON = "border-navy bg-accent-soft font-bold text-navy";
export const CHOICE_OFF = "border-line bg-card hover:border-navy/50";

/** Gender is optional everywhere: «לא צוין» is a real answer, never a guess. */
export function GenderField({
  name,
  value,
  onChange,
  legend = "מגדר (לא חובה)",
  unknown = "לא צוין",
}: {
  name: string;
  value: Gender | null;
  onChange: (g: Gender | null) => void;
  legend?: string;
  unknown?: string;
}) {
  const options: [Gender | null, string][] = [
    [null, unknown],
    ["f", GENDER_LABEL.f],
    ["m", GENDER_LABEL.m],
  ];
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([g, label]) => (
          <label key={label} className={`${CHOICE} ${value === g ? CHOICE_ON : CHOICE_OFF}`}>
            <input type="radio" name={name} checked={value === g} onChange={() => onChange(g)} className="accent-navy" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Panel({ title, aside, children }: { title: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-line bg-card p-4 shadow-sm sm:p-5">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-display text-lg font-bold text-navy">{title}</h3>
        {aside && <div className="text-sm text-ink-soft">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Loading() {
  return <p className="py-6 text-center text-ink-soft">טוען…</p>;
}

export function LoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-bad/30 bg-bad/5 p-4 text-sm">
      <p className="mb-2">לא הצלחנו לטעון. אם זה חוזר, כדאי לרענן את הדף.</p>
      <Button onClick={onRetry}>לנסות שוב</Button>
    </div>
  );
}

export const KIND_LABEL: Record<Edition["kind"], string> = { real: "שבוע אמיתי", practice: "תרגול", demo: "הדגמה", archive: "ארכיון מיובא" };
export const STATUS_LABEL: Record<Edition["status"], string> = { planning: "בתכנון", active: "פעיל", archived: "בארכיון" };

/** Which edition a tab works on — a picker when there is more than one. */
export function EditionPicker({ editions, value, onChange }: { editions: Edition[]; value: number | null; onChange: (id: number) => void }) {
  if (editions.length <= 1) {
    const e = editions[0];
    return e ? <p className="text-sm text-ink-soft">מחזור: <b className="text-ink">{e.label}</b></p> : null;
  }
  return (
    <div className="flex max-w-sm items-center gap-2">
      <label htmlFor="settings-edition" className="shrink-0 text-sm font-bold">
        מחזור
      </label>
      <select id="settings-edition" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))} className={INPUT}>
        {editions.map((e) => (
          <option key={e.id} value={e.id}>
            {e.label}
            {e.status === "archived" ? " (בארכיון)" : e.kind !== "real" ? ` (${KIND_LABEL[e.kind]})` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

const HeadCtx = createContext<string[]>([]);

/**
 * Ein Prat's table, in the app and on paper: a sage header bar (ink on sage — olive on it fails contrast), a sage
 * hairline under each row and no outer box, the key column (the first, right-most in RTL: the name, the day) bold navy.
 * `TABLE_HEAD` on the header's <tr>, `TABLE_TH` on its cells (with the table's own padding), `TABLE_ROW` on each
 * body <tr>, `TABLE_KEY` on the key cell. Print keeps the colours (index.css: print-color-adjust: exact).
 */
export const TABLE_HEAD = "bg-sage text-ink";
export const TABLE_TH = "text-start font-bold";
export const TABLE_ROW = "border-b border-sage/60";
export const TABLE_KEY = "font-bold text-navy";

/**
 * Rows as a table on a wide screen and as stacked cards on a phone. `wide` outside «הגדרות» (the escorts' page draws the
 * trainees' list): inside, the settings' own.
 */
export function Rows({ head, children, label, wide: asked }: { head: string[]; children: ReactNode; label: string; wide?: boolean }) {
  const settings = useContext(Ctx);
  const wide = asked ?? settings?.wide ?? false;
  if (!wide) {
    return (
      <HeadCtx.Provider value={head}>
        <ul aria-label={label} className="divide-y divide-sage/60 border-y border-sage/60">
          {children}
        </ul>
      </HeadCtx.Provider>
    );
  }
  return (
    <table aria-label={label} className="w-full border-collapse text-start">
      <thead>
        <tr className={`${TABLE_HEAD} text-sm`}>
          {head.map((h, i) => (
            <th key={i} scope="col" className={`${TABLE_TH} px-2 py-2`}>
              {h}
            </th>
          ))}
          <th scope="col" className="px-2 py-2">
            <span className="sr-only">פעולות</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-sage/60">{children}</tbody>
    </table>
  );
}

/**
 * One row: on a wide screen its cells, then the actions; on a phone the first
 * cell as the title, the rest as a line under it (`labelled`: each with its
 * column's name, where a bare value would be unclear), the actions beside the
 * title while they fit (a list of ~61 names stays short to scroll), else
 * under it. While `editing` is set, the row is that form instead. A muted row
 * (deactivated, archived) stays readable — its badge says why.
 */
export function Row({
  cells,
  actions,
  editing,
  below,
  muted = false,
  labelled = false,
  wide: asked,
}: {
  cells: ReactNode[];
  actions?: ReactNode;
  editing?: ReactNode;
  /** Something that belongs to this row, shown right under it at full width (what its action just produced). */
  below?: ReactNode;
  muted?: boolean;
  labelled?: boolean;
  /** As `Rows`' — the same value. */
  wide?: boolean;
}) {
  const settings = useContext(Ctx);
  const wide = asked ?? settings?.wide ?? false;
  const head = useContext(HeadCtx);
  if (wide) {
    if (editing) {
      return (
        <tr>
          <td colSpan={cells.length + 1} className="px-2 py-3">
            {editing}
          </td>
        </tr>
      );
    }
    return (
      <>
        <tr className={muted ? "text-ink-soft" : ""}>
          {cells.map((c, i) => (
            <td key={i} className={`px-2 py-1.5 align-middle ${i === 0 ? `font-bold ${muted ? "" : "text-navy"}` : ""}`}>
              {c}
            </td>
          ))}
          <td className="px-2 py-1.5">
            <div className="flex flex-wrap justify-end gap-1">{actions}</div>
          </td>
        </tr>
        {below && (
          <tr>
            <td colSpan={cells.length + 1} className="px-2 pb-3">
              {below}
            </td>
          </tr>
        )}
      </>
    );
  }
  return (
    <li className={editing ? "py-2.5" : `flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5 ${muted ? "text-ink-soft" : ""}`}>
      {editing ?? (
        <>
          <div className="min-w-0 flex-1 basis-32">
            <div className={`font-bold break-words ${muted ? "" : "text-navy"}`}>{cells[0]}</div>
            {cells.length > 1 &&
              (labelled ? (
                <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
                  {cells.slice(1).map((c, i) => (
                    <div key={i} className="contents">
                      <dt className="text-ink-soft">{head[i + 1]}</dt>
                      <dd className="min-w-0 break-words">{c}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-sm text-ink-soft">
                  {cells.slice(1).map((c, i) => c != null && c !== "" && <span key={i} className="min-w-0 break-all">{c}</span>)}
                </div>
              ))}
          </div>
          {actions && <div className="flex max-w-full shrink-0 flex-wrap gap-1">{actions}</div>}
          {below && <div className="w-full basis-full pb-1.5">{below}</div>}
        </>
      )}
    </li>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "accent" | "ok" | "muted" | "bad" }) {
  const t = {
    neutral: "bg-sage-soft text-ink",
    accent: "bg-accent-soft text-navy",
    // green on its own 10% tint is 4.4:1 — on white, with a green hairline, 5:1 wherever the badge sits
    ok: "bg-card text-ok ring-1 ring-inset ring-ok/40",
    muted: "bg-sand-soft text-ink-soft",
    bad: "bg-bad/10 text-bad",
  }[tone];
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap ${t}`}>{children}</span>;
}

/** An inline «are you sure?» inside a row — no dialog to lose on a phone. */
/**
 * The way back from a Confirm that stands in for the button which asked for it (the button is gone while the Confirm
 * shows, so the focus would fall to the page): mark the button with `ref(key)` and call `back(key)` when the Confirm is
 * cancelled — the button, drawn again, takes the focus. `key` tells one row's button from another's when one state says
 * which row asks.
 */
export function useFocusBack() {
  const els = useRef(new Map<string, HTMLElement>());
  const [to, setTo] = useState<{ key: string; n: number } | null>(null);
  useEffect(() => {
    if (to) els.current.get(to.key)?.focus();
  }, [to]);
  return useMemo(
    () => ({
      ref: (key = "") => (el: HTMLElement | null) => {
        if (el) els.current.set(key, el);
        else els.current.delete(key);
      },
      back: (key = "") => setTo((t) => ({ key, n: (t?.n ?? 0) + 1 })),
    }),
    [],
  );
}

/** The focus fell to the page: the control that held it was taken away (or nothing ever held it). */
export function focusLost(): boolean {
  const a = document.activeElement;
  return !a || a === document.body || !a.isConnected;
}

/**
 * After an act that takes the focused control away — a call's result swaps the buttons, a form closes, a row leaves its
 * list: call `rescue(target)` once the outcome is set (in the same handler, or after the command's await), and after
 * that render, if the focus fell to the page, `target()` takes it — the section it was in, the control that stands in
 * for the pressed one. Nothing moves when the focus is still somewhere (a refusal keeps the busy button focused).
 */
export function useFocusRescue() {
  const target = useRef<(() => HTMLElement | null | undefined) | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = target.current;
    target.current = null;
    if (t && focusLost()) t()?.focus();
  }, [n]);
  return useCallback((t: () => HTMLElement | null | undefined) => {
    target.current = t;
    setN((x) => x + 1);
  }, []);
}

export function Confirm({
  text,
  confirm,
  cancel = "ביטול",
  onConfirm,
  onCancel,
  busy,
  danger = true,
}: {
  text: ReactNode;
  confirm: string;
  /** The way back — another word where «ביטול» would read as the action itself (revoking a link). */
  cancel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  danger?: boolean;
}) {
  return (
    <div role="group" aria-label="אישור" className="rounded-xl border border-sand bg-sand-soft p-3">
      <p className="mb-2 text-sm text-ink">{text}</p>
      <div className="flex flex-wrap gap-2">
        {/* focus lands on the safe choice when the action destroys something */}
        <Button kind={danger ? "dangerSolid" : "primary"} busy={busy} onClick={onConfirm} autoFocus={!danger}>
          {confirm}
        </Button>
        <Button onClick={onCancel} autoFocus={danger}>
          {cancel}
        </Button>
      </div>
    </div>
  );
}
