// The header's sections: what this member may open (moved here from App.tsx, the reset, phase 2; phase 3 cut the staff over).
import { handlesLogistics, isSettingsAdmin, type Persona } from "../data/gate";
import type { Me } from "../data/types";
import { approvalsBadge } from "../domain/approvals";
import { reviewsOpen } from "../domain/reviews";
import { OVERVIEW_PATH, speakersPath } from "../domain/routes";
import type { Week } from "../domain/types";
import type { NavBreak, NavItem } from "./Shell";
import { actorIn } from "./weekStore";

/** The logistics team's home (the reset, phase 4): «לוגיסטיקה ← בית», what is left to do. */
export const LOGISTICS_HOME = "/logistics";

/**
 * «מצגות» (the reset, phase 5; v20 the week's): the presentations — the week's zip for the hall's computer, and each
 * morning what came since. Since the logistics areas, a page of «תוצרים».
 */
export const PRESENTATIONS = "/presentations";

/** «אישורים» for logistics (the logistics areas): the requests' page of «לוגיסטיקה ← מרצים» — /approvals sends them there. */
export const LOGISTICS_REQUESTS = "/logistics/speakers/requests";

/**
 * A trainee sees only their own work: «המרצים שלי» (home — «הבית לפי מרצים», in place of «היום שלי»), «מרצים», «השבוע»
 * (to read), «אחרי השבוע» once a review can open (the day after the week's first day, Israel time) and «עזרה» — the old
 * sections stay reachable by their addresses. Staff: «תמונת מצב» (`/overview`, where the whole team stands), the writing
 * grid «השבוע» at `/`, «מרצים», «אישורים» (its badge counts what THIS viewer may act on: src/domain/approvals.ts
 * approvalsBadge), then «ימים», «לוגיסטיקה» and the sections they had. Logistics (phase 4): «בית» — their home,
 * `/logistics` and every page under it — «אישורים», «השבוע» to read (`/week`), then the sections every member reads.
 * Phase 5: below 1024px the header keeps one row — staff «תמונת מצב · השבוע · מרצים · אישורים» («ימים» moved behind «עוד»
 * when the overview came: each day is one tap from it; the staff's «עוד» stays up to 1280px — navBreak), logistics «בית · אישורים · השבוע · תוצרים», the rest behind «עוד»
 * (`more`, splitNav — always the header's tail); a trainee's four or five need no «עוד». The logistics areas: «מצגות» is
 * a page of «תוצרים» (its own item is gone — /presentations keeps its address); logistics' «אישורים» is «לוגיסטיקה ←
 * מרצים ← בקשות» (LOGISTICS_REQUESTS, the same badge), and their header has no «זמני זיכרון» or «מכריכה לכריכה»
 * (מכריכה לכריכה's part of theirs is «לוגיסטיקה ← חניכים»; both addresses still open).
 */
export function navFor(me: Me, persona: Persona, week: Week | null, nowIso: string = new Date().toISOString()): NavItem[] {
  if (persona === "trainee") {
    return [
      { to: "/", label: "המרצים שלי" },
      { to: "/speakers", label: "מרצים" },
      { to: "/week", label: "השבוע" },
      ...(reviewsOpen(week?.edition, nowIso) ? [{ to: "/after", label: "אחרי השבוע" }] : []),
      { to: "/help", label: "עזרה" },
    ];
  }
  const waiting = approvalsBadge(week, actorIn(me, week?.edition));
  const approvals: NavItem = { to: "/approvals", label: "אישורים", badge: waiting, badgeLabel: waiting === 1 ? "ממתין" : "ממתינים" };
  const items: NavItem[] = [];
  if (persona === "logistics") {
    // «בית» is every page of «לוגיסטיקה» but the requests' — «אישורים» is lit there
    items.push({ to: LOGISTICS_HOME, label: "בית", match: [LOGISTICS_HOME], except: [LOGISTICS_REQUESTS] });
    if (handlesLogistics(me)) items.push({ ...approvals, to: LOGISTICS_REQUESTS, match: [LOGISTICS_REQUESTS, "/approvals"] });
    items.push({ to: "/week", label: "השבוע" });
  } else {
    items.push({ to: OVERVIEW_PATH, label: "תמונת מצב" });
    items.push({ to: "/", label: "השבוע" });
    items.push({ to: "/speakers", label: "מרצים" });
    if (handlesLogistics(me)) items.push(approvals);
    // behind «עוד» below 1024px since the overview came: its «השבוע לפי ימים» opens each day
    items.push({ to: "/day", label: "ימים", more: true });
    // the logistics lists (5ב-2) — since phase 4 behind the logistics home, «בית» its first tab
    if (handlesLogistics(me)) items.push({ to: LOGISTICS_HOME, label: "לוגיסטיקה", more: true });
  }
  // the outputs (milestone 4): the tracking table, the escorts' list, the designer's export, «אתר האורחים» and (the
  // logistics areas) «מצגות» — one section; logistics' fourth in the row, behind «עוד» for staff (below 1024px)
  const outputs: NavItem = { to: "/tracking", label: "תוצרים", match: ["/tracking", "/print/", "/export/", "/reader", PRESENTATIONS] };
  items.push(persona === "logistics" ? outputs : { ...outputs, more: true });
  if (persona !== "logistics") {
    // memorial times (5ב-2): every member reads them; admins plan and place. v27: only where the edition's grid has a
    // memorial row (תשפ"ז has none — the owner's mornings by topic); the address still opens
    if (hasMemorialRows(week)) items.push({ to: "/memorial", label: "זמני זיכרון", more: true });
    // מכריכה לכריכה (milestone 5a): every member reads it; admins write (logistics' part is «לוגיסטיקה ← חניכים»)
    items.push({ to: "/kk", label: "מכריכה לכריכה", more: true });
  }
  items.push({ to: "/knowledge", label: "ידע", more: true });
  if (isSettingsAdmin(me)) items.push({ to: "/settings", label: "הגדרות", more: true });
  items.push({ to: "/help", label: "עזרה", more: true });
  return items;
}

