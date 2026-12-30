// «לוגיסטיקה»'s tree (the logistics areas, PR A): five areas, each its pages — the one tree both strips of
// LogisticsScreen.tsx, the home's cards (tasks.ts) and the old addresses' redirects are drawn from. A page's address is
// /logistics/<area>/<page>; an area of one page is /logistics/<area> alone (no second strip). Pure: which component draws
// a page is LogisticsScreen's (typed by PageKey, so a page without one does not compile).

export interface PageDef {
  key: string;
  label: string;
}

export interface AreaDef {
  key: string;
  label: string;
  pages: readonly PageDef[];
  /** A link beside the area's pages (the rota's «דפים להדפסה» → /print/rota). */
  aside?: { to: string; label: string };
}

export const LOGISTICS_AREAS = [
  {
    key: "speakers",
    label: "מרצים",
    pages: [
      { key: "requests", label: "בקשות" },
      { key: "transports", label: "הסעות" },
      { key: "payments", label: "תשלומים" },
    ],
  },
  {
    key: "rota",
    label: "מכינות ותורנויות",
    pages: [
      { key: "cohorts", label: "מכינות" },
      { key: "groups", label: "קבוצות" },
      { key: "duties", label: "תורנויות" },
      { key: "board", label: "לוח השיבוץ" },
      { key: "prep", label: "מוצ״ש" },
      // v24: the meals, the caterer and the shopping runs through the week
      { key: "food", label: "אוכל וקניות" },
      // v31: the buildings and who sleeps in each, night by night
      { key: "lodging", label: "לינה" },
    ],
    aside: { to: "/print/rota", label: "דפים להדפסה" },
  },
  { key: "staff", label: "צוות", pages: [{ key: "shifts", label: "משמרות הצוות" }] },
  {
    key: "trainees",
    label: "חניכים",
    pages: [
      { key: "escorts", label: "מלווים" },
      { key: "kk", label: "מכריכה לכריכה" },
    ],
  },
  {
    key: "prints",
    label: "הדפסות",
    pages: [
      { key: "day", label: "הדפסות" },
      { key: "reader", label: "מקראה" },
    ],
  },
] as const satisfies readonly AreaDef[];

type Areas = (typeof LOGISTICS_AREAS)[number];
export type LogisticsArea = Areas["key"];
/** A page by its area: «speakers/transports», «staff/shifts». */
export type PageKey = { [A in Areas as A["key"]]: `${A["key"]}/${A["pages"][number]["key"]}` }[LogisticsArea];

export const LOGISTICS_HOME_PATH = "/logistics";

export function areaDef(key: LogisticsArea): AreaDef {
  return LOGISTICS_AREAS.find((a) => a.key === key)!;
}

/** Every page of the tree, in its order. */
export const LOGISTICS_PAGES: readonly PageKey[] = LOGISTICS_AREAS.flatMap((a) => a.pages.map((p) => `${a.key}/${p.key}` as PageKey));

export function splitPage(key: PageKey): { area: LogisticsArea; page: string } {
  const [area, page] = key.split("/");
  return { area: area as LogisticsArea, page };
}

/** A page's address: /logistics/<area>/<page>, or /logistics/<area> for an area of one page. */
export function logisticsPath(key: PageKey): string {
  const { area, page } = splitPage(key);
  return areaDef(area).pages.length === 1 ? `${LOGISTICS_HOME_PATH}/${area}` : `${LOGISTICS_HOME_PATH}/${area}/${page}`;
}

/** An area's pill leads to its first page. */
export function areaPath(area: LogisticsArea): string {
  return logisticsPath(`${area}/${areaDef(area).pages[0].key}` as PageKey);
}

export function pageLabel(key: PageKey): string {
  const { area, page } = splitPage(key);
  return areaDef(area).pages.find((p) => p.key === page)!.label;
}

/**
 * The addresses of the flat strip before the areas (phase 4 – v20), and where each lives now — kept so that bookmarks,
 * «עזרה» and old links land on the same page. `rota` alone was the board (the old «תורנויות» opened on «לוח»), so it
 * stays the board rather than the area's first page.
 */
export const OLD_LOGISTICS_ADDRESSES: Readonly<Record<string, PageKey>> = {
  transports: "speakers/transports",
  payments: "speakers/payments",
  books: "trainees/kk",
  prints: "prints/day",
  rota: "rota/board",
  "rota/board": "rota/board",
  "rota/setup": "rota/cohorts",
  "rota/staff": "staff/shifts",
  "rota/prep": "rota/prep",
};

export type LogisticsAt = { kind: "home" } | { kind: "page"; key: PageKey } | { kind: "redirect"; to: string };

/**
 * What /logistics/<area?>/<page?> shows: the home; one of the tree's pages at its own address; else a redirect — an old
 * address to its page now, an area alone to its first page (an area of one page is that page), a page at another
 * spelling of its address to the address, and anything unknown to the home.
 */
export function resolveLogistics(area: string | undefined, page: string | undefined): LogisticsAt {
  if (area === undefined) return page === undefined ? { kind: "home" } : { kind: "redirect", to: LOGISTICS_HOME_PATH };
  const asked = page === undefined ? area : `${area}/${page}`;
  const at = (key: PageKey): LogisticsAt => (logisticsPath(key) === `${LOGISTICS_HOME_PATH}/${asked}` ? { kind: "page", key } : { kind: "redirect", to: logisticsPath(key) });
  const def = LOGISTICS_AREAS.find((a) => a.key === area);
  // a page of the tree, at its own address or another spelling of it (an area of one page with its page's name)
  if (def && page !== undefined && def.pages.some((p) => p.key === page)) return at(`${area}/${page}` as PageKey);
  const old = Object.hasOwn(OLD_LOGISTICS_ADDRESSES, asked) ? OLD_LOGISTICS_ADDRESSES[asked] : undefined;
  if (old) return at(old);
  if (def && page === undefined) return at(`${def.key}/${def.pages[0].key}` as PageKey);
  return { kind: "redirect", to: LOGISTICS_HOME_PATH };
}
