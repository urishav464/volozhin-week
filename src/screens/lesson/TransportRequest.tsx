// «תשלום והסעה» on the lesson page (the reset, phase 2; v25 — the payment and the transport are two requests). The
// payment: the handler (or an admin) asks an amount, or none (a volunteer) — set_payment, the amount alone — and then
// only where it stands («ממתין לאישור / אושר / לא אושר»): «צוות לוגיסטיקה» decide it (decide_payments). The transport:
// the handler asks it, changes it and withdraws it — the kind and where and when to collect the speaker, one call
// (set_transport_request) — until logistics arrange it; it has no approval. The page shows its state as it changes
// («התבקשה», «סודרה» with the driver's name and the time); nothing here closes it (only logistics, on their board), and
// once it is arranged a change is asked of logistics (the database refuses it: `transport_arranged`). The driver's
// phone is on the escort's page, not here. The pickup is personal data, read one lesson at a time (cmds.transport →
// app.may_see_transport); where it may not be kept (a practice or demo week), one line says so and the kind goes alone.
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { TRANSPORTS, STAGE_LIMITS } from "../../data/stageRules";
import { pickupInput, typedPickupMin } from "../../domain/pickup";
import { shekels, TRANSPORT_LABEL, TRANSPORT_STATE_LABEL, transportState } from "../../domain/stages";
import { fmt } from "../../domain/time";
import type { Approval, Lesson, Transport, TransportDetails, TransportState } from "../../domain/types";
import { errorMessage } from "../../errors";
import { Chip } from "../../grid/bits";
import { Button, Field, INPUT, useFocusRescue } from "../settings/kit";
import { Choice, LINK_BUTTON, Problem, type StageCtx, whenText } from "../stages/parts";
import { paymentPlan, transportPlan } from "./request";

/** Where a payment request stands, in the trainee's three words (nothing asked has none). */
export const REQUEST_STATE: Record<Exclude<Approval, "none">, { text: string; tone: "warn" | "ok" | "bad" }> = {
  pending: { text: "ממתין לאישור", tone: "warn" },
  approved: { text: "אושר", tone: "ok" },
  rejected: { text: "לא אושר", tone: "bad" },
};

/** v25: where a transport stands — its own state, no approval («בלי הסעה» has no chip). */
export const TRANSPORT_STATE: Record<Exclude<TransportState, "none">, { text: string; tone: "warn" | "ok" }> = {
  requested: { text: "התבקשה — הלוגיסטיקה תסדר אותה", tone: "warn" },
  arranged: { text: TRANSPORT_STATE_LABEL.arranged, tone: "ok" },
};

export const HIDDEN_PICKUP = "כתובת ושעת איסוף נשמרות רק במחזור האמיתי של השנה.";
/** Once arranged: the handler's change goes through logistics (the database refuses it — `transport_arranged`). */
export const ASK_LOGISTICS = "ההסעה סודרה. כדי לשנות או לבטל אותה — פונים לצוות הלוגיסטיקה.";
/** Before it is arranged: who arranges it. */
export const ARRANGED_LATER = "את הנהג/ת ואת השעה הסופית קובע צוות הלוגיסטיקה, ואז ההסעה מסומנת «סודרה» כאן.";

/**
 * The pickup and driver as the caller may read them: undefined while loading, null when not theirs to see. `enabled`
 * false: nothing to read (no transport, and no request form for this viewer) — no call at all.
 */
export function useTransportDetails(cmds: StageCtx["cmds"], l: Pick<Lesson, "id" | "transport" | "transport_arranged">, enabled = true) {
  const [d, setD] = useState<TransportDetails | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    try {
      setD(await cmds.transport(l.id));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [cmds, l.id]);
  // again when what it holds changes: the transport asked or withdrawn, arranged or not
  useEffect(() => {
    if (enabled) void load();
  }, [load, enabled, l.transport, l.transport_arranged]);
  return { d, failed, load };
}

// ------------------------------------------------------------------ the payment

