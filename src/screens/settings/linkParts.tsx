// What a link's row shows wherever links are managed — «הגדרות ← קישורים» (LinksTab, every link) and the sign-up's
// panel (SignupLink, the sign-up link alone: מכריכה לכריכה's registrars, v21): the message a link is sent with, its
// state as a badge, and the token ONCE, right after it is issued (IssuedBox). Never a token afterwards: the database
// keeps only its hash.
import { useEffect, useId, useRef } from "react";
import { type IssuedLink, type LinkScope, linkState, linkUrl, type ShareLink } from "../../data/links";
import { whatsappTextHref } from "../../domain/contactLinks";
import { israelMoment } from "../../domain/israelTime";
import type { Edition } from "../../domain/types";
import { Badge, Button, INPUT } from "./kit";

type Notify = (kind: "ok" | "error", text: string) => void;

/** A link just issued, with what it is for and whom — its token shown once. */
export type Issued = IssuedLink & { scope: LinkScope; subject: number | null; who: string };

/** What a link is for, in the list and in the message it is sent with. */
const SCOPE_WORDS: Record<LinkScope, string> = { escort: "הדף שלך כמלווה", kk_signup: "הרשמה למכריכה לכריכה", schedule: 'הלו"ז' };

/** The one line a link is sent with: the week, what it opens, the address — nothing else. */
export function linkMessage(scope: LinkScope, editionLabel: string, url: string): string {
  return `שבוע וולוז'ין ${editionLabel} — ${SCOPE_WORDS[scope]}:\n${url}`;
}

/** The subject's current link (the newest), if any. */
export function currentOf(links: ShareLink[], scope: LinkScope, subject: number | null): ShareLink | null {
  return links.filter((l) => l.scope === scope && l.subject_id === subject).sort((a, b) => b.id - a.id)[0] ?? null;
}

/**
 * The token, once: the address to copy, send or open — and the warning that it will not be shown again. Right under
 * the row that issued it, brought into view with its address in focus, so a click lower on the page is never followed
 * by nothing visible (and a second click that would revoke a link nobody saw).
 */
export function IssuedBox({ issued, edition, notify, onClose }: { issued: Issued; edition: Edition; notify: Notify; onClose: () => void }) {
  const id = useId();
  const box = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const url = linkUrl(window.location.origin, issued.scope, issued.token);
  useEffect(() => {
    field.current?.focus({ preventScroll: true });
    box.current?.scrollIntoView({ block: "center" });
  }, [issued.link_id]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      notify("ok", "הקישור הועתק");
    } catch {
      (document.getElementById(`${id}-url`) as HTMLInputElement | null)?.select();
      notify("error", "לא הצלחנו להעתיק. הקישור מסומן בשדה: אפשר להעתיק אותו משם.");
    }
  };
  return (
    <section ref={box} aria-label={`הקישור החדש: ${issued.who}`} className="space-y-3 rounded-xl border-2 border-navy bg-card p-4 shadow-md sm:p-5">
      <h3 className="font-display text-lg font-bold text-navy">הקישור החדש: {issued.who}</h3>
      <div>
        <label htmlFor={`${id}-url`} className="mb-1 block text-sm font-bold text-ink">
          הקישור
        </label>
        <input ref={field} id={`${id}-url`} readOnly value={url} dir="ltr" onFocus={(e) => e.target.select()} className={`${INPUT} font-mono text-sm`} />
      </div>
      <p className="rounded-lg bg-accent-soft px-3 py-2 text-sm">
        <b>הקישור מוצג רק עכשיו.</b> אחרי שסוגרים את המסגרת הזו אי אפשר לראות אותו שוב, רק להחליף אותו בקישור חדש. בתוקף עד {israelMoment(issued.expires_at)}.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" onClick={() => void copy()}>
          העתקה
        </Button>
        <a
          href={whatsappTextHref(linkMessage(issued.scope, edition.label, url))}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-navy bg-card px-3 font-bold text-navy transition-colors duration-150 hover:bg-accent-soft sm:px-4"
        >
          שליחה ב-WhatsApp
        </a>
        {/* a new tab, a fresh page: the team's own session never meets the public page */}
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-full border border-navy bg-card px-3 font-bold text-navy transition-colors duration-150 hover:bg-accent-soft sm:px-4"
        >
          פתיחה
        </a>
        <Button kind="quiet" onClick={onClose}>
          סגירה
        </Button>
      </div>
    </section>
  );
}

export function StateBadge({ link }: { link: ShareLink | null }) {
  if (!link) return <Badge tone="muted">אין קישור</Badge>;
  const s = linkState(link);
  if (s === "revoked") return <Badge tone="muted">בוטל</Badge>;
  if (s === "expired") return <Badge tone="bad">פג ב-{israelMoment(link.expires_at)}</Badge>;
  return <Badge tone="ok">בתוקף עד {israelMoment(link.expires_at)}</Badge>;
}
