// «מלווים» — the escorts' page (the logistics areas, PR A): everything about escorts in one place, no longer on the lesson
// page. At /escorts (the instructors and the trainees; its own title) and inside «לוגיסטיקה ← חניכים ← מלווים»
// (`embedded`: the frame's title). Three parts, in the order of the work:
//   «החניכים» — the trainees' list (RosterList, the same as «הגדרות ← חניכים»: a pasted column and its preview), each
//     name with how many lessons they escort; added to and renamed by the edition's admins, content and logistics, a
//     name deleted by the admins and logistics — never by logistics a memorial time's liaison or a מכריכה לכריכה leader
//     (the roster's RLS, v21: mayWriteRoster, mayDeleteRoster);
//   «הצעת שיבוץ» — «הצעה»: an escort for every lesson still waiting for one (src/domain/escortSuggest.ts), applied on
//     «אישור» through set_escort, one lesson at a time;
//   «שיבוץ לפי שיעור» — by day, each lesson's escort, «הצגה עצמית» and note, by hand.
// Writing an escort is set_escort's: the edition's admins, content and logistics (v21, app.require_escort_writer; an
// archive the admins'); the buttons follow mayAssignEscorts. Memorial times are not here: their liaison is set on
// «זמני זיכרון».
import { type ReactNode, useMemo } from "react";
import { Link } from "react-router";
import type { DataPort } from "../../data/port";
import type { Me } from "../../data/types";
import { escortLoad } from "../../domain/escorts";
import { useMedia } from "../../lib/useMedia";
import { RosterList } from "../settings/RosterList";
import { useRunner } from "../settings/kit";
import { EditionSelect, useToast } from "../speakers/parts";
import type { Act } from "../stages/parts";
import { actorIn, mayAssignEscorts, mayDeleteRoster, mayWriteRoster, useWeekStore } from "../weekStore";
import { ByLesson } from "./ByLesson";
import { escortLessons, rosterOrder } from "./parts";
import { Suggestion } from "./Suggestion";

export function EscortsPage({ port, me, embedded = false }: { port: DataPort; me: Me; embedded?: boolean }) {
  const store = useWeekStore();
  const { week, reload } = store;
  const { notify, clear, node: toast } = useToast();
  const { busy, run } = useRunner(notify, clear);
  const wide = useMedia("(min-width: 1024px)");
  const editionId = week?.edition.id ?? null;
  const cmds = useMemo(() => (editionId == null ? null : port.commands(editionId)), [port, editionId]);
  const load = useMemo(() => (week ? escortLoad(week) : new Map<number, number>()), [week]);
  const lessons = useMemo(() => (week ? escortLessons(week) : []), [week]);
  const roster = useMemo(() => rosterOrder(week?.roster ?? []), [week?.roster]);

  const frame = (body: ReactNode) =>
    embedded ? (
      <div className="space-y-4">
        {body}
        {toast}
      </div>
    ) : (
      <div className="mx-auto max-w-5xl space-y-4 pb-20">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="font-display text-2xl font-extrabold text-navy">מלווים</h2>
          <EditionSelect />
        </div>
        {body}
        {toast}
      </div>
    );

  if (store.problem === "none") return frame(<p className="mt-10 text-center text-ink-soft">עוד לא נפתח מחזור.</p>);
  if (store.problem === "error") return frame(<p className="mt-10 text-center text-bad">לא הצלחנו לטעון. כדאי לרענן את הדף.</p>);
  if (!week || !cmds) return frame(<p className="mt-10 text-center text-ink-soft">טוען…</p>);

  const actor = actorIn(me, week.edition);
  const assigns = mayAssignEscorts(actor, week.edition);
  /** A command, then the week again (set_escort's refusals beside the row that asked). */
  const act: Act = async (key, fn, ok, onRefused) => {
    const done = await run(key, fn, ok, onRefused);
    await reload();
    return done;
  };

  return frame(
    <>
      <p className="text-sm text-ink-soft">
        רשימת החניכים, הצעה לשיבוץ, ושיבוץ ביד לכל שיעור.{" "}
        <Link to="/print/escorts" className="font-bold text-navy underline underline-offset-4 hover:text-navy-800">
          רשימת המלווים להדפסה ‹
        </Link>
      </p>
      <RosterList
        key={week.edition.id}
        port={port.settings}
        editionId={week.edition.id}
        notify={notify}
        clear={clear}
        wide={wide}
        canEdit={mayWriteRoster(actor, week.edition)}
        canDelete={mayDeleteRoster(actor, week.edition)}
        deleteRule={(ties) => mayDeleteRoster(actor, week.edition, ties)}
        title="החניכים"
        loads={load}
        onChanged={reload}
      />
      <Suggestion key={`s${week.edition.id}`} week={week} lessons={lessons} roster={roster} canEdit={assigns} cmds={cmds} notify={notify} clear={clear} reload={reload} />
      <ByLesson week={week} lessons={lessons} roster={roster} load={load} canEdit={assigns} cmds={cmds} busy={busy} act={act} />
    </>,
  );
}
