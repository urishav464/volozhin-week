// «לוגיסטיקה ← בית» (the reset, phase 4; the logistics areas: `/logistics` with no page): the logistics team's home —
// how far the week is, then a card per area of the tree (areas.ts, always all five), each listing its pages: a page's
// name the link to it, its tasks' states and lines under it (the pure model: tasks.ts). It reads ONCE each, on opening
// (and again only for a read that failed, when «לנסות שוב» is pressed): the Week it is handed (weekStore), the rota
// (useRota → public.load_rota), מכריכה לכריכה (port.kk.load → public.load_kk) and the transports (cmds.transports() →
// public.get_transports_for) — the last only when it answers this viewer the edition's transports (maySeeTransports —
// the staff of a real live edition, deciding or not): elsewhere it answers nothing by rule. A failed read turns only its own tasks «לא נטען». Nothing is written here.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import type { LessonTransport } from "../../data/commands";
import type { KkData } from "../../data/kk";
import type { DataPort } from "../../data/port";
import { maySeeTransports } from "../../domain/approvals";
import type { Week } from "../../domain/types";
import { Chip } from "../../grid/bits";
import { useRota } from "../rota/shared";
import { Button, useFocusRescue } from "../settings/kit";
import type { Actor } from "../weekStore";
import { type HomeArea, type HomePage, logisticsTasks, TASK_STATE_LABEL, type TaskState } from "./tasks";

/** A read of the home: under way, its answer, or failed. */
type Read<T> = { kind: "loading" } | { kind: "ok"; data: T } | { kind: "failed" };

const TONE: Record<TaskState, "ok" | "warn" | "plain"> = { done: "ok", open: "warn", empty: "plain", unknown: "plain" };

/**
 * One read on opening (and again when `again` is called), its answer kept only while the component is the same edition's.
 * Asked again, the last outcome stays on screen (`asking` meanwhile) until the new answer comes — the home is never
 * swapped for «טוען…» under the focused «לנסות שוב».
 */
function useRead<T>(read: (() => Promise<T>) | null): { state: Read<T>; asking: boolean; again: () => void } {
  const [state, setState] = useState<Read<T>>({ kind: "loading" });
  const [asking, setAsking] = useState(false);
  const [asked, setAsked] = useState(0);
  const lastRead = useRef(read);
  useEffect(() => {
    if (lastRead.current !== read) {
      lastRead.current = read;
      setState({ kind: "loading" });
    }
    if (!read) return;
    let live = true;
    setAsking(true);
    read().then(
      (data) => {
        if (!live) return;
        setState({ kind: "ok", data });
        setAsking(false);
      },
      () => {
        if (!live) return;
        setState({ kind: "failed" });
        setAsking(false);
      },
    );
    return () => {
      live = false;
    };
  }, [read, asked]);
  const again = useCallback(() => setAsked((n) => n + 1), []);
  return { state, asking, again };
}