/**
 * The header's two parts below 1024px (Shell.tsx): the row, and what «עוד» opens — in the header's order. From 1024px
 * Shell draws them all in one row. No `more` anywhere (a trainee): nothing behind «עוד», and no «עוד».
 */
/** Does the edition's grid hold a «זמן זיכרון» row? Unknown (the week not loaded yet) counts as yes, as before v27. */
export function hasMemorialRows(week: Week | null): boolean {
  return week == null || week.rows.some((r) => r.kind === "memorial");
}

export function splitNav(items: readonly NavItem[]): { inline: NavItem[]; more: NavItem[] } {
  return { inline: items.filter((i) => !i.more), more: items.filter((i) => i.more) };
}

/**
 * From which width the header's row takes every section (Shell.tsx; the review of «הבית לפי מרצים», L3): the staff's
 * twelve fit beside the member's name and «התנתקות» only from 1280px (`xl`) — until then the row's four and «עוד», in
 * the header's one row; logistics' six and a trainee's few from 1024px (`lg`), as before.
 */
export function navBreak(persona: Persona | null): NavBreak {
  return persona === "staff" ? "xl" : "lg";
}

export const MORE_LABEL = "עוד";

/**
 * «עוד»'s name for a screen reader (Shell.tsx): «עוד», and while the page is under one of the sections behind it
 * (`here`, Shell's sectionActive), that section's — «עוד, כאן: ידע»; the button then wears the active pill.
 */
export function moreLabel(here: Pick<NavItem, "label"> | null): string {
  return here ? `${MORE_LABEL}, כאן: ${here.label}` : MORE_LABEL;
}

/**
 * The addresses that belong to another persona, and where they send this one (the reset, phases 3–4; App.tsx's routes):
 * logistics' `/` is their home (`/logistics`); the day pages (`/day/:d`, DayScreen) are staff's — logistics home;
 * «אחרי השבוע» (/after) is never logistics' — home; `/myday` is gone with «היום שלי» («הבית לפי מרצים») — everyone's `/`;
 * and «המרצים שלי» of old (/mine, /mine/team) — to «מרצים» at «שלי», or at «כל הצוות». null: the address's own page.
 * Offline nothing redirects: the app shows the device's copy of the week (App.tsx renders OfflineWeek, not the routes).
 */
export function homeRedirect(persona: Persona | null): string | null {
  return persona === "logistics" ? LOGISTICS_HOME : null;
}

/** `/day/:d`: logistics home (a trainee is sent home by DayScreen itself). */
export function dayRedirect(persona: Persona | null): string | null {
  return persona === "logistics" ? LOGISTICS_HOME : null;
}

export function afterRedirect(persona: Persona | null): string | null {
  return persona === "logistics" ? LOGISTICS_HOME : null;
}

/** «אישורים» (/approvals): logistics' is «לוגיסטיקה ← מרצים ← בקשות» (the logistics areas); staff keep the page. */
export function approvalsRedirect(persona: Persona | null): string | null {
  return persona === "logistics" ? LOGISTICS_REQUESTS : null;
}

/**
 * `/grid` (the reset, phase 5): the writing grid has one address, `/` — staff's home. Anyone else lands on «השבוע» to
 * read (`/week`): changing the grid's shape is the staff's, on screen (the database still lets any editor reshape).
 */
export function gridRedirect(persona: Persona | null): string {
  return persona === "staff" ? "/" : "/week";
}

export function mineRedirect(tab: string | undefined): string {
  return tab === "team" ? speakersPath({ view: "team" }) : speakersPath({ s: "mine" });
}
