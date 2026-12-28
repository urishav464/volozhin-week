// «לוגיסטיקה ← מרצים ← הסעות» — logistics' transport board (the reset, phase 3; v25: the transports are logistics' own,
// with no approval step). ONE transports read (cmds.transports(): every transport asked, each with its state and its
// pickup_min — personal data, never in the Week) and the edition's staff shifts (useRota: port.rota.load, no phones),
// re-read when a board lesson's version or state changes, after every write, and (the review) on the tab's return and
// every two minutes (useTransports.ts). One day at a time (`?day=`): a time axis from a tablet up (BoardAxis —
// aria-hidden) and its text twin, the list, which is the phone's whole board. The list is by pickup time: each request
// with its state («התבקשה» / «סודרה» — the lesson's own, from the Week), the staff on campus during the trip and the
// cohorts that could drive (lanes.ts driverSuggestions — the crossing of the requests and the staff), and for whom
// set_transport_driver lets close it (mayArrangeTransport: logistics of the edition, either role, or a global admin —
// never the edition's admins, who read the board) «סידור ההסעה» (ArrangeForm: a driver from the suggestions or typed, a
// phone, the time), «ביטול הסידור» (back to «התבקשה», the driver cleared) and «ביטול ההסעה» (back to none). The pickup
// address is the handler's: written on the lesson page (they change it until it is arranged, then they ask here). The
// addresses and the drivers' phones only behind «כולל כתובות וטלפונים».
// Print and the files (v25): «לוח ההסעות» by day or by driver (transportScheduleByDay / ByDriver — the one chosen is
// printed and the CSV's; the xlsx has both, «הסעות וצוות» and the list «הסעות»).
import { Fragment, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type { TransportDriverPatch } from "../../data/commands";
import { mayArrangeTransport } from "../../domain/approvals";
import { lessonHandlerNames } from "../../domain/handler";
import { lessonPath } from "../../domain/routes";
import { DAY_NAMES, DAYS, type Day, fmt, fmtRange } from "../../domain/time";
import { NOT_ARRANGED, type ScheduleView, transportRows, transportScheduleByDay, transportScheduleByDriver, transportStaffTable, transportTable } from "../../exports/logistics";
import { teachingWhen } from "../../exports/tracking";
import { Chip } from "../../grid/bits";
import { maySeeRotaContacts, useRota } from "../rota/shared";
import { Button, Confirm, useFocusBack, useFocusRescue, useRunner } from "../settings/kit";
import { LINK_BUTTON } from "../stages/parts";
import { BoardAxis } from "./BoardAxis";
import { ArrangeForm, type DriverSuggest, useCohortPhone } from "./DriverForm";
import {
  AXIS, boardCounts, boardDayParam, boardPickupMin, type BoardState, defaultBoardDay, type DriveCohort, type DriverSuggestions, driverSuggestions, lanesPerDay, pickupText,
  type ShiftLane, type TransportLane, transportLanes,
} from "./lanes";
import { Bar, PaperTable, PersonalToggle, type TabProps } from "./parts";
import { useTransports } from "./useTransports";

/** Where a transport stands, in words (the axis draws it in colour) — v25: no approval step. */
export const BOARD_STATE: Record<BoardState, { text: string; tone: "warn" | "info" | "ok" }> = {
  requested: { text: "התבקשה — עוד לא סודרה", tone: "warn" },
  arranged: { text: "סודרה", tone: "ok" },
};

export const NOT_LOADED = "לא נטען";

export const PICKUP_ON_LESSON_PAGE = "את כתובת האיסוף כותבים בדף השיעור — מי שמטפל/ת במרצה, עד שההסעה מסודרת.";
/** Said to who reads the board but does not close a transport (an edition's admin): who does. */
export const ARRANGERS_NOTE = "את ההסעות מסדרים צוות הלוגיסטיקה (והמדריך/ה של כל המחזורים).";
export const DETAILS_HIDDEN = "פרטי ההסעה לא גלויים לך.";
export const UNKNOWN_PICKUP = "שעת איסוף לא ידועה";
/** «ביטול הסידור» asks once: the driver goes, and the escort's page stops showing them. */
export const UNARRANGE_CONFIRM = "לבטל את הסידור? הנהג/ת והטלפון יימחקו, וההסעה תחזור ל«התבקשה».";
/** «ביטול ההסעה» asks once: the request goes with its address and time. */
export const CANCEL_CONFIRM = "לבטל את ההסעה? היא תימחק עם כתובת ושעת האיסוף, ומי שמטפל/ת במרצה יראה/תראה שאין הסעה.";

const rowId = (lessonId: number) => `board-row-${lessonId}`;

export const SCHEDULE_VIEW_LABEL: Record<ScheduleView, string> = { day: "לפי יום", driver: "לפי נהג/ת" };

export function TransportBoard({ port, week, actor, notify, clear, label, reload }: TabProps & { reload: () => Promise<void> }) {
  const cmds = useMemo(() => port.commands(week.edition.id), [port, week.edition.id]);
  // the one transports read: again whenever a board lesson's version or state changes, when the tab comes back into
  // view and every two minutes while it is (useTransports.ts — the staff schedule's too)
  const { rows: details, failed, load } = useTransports(port, week);
  // «כולל כתובות וטלפונים»: off by default; the board is keyed by the edition, so another edition starts it off again
  const [personal, setPersonal] = useState(false);
  const [view, setView] = useState<ScheduleView>("day");
  const [editing, setEditing] = useState<number | null>(null);
  const rota = useRota(port, week.edition.id);
  const { busy, run } = useRunner(notify, clear);
  const focus = useFocusBack();
  const rescue = useFocusRescue();
  const [params, setParams] = useSearchParams();

  const day: Day = boardDayParam(params.get("day")) ?? defaultBoardDay(week, new Date().toISOString());
  const setDay = (d: Day) =>
    setParams(
      (p) => {
        const next = new URLSearchParams(p);
        next.set("day", String(d));
        return next;
      },
      { replace: true },
    );
  const perDay = lanesPerDay(week);
  const lanes = useMemo(() => transportLanes(week, details, rota.data, day), [week, details, rota.data, day]);
  const counts = boardCounts(week);
  const total = counts.requested + counts.arranged;
  // set_transport_driver's people (v25): logistics of the edition or a global admin — never an edition's admin
  const arranges = mayArrangeTransport(actor, week.edition);
  // v20: a cohort's contact's phone into «טלפון הנהג/ת» — only for whom app.may_see_rota_contacts would give one
  const phoneFor = useCohortPhone(port, week.edition.id, maySeeRotaContacts(actor, week.edition));
  const suggestionsOf = (t: TransportLane): DriverSuggestions | null =>
    rota.data ? driverSuggestions(week, rota.data, t.lesson, boardPickupMin(t.lesson.start_min, t.details)) : null;
  const suggestFor = (t: TransportLane): DriverSuggest => ({ lists: suggestionsOf(t), failed: rota.data == null && rota.failed != null, phoneFor });

  const rows = useMemo(() => transportRows(week, details), [week, details]);
  // «לוח ההסעות»: the view chosen on paper and in the CSV; the xlsx has both, the staff beside the transports, and the list
  const byDay = () => transportScheduleByDay({ week, details, personal });
  const byDriver = () => transportScheduleByDriver({ week, details, personal });
  const table = () => (view === "day" ? byDay() : byDriver());
  const sheets = () => [byDay(), byDriver(), transportStaffTable({ week, details, rota: rota.data, personal }), transportTable(rows, week.edition.label, personal)];

  /** A write, then the week and the read again (a stale answer: the runner says so, and both are fresh). */
  const write = async (lessonId: number, what: string, patch: TransportDriverPatch, ok: string, onRefused?: (code: string | null) => boolean) => {
    const done = await run(`${lessonId}|${what}`, () => cmds.setTransportDriver(lessonId, patch), ok, onRefused);
    await Promise.all([reload(), load()]);
    // the row may have left the day (cancelled) or changed under the hand: it keeps the focus, else the list's heading
    rescue(() => document.getElementById(rowId(lessonId)) ?? document.getElementById("board-transports"));
    return done;
  };
  const pick = (lessonId: number) => document.getElementById(rowId(lessonId))?.focus();

  const summary =
    total === 0 ? (
      "אין הסעות שהתבקשו."
    ) : (
      <span data-board-counts>
        התבקשו ועוד לא סודרו {counts.requested} · סודרו {counts.arranged}
      </span>
    );

  return (
    <>
      <PaperTable table={table()} title={`${label} · לוח ההסעות ${SCHEDULE_VIEW_LABEL[view]} · שבוע וולוז'ין ${week.edition.label}${personal ? " · כולל כתובות וטלפונים: מידע אישי" : ""}`} landscape />
      <Bar week={week} tab="transports" table={table} sheets={sheets} personal={personal} notify={notify} summary={summary}>
        <PersonalToggle on={personal} setOn={setPersonal} />
        <fieldset className="min-w-0" data-schedule-view={view}>
          <legend className="text-sm font-semibold">לוח ההסעות להדפסה</legend>
          <div className="flex flex-wrap gap-x-3">
            {(["day", "driver"] as const).map((v) => (
              <label key={v} className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                <input type="radio" name="schedule-view" checked={view === v} onChange={() => setView(v)} className="size-4 accent-navy" />
                {SCHEDULE_VIEW_LABEL[v]}
              </label>
            ))}
          </div>
        </fieldset>
      </Bar>
      {failed && (
        <div role="alert" className="rounded-lg border border-bad/30 bg-bad/5 p-3 text-sm print:hidden">
          <p className="mb-2">לא הצלחנו לטעון את פרטי ההסעות.</p>
          <Button onClick={() => void load()}>לנסות שוב</Button>
        </div>
      )}
      <div className="space-y-1 text-sm text-ink-soft print:hidden">
        <p>{PICKUP_ON_LESSON_PAGE}</p>
        {!arranges && total > 0 && <p data-arrangers-note>{ARRANGERS_NOTE}</p>}
        <p>בהדפסה ובקבצים: «לוח ההסעות» לפי יום או לפי נהג/ת (הסעה לפני 06:30 עם הלילה שלפניה). בקובץ xlsx — שניהם, ועוד «הסעות וצוות» ורשימת ההסעות.</p>
      </div>

      <div role="group" aria-label="ימים" className="flex flex-wrap gap-1.5 print:hidden">
        {DAYS.map((d) => (
          <button
            key={d}
            type="button"
            data-day-tab={d}
            aria-pressed={d === day}
            aria-label={`יום ${DAY_NAMES[d]}: ${perDay[d] === 1 ? "הסעה אחת" : `${perDay[d]} הסעות`}`}
            onClick={() => setDay(d)}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-4 text-sm font-bold transition-colors duration-150 ${d === day ? "border-navy bg-navy text-white shadow-sm" : "border-line bg-card text-navy hover:border-navy/50 hover:bg-accent-soft"}`}
          >
            {DAY_NAMES[d]}
            <span className={`rounded-full px-1.5 text-xs ${d === day ? "bg-white/20" : "bg-sand-soft text-ink-soft"}`}>{perDay[d]}</span>
          </button>
        ))}
      </div>

      <section aria-label={`יום ${DAY_NAMES[day]}`} data-board-day={day} className="space-y-3 print:hidden">
        <BoardAxis transports={lanes.transports} shifts={lanes.shifts} onPick={pick} />
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-4 lg:space-y-0">
          <div className="min-w-0 space-y-2">
            <h3 id="board-transports" tabIndex={-1} className="font-display text-lg font-bold text-navy outline-none">
              הסעות ביום {DAY_NAMES[day]}
            </h3>
            {lanes.transports.length === 0 ? (
              <p className="text-sm text-ink-soft">אין הסעות ביום הזה.</p>
            ) : (
              <ul aria-labelledby="board-transports" className="grid items-start gap-2 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                {lanes.transports.map((t) => (
                  <TransportItem
                    key={t.lesson.id}
                    lane={t}
                    week={week}
                    loaded={details != null}
                    unknown={details == null && failed}
                    personal={personal}
                    arranges={arranges}
                    busy={busy}
                    onCampus={suggestionsOf(t)}
                    rotaLoading={rota.data == null && rota.failed == null}
                    editing={editing === t.lesson.id}
                    suggest={editing === t.lesson.id ? suggestFor(t) : undefined}
                    onEdit={() => setEditing(t.lesson.id)}
                    editRef={focus.ref(`arrange-${t.lesson.id}`)}
                    onSave={async (patch, onRefused) => {
                      const ok = await write(t.lesson.id, "arrange", patch, t.state === "arranged" ? "הסידור נשמר" : "ההסעה סודרה", onRefused);
                      return ok;
                    }}
                    onUnarrange={() => write(t.lesson.id, "unarrange", { arranged: false }, "הסידור בוטל — ההסעה חזרה ל«התבקשה»")}
                    onCancel={() => write(t.lesson.id, "cancel", { cancel: true }, "ההסעה בוטלה")}
                    onClose={() => {
                      setEditing(null);
                      focus.back(`arrange-${t.lesson.id}`);
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
          <div className="min-w-0 space-y-4">
            <Shifts shifts={lanes.shifts} loading={rota.data == null && rota.failed == null} failed={rota.data == null && rota.failed != null} retry={() => void rota.reload()} />
            <DriveCohorts drivers={lanes.drivers} loading={rota.data == null && rota.failed == null} failed={rota.data == null && rota.failed != null} />
          </div>
        </div>
      </section>
    </>
  );
}

/**
 * Who is on campus during the trip — the crossing of a request and the staff (driverSuggestions): the staff on shift
 * between the pickup and the lesson's start, and the cohorts that can drive and are on campus then. Names and hours
 * only (no phone). Nothing without a pickup time.
 */
function OnCampus({ lists, loading }: { lists: DriverSuggestions | null; loading: boolean }) {
  if (lists == null) return <>{loading ? "טוען…" : "לא נטען"}</>;
  if (lists.at == null) return <>אין שעת איסוף</>;
  const cohorts = lists.cohorts.map((c) => c.cohort.name);
  if (lists.staff.length === 0 && cohorts.length === 0) return <>אין אנשי צוות במשמרת בשעות האלה</>;
  return (
    <span data-on-campus>
      {/* the review (L1): each range its own left-to-right island — one bdi for the whole line drew them reversed */}
      {lists.staff.map((p, i) => (
        <Fragment key={p.shift.id}>
          {i > 0 && " · "}
          <bdi>{p.who}</bdi> (<bdi dir="ltr">{fmtRange(p.shift.start_min, p.shift.end_min)}</bdi>)
        </Fragment>
      ))}
      {lists.staff.length > 0 && cohorts.length > 0 && " · "}
      {cohorts.length > 0 && <>מכינות שיכולות להסיע: {cohorts.join(", ")}</>}
    </span>
  );
}

function TransportItem({
  lane: t,
  week,
  loaded,
  unknown,
  personal,
  arranges,
  busy,
  onCampus,
  rotaLoading,
  editing,
  suggest,
  onEdit,
  editRef,
  onSave,
  onUnarrange,
  onCancel,
  onClose,
}: {
  lane: TransportLane;
  week: TabProps["week"];
  loaded: boolean;
  /** The transports read failed: the pickup and the driver are not known (the state is: the Week says it). */
  unknown: boolean;
  personal: boolean;
  /** May this viewer close it (mayArrangeTransport)? Else the row is read-only. */
  arranges: boolean;
  busy: string | null;
  /** The staff and cohorts on campus during the trip (null while the rota loads, or when it failed). */
  onCampus: DriverSuggestions | null;
  rotaLoading: boolean;
  editing: boolean;
  /** v20: who could drive, while the form is open. */
  suggest?: DriverSuggest;
  onEdit: () => void;
  editRef: (el: HTMLElement | null) => void;
  onSave: (patch: TransportDriverPatch, onRefused: (code: string | null) => boolean) => Promise<boolean>;
  onUnarrange: () => Promise<boolean>;
  onCancel: () => Promise<boolean>;
  onClose: () => void;
}) {
  const l = t.lesson;
  const d = t.details;
  const state = BOARD_STATE[t.state];
  const when = teachingWhen(l, week.edition.settings?.lesson_minutes);
  const handler = lessonHandlerNames(week, l.id);
  const name = t.speaker || t.title;
  // this row's own busy key: «<lesson>|<what>»
  const prefix = `${l.id}|`;
  const mine = busy?.startsWith(prefix) ? busy.slice(prefix.length) : null;
  const [asking, setAsking] = useState<"unarrange" | "cancel" | null>(null);
  const focus = useFocusBack();
  const rescue = useFocusRescue();
  const p = pickupText(t);

  return (
    <li id={rowId(l.id)} tabIndex={-1} data-transport-row={l.id} data-state={t.state} className="space-y-2 rounded-xl border border-line bg-card p-3 shadow-sm outline-none focus:ring-2 focus:ring-navy">
      <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
        <div className="min-w-0 flex-1">
          <p className="font-bold break-words text-navy">{t.speaker || "TBD"}</p>
          <p className="text-sm break-words text-ink-soft">
            <bdi dir="ltr">{when.time}</bdi> · {t.title}
          </p>
        </div>
        <Chip tone={state.tone}>{state.text}</Chip>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-sm">
        <dt className="text-ink-soft">הסעה</dt>
        <dd className="min-w-0">
          {t.roundTrip ? "הלוך ושוב" : "הלוך"}
          {t.returnAt != null && (
            <span data-return={t.returnAt}>
              {" "}
              · חזרה מ-<bdi dir="ltr">{fmt(t.returnAt)}</bdi>
            </span>
          )}
        </dd>
        <dt className="text-ink-soft">בטיפול</dt>
        <dd className="min-w-0 break-words">{handler ?? "בלי אחראי/ת"}</dd>
        <dt className="text-ink-soft">איסוף</dt>
        <dd className="min-w-0 break-words" data-pickup data-clamped={p.early || undefined}>
          {unknown ? (
            NOT_LOADED
          ) : !loaded ? (
            "טוען…"
          ) : d == null ? (
            DETAILS_HIDDEN
          ) : p.time ? (
            <>
              <bdi dir="ltr">{p.time}</bdi>
              {p.early && (
                <>
                  {" "}
                  (לפני <bdi dir="ltr">{fmt(AXIS.start)}</bdi>)
                </>
              )}
            </>
          ) : (
            (p.words ?? UNKNOWN_PICKUP)
          )}
        </dd>
        {personal && d && (
          <>
            <dt className="text-ink-soft">כתובת איסוף</dt>
            <dd className="min-w-0 break-words">{d.pickup_address || "—"}</dd>
          </>
        )}
        <dt className="text-ink-soft">בקמפוס בשעת הנסיעה</dt>
        <dd className="min-w-0 break-words text-ink-soft">
          <OnCampus lists={onCampus} loading={rotaLoading} />
        </dd>
        {t.state === "arranged" && d && (
          <>
            <dt className="text-ink-soft">נהג/ת</dt>
            <dd className="min-w-0 break-words" data-driver>
              {d.driver_name || NOT_ARRANGED}
            </dd>
            {personal && (
              <>
                <dt className="text-ink-soft">טלפון הנהג/ת</dt>
                <dd className="min-w-0 break-all">{d.driver_phone ? <bdi>{d.driver_phone}</bdi> : "—"}</dd>
              </>
            )}
          </>
        )}
      </dl>

      {arranges && d && editing && (
        <div className="rounded-lg border border-line bg-paper-light p-3">
          <ArrangeForm
            label={name}
            d={{
              driver_name: d.driver_name, driver_phone: d.driver_phone, pickup_time: d.pickup_time, pickup_min: d.pickup_min, arranged: t.state === "arranged",
              pickup_address: d.pickup_address, transport: l.transport === "none" ? undefined : l.transport,
            }}
            lessonStart={l.start_min}
            busy={mine === "arrange"}
            onSave={onSave}
            onClose={onClose}
            suggest={suggest}
          />
        </div>
      )}

      {arranges && d && !editing && asking && (
        <Confirm
          text={asking === "cancel" ? CANCEL_CONFIRM : UNARRANGE_CONFIRM}
          confirm={asking === "cancel" ? "ביטול ההסעה" : "ביטול הסידור"}
          // the way back: «ביטול» would read as the action itself
          cancel="חזרה"
          busy={mine === asking}
          onConfirm={async () => {
            const done = await (asking === "cancel" ? onCancel() : onUnarrange());
            if (!done) return;
            setAsking(null);
            // the question leaves with its buttons: the row keeps the focus (a cancelled one has left: the list's heading)
            rescue(() => document.getElementById(rowId(l.id)) ?? document.getElementById("board-transports"));
          }}
          onCancel={() => {
            const k = asking;
            setAsking(null);
            focus.back(k);
          }}
        />
      )}

      <div className="flex flex-wrap gap-2">
        {arranges && d && !editing && !asking && (
          <>
            <Button ref={editRef} kind={t.state === "requested" ? "primary" : "secondary"} onClick={onEdit} aria-label={`${t.state === "requested" ? "סידור ההסעה" : "עריכת הסידור"}: ${name}`}>
              {t.state === "requested" ? "סידור ההסעה" : "עריכת הסידור"}
            </Button>
            {t.state === "arranged" && (
              <Button ref={focus.ref("unarrange")} kind="quiet" onClick={() => setAsking("unarrange")} aria-label={`ביטול הסידור: ${name}`}>
                ביטול הסידור
              </Button>
            )}
            <Button ref={focus.ref("cancel")} kind="quiet" onClick={() => setAsking("cancel")} aria-label={`ביטול ההסעה: ${name}`}>
              ביטול ההסעה
            </Button>
          </>
        )}
        <Link to={lessonPath(l.id, "pay")} className={LINK_BUTTON} aria-label={`לדף השיעור: ${name}`}>
          לדף השיעור
        </Link>
      </div>
    </li>
  );
}

/** The day's staff shifts: who is on when, so whoever finds a driver sees who is free. No phones. */
function Shifts({ shifts, loading, failed, retry }: { shifts: ShiftLane[]; loading: boolean; failed: boolean; retry: () => void }) {
  return (
    <section aria-labelledby="board-shifts" className="min-w-0 space-y-2">
      <h3 id="board-shifts" className="font-display text-lg font-bold text-navy">
        משמרות צוות
      </h3>
      {failed ? (
        <div role="alert" className="space-y-2 text-sm">
          <p>לא הצלחנו לטעון את משמרות הצוות.</p>
          <Button onClick={retry}>לנסות שוב</Button>
        </div>
      ) : loading ? (
        <p className="text-sm text-ink-soft">טוען…</p>
      ) : shifts.length === 0 ? (
        <p className="text-sm text-ink-soft">אין משמרות צוות ביום הזה.</p>
      ) : (
        <ul aria-labelledby="board-shifts" className="divide-y divide-sage/60 rounded-xl border border-line bg-card px-3 shadow-sm">
          {shifts.map((s) => (
            <li key={s.shift.id} data-shift={s.shift.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm">
              <bdi dir="ltr" className="font-semibold">
                {fmtRange(s.shift.start_min, s.shift.end_min)}
              </bdi>
              <span className="min-w-0 break-words">{s.who}</span>
              {s.shift.note && <span className="basis-full text-xs break-words text-ink-soft">{s.shift.note}</span>}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * v19: the cohorts whose staff can drive («הצוות שלה יכול להסיע», set in «תורנויות ← קבוצות ומכינות») — those on campus
 * that day first. Names only: the rota has no phone, and finding the driver stays a conversation. A failed rota read is
 * said once, by the shifts beside it.
 */
export function DriveCohorts({ drivers, loading, failed }: { drivers: DriveCohort[]; loading: boolean; failed: boolean }) {
  if (failed) return null;
  return (
    <section aria-labelledby="board-drive-cohorts" data-drive-cohorts className="min-w-0 space-y-2">
      <h3 id="board-drive-cohorts" className="font-display text-lg font-bold text-navy">
        מכינות שהצוות שלהן יכול להסיע
      </h3>
      {loading ? (
        <p className="text-sm text-ink-soft">טוען…</p>
      ) : drivers.length === 0 ? (
        <p className="text-sm text-ink-soft">אין מכינות שהצוות שלהן מסומן כיכול להסיע.</p>
      ) : (
        <ul aria-labelledby="board-drive-cohorts" className="divide-y divide-sage/60 rounded-xl border border-line bg-card px-3 shadow-sm">
          {drivers.map(({ cohort, present }) => (
            <li key={cohort.id} data-drive-cohort={cohort.id} data-present={present ? "y" : "-"} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2 text-sm">
              <span className="min-w-0 flex-1 break-words font-semibold">{cohort.name}</span>
              <Chip tone={present ? "ok" : "plain"}>{present ? "בקמפוס ביום הזה" : "לא בקמפוס ביום הזה"}</Chip>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