export function LogisticsHome({ port, week, actor }: { port: DataPort; week: Week; actor: Actor }) {
  const editionId = week.edition.id;
  const reading = maySeeTransports(actor, week.edition);
  const rota = useRota(port, editionId);
  const readKk = useCallback(() => port.kk.load(editionId), [port, editionId]);
  const readTransports = useCallback(() => port.commands(editionId).transports(), [port, editionId]);
  const kk = useRead<KkData>(readKk);
  const transports = useRead<LessonTransport[]>(reading ? readTransports : null);
  const [rotaAsking, setRotaAsking] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue();
  // a read asked again ends: once all have answered, a focus that fell to the page (the alert and its button left with
  // the failure) goes to the home; a read that failed again keeps the same button, focused
  const retrying = rotaAsking || (kk.asking && kk.state.kind === "failed") || (transports.asking && transports.state.kind === "failed");
  const wasRetrying = useRef(false);
  useEffect(() => {
    if (wasRetrying.current && !retrying) rescue(() => root.current);
    wasRetrying.current = retrying;
  }, [retrying, rescue]);

  const rotaSettled = rota.data != null || rota.failed != null;
  const settled = rotaSettled && kk.state.kind !== "loading" && (!reading || transports.state.kind !== "loading");
  if (!settled) return <p className="mt-6 text-center text-ink-soft">טוען…</p>;

  const kkData = kk.state.kind === "ok" ? kk.state.data : null;
  const transportData = reading && transports.state.kind === "ok" ? transports.state.data : null;
  const { line, areas } = logisticsTasks({ week, rota: rota.data, kk: kkData, transports: transportData, seesTransports: reading }, new Date().toISOString());
  const failed = rota.data == null || kk.state.kind === "failed" || (reading && transports.state.kind === "failed");
  const retry = () => {
    if (rota.data == null) {
      setRotaAsking(true);
      void rota.reload().finally(() => setRotaAsking(false));
    }
    if (kk.state.kind === "failed") kk.again();
    if (reading && transports.state.kind === "failed") transports.again();
  };

  return (
    <div ref={root} tabIndex={-1} role="group" aria-label="המשימות של הלוגיסטיקה" data-logistics-home className="space-y-4 outline-none">
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm">
          <p className="min-w-0 flex-1">לא הצלחנו לטעון חלק מהנתונים.</p>
          <Button busy={retrying} busyLabel="טוען…" onClick={retry}>
            לנסות שוב
          </Button>
        </div>
      )}
      <p className="text-sm font-semibold text-ink-soft">
        שבוע וולוז'ין · <span data-week-line>{line}</span>
      </p>
      <TaskAreas areas={areas} />
    </div>
  );
}

/** The five areas' cards: two side by side on a tablet, three from a laptop up, one under the other on a phone. */
export function TaskAreas({ areas }: { areas: readonly HomeArea[] }) {
  return (
    <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-3">
      {areas.map((a) => (
        <Area key={a.key} area={a} />
      ))}
    </div>
  );
}

function Area({ area: a }: { area: HomeArea }) {
  const id = useId();
  return (
    <section aria-labelledby={id} data-home-area={a.key} className="min-w-0 rounded-xl border border-line bg-card p-4 shadow-sm">
      <h3 id={id} className="mb-2 font-display text-lg font-bold text-navy">
        {a.title}
      </h3>
      <ul aria-labelledby={id} className="space-y-2">
        {a.pages.map((p) => (
          <PageRow key={p.key} page={p} />
        ))}
      </ul>
    </section>
  );
}

/**
 * A page: its name the link (≥ 44px), and each of its tasks — its state's chip and its line, read out after the link's
 * name; where a page has two tasks, each line says whose it is (its title). A page with no task: the link alone.
 */
function PageRow({ page: p }: { page: HomePage }) {
  const id = useId();
  const named = p.tasks.length > 1;
  const described = p.tasks.flatMap((t) => [...(named ? [`${id}-${t.key}-title`] : []), `${id}-${t.key}-state`, `${id}-${t.key}-line`]).join(" ");
  return (
    <li data-home-page={p.key} className="min-w-0 rounded-lg border border-line bg-paper-light px-3">
      <Link to={p.to} aria-describedby={described || undefined} className="inline-flex min-h-11 min-w-11 items-center font-bold break-words text-navy underline-offset-4 hover:underline">
        {p.label}
      </Link>
      {p.tasks.length > 0 && (
        <ul className="space-y-1 pb-2">
          {p.tasks.map((t) => (
            <li key={t.key} data-task={t.key} data-state={t.state} className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              {named && (
                <span id={`${id}-${t.key}-title`} className="text-sm font-semibold text-ink">
                  {t.title}:
                </span>
              )}
              <span id={`${id}-${t.key}-state`}>
                <Chip tone={TONE[t.state]}>{TASK_STATE_LABEL[t.state]}</Chip>
              </span>
              <p id={`${id}-${t.key}-line`} className="min-w-0 flex-1 basis-40 text-sm break-words text-ink-soft">
                {t.line}
              </p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
