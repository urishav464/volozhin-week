// An archive's lesson (last year's, imported) on the lesson page: the pickup and the driver to read, as the caller may
// read them — no edit (app.may_see_transport opens an archive's to a global admin only; everyone else reads why not).
// v25: the lesson page closes no transport — the staff's driver form that lived here (StaffTransport, v18–v24) is gone:
// only logistics arrange a transport, on their board (TransportBoard.tsx); everyone else reads its state on the page
// (TransportPart, TransportRequest.tsx).
import { Chip } from "../../grid/bits";
import { transportHiddenText, TransportView } from "../stages/PaymentStage";
import { LINK_BUTTON, type StageCtx } from "../stages/parts";
import { useTransportDetails } from "./TransportRequest";

export function TransportReadOnly({ lesson: l, actor, cmds }: StageCtx) {
  const t = useTransportDetails(cmds, l);
  const d = t.d;
  return (
    <div role="group" aria-label="פרטי ההסעה" data-transport-read className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-sm font-bold">פרטי ההסעה</p>
        <span className="text-xs text-ink-soft">· מידע אישי</span>
        {d && (
          <span className="ms-auto">
            <Chip tone={d.arranged ? "ok" : "warn"}>{d.arranged ? "ההסעה סודרה" : "ההסעה עוד לא סודרה"}</Chip>
          </span>
        )}
      </div>
      {t.failed && d === undefined ? (
        <div role="alert" className="space-y-1">
          <p className="text-sm text-bad">לא הצלחנו לטעון.</p>
          <button type="button" className={LINK_BUTTON} onClick={() => void t.load()}>
            לנסות שוב
          </button>
        </div>
      ) : d === undefined ? (
        <p className="text-sm text-ink-soft">טוען…</p>
      ) : d === null ? (
        <p className="text-sm text-ink-soft">{transportHiddenText(actor, l)}</p>
      ) : (
        <TransportView d={d} />
      )}
    </div>
  );
}
