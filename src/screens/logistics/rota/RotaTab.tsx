// «לוגיסטיקה ← מכינות ותורנויות» and «← צוות» (milestone 7, schema v16; the logistics areas): the campus duty roster
// beside the lessons, for the edition's logistics team (the administrator, «לוגיסטיקה») and its admins — one page at a
// time, the page given by LogisticsScreen's tree (areas.ts): «מכינות» (the cohorts, the meals, when each is on campus),
// «קבוצות», «תורנויות» (the duties and the shifts' hours), «לוח השיבוץ» (the board, the fair suggestion, the warnings,
// the loads), «מוצ״ש» (the Saturday-night preparations), v24 «אוכל וקניות» (the meals' menus, the shopping runs, the
// caterer), v31 «לינה» (the buildings, who sleeps where) and «צוות» (the staff's shifts). Everything is read once on
// entry (port.rota.load — never a phone) and again after every write: the rota is not in Realtime; moving between its
// pages keeps this one read. The edition's admins write, its logistics team while it is not archived
// (app.may_write_rota); anyone else here reads. The pages to print are «תוצרים ← תורנויות» (/print/rota), every member's.
import { useMemo } from "react";
import { isLogisticsRole } from "../../../data/types";
import type { DataPort } from "../../../data/port";
import type { Week } from "../../../domain/types";
import { RotaLoadFailed, maySeeRotaContacts, useRota } from "../../rota/shared";
import { useRunner } from "../../settings/kit";
import type { Notify } from "../../speakers/parts";
import { archivedEdition } from "../../stages/parts";
import type { Actor } from "../../weekStore";
import { Board } from "./Board";
import { CohortsPage } from "./CohortsPage";
import { DutiesPage } from "./DutiesPage";
import { FoodPage } from "./FoodPage";
import { Groups } from "./GroupsPage";
import { LodgingPage } from "./LodgingPage";
import type { Act, RotaCtx } from "./parts";
import { PrepTasks } from "./PrepTasks";
import { StaffShifts } from "./StaffShifts";

/** The rota's pages: the area «מכינות ותורנויות»'s seven (v24: «אוכל וקניות», v31: «לינה»), and «צוות»'s one (areas.ts). */
export type RotaPage = "cohorts" | "groups" | "duties" | "board" | "prep" | "food" | "lodging" | "staff";

/** app.may_write_rota in the browser: an admin of the edition, or its logistics team while it is neither an archive nor archived. */
export function mayWriteRota(actor: Pick<Actor, "isAdmin" | "role">, week: Week): boolean {
  return actor.isAdmin || (isLogisticsRole(actor.role) && !archivedEdition(week));
}

export function RotaTab({ port, week, actor, notify, clear, reloadWeek, page }: { port: DataPort; week: Week; actor: Actor; notify: Notify; clear: () => void; reloadWeek: () => Promise<void>; page: RotaPage }) {
  const rota = useRota(port, week.edition.id);
  const { busy, run } = useRunner(notify, clear);
  const { reload } = rota;
  const act: Act = useMemo(
    () => async (key, fn, ok, onRefused) => {
      const done = await run(key, fn, ok, onRefused);
      await reload();
      return done;
    },
    [run, reload],
  );
  const mayWrite = mayWriteRota(actor, week);

  if (!rota.data) return rota.failed ? <RotaLoadFailed code={rota.failed} onRetry={() => void rota.reload()} /> : <p className="text-ink-soft">טוען…</p>;
  const ctx: RotaCtx = {
    port,
    week,
    data: rota.data,
    mayWrite,
    isAdmin: actor.isAdmin,
    phonesAllowed: maySeeRotaContacts(actor, week.edition),
    busy,
    act,
    notify,
    reloadWeek,
  };
  return (
    <div className="min-w-0 space-y-4">
      {!mayWrite && (
        <p data-rota-readonly className="rounded-xl border border-line bg-sand-soft p-3 text-sm text-ink">
          המחזור הזה בארכיון: אפשר לצפות בתורנויות, אבל לא לשנות אותן.
        </p>
      )}
      {page === "cohorts" && <CohortsPage ctx={ctx} />}
      {page === "groups" && <Groups ctx={ctx} />}
      {page === "duties" && <DutiesPage ctx={ctx} />}
      {page === "board" && <Board ctx={ctx} />}
      {page === "prep" && <PrepTasks ctx={ctx} />}
      {page === "food" && <FoodPage ctx={ctx} />}
      {page === "lodging" && <LodgingPage ctx={ctx} />}
      {page === "staff" && <StaffShifts ctx={ctx} />}
    </div>
  );
}
