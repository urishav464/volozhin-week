// The edition everyone's screens are about, loaded once: the week (the grid),
// the pages («המרצים שלי», «ימים», «מרצים», the lesson's) and «אישורים» read the same Week, so moving between
// them keeps the chosen edition and costs no reload — and the header's badge
// (speakers waiting for approval) comes from it too. One live subscription per
// edition, for as long as someone is signed in. Every successful load is handed to
// `onLoaded` — the app keeps it on the device for a day without internet (src/offline/).
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { DataPort } from "../data/port";
import { isLogisticsRole, type Me, type Role } from "../data/types";
import type { Edition, Week } from "../domain/types";
import { isNetworkError } from "../offline/network";

export interface WeekStore {
  /** The editions this member can see, newest first. */
  editions: Edition[];
  editionId: number | null;
  /** The chosen edition's week; null while it loads. */
  week: Week | null;
  /** «none»: no edition opened yet; «error»: the server could not be read. */
  problem: "none" | "error" | null;
  /** The «error» was no answer at all (no connection) — not a refusal: the app may show the device's snapshot. */
  lostConnection: boolean;
  select(editionId: number): void;
  /** Re-reads the week (after a command, or when another device changed it). */
  reload(): Promise<void>;
  /** Re-reads the editions and the week, keeping the chosen edition while it exists; `prefer` picks a just-opened one. */
  refresh(prefer?: number): Promise<void>;
}

/** Keyed by who is signed in: a sign-out or another account starts over. */
export function useWeekStoreState(port: DataPort, who: string | null, onLoaded?: (editionId: number, week: Week) => void): WeekStore {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [editionId, setEditionId] = useState<number | null>(null);
  const [week, setWeek] = useState<Week | null>(null);
  const [problem, setProblemState] = useState<WeekStore["problem"]>(null);
  const [lostConnection, setLostConnection] = useState(false);
  const setProblem = useCallback((p: WeekStore["problem"], e?: unknown) => {
    setProblemState(p);
    setLostConnection(p === "error" && isNetworkError(e));
  }, []);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;
  const chosen = useRef<number | null>(null);
  /** The edition whose week is on screen: a failed re-read (a blip on return to the tab) keeps it there. */
  const shown = useRef<number | null>(null);

  const loadFor = useCallback(
    async (id: number) => {
      try {
        const w = await port.loadWeek(id);
        if (chosen.current !== id) return; // a late answer for another edition is dropped
        shown.current = id;
        setWeek(w);
        setProblem(null);
        loaded.current?.(id, w);
      } catch (e) {
        if (chosen.current === id && shown.current !== id) setProblem("error", e);
      }
    },
    [port, setProblem],
  );

  const choose = useCallback((id: number | null) => {
    if (chosen.current === id) return false;
    chosen.current = id;
    shown.current = null;
    setWeek(null);
    setEditionId(id);
    return true;
  }, []);

  const refresh = useCallback(
    async (prefer?: number) => {
      try {
        const list = await port.editions();
        setEditions(list);
        const keep = [prefer, chosen.current].find((id) => id != null && list.some((e) => e.id === id));
        const pick = keep ?? (list.find((e) => e.status !== "archived") ?? list[0])?.id ?? null;
        setProblem(pick == null ? "none" : null);
        // A new choice loads through the effect below; the same one is read again here.
        if (!choose(pick) && pick != null) await loadFor(pick);
      } catch (e) {
        if (shown.current == null) setProblem("error", e);
      }
    },
    [port, choose, loadFor, setProblem],
  );

  useEffect(() => {
    chosen.current = null;
    shown.current = null;
    setEditions([]);
    setEditionId(null);
    setWeek(null);
    setProblem(null);
    if (who != null) void refresh();
  }, [who, refresh, setProblem]);

  useEffect(() => {
    if (who == null || editionId == null) return;
    void loadFor(editionId);
    return port.subscribe(editionId, () => void loadFor(editionId));
  }, [port, who, editionId, loadFor]);

  const reload = useCallback(async () => {
    if (chosen.current != null) await loadFor(chosen.current);
  }, [loadFor]);

  const select = useCallback((id: number) => void choose(id), [choose]);

  return { editions, editionId, week, problem, lostConnection, select, reload, refresh };
}