/** The handler's (or an admin's) payment request: the form while nothing is asked, refused, or «שינוי הבקשה»; else where it stands. */
export function PaymentRequest(ctx: StageCtx) {
  const { lesson: l } = ctx;
  const [changing, setChanging] = useState(false);
  // v30: «בלי תשלום», saved, is an answer like any other — shown, with «שינוי הבקשה»
  const formOpen = (l.approval === "none" && !l.pay_none) || l.approval === "rejected" || changing;
  const root = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue();
  const find = (sel: string) => () => root.current?.querySelector<HTMLElement>(sel);
  return (
    <div ref={root} className="space-y-3" data-payment-request>
      {(l.approval !== "none" || l.pay_none) && <PaymentSummary lesson={l} />}
      {formOpen ? (
        <PaymentForm
          {...ctx}
          onCancel={
            l.approval === "pending" || l.approval === "approved" || l.pay_none
              ? () => {
                  setChanging(false);
                  rescue(find("[data-change-payment]"));
                }
              : undefined
          }
          onDone={(sent) => {
            if (!sent) return;
            setChanging(false);
            rescue(find("[data-approval]"));
          }}
        />
      ) : (
        <Button
          kind="quiet"
          className="-ms-3"
          data-change-payment
          onClick={() => {
            setChanging(true);
            rescue(find("form input:not([disabled])"));
          }}
        >
          שינוי הבקשה
        </Button>
      )}
    </div>
  );
}

/** What was asked of the payment and where it stands: the amount, the decision's chip (`data-approval`) and note, and once approved whether it was paid. */
export function PaymentSummary({ lesson: l }: { lesson: Lesson }) {
  const state = l.approval !== "none" ? REQUEST_STATE[l.approval] : l.pay_none ? ({ text: "נשמר", tone: "ok" } as const) : null;
  return (
    <div className="space-y-2">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="text-ink-soft">תשלום</dt>
        <dd>{l.pay_amount != null ? <bdi className="font-semibold">{shekels(l.pay_amount)}</bdi> : "בלי תשלום"}</dd>
        {l.approval === "approved" && l.pay_amount != null && (
          <>
            <dt className="text-ink-soft">בפועל</dt>
            <dd>
              {l.paid_at ? (
                <>
                  שולם · <bdi>{whenText(l.paid_at)}</bdi>
                </>
              ) : (
                "טרם שולם"
              )}
            </dd>
          </>
        )}
      </dl>
      {state && (
        // focusable from a script only: where the focus lands once the request is sent
        <p data-approval={l.approval} tabIndex={-1} className="flex flex-wrap items-center gap-2 text-sm outline-none">
          <Chip tone={state.tone}>{state.text}</Chip>
          {l.approval_note && <span className="min-w-0 break-words text-ink-soft">«{l.approval_note}»</span>}
        </p>
      )}
    </div>
  );
}

