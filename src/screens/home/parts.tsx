// What the two homes share («המרצים שלי», «תמונת מצב»): a card, a link inside a line, and a row's short stage strip.
import { type StripItem, STRIP_STATE_LABEL, type StripState } from "../../domain/pipeline";

export const CARD = "rounded-2xl border border-line bg-card p-4 shadow-sm sm:p-5";

/** A link inside a line of text: 44px tall to a finger, underlined on every screen (a phone has no hover). */
export const LINK = "inline-flex min-h-11 items-center font-bold text-navy underline decoration-navy/30 underline-offset-4 hover:decoration-navy";

/** Each state's mark and look — the mark is a character, so the state never rests on the colour alone. */
const STATE: Record<StripState, { mark: string; look: string }> = {
  done: { mark: "✓", look: "border-sage bg-sage-soft text-ink" },
  now: { mark: "●", look: "border-navy bg-navy font-bold text-white" },
  waiting: { mark: "…", look: "border-dashed border-wait bg-card text-ink" },
  todo: { mark: "○", look: "border-line bg-card text-ink-faint" },
  na: { mark: "–", look: "border-transparent bg-sand-soft text-ink-faint" },
};

/**
 * The stage strip: שיחה · זמינות · שיבוץ · תשלום והסעה · סיכום, each with its state as a mark and, for a screen
 * reader, in a word («שיחה: נעשה»).
 */
export function StageStrip({ items }: { items: readonly StripItem[] }) {
  return (
    <ol aria-label="שלבים" data-stage-strip className="flex flex-wrap gap-1">
      {items.map((s) => (
        <li key={s.key} data-strip={s.key} data-state={s.state} title={`${s.label}: ${STRIP_STATE_LABEL[s.state]}`} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs leading-4 whitespace-nowrap ${STATE[s.state].look}`}>
          <span aria-hidden>{STATE[s.state].mark}</span>
          {s.label}
          <span className="sr-only">: {STRIP_STATE_LABEL[s.state]}</span>
        </li>
      ))}
    </ol>
  );
}