export const WeekCtx = createContext<WeekStore | null>(null);

export function useWeekStore(): WeekStore {
  const s = useContext(WeekCtx);
  if (!s) throw new Error("useWeekStore outside WeekCtx");
  return s;
}

/** Who I am in an edition: my members.id there, and what I may do. */
export interface Actor {
  memberId: number;
  /** The member's role here (v22: `logistics_staff` too — isLogisticsRole asks for either logistics role). */
  role: Role;
  /**
   * The role of my row OF this edition (members.edition_id = its id), null when I have none here — decide_payments asks
   * this, never an all-editions row (the review; mayDecide).
   */
  editionRole: Role | null;
  isAdmin: boolean;
  /** An admin of every edition: vets speakers, sees every speaker's contacts. */
  global: boolean;
  /** May issue the grid's and the pool's commands here (not logistics; an archive is admins' only). */
  canEdit: boolean;
}

export function actorIn(me: Me, edition: Edition | null | undefined): Actor {
  const membership = me.memberships.find((m) => m.edition_id === edition?.id) ?? me.memberships.find((m) => m.edition_id == null);
  const role: Role = me.global_admin ? "admin" : (membership?.role ?? "logistics");
  const archived = !!edition && (edition.kind === "archive" || edition.status === "archived");
  const own = edition == null ? undefined : me.memberships.find((m) => m.edition_id === edition.id);
  return {
    memberId: membership?.member_id ?? -1,
    role,
    editionRole: own?.role ?? null,
    isAdmin: role === "admin",
    global: me.global_admin,
    canEdit: !isLogisticsRole(role) && (role === "admin" || !archived),
  };
}

// What the logistics areas' writers may do (schema v21) — one function per rule, each the database's own: a screen shows
// a write control only where the database would take the write. A member of no edition (memberId -1) none.

/** Neither an imported archive nor archived: the database refuses anyone but its admins otherwise (`archived`). */
const liveEdition = (edition: Edition) => edition.kind !== "archive" && edition.status !== "archived";

/**
 * Assigns escorts — set_escort (app.require_escort_writer): an admin, content or logistics member of the edition; an
 * imported archive or an archived edition its admins' alone. (A memorial time's liaison stays the admins', on «זמני זיכרון».)
 */
export function mayAssignEscorts(actor: Actor, edition: Edition): boolean {
  return actor.memberId !== -1 && (actor.isAdmin || liveEdition(edition));
}

/** Adds to and renames the trainees' list — roster_insert / roster_update: an admin, or content or logistics while live. */
export function mayWriteRoster(actor: Actor, edition: Edition): boolean {
  return actor.memberId !== -1 && (actor.isAdmin || liveEdition(edition));
}

/** What deleting a trainee would undo that only an admin writes: a memorial time's liaison, a מכריכה לכריכה leader. */
export interface RosterTies {
  memorialLiaison: boolean;
  kkLeader: boolean;
}

/**
 * Deletes a trainee — roster_delete («הצעה»): an admin; or logistics while live, of a trainee who is neither a memorial
 * time's liaison nor a מכריכה לכריכה leader (both the admins' to set, which the delete would undo); never content.
 * Without `ties`: whether the role may delete at all (the button; the confirmation asks the ties).
 */
export function mayDeleteRoster(actor: Actor, edition: Edition, ties?: RosterTies): boolean {
  if (actor.memberId === -1) return false;
  if (actor.isAdmin) return true;
  return isLogisticsRole(actor.role) && liveEdition(edition) && !ties?.memorialLiaison && !ties?.kkLeader;
}

/**
 * Runs מכריכה לכריכה's registration — the window, placing and unplacing a trainee, the sign-up link (kk_set_window,
 * kk_place, kk_unplace, issue_link / revoke_link 'kk_signup'; app.require_kk_registrar): an admin, or logistics while
 * live. Building the groups (the book, the leaders, the place) stays the admins' (`actor.isAdmin`).
 */
export function mayRegisterKk(actor: Actor, edition: Edition): boolean {
  return actor.memberId !== -1 && (actor.isAdmin || (isLogisticsRole(actor.role) && liveEdition(edition)));
}