function PaymentForm({ lesson: l, cmds, busy, act, onCancel, onDone }: StageCtx & { onCancel?: () => void; onDone: (sent: boolean) => void }) {
  const id = useId();
  const [kind, setKind] = useState<"none" | "paid">(l.pay_amount != null ? "paid" : "none");
  const [amount, setAmount] = useState(l.pay_amount != null ? String(l.pay_amount) : "");
  const [problem, setProblem] = useState<string | null>(null);
  const plan = paymentPlan(l, { kind, amount });
  const paid = l.paid_at != null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(plan.problem);
    if (plan.problem || plan.amount === undefined) return;
    const amountToSend = plan.amount;
    const done = await act("payment", () => cmds.setPayment(l.id, l.version, amountToSend), plan.ok, (code) => {
      if (code !== "bad_amount" && code !== "paid_locked") return false;
      setProblem(errorMessage(code));
      return true;
    });
    onDone(done);
  };
  return (
    <form onSubmit={(e) => void submit(e)} aria-label="בקשת תשלום" className="space-y-4" noValidate>
      {l.approval === "none" && l.pay_amount == null && !l.pay_none && (
        <p className="text-sm text-ink-soft">
          עוד לא התבקש תשלום. סכום שמבקשים כאן נשלח לאישור צוות לוגיסטיקה.{l.transport === "none" && " אין תשלום ואין הסעה? שומרים «בלי תשלום», והשלב נסגר."}
        </p>
      )}
      <Choice
        name={`${id}-paid`}
        legend="תשלום"
        disabled={paid}
        value={kind}
        options={[
          ["none", "בלי תשלום (התנדבות)"],
          ["paid", "תשלום"],
        ]}
        onChange={setKind}
      />
      {kind === "paid" && (
        <Field id={`${id}-amount`} label="סכום בשקלים" hint="מה שסוכם עם המרצה, במספר שלם.">
          <div className="flex max-w-xs items-center gap-2">
            <input
              id={`${id}-amount`}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              disabled={paid}
              aria-invalid={problem != null && (plan.value === "bad" || plan.value === "empty") ? true : undefined}
              aria-describedby={`${id}-amount-hint`}
              className={INPUT}
            />
            <span aria-hidden className="font-semibold">
              ₪
            </span>
          </div>
        </Field>
      )}
      {paid && <p className="text-xs text-ink-soft">שולם — כדי לשנות את הסכום, קודם מבטלים «שולם».</p>}
      {problem && <Problem>{problem}</Problem>}
      {l.approval === "approved" && !plan.nothing && <p className="text-xs text-ink-soft">שינוי בסכום של תשלום שאושר מחזיר אותו לאישור.</p>}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" disabled={plan.nothing} keepFocus busy={busy === "payment"} busyLabel="שולח…">
          {plan.label}
        </Button>
        {onCancel && <Button onClick={onCancel}>ביטול</Button>}
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ the transport

/**
 * The transport's state on the page (v25), for everyone who opens it: the chip (`data-transport-state`), the kind, and
 * as the caller may read them the pickup and — once «סודרה» — the driver's name and the time. Never the driver's phone.
 */
export function TransportStatus({ lesson: l, d }: { lesson: Lesson; d: TransportDetails | null | undefined }) {
  const state = transportState(l);
  const chip = state === "none" ? null : TRANSPORT_STATE[state];
  const time = d ? typedPickupMin(l.start_min, { pickup_time: d.pickup_time, pickup_min: null }) : null;
  return (
    <div className="space-y-2">
      <p data-transport-state={state} tabIndex={-1} className="flex flex-wrap items-center gap-2 text-sm outline-none">
        <span>{TRANSPORT_LABEL[l.transport]}</span>
        {chip && <Chip tone={chip.tone}>{chip.text}</Chip>}
      </p>
      {state !== "none" && d && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {d.pickup_address && (
            <>
              <dt className="text-ink-soft">כתובת איסוף</dt>
              <dd className="min-w-0 break-words">{d.pickup_address}</dd>
            </>
          )}
          {d.pickup_time && (
            <>
              <dt className="text-ink-soft">{state === "arranged" ? "שעת האיסוף" : "שעת איסוף מבוקשת"}</dt>
              <dd className="min-w-0 break-words" data-pickup-time>
                {time != null ? <bdi dir="ltr">{fmt(time)}</bdi> : <bdi>{d.pickup_time}</bdi>}
              </dd>
            </>
          )}
          {state === "arranged" && d.driver_name && (
            <>
              <dt className="text-ink-soft">נהג/ת</dt>
              <dd className="min-w-0 break-words" data-driver>
                {d.driver_name}
              </dd>
            </>
          )}
        </dl>
      )}
    </div>
  );
}

/**
 * The transport on the lesson page: its state for everyone; for the handler (or an admin) — `mine` — the request: asked,
 * changed and withdrawn here until it is arranged («שינוי ההסעה»), then a line that logistics change it now.
 */
export function TransportPart(ctx: StageCtx) {
  const { lesson: l, cmds, mine } = ctx;
  const state = transportState(l);
  // read when there is a transport to show, or a request form that may keep a pickup (the handler's, not yet arranged)
  const t = useTransportDetails(cmds, l, state !== "none" || (mine && !l.transport_arranged));
  const [changing, setChanging] = useState(false);
  const formOpen = mine && !l.transport_arranged && (state === "none" || changing);
  const root = useRef<HTMLDivElement>(null);
  const rescue = useFocusRescue();
  const find = (sel: string) => () => root.current?.querySelector<HTMLElement>(sel);
  return (
    <div ref={root} role="group" aria-label="הסעה" className="space-y-3" data-transport-request>
      <p className="text-sm font-bold">הסעה</p>
      {state !== "none" && <TransportStatus lesson={l} d={t.d} />}
      {formOpen ? (
        <TransportForm
          {...ctx}
          details={t}
          onCancel={
            state === "none"
              ? undefined
              : () => {
                  setChanging(false);
                  rescue(find("[data-change-transport]"));
                }
          }
          onDone={async (sent) => {
            if (!sent) return;
            setChanging(false);
            await t.load();
            rescue(() => root.current?.querySelector<HTMLElement>("[data-transport-state]") ?? root.current?.querySelector<HTMLElement>("form input:not([disabled])"));
          }}
        />
      ) : state === "none" ? (
        <p className="text-sm">לא התבקשה הסעה.</p>
      ) : l.transport_arranged ? (
        mine && (
          <p className="text-sm text-ink-soft" data-ask-logistics>
            {ASK_LOGISTICS}
          </p>
        )
      ) : (
        <>
          <p className="text-xs text-ink-soft">{ARRANGED_LATER}</p>
          {mine && (
            <Button
              kind="quiet"
              className="-ms-3"
              data-change-transport
              onClick={() => {
                setChanging(true);
                rescue(find("form input:not([disabled])"));
              }}
            >
              שינוי ההסעה
            </Button>
          )}
        </>
      )}
      {t.failed && t.d === undefined && state !== "none" && (
        <div role="alert" className="space-y-1">
          <p className="text-sm text-bad">לא הצלחנו לטעון את פרטי האיסוף.</p>
          <button type="button" className={LINK_BUTTON} onClick={() => void t.load()}>
            לנסות שוב
          </button>
        </div>
      )}
    </div>
  );
}

