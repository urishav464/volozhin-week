// «חניכים ← מכריכה לכריכה» in «לוגיסטיקה» (the logistics areas, PR A): of מכריכה לכריכה, what logistics runs — the
// sign-up (SignupPanel, /kk's own: the window, where the link is issued, «עוד לא נרשמו» and placing a trainee) and the
// book orders (what «לוגיסטיקה ← ספרים» was: one row per group with a book or an order line, bookRows; print, xlsx and
// CSV of the very table). Building the groups — the book, the leaders, the place — stays on /kk, the instructors'. One
// kk read for both parts (port.kk.load), again on return to the tab and after every action (not in Realtime). Who
// writes: the registration — the window, the sign-up link, placing — the edition's admins and logistics (v21,
// mayRegisterKk: SignupPanel's `registrar`); the orders logistics and the admins — an archived edition the admins' alone.
import { useCallback, useEffect, useMemo, useState } from "react";
import { isLogisticsRole } from "../../data/types";
import { Link } from "react-router";
import type { KkData } from "../../data/kk";
import { israelMoment } from "../../domain/israelTime";
import { bookRows, bookTable } from "../../exports/logistics";
import { Bar, PaperTable, type TabProps } from "../logistics/parts";
import { Button, useRunner } from "../settings/kit";
import { archivedEdition } from "../stages/parts";
import { mayRegisterKk, useWeekStore } from "../weekStore";
import { BookOrder } from "./BookOrder";
import type { Act } from "./parts";
import { SignupPanel } from "./SignupPanel";

export function KkLogistics({ port, week, actor, notify, clear }: TabProps) {
  const store = useWeekStore();
  const editionId = week.edition.id;
  const [data, setData] = useState<{ edition: number; kk: KkData } | null>(null);
  const [failed, setFailed] = useState(false);
  const { busy, run } = useRunner(notify, clear);
  const load = useCallback(async () => {
    try {
      const kk = await port.kk.load(editionId);
      setData({ edition: editionId, kk });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [port, editionId]);
  useEffect(() => void load(), [load]);
  // not in Realtime: back to the tab, read again (sign-ups arrive through the link meanwhile)
  useEffect(() => {
    const on = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, [load]);
  const kk = data?.edition === editionId ? data.kk : null;

  /** One action: progress on its button, a toast, then kk read again. */
  const act: Act = async (key, fn, ok, onRefused) => {
    const done = await run(key, fn, ok, onRefused);
    await load();
    return done;
  };

  const rows = useMemo(() => (kk ? bookRows(week, kk) : []), [week, kk]);
  const table = () => bookTable(rows, week.edition.label, israelMoment);
  const ordered = rows.filter((r) => r.orderedAt).length;
  // as «לוגיסטיקה ← ספרים» had it: logistics and the admins — an archived edition the admins' alone
  const books = actor.isAdmin || (isLogisticsRole(actor.role) && !archivedEdition(week));

  return (
    <>
      {failed && (
        <div role="alert" className="rounded-xl border border-bad/30 bg-bad/5 p-4 text-sm print:hidden">
          <p className="mb-2">לא הצלחנו לטעון את הקבוצות.</p>
          <Button onClick={() => void load()}>לנסות שוב</Button>
        </div>
      )}
      {/* the sign-up: on screen only — the page prints the book orders */}
      <div className="print:hidden">
        <SignupPanel week={week} kk={kk} registrar={mayRegisterKk(actor, week.edition)} admin={actor.isAdmin} busy={busy} act={act} port={port} notify={notify} onSaved={store.reload} />
      </div>

      <PaperTable table={table()} title={`ספרים · מכריכה לכריכה · שבוע וולוז'ין ${week.edition.label}`} landscape />
      <section aria-labelledby="kk-books" className="space-y-3 print:hidden">
        <h3 id="kk-books" className="font-display text-lg font-bold text-navy">
          הספרים
        </h3>
        <Bar week={week} tab="books" table={table} notify={notify} summary={kk == null ? (failed ? "לא נטען" : "טוען…") : rows.length === 0 ? "עוד אין ספרים במכריכה לכריכה." : `${rows.length === 1 ? "קבוצה אחת" : `${rows.length} קבוצות`} · הוזמנו ${ordered}`} />
        <p className="text-sm text-ink-soft">
          ספר אחד לכל קבוצה, לכל השבוע. כמה עותקים להזמין כותבים כאן. את הקבוצות עצמן (הספר, המעבירים, המרחב) בונים המדריכים ב
          <Link to="/kk" className="font-bold text-navy underline underline-offset-4 hover:text-navy-800">
            «מכריכה לכריכה»
          </Link>
          .
        </p>
        {kk && rows.length > 0 && (
          <ul aria-label="הספרים" className="grid items-start gap-2 md:grid-cols-2">
            {rows.map((r) => (
              <li key={r.group.id} data-book-row={r.group.id} className="space-y-1 rounded-xl border border-line bg-card p-3 shadow-sm">
                <p className="font-bold text-navy">
                  {r.title}
                  {r.author && <span className="font-normal text-ink-soft"> · {r.author}</span>}
                </p>
                <p className="text-sm text-ink-soft">
                  {r.place || "עוד אין מרחב"} · {r.leaders ? `מעבירים: ${r.leaders}` : "בלי מעבירים"}
                </p>
                <BookOrder g={r.group} kk={kk} signed={r.signups} leaders={r.leaderCount} editable={books} busy={busy} act={act} port={port} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
