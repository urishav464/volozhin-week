// «לוגיסטיקה» (/logistics/<area>/<page>, milestone 5ב-2; the logistics areas) — the logistics team's and the admins'
// pages, ONE tree (areas.ts): five areas, each its pages, and the component that draws each page here (PAGES). Both
// strips are drawn from it: the areas (with «בית» first — `/logistics` itself, the HOME: LogisticsHome.tsx, since שלב ו a
// dashboard — where we are, what is next, what happens today), then the area's pages as smaller pills (none for an area
// of one page). The areas: «מרצים» — «בקשות» (the
// payment requests waiting for a decision, as «אישורים» shows them), «הסעות» (the transport board, TransportBoard.tsx —
// v25 logistics' own: every transport asked, by day and pickup time on a time axis beside the staff shifts, arranged
// there; it prints «לוח ההסעות» by day or by driver), «תשלומים» (the approved amounts, «שולם» by the existing command,
// the totals); «מכינות
// ותורנויות» and «צוות» — the campus duty roster (rota/RotaTab.tsx, one read for all its pages); «חניכים» — «מלווים» (the
// escorts' page, also /escorts) and «מכריכה לכריכה» (the sign-up and the book orders, KkLogistics.tsx); «הדפסות» —
// «הדפסות» (what is printed ahead or on the day, the files opened through a signed URL) and «מקראה» (the reader, without
// its own title). An old address of the flat strip, or an area alone, is sent to its page; an unknown one home. Each list
// prints on A4 and downloads as xlsx or CSV — made in this browser, every cell through the formula guard. The pickup
// addresses and the drivers' phones are personal data: on screen, on paper and in a file only behind «כולל כתובות
// וטלפונים», off by default and off again in another edition.
import { lazy, type ReactNode, Suspense, useId, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router";
import { CommandError } from "../../data/commands";
import type { DataPort } from "../../data/port";
import { isLogisticsRole, type Me } from "../../data/types";
import { mayDecide } from "../../domain/approvals";
import { shekels } from "../../domain/stages";
import { DAY_NAMES, DAYS, type Day } from "../../domain/time";
import type { SourceFile, Week } from "../../domain/types";
import { errorMessage } from "../../errors";
import { pagesText, paymentRows, paymentTable, paymentTotals, printGroups, printRows, printTable } from "../../exports/logistics";
import { israelDate } from "../../exports/tracking";
import { PRINT_WHEN_LABEL } from "../../domain/stages";
import { Chip } from "../../grid/bits";
import { Requests } from "../approvals/Requests";
import { EscortsPage } from "../escorts/EscortsPage";
import { KkLogistics } from "../kk/KkLogistics";
import { Button, useRunner } from "../settings/kit";
import { EditionSelect, type Notify, useToast } from "../speakers/parts";
import { fileKind } from "../stages/SourceFiles";
import { archivedEdition } from "../stages/parts";
import { type Actor, actorIn, useWeekStore } from "../weekStore";
import { areaDef, areaPath, LOGISTICS_AREAS, type LogisticsArea, logisticsPath, type PageKey, resolveLogistics, splitPage } from "./areas";
import { LogisticsHome } from "./LogisticsHome";
import { Bar, PaperTable, type TabProps } from "./parts";
import { type RotaPage, RotaTab } from "./rota/RotaTab";
import { TransportBoard } from "./TransportBoard";

export type { LogisticsTab } from "./parts";

// the reader is big (the manifest, the build, its panels): loaded when its page is first opened
const ReaderScreen = lazy(() => import("../reader/ReaderScreen").then((m) => ({ default: m.ReaderScreen })));

/** The lists' own names on paper and in a file's title (v20: the board prints «הסעות וצוות» — the staff and the transports). */
const PRINT_LABEL: Partial<Record<PageKey, string>> = { "speakers/transports": "הסעות וצוות", "speakers/payments": "תשלומים", "trainees/kk": "ספרים", "prints/day": "הדפסות" };

/** The areas whose pages take a computer's width — the rota's (its board: five days side by side) and the staff's schedule; and the transport board (a day's time axis). */
const WIDE: ReadonlySet<LogisticsArea> = new Set(["rota", "staff"]);

/** May this member open «לוגיסטיקה» in this edition: its logistics team and its admins. */
export function mayLogistics(actor: Actor): boolean {
  return actor.isAdmin || isLogisticsRole(actor.role);
}

/** A pill of the strips: the areas' (navy when it is the area here) and, smaller, an area's pages (as the rota's were). */
const AREA_PILL = "inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition-colors duration-150";
const AREA_ON = "border-navy bg-navy text-white shadow-sm";
const AREA_OFF = "border-line bg-card text-navy hover:border-navy/50 hover:bg-accent-soft";
const PAGE_PILL = "inline-flex min-h-11 items-center rounded-full border px-3.5 text-sm font-bold transition-colors duration-150";
const PAGE_ON = "border-navy bg-accent-soft text-navy";
const PAGE_OFF = "border-line bg-card text-ink-soft hover:border-navy/50 hover:text-navy";

export function LogisticsScreen({ port, me }: { port: DataPort; me: Me }) {
  const store = useWeekStore();
  const { week } = store;
  const params = useParams();
  const { search } = useLocation();
  const at = resolveLogistics(params.area, params.page);
  const { notify, clear, node } = useToast();

  // an old address, an area alone, an unknown one: sent on (before anything loads — the address is wrong whatever the week)
  if (at.kind === "redirect") return <Navigate replace to={`${at.to}${search}`} />;
  if (store.problem === "none") return <p className="mt-10 text-center text-ink-soft">עוד לא נפתח מחזור.</p>;
  if (store.problem === "error") return <p className="mt-10 text-center text-bad">לא הצלחנו לטעון. כדאי לרענן את הדף.</p>;
  if (!week) return <p className="mt-10 text-center text-ink-soft">טוען…</p>;
  const actor = actorIn(me, week.edition);
  const key = at.kind === "page" ? at.key : null;
  const here = key ? splitPage(key) : null;
  const area = here ? areaDef(here.area) : null;
  const tabProps: TabProps = { port, week, actor, notify, clear, label: (key && PRINT_LABEL[key]) ?? "" };

  return (
    <div className={`mx-auto ${here && (WIDE.has(here.area) || key === "speakers/transports") ? "max-w-7xl" : key == null ? "max-w-6xl" : "max-w-5xl"} space-y-4 pb-20`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 print:hidden">
        <h2 className="font-display text-2xl font-extrabold text-navy">לוגיסטיקה</h2>
        <EditionSelect />
      </div>
      {!mayLogistics(actor) ? (
        <p className="rounded-xl border border-line bg-card p-4 text-ink-soft shadow-sm">המסך הזה לצוות הלוגיסטי ולמדריך/ה של המחזור. אפשר לבחור מחזור אחר למעלה.</p>
      ) : (
        <>
          {/* Link with its own aria-current, not NavLink: «בית» (/logistics) would be «current» on every page below it */}
          <nav aria-label="לוגיסטיקה" className="flex flex-wrap gap-1.5 print:hidden">
            <Link to="/logistics" data-logistics-area="home" aria-current={key == null ? "page" : undefined} className={`${AREA_PILL} ${key == null ? AREA_ON : AREA_OFF}`}>
              בית
            </Link>
            {LOGISTICS_AREAS.map((a) => {
              const on = here?.area === a.key;
              return (
                // the area of one page is that page; an area of several is where the page is («true»), its page the «page»
                <Link key={a.key} to={areaPath(a.key)} data-logistics-area={a.key} aria-current={on ? (a.pages.length === 1 ? "page" : "true") : undefined} className={`${AREA_PILL} ${on ? AREA_ON : AREA_OFF}`}>
                  {a.label}
                </Link>
              );
            })}
          </nav>
          {here && area && (area.pages.length > 1 || area.aside) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 print:hidden">
              {area.pages.length > 1 && (
                <nav aria-label={area.label} className="flex flex-wrap gap-1.5">
                  {area.pages.map((p) => {
                    const k = `${area.key}/${p.key}` as PageKey;
                    return (
                      <Link key={p.key} to={logisticsPath(k)} data-logistics-page={k} aria-current={k === key ? "page" : undefined} className={`${PAGE_PILL} ${k === key ? PAGE_ON : PAGE_OFF}`}>
                        {p.label}
                      </Link>
                    );
                  })}
                </nav>
              )}
              {area.aside && (
                <Link to={area.aside.to} className="inline-flex min-h-11 items-center text-sm font-bold text-navy underline underline-offset-2 sm:ms-auto">
                  {area.aside.label}
                </Link>
              )}
            </div>
          )}
          {key == null && <LogisticsHome key={week.edition.id} port={port} week={week} actor={actor} notify={notify} reload={store.reload} />}
          {key === "speakers/requests" && <SpeakerRequests port={port} week={week} actor={actor} notify={notify} clear={clear} reload={store.reload} />}
          {key === "speakers/transports" && <TransportBoard key={week.edition.id} port={port} week={week} actor={actor} notify={notify} clear={clear} reload={store.reload} label={tabProps.label} />}
          {key === "speakers/payments" && <Payments {...tabProps} reload={store.reload} />}
          {/* one RotaTab for the rota's pages and the staff's: moving between them keeps its one read */}
          {(here?.area === "rota" || here?.area === "staff") && (
            <RotaTab key={week.edition.id} port={port} week={week} actor={actor} notify={notify} clear={clear} reloadWeek={store.reload} page={here.area === "staff" ? "staff" : (here.page as RotaPage)} />
          )}
          {key === "trainees/escorts" && <EscortsPage port={port} me={me} embedded />}
          {key === "trainees/kk" && <KkLogistics {...tabProps} />}
          {key === "prints/day" && <Prints {...tabProps} />}
          {key === "prints/reader" && (
            <Suspense fallback={<p className="text-ink-soft">טוען…</p>}>
              <ReaderScreen port={port} me={me} embedded />
            </Suspense>
          )}
        </>
      )}
      {node}
    </div>
  );
}

/** «מרצים ← בקשות»: the requests waiting for a decision, as «אישורים» draws them (no vetting — a global admin's, at /approvals). */
function SpeakerRequests({ port, week, actor, notify, clear, reload }: Pick<TabProps, "port" | "week" | "actor" | "notify" | "clear"> & { reload: () => Promise<void> }) {
  const { busy, run } = useRunner(notify, clear);
  return <Requests port={port} week={week} decides={mayDecide(actor, week.edition)} busy={busy} run={run} reload={reload} />;
}

/** A day's heading over its cards. */
function DayList({ day, count, children }: { day: Day; count: number; children: ReactNode }) {
  return (
    <section aria-label={`יום ${DAY_NAMES[day]}`} className="print:hidden">
      <h3 className="mb-1 font-display text-lg font-bold text-navy">
        יום {DAY_NAMES[day]} <span className="text-sm font-normal text-ink-soft">{count}</span>
      </h3>
      <ul className="grid items-start gap-2 md:grid-cols-2">{children}</ul>
    </section>
  );
}

// ------------------------------------------------------------------ תשלומים

function Payments({ port, week, actor, notify, clear, reload, label }: TabProps & { reload: () => Promise<void> }) {
  const cmds = useMemo(() => port.commands(week.edition.id), [port, week.edition.id]);
  const { busy, run } = useRunner(notify, clear);
  const rows = useMemo(() => paymentRows(week), [week]);
  const t = paymentTotals(rows);
  const table = () => paymentTable(rows, week.edition.label, israelDate);
  const mayMarkPaid = actor.isAdmin || (isLogisticsRole(actor.role) && !archivedEdition(week));
  return (
    <>
      <PaperTable table={table()} title={`${label} · שבוע וולוז'ין ${week.edition.label}`} />
      <Bar week={week} tab="payments" table={table} notify={notify} summary={rows.length === 0 ? "אין תשלומים מאושרים." : `${t.count === 1 ? "תשלום אחד מאושר" : `${t.count} תשלומים מאושרים`}`} />
      {rows.length > 0 && (
        <dl aria-label="סיכום התשלומים" className="grid grid-cols-3 gap-2 text-center print:hidden">
          {(
            [
              ["סה״כ מאושר", t.total],
              ["שולם", t.paid],
              ["טרם שולם", t.unpaid],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="rounded-xl bg-sage-soft p-2">
              <dt className="text-xs text-ink-soft">{k}</dt>
              <dd className="font-display text-lg font-extrabold text-navy">
                <bdi>{shekels(v)}</bdi>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <p className="text-sm text-ink-soft print:hidden">רק סכומים שאושרו.</p>
      {DAYS.filter((d) => rows.some((r) => r.day === d)).map((d) => {
        const ofDay = rows.filter((r) => r.day === d);
        return (
          <DayList key={d} day={d} count={ofDay.length}>
            {ofDay.map((r) => (
              <li key={r.lesson.id} data-payment-row={r.lesson.id} className="rounded-xl border border-line bg-card p-3 shadow-sm">
                <p className="font-bold text-navy">{r.speaker || "TBD"}</p>
                <p className="text-sm text-ink-soft">
                  {r.dayLabel} <bdi dir="ltr">{r.time}</bdi> · {r.title}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <bdi className="font-semibold">{shekels(r.amount)}</bdi>
                  <Chip tone={r.paidAt ? "ok" : "warn"}>{r.paidAt ? `שולם · ${israelDate(r.paidAt)}` : "טרם שולם"}</Chip>
                  {mayMarkPaid && (
                    <Button
                      kind={r.paidAt ? "quiet" : "secondary"}
                      busy={busy === `paid-${r.lesson.id}`}
                      onClick={() =>
                        void run(`paid-${r.lesson.id}`, async () => {
                          await cmds.setPaid(r.lesson.id, !r.paidAt);
                          await reload();
                        }, r.paidAt ? "הסימון «שולם» בוטל" : "סומן ששולם")
                      }
                      aria-label={`${r.paidAt ? "ביטול הסימון «שולם»" : "סימון ששולם"}: ${r.speaker || r.title}`}
                    >
                      {r.paidAt ? "ביטול" : "סימון ששולם"}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </DayList>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ הדפסות

function Prints({ port, week, notify, label }: Pick<TabProps, "port" | "week" | "notify" | "label">) {
  const rows = useMemo(() => printRows(week), [week]);
  const groups = printGroups(rows);
  const table = () => printTable(rows, week.edition.label);
  const none = rows.filter((r) => r.files.length === 0).length;
  return (
    <>
      <PaperTable table={table()} title={`${label} · שבוע וולוז'ין ${week.edition.label}`} landscape />
      <Bar
        week={week}
        tab="prints"
        table={table}
        notify={notify}
        summary={rows.length === 0 ? "אין שיעורים שצריך להדפיס להם." : `${rows.length === 1 ? "שיעור אחד" : `${rows.length} שיעורים`} להדפסה${none ? ` · ${none} עוד בלי קבצים` : ""}`}
      />
      <p className="text-sm text-ink-soft print:hidden">השיעורים שהמקורות שלהם מודפסים מראש או באותו יום. כמה עותקים — לפי מה שסוכם בצוות.</p>
      {groups.map((g) => (
        <section key={g.when} aria-label={PRINT_WHEN_LABEL[g.when]} className="space-y-3 print:hidden">
          <h3 className="font-display text-xl font-extrabold text-navy">{PRINT_WHEN_LABEL[g.when]}</h3>
          {g.days.map(({ day, rows: ofDay }) => (
            <DayList key={day} day={day} count={ofDay.length}>
              {ofDay.map((r) => (
                <li key={r.lesson.id} data-print-row={r.lesson.id} className="rounded-xl border border-line bg-card p-3 shadow-sm">
                  <p className="font-bold text-navy break-words">{r.heading}</p>
                  <p className="text-sm text-ink-soft">
                    <bdi dir="ltr">{r.time}</bdi>
                    {r.files.length > 0 && <> · {pagesText(r)}</>}
                  </p>
                  {r.files.length === 0 ? (
                    <p className="mt-1 text-sm text-warn">אין קבצים</p>
                  ) : (
                    <ul aria-label={`הקבצים: ${r.heading}`} className="mt-1 divide-y divide-sage/60">
                      {r.files.map((f) => (
                        <PrintFile key={f.id} port={port} week={week} file={f} notify={notify} />
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </DayList>
          ))}
        </section>
      ))}
    </>
  );
}

/** A file to print: its name, what it is, «פתיחה» through a signed URL (minutes long). */
function PrintFile({ port, week, file: f, notify }: { port: DataPort; week: Week; file: SourceFile; notify: Notify }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const url = (await port.sources.urls(week.edition.id, [f.storage_path])).get(f.storage_path);
      if (!url) throw new CommandError("read_failed");
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      notify("error", errorMessage(e instanceof CommandError ? e.code : "read_failed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li data-source-file={f.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
      <span id={id} className="min-w-0 flex-1 basis-40 break-words text-sm">
        <bdi className="font-semibold">{f.display_name}</bdi> <span className="text-xs text-ink-soft">· {fileKind(f)}</span>
      </span>
      <Button busy={busy} busyLabel="פותח…" onClick={() => void open()} aria-describedby={id}>
        פתיחה
      </Button>
    </li>
  );
}