function TransportForm({
  lesson: l,
  cmds,
  busy,
  act,
  details: t,
  onCancel,
  onDone,
}: StageCtx & {
  details: ReturnType<typeof useTransportDetails>;
  onCancel?: () => void;
  onDone: (sent: boolean) => Promise<void>;
}) {
  const id = useId();
  const d = t.d;
  const [transport, setTransport] = useState<Transport>(l.transport === "none" ? "none" : l.transport);
  // the pickup starts from what is saved, once it is read (a field typed meanwhile is kept)
  const [address, setAddress] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const plan = transportPlan(l, { transport, address, time }, d);
  // a pickup an older screen wrote as words («אחרי השיעור»): shown beside the time input, which cannot hold it
  const oldWords = d?.pickup_time && pickupInput(d.pickup_time) === "" ? d.pickup_time : null;
  // a transport asked while the pickup is not read — still being read, or the read failed (the review, L6): wait for
  // it, else the request would go out with no address and no time
  const reading = transport !== "none" && d === undefined;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setProblem(plan.problem);
    if (plan.problem || !plan.patch) return;
    const patch = plan.patch;
    const done = await act("transport", () => cmds.setTransportRequest(l.id, patch), plan.ok, (code) => {
      // arranged meanwhile, or the pickup refused: said beside the form, which stays as typed
      if (code !== "transport_arranged" && code !== "bad_value" && code !== "transport_hidden") return false;
      setProblem(errorMessage(code));
      return true;
    });
    await onDone(done);
  };

  return (
    <form onSubmit={(e) => void submit(e)} aria-label="בקשת הסעה" className="space-y-4" noValidate>
      <Choice
        name={`${id}-transport`}
        legend="צריך הסעה?"
        value={transport}
        options={TRANSPORTS.map((x) => [x, TRANSPORT_LABEL[x]] as const)}
        onChange={setTransport}
      />
      {transport !== "none" &&
        (d === undefined ? (
          t.failed ? (
            <div role="alert" className="space-y-1">
              <p className="text-sm text-bad">לא הצלחנו לטעון את פרטי האיסוף.</p>
              <button type="button" className={LINK_BUTTON} onClick={() => void t.load()}>
                לנסות שוב
              </button>
            </div>
          ) : (
            <p className="text-sm text-ink-soft">טוען…</p>
          )
        ) : d === null ? (
          <p className="text-sm text-ink-soft">{HIDDEN_PICKUP}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Field id={`${id}-addr`} label="כתובת איסוף">
              <input
                id={`${id}-addr`}
                value={plan.address}
                maxLength={STAGE_LIMITS.pickup_address}
                onChange={(e) => setAddress(e.target.value)}
                aria-invalid={problem != null && !plan.address.trim() ? true : undefined}
                className={INPUT}
                autoComplete="off"
              />
            </Field>
            <Field id={`${id}-time`} label="שעת איסוף" hint={oldWords ? <>נרשם קודם: «{oldWords}»</> : undefined}>
              <input
                id={`${id}-time`}
                type="time"
                step={300}
                dir="ltr"
                value={plan.time}
                onChange={(e) => setTime(e.target.value)}
                aria-invalid={problem != null && !plan.time ? true : undefined}
                aria-describedby={oldWords ? `${id}-time-hint` : undefined}
                className={`${INPUT} tabular-nums`}
              />
            </Field>
          </div>
        ))}
      {problem && <Problem>{problem}</Problem>}
      {transport === "none" && l.transport !== "none" && <p className="text-xs text-ink-soft">בלי הסעה: ההסעה מתבטלת, ופרטי האיסוף שלה נמחקים.</p>}
      {transport !== "none" && <p className="text-xs text-ink-soft">{ARRANGED_LATER}</p>}
      <div className="flex flex-wrap gap-2">
        <Button kind="primary" type="submit" disabled={plan.nothing || reading} keepFocus busy={busy === "transport"} busyLabel="שולח…">
          {plan.label}
        </Button>
        {onCancel && <Button onClick={onCancel}>ביטול</Button>}
      </div>
    </form>
  );
}
